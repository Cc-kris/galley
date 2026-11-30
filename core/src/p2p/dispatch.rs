//! TASK-018 — dispatch a task to a peer, stream progress, collect the result.
//!
//! Split of responsibilities, kept deliberately small so each half is testable
//! without a socket:
//!
//! * [`Frame`] is the wire vocabulary (`dispatch` / `progress` / `result`). It
//!   rides over the encrypted link TASK-017 already established, so dispatch
//!   never re-implements transport or crypto.
//! * [`DispatchHub`] is the sender-side state machine: the 50-record ring the
//!   card fixes (§1.3 4 — memory only, never a table), the 600 s timeout, and
//!   the `trusted` gate (§1.3 3 / §1.5). It owns no I/O, which is why the
//!   timeout case can be asserted with an injected clock instead of a sleep.
//! * [`Executor`] is the *receiving* side's seam to real work. This card does
//!   not change `runner/`, so the runtime holds an optional executor: when one
//!   is installed the task really runs, otherwise the peer answers
//!   `P2P_NO_EXECUTOR` instead of pretending. `mod.rs` wires this into the
//!   accept loop.
//!
//! Task text lives only in this ring and in the frames on the wire. Nothing
//! here touches SQLite (§1.6 1).

use std::collections::VecDeque;
use std::future::Future;
use std::pin::Pin;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};

use super::{P2pError, P2pErrorCode, Result};

/// Two commands of this card. Kept separate from [`super::COMMANDS`] because
/// `api/p2p.rs` pins that array's length to seven (TASK-017's surface) and is
/// outside this card's allowed files; `mod.rs` re-exports the union as
/// `DISPATCH_COMMANDS`.
pub const COMMANDS: [&str; 2] = ["p2p_dispatch", "p2p_dispatch_cancel"];

/// GUI event names (§1.3 2). The desktop layer subscribes with the same
/// strings, so they are constants here rather than literals at the call site.
pub const PROGRESS_EVENT: &str = "p2p_dispatch_progress";
pub const RESULT_EVENT: &str = "p2p_dispatch_result";

/// §1.3 3 — a single task gives up after ten minutes.
pub const DISPATCH_TIMEOUT_SECS: i64 = 600;

/// §1.3 4 — recent records held in memory.
pub const RECENT_LIMIT: usize = 50;

/// §1.5 — results larger than this are stored truncated (the full text stays
/// in the peer's session, per the card's copy).
pub const RESULT_PREVIEW_LIMIT: usize = 100 * 1024;

// ------------------------------------------------------------- frames ---

/// One business message on an established link.
///
/// `snake_case` tags keep the wire self-describing for the Python client the
/// requirement cites, and every field name matches the GUI's camelCase
/// counterparts after serde's rename.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Frame {
    /// Sender → peer: run this task.
    Dispatch {
        id: String,
        task: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        mode_id: Option<String>,
    },
    /// Either direction: coarse progress, 0–100.
    Progress { id: String, pct: u8 },
    /// Peer → sender: final text (or the short error code that replaced it).
    Result {
        id: String,
        ok: bool,
        text: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        error_code: Option<String>,
    },
}

pub fn encode(frame: &Frame) -> String {
    serde_json::to_string(frame).expect("dispatch frames are plain data")
}

/// Unknown JSON is not an error: TASK-017's links may carry frames future
/// cards add, and the accept loop must keep draining them.
pub fn decode(message: &str) -> Option<Frame> {
    serde_json::from_str(message).ok()
}

// ------------------------------------------------------------ records ---

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DispatchState {
    Queued,
    Running,
    Done,
    Failed,
    TimedOut,
    Cancelled,
    Disconnected,
}

impl DispatchState {
    /// Terminal states stop accepting progress: a late frame from a peer that
    /// was already cancelled must not resurrect the row.
    pub fn is_terminal(self) -> bool {
        matches!(
            self,
            Self::Done | Self::Failed | Self::TimedOut | Self::Cancelled | Self::Disconnected
        )
    }
}

