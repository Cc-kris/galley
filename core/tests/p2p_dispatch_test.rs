//! TASK-018 — dispatch over a real link, one test per acceptance row.
//!
//! | # | 验收                       | test                                   |
//! |---|----------------------------|----------------------------------------|
//! | 1 | 派活成功回传结果            | `dispatch_over_a_real_link_returns_the_result` |
//! | 2 | untrusted 节点被拒          | `untrusted_peer_never_receives_work`   |
//! | 9 | 端到端派活成功              | `dispatch_over_a_real_link_returns_the_result` |
//!
//! Rows 3/4 (timeout, ring cap) are clock-injected pure assertions in
//! `src/p2p/dispatch.rs`; this file spends its budget on the socket path it
//! cannot fake. Both halves of the link live in one process — TASK-017 proved
//! the two-OS-process variant for the transport itself, and the frames carry
//! exactly the same bytes either way.

use std::sync::Arc;

use galley_core_lib::p2p::dispatch::{self, DispatchState};
use galley_core_lib::p2p::identity::DeviceIdentity;
use galley_core_lib::p2p::peer_store::{PeerStore, PeerUpsert};
use galley_core_lib::p2p::P2pRuntime;
use sqlx::sqlite::SqlitePoolOptions;
use sqlx::SqlitePool;

async fn memory_pool() -> SqlitePool {
    SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("in-memory sqlite")
}

/// A host whose "agent" echoes the task, so the assertion can look for the
/// task text in the answer instead of trusting a boolean.
fn echoing_executor() -> Arc<dispatch::Executor> {
    Arc::new(|task: String, mode_id: Option<String>| {
        Box::pin(async move {
            let mode = mode_id.unwrap_or_else(|| "default".to_string());
            Ok(format!("ran[{mode}]: {task}"))
        })
    })
}

/// Pair a host and a guest over 127.0.0.1 and hand back both runtimes.
async fn paired_runtimes() -> (P2pRuntime, P2pRuntime, SqlitePool, SqlitePool, String) {
    let host_pool = memory_pool().await;
    let guest_pool = memory_pool().await;

    let host = P2pRuntime::new(DeviceIdentity::generate(), host_pool.clone());
    host.migrate().await.expect("host migrate");
    let port = host.start().await.expect("host binds");
    let code = host.make_pairing_code().await;
    let host_device_id = host.identity.device_id.clone();

    let guest = P2pRuntime::new(DeviceIdentity::generate(), guest_pool.clone());
    guest.migrate().await.expect("guest migrate");
    guest
        .join(&code.code, &format!("127.0.0.1:{port}"))
        .await
        .expect("guest joins");

    (host, guest, host_pool, guest_pool, host_device_id)
}

// 验收 #1 / #9 -----------------------------------------------------------

/// The whole card in one trip: frame out, task executed on the far side,
/// text back, row terminal.
#[tokio::test]
async fn dispatch_over_a_real_link_returns_the_result() {
    let (host, guest, _host_pool, _guest_pool, host_device_id) = paired_runtimes().await;
    host.set_executor(Some(echoing_executor()));

    let events = Arc::new(std::sync::Mutex::new(Vec::<(String, String)>::new()));
    let sink = Arc::clone(&events);
    guest.set_emitter(Some(Arc::new(
        move |event: &str, payload: serde_json::Value| {
            sink.lock()
                .expect("events poisoned")
                .push((event.to_string(), payload.to_string()));
        },
    )));

    let record = guest
        .dispatch_task(
            &host_device_id,
            "summarise the release notes",
            Some("claude"),
        )
        .await
        .expect("dispatch completes");

    assert_eq!(record.state, DispatchState::Done);
    assert_eq!(record.progress_pct, 100);
    let text = record.result.expect("a result came back");
    assert!(
        text.contains("ran[claude]: summarise the release notes"),
        "unexpected result: {text}"
    );

    // §1.3 2: the panel gets progress first, then the result.
    let seen = events.lock().expect("events poisoned").clone();
    assert!(
        seen.iter().any(|(name, _)| name == dispatch::RESULT_EVENT),
        "missing result event: {seen:?}"
    );
    assert_eq!(guest.recent_dispatches().len(), 1);

    guest.stop().await;
    host.stop().await;
}

/// A peer with nothing installed answers with the short code instead of
/// inventing output — this card does not touch `runner/`, so this is the
/// honest default until the wiring card installs a real executor.
#[tokio::test]
async fn peer_without_an_executor_answers_no_executor() {
    let (host, guest, _host_pool, _guest_pool, host_device_id) = paired_runtimes().await;
    // No `set_executor` on the host.

    let record = guest
        .dispatch_task(&host_device_id, "do something", None)
        .await
        .expect("the wait itself finishes");

    assert_eq!(record.state, DispatchState::Failed);
    assert_eq!(record.error_code.as_deref(), Some("P2P_NO_EXECUTOR"));

    guest.stop().await;
    host.stop().await;
}

// 验收 #2 ----------------------------------------------------------------

/// §1.3 3: a row that is not trusted never gets a frame put on the wire.
#[tokio::test]
async fn untrusted_peer_never_receives_work() {
    let (host, guest, _host_pool, guest_pool, host_device_id) = paired_runtimes().await;
    host.set_executor(Some(echoing_executor()));

    // Flip the stored row the way an un-approved peer would look. `upsert`
    // cannot do it: `trusted = MAX(old, new)` is monotonic by design (a
    // re-pair must never quietly un-approve), so the test reaches the column
    // directly.
    sqlx::query("UPDATE p2p_peers SET trusted = 0 WHERE device_id = ?1")
        .bind(&host_device_id)
        .execute(&guest_pool)
        .await
        .expect("row flipped");
    let flipped = PeerStore::new(guest_pool.clone())
        .get(&host_device_id)
        .await
        .expect("read back")
        .expect("row exists");
    assert!(!flipped.trusted, "precondition: row is untrusted");

    let err = guest
        .dispatch_task(&host_device_id, "run this anyway", None)
        .await
        .expect_err("untrusted peer must be refused");
    assert_eq!(err.code, "P2P_NOT_TRUSTED");
    assert!(guest.recent_dispatches().is_empty(), "nothing was recorded");

    guest.stop().await;
    host.stop().await;
}

/// The receiving side refuses the same way, so a peer that lies about trust on
/// its own row still cannot get work executed (defence in depth).
#[tokio::test]
async fn inbound_dispatch_from_untrusted_is_rejected_with_the_code() {
    let hub = dispatch::DispatchHub::new();
    let frame = dispatch::encode(&dispatch::Frame::Dispatch {
        id: "dsp-1".into(),
        task: "wipe the disk".into(),
        mode_id: None,
    });
    assert_eq!(
        hub.classify(&frame, false),
        dispatch::Inbound::Rejected {
            id: "dsp-1".into(),
            code: "P2P_NOT_TRUSTED".into()
        }
    );
}

// ------------------------------------------------ disconnected peer ------

/// §1.5: an offline peer fails fast instead of waiting ten minutes — first
/// cut is the unknown row, second is a known row whose link went away.
#[tokio::test]
async fn dispatch_to_a_peer_with_no_link_fails_fast() {
    let pool = memory_pool().await;
    let runtime = P2pRuntime::new(DeviceIdentity::generate(), pool.clone());
    runtime.migrate().await.expect("migrate");

    let err = runtime
        .dispatch_task("dev-not-here", "anything", None)
        .await
        .expect_err("unknown peer");
    assert_eq!(err.code, "P2P_PEER_UNREACHABLE");
    assert!(runtime.recent_dispatches().is_empty());

    // Same code when the row exists (trusted) but no socket is held.
    let rows = PeerStore::new(pool);
    rows.upsert(&PeerUpsert {
        device_id: "dev-known".into(),
        display_name: "known".into(),
        addr: "127.0.0.1:47800".into(),
        last_seen_at: None,
        trusted: true,
    })
    .await
    .expect("row");

    let err = runtime
        .dispatch_task("dev-known", "anything", None)
        .await
        .expect_err("no link");
    assert_eq!(err.code, "P2P_PEER_UNREACHABLE");
    // §1.3 4: the failed attempt is still visible in the ring, as a failure.
    let failed = runtime.recent_dispatches();
    assert_eq!(failed.len(), 1);
    assert_eq!(failed[0].state, DispatchState::Failed);
}