/// One entry of the sender-side ring. Mirrors the panel's row: what was asked,
/// how far it got, and how it ended.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DispatchRecord {
    pub id: String,
    pub device_id: String,
    pub task: String,
    pub mode_id: Option<String>,
    pub state: DispatchState,
    pub progress_pct: u8,
    pub result: Option<String>,
    /// True when `result` is a preview (§1.5, >100 KB).
    pub truncated: bool,
    pub error_code: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

impl DispatchRecord {
    /// Payload of the `p2p_dispatch_progress` / `p2p_dispatch_result` events.
    pub fn to_event(&self, event: &str) -> serde_json::Value {
        serde_json::json!({
            "event": event,
            "dispatchId": self.id,
            "deviceId": self.device_id,
            "state": self.state,
            "progressPct": self.progress_pct,
            "result": self.result,
            "truncated": self.truncated,
            "errorCode": self.error_code,
        })
    }
}

// ---------------------------------------------------------------- hub ---

/// What the receiving side must do with an inbound message.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Inbound {
    /// Trusted peer asked for work: run it, then answer with a `Result`.
    Execute {
        id: String,
        task: String,
        mode_id: Option<String>,
    },
    /// Refused (§1.5: untrusted is answered, not silently dropped).
    Rejected { id: String, code: String },
    /// A progress/result frame, or something this card does not speak.
    Ignored,
}

type Clock = Arc<dyn Fn() -> i64 + Send + Sync>;

/// Sender-side bookkeeping. Cheap to clone into tasks by `Arc`; all state is
/// behind one `std::sync::Mutex` that is never held across an `await`.
pub struct DispatchHub {
    recent: Mutex<VecDeque<DispatchRecord>>,
    clock: Clock,
    timeout_secs: i64,
    seq: AtomicU64,
}

impl Default for DispatchHub {
    fn default() -> Self {
        Self::new()
    }
}

impl DispatchHub {
    pub fn new() -> Self {
        Self::with_clock(Arc::new(super::now_secs), DISPATCH_TIMEOUT_SECS)
    }

    /// Tests inject a clock and a short timeout; production uses wall time and
    /// the 600 s the card fixes.
    pub fn with_clock(clock: Clock, timeout_secs: i64) -> Self {
        Self {
            recent: Mutex::new(VecDeque::new()),
            clock,
            timeout_secs,
            seq: AtomicU64::new(0),
        }
    }

    pub fn timeout_secs(&self) -> i64 {
        self.timeout_secs
    }

    fn now(&self) -> i64 {
        (self.clock)()
    }

    fn next_id(&self) -> String {
        let seq = self.seq.fetch_add(1, Ordering::Relaxed);
        format!("dsp-{}-{}", self.now(), seq)
    }

    /// §1.3 3 gate + record creation. Returns the row and the frame to send.
    pub fn begin(
        &self,
        device_id: &str,
        task: &str,
        mode_id: Option<&str>,
        trusted: bool,
    ) -> Result<(DispatchRecord, String)> {
        if !trusted {
            return Err(P2pError::new(
                P2pErrorCode::NotTrusted,
                "peer is not allowed to receive dispatched tasks",
            )
            .with_detail(device_id.to_string()));
        }
        let task = task.trim();
        if task.is_empty() {
            return Err(P2pError::new(
                P2pErrorCode::TaskInvalid,
                "task description is empty",
            ));
        }
        let now = self.now();
        let record = DispatchRecord {
            id: self.next_id(),
            device_id: device_id.to_string(),
            task: task.to_string(),
            mode_id: mode_id.map(ToString::to_string),
            state: DispatchState::Queued,
            progress_pct: 0,
            result: None,
            truncated: false,
            error_code: None,
            created_at: now,
            updated_at: now,
        };
        let frame = encode(&Frame::Dispatch {
            id: record.id.clone(),
            task: record.task.clone(),
            mode_id: record.mode_id.clone(),
        });
        let mut recent = self.recent.lock().expect("dispatch ring poisoned");
        recent.push_front(record.clone());
        while recent.len() > RECENT_LIMIT {
            recent.pop_back();
        }
        Ok((record, frame))
    }

    /// Progress always reads from the peer; it can only narrow 0–100.
    pub fn record_progress(&self, id: &str, pct: u8) -> Option<DispatchRecord> {
        self.update(id, |record| {
            if record.state.is_terminal() {
                return;
            }
            record.progress_pct = record.progress_pct.max(pct.min(100));
            record.state = DispatchState::Running;
        })
    }

    /// Terminal success. Oversized text is stored as a preview and flagged.
    pub fn finish(&self, id: &str, text: &str) -> Option<DispatchRecord> {
        let (preview, truncated) = preview(text);
        self.update(id, |record| {
            if record.state.is_terminal() {
                return;
            }
            record.state = DispatchState::Done;
            record.progress_pct = 100;
            record.result = Some(preview.clone());
            record.truncated = truncated;
            record.error_code = None;
        })
    }

    pub fn fail(&self, id: &str, code: &str) -> Option<DispatchRecord> {
        self.update(id, |record| {
            if record.state.is_terminal() {
                return;
            }
            record.state = DispatchState::Failed;
            record.error_code = Some(code.to_string());
        })
    }

    /// §1.3 5 — the user pressed 断开 while the task was running: the peer
    /// keeps working, the result is marked discarded.
    pub fn disconnect(&self, id: &str) -> Option<DispatchRecord> {
        self.update(id, |record| {
            if record.state.is_terminal() {
                return;
            }
            record.state = DispatchState::Disconnected;
            record.error_code = Some(P2pErrorCode::PeerDisconnected.as_str().to_string());
        })
    }

    pub fn cancel(&self, id: &str) -> Option<DispatchRecord> {
        self.update(id, |record| {
            if record.state.is_terminal() {
                return;
            }
            record.state = DispatchState::Cancelled;
        })
    }

    /// Sweep rows older than the timeout. Called by the panel tick and after
    /// every await, so a task that outlives the link still ends visibly.
    pub fn expire(&self) -> Vec<String> {
        let now = self.now();
        let timeout = self.timeout_secs;
        let mut recent = self.recent.lock().expect("dispatch ring poisoned");
        let mut expired = Vec::new();
        for record in recent.iter_mut() {
            if record.state.is_terminal() {
                continue;
            }
            if now.saturating_sub(record.created_at) >= timeout {
                record.state = DispatchState::TimedOut;
                record.error_code = Some(P2pErrorCode::DispatchTimeout.as_str().to_string());
                record.updated_at = now;
                expired.push(record.id.clone());
            }
        }
        expired
    }

    /// §1.5 — untrusted peers are *answered*, never executed silently.
    pub fn classify(&self, message: &str, peer_trusted: bool) -> Inbound {
        match decode(message) {
            Some(Frame::Dispatch { id, task, mode_id }) => {
                if !peer_trusted {
                    return Inbound::Rejected {
                        id,
                        code: P2pErrorCode::NotTrusted.as_str().to_string(),
                    };
                }
                if task.trim().is_empty() {
                    return Inbound::Rejected {
                        id,
                        code: P2pErrorCode::TaskInvalid.as_str().to_string(),
                    };
                }
                Inbound::Execute { id, task, mode_id }
            }
            _ => Inbound::Ignored,
        }
    }

    /// Apply a `Progress`/`Result` frame to the sender-side row.
    pub fn apply(&self, message: &str) -> Option<DispatchRecord> {
        match decode(message)? {
            Frame::Progress { id, pct } => self.record_progress(&id, pct),
            Frame::Result {
                id,
                ok,
                text,
                error_code,
            } => {
                if ok {
                    self.finish(&id, &text)
                } else {
                    self.fail(&id, error_code.as_deref().unwrap_or("P2P_REMOTE_FAILED"))
                }
            }
            Frame::Dispatch { .. } => None,
        }
    }

    pub fn get(&self, id: &str) -> Option<DispatchRecord> {
        self.recent
            .lock()
            .expect("dispatch ring poisoned")
            .iter()
            .find(|record| record.id == id)
            .cloned()
    }

    /// Newest first — the panel renders the list in this order.
    pub fn recent(&self) -> Vec<DispatchRecord> {
        self.recent
            .lock()
            .expect("dispatch ring poisoned")
            .iter()
            .cloned()
            .collect()
    }

    fn update<F: FnOnce(&mut DispatchRecord)>(&self, id: &str, edit: F) -> Option<DispatchRecord> {
        let now = self.now();
        let mut recent = self.recent.lock().expect("dispatch ring poisoned");
        let record = recent.iter_mut().find(|record| record.id == id)?;
        edit(record);
        record.updated_at = now;
        Some(record.clone())
    }
}

/// Cut oversized text at a char boundary so the preview stays valid UTF-8.
fn preview(text: &str) -> (String, bool) {
    if text.len() <= RESULT_PREVIEW_LIMIT {
        return (text.to_string(), false);
    }
    let mut end = RESULT_PREVIEW_LIMIT;
    while end > 0 && !text.is_char_boundary(end) {
        end -= 1;
    }
    (text[..end].to_string(), true)
}

// ----------------------------------------------------------- executor ---

pub type ExecutorFuture = Pin<Box<dyn Future<Output = Result<String>> + Send>>;

/// The receiving side's way in to real work. `mod.rs` installs one via
/// `set_executor`; until something does, inbound tasks answer
/// `P2P_NO_EXECUTOR` rather than inventing output.
pub type Executor = dyn Fn(String, Option<String>) -> ExecutorFuture + Send + Sync;

// ------------------------------------------------------------- tests ---

#[cfg(test)]
mod tests {
    use super::*;

    fn frozen_hub(now: i64, timeout: i64) -> (DispatchHub, Arc<Mutex<i64>>) {
        let clock = Arc::new(Mutex::new(now));
        let handle = clock.clone();
        let hub = DispatchHub::with_clock(
            Arc::new(move || *clock.lock().expect("clock poisoned")),
            timeout,
        );
        (hub, handle)
    }

    /// 验收 1 — a completed dispatch carries a non-empty result.
    #[test]
    fn dispatch_success_roundtrips_a_result() {
        let hub = DispatchHub::new();
        let (record, frame) = hub
            .begin("dev-other", "summarise today's notes", Some("claude"), true)
            .expect("trusted peer accepts a dispatch");
        assert_eq!(record.state, DispatchState::Queued);
        assert!(frame.contains("\"kind\":\"dispatch\""), "frame: {frame}");

        // Peer side: the frame classifies as work and an answer comes back.
        let inbound = hub.classify(&frame, true);
        assert!(matches!(inbound, Inbound::Execute { .. }));

        let reply = encode(&Frame::Result {
            id: record.id.clone(),
            ok: true,
            text: "notes summarised".into(),
            error_code: None,
        });
        let done = hub.apply(&reply).expect("result applies to the row");
        assert_eq!(done.state, DispatchState::Done);
        assert_eq!(done.progress_pct, 100);
        assert_eq!(done.result.as_deref(), Some("notes summarised"));
        assert!(!done.result.unwrap_or_default().is_empty());
    }

    /// 验收 2 — untrusted peers are refused with the card's short code.
    #[test]
    fn untrusted_peer_is_refused_with_not_trusted() {
        let hub = DispatchHub::new();
        let err = hub
            .begin("dev-stranger", "run this", None, false)
            .expect_err("untrusted peer must not receive work");
        assert_eq!(err.code, "P2P_NOT_TRUSTED");

        let inbound = encode(&Frame::Dispatch {
            id: "dsp-x".into(),
            task: "rm -rf".into(),
            mode_id: None,
        });
        assert_eq!(
            hub.classify(&inbound, false),
            Inbound::Rejected {
                id: "dsp-x".into(),
                code: "P2P_NOT_TRUSTED".into()
            }
        );
    }

    /// 验收 3 — 600 s timeout, asserted through the injected clock.
    #[test]
    fn dispatch_times_out_after_six_hundred_seconds() {
        let (hub, clock) = frozen_hub(1_000, DISPATCH_TIMEOUT_SECS);
        let (record, _) = hub.begin("dev-other", "long job", None, true).unwrap();

        *clock.lock().unwrap() = 1_000 + 599;
        assert!(hub.expire().is_empty(), "599 s is still inside the budget");

        *clock.lock().unwrap() = 1_000 + 600;
        assert_eq!(hub.expire(), vec![record.id.clone()]);
        let expired = hub.get(&record.id).unwrap();
        assert_eq!(expired.state, DispatchState::TimedOut);
        assert_eq!(expired.error_code.as_deref(), Some("P2P_DISPATCH_TIMEOUT"));
    }

    /// 验收 4 — sixty dispatches leave the newest fifty.
    #[test]
    fn recent_records_are_capped_at_fifty() {
        let hub = DispatchHub::new();
        for index in 0..60 {
            hub.begin("dev-other", &format!("task {index}"), None, true)
                .unwrap();
        }
        let recent = hub.recent();
        assert_eq!(recent.len(), RECENT_LIMIT);
        assert_eq!(recent[0].task, "task 59", "newest first");
        assert_eq!(recent[49].task, "task 10", "oldest kept");
    }

    /// §1.5 — a 120 KB result is stored as a flagged preview.
    #[test]
    fn oversized_results_are_truncated() {
        let hub = DispatchHub::new();
        let (record, _) = hub.begin("dev-other", "big report", None, true).unwrap();
        let text = "é".repeat(120 * 1024 / 2);
        assert!(text.len() > RESULT_PREVIEW_LIMIT);
        let done = hub.finish(&record.id, &text).unwrap();
        assert!(done.truncated);
        assert_eq!(done.result.as_ref().unwrap().len(), RESULT_PREVIEW_LIMIT);
        assert!(
            done.result.unwrap().chars().all(|ch| ch == 'é'),
            "sliced on a char boundary"
        );
    }

    /// §1.3 2 — progress frames drive the bar and never move it backwards.
    #[test]
    fn progress_is_monotonic_and_bounded() {
        let hub = DispatchHub::new();
        let (record, _) = hub.begin("dev-other", "step job", None, true).unwrap();
        let step = |pct: u8| {
            encode(&Frame::Progress {
                id: record.id.clone(),
                pct,
            })
        };
        assert_eq!(hub.apply(&step(50)).unwrap().progress_pct, 50);
        assert_eq!(hub.apply(&step(25)).unwrap().progress_pct, 50);
        let clamped = hub.apply(&step(255)).unwrap();
        assert_eq!(clamped.progress_pct, 100);
        assert_eq!(clamped.state, DispatchState::Running);

        // A cancelled task ignores late progress from the peer.
        hub.cancel(&record.id);
        assert_eq!(
            hub.apply(&step(80)).unwrap().state,
            DispatchState::Cancelled
        );
    }

    /// §1.6 2 — empty tasks never reach a peer, in either direction.
    #[test]
    fn empty_task_is_rejected_locally_and_remotely() {
        let hub = DispatchHub::new();
        let err = hub.begin("dev-other", "   ", None, true).unwrap_err();
        assert_eq!(err.code, "P2P_TASK_INVALID");

        let inbound = encode(&Frame::Dispatch {
            id: "dsp-empty".into(),
            task: "  ".into(),
            mode_id: None,
        });
        assert_eq!(
            hub.classify(&inbound, true),
            Inbound::Rejected {
                id: "dsp-empty".into(),
                code: "P2P_TASK_INVALID".into()
            }
        );
    }
}
