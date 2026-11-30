//! TASK-017 — P2P mesh core: local WS service, pairing codes, peers.
//!
//! Layout mirrors the card:
//! [`identity`] owns this machine's `device_id`/display name and the
//! one-shot pairing codes; [`peer_store`] persists the peer table (migration
//! 045) and tracks runtime reachability; [`ws_server`] is the inbound side
//! (port probing from 47800, handshake, encrypted frames, heartbeat);
//! [`ws_client`] is the outbound side (connect, handshake, reconnect).
//!
//! **Wire rule.** After the pairing exchange every business frame is
//! `nonce(12) || AES-256-GCM(ciphertext+tag)`, the key derived from the
//! pairing code with HKDF-SHA256. A frame that looks like plaintext JSON is
//! rejected with [`P2pErrorCode::PlaintextRejected`] and the link dropped —
//! "未加密消息直接断开".
//!
//! **No secrets on disk.** The pairing key never leaves memory; the device
//! identity file holds only `device_id` + display name. Anything secret is a
//! keychain reference (see `credential_store`), never a SQLite/config value.

pub mod identity;
pub mod peer_store;
pub mod ws_client;
pub mod ws_server;

use std::fmt;

use serde::{Deserialize, Serialize};

/// First port tried by [`ws_server::bind_with_probe`].
pub const DEFAULT_PORT_BASE: u16 = 47800;
/// How many consecutive ports the probe may try before giving up.
pub const PORT_PROBE_ATTEMPTS: u16 = 10;
/// LAN discovery port (UDP broadcast).
pub const DISCOVERY_PORT: u16 = 47801;
/// Seconds between discovery broadcasts.
pub const DISCOVERY_INTERVAL_SECS: u64 = 10;
/// Wire protocol version exchanged in the handshake.
pub const PROTOCOL_VERSION: u32 = 1;
/// Heartbeat period once a link is up.
pub const HEARTBEAT_INTERVAL_SECS: u64 = 15;
/// Consecutive heartbeat misses before a peer is reported `offline`.
pub const HEARTBEAT_MAX_FAILURES: u32 = 3;
/// Pairing code lifetime.
pub const PAIRING_CODE_TTL_SECS: i64 = 300;
/// Pairing code length.
pub const PAIRING_CODE_LEN: usize = 8;
/// Code alphabet: uppercase alphanumerics minus the confusable `I/O/0/1`.
pub const PAIRING_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/// The seven commands this card registers (task item 5).
pub const COMMANDS: [&str; 7] = [
    "p2p_start",
    "p2p_stop",
    "p2p_make_pairing_code",
    "p2p_join",
    "p2p_list_peers",
    "p2p_forget",
    "p2p_emit_heartbeat",
];

/// Error codes the GUI maps to copy (card §1.4). Kept as strings on the wire
/// so the GUI can match without mirroring a Rust enum.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum P2pErrorCode {
    /// Every probed port was taken.
    PortBusy,
    /// Pairing code unknown, expired or already consumed.
    CodeInvalid,
    /// TCP connect / handshake never completed.
    PeerUnreachable,
    /// Peer speaks a protocol version this build does not.
    VersionMismatch,
    /// A business frame arrived before encryption was established.
    PlaintextRejected,
}

impl P2pErrorCode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::PortBusy => "P2P_PORT_BUSY",
            Self::CodeInvalid => "P2P_CODE_INVALID",
            Self::PeerUnreachable => "P2P_PEER_UNREACHABLE",
            Self::VersionMismatch => "P2P_VERSION_MISMATCH",
            Self::PlaintextRejected => "P2P_PLAINTEXT_REJECTED",
        }
    }
}

/// One failed P2P operation. Serializes as `{ code, message, detail? }` so
/// the command layer can hand it to the GUI unchanged.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct P2pError {
    pub code: String,
    pub message: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

impl P2pError {
    pub fn new(code: P2pErrorCode, message: impl Into<String>) -> Self {
        Self { code: code.as_str().to_string(), message: message.into(), detail: None }
    }

    pub fn with_detail(mut self, detail: impl Into<String>) -> Self {
        self.detail = Some(detail.into());
        self
    }

    /// True when the peer answered but with a different protocol version.
    pub fn is_version_mismatch(&self) -> bool {
        self.code == P2pErrorCode::VersionMismatch.as_str()
    }
}

impl fmt::Display for P2pError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match &self.detail {
            Some(detail) => write!(f, "{} ({}): {}", self.code, self.message, detail),
            None => write!(f, "{}: {}", self.code, self.message),
        }
    }
}

impl std::error::Error for P2pError {}

pub type Result<T> = std::result::Result<T, P2pError>;

/// Peer link state surfaced by `p2p_list_peers`. Runtime-only: the table's
/// seven columns are fixed, so reachability lives next to the store (§1.5:
/// heartbeat failure marks a peer offline but never deletes the row).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PeerStatus {
    Online,
    Offline,
}

impl PeerStatus {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Online => "online",
            Self::Offline => "offline",
        }
    }
}

// ------------------------------------------------------------- runtime ---

use std::collections::HashMap;
use std::sync::Arc;

use tokio::sync::Mutex as AsyncMutex;

use crate::p2p::identity::{DeviceIdentity, PairingCode, PairingRegistry};
use crate::p2p::peer_store::{Peer, PeerStore, PeerUpsert};
use crate::p2p::ws_client::{join_peer, RetryPolicy};
use crate::p2p::ws_server::P2pServer;

/// A live lock telegraph line, kept so TASK-018 can dispatch work over it.
pub type LiveLink = crate::p2p::ws_server::PeerConnection<tokio::net::TcpStream>;

struct RunHandle {
    port: u16,
    accept: tokio::task::JoinHandle<()>,
}

/// The seven commands of this card, bound to real state. The Tauri layer
/// wraps these one-for-one (`p2p_start` → [`P2pRuntime::start`], …).
pub struct P2pRuntime {
    pub identity: DeviceIdentity,
    pairing: Arc<AsyncMutex<PairingRegistry>>,
    store: Arc<PeerStore>,
    links: AsyncMutex<HashMap<String, LiveLink>>,
    run: AsyncMutex<Option<RunHandle>>,
    discovery: AsyncMutex<Option<Discovery>>,
}

impl P2pRuntime {
    /// `pool` is Galley's own SQLite pool — the peer table lives beside the
    /// sessions so a single backup captures both.
    pub fn new(identity: DeviceIdentity, pool: sqlx::SqlitePool) -> Self {
        Self {
            identity,
            pairing: Arc::new(AsyncMutex::new(PairingRegistry::new())),
            store: Arc::new(PeerStore::new(pool)),
            links: AsyncMutex::new(HashMap::new()),
            run: AsyncMutex::new(None),
            discovery: AsyncMutex::new(None),
        }
    }

    /// Apply migration 045 (`p2p_start` and app boot both call this).
    pub async fn migrate(&self) -> Result<()> {
        self.store.migrate().await
    }

    /// `p2p_start` — bind the local service. Returns immediately with the
    /// port; accepts happen on a background task (§1.6: 禁止阻塞 GUI).
    pub async fn start(&self) -> Result<u16> {
        let mut run = self.run.lock().await;
        if let Some(handle) = run.as_ref() {
            return Ok(handle.port);
        }
        self.store.migrate().await?;
        let (listener, port) = P2pServer::start(DEFAULT_PORT_BASE, PORT_PROBE_ATTEMPTS)
            .await?
            .into_listener();
        let local = self.identity.clone();
        let pairing = Arc::clone(&self.pairing);
        let store = Arc::clone(&self.store);
        let accept = tokio::spawn(async move {
            loop {
                let Ok((stream, addr)) = listener.accept().await else { break };
                let local = local.clone();
                let pairing = Arc::clone(&pairing);
                let store = Arc::clone(&store);
                tokio::spawn(async move {
                    let now = now_secs();
                    let mut registry = pairing.lock().await;
                    let Ok(mut connection) =
                        ws_server::accept_peer(stream, &local, &mut registry, now).await
                    else {
                        return;
                    };
                    drop(registry);
                    let _ = store
                        .upsert(&PeerUpsert {
                            device_id: connection.peer.device_id.clone(),
                            display_name: connection.peer.display_name.clone(),
                            addr: if connection.peer.addr.is_empty() {
                                addr.to_string()
                            } else {
                                connection.peer.addr.clone()
                            },
                            last_seen_at: Some(now_iso()),
                            trusted: true,
                        })
                        .await;
                    store.mark_online(&connection.peer.device_id);
                    // Drain the link until the peer leaves; a heartbeat that
                    // misses three times also ends it.
                    while let Ok(Some(_message)) = connection.recv_text().await {}
                    store.mark_offline(&connection.peer.device_id);
                });
            }
        });
        *run = Some(RunHandle { port, accept });
        Ok(port)
    }

    /// `p2p_stop` — drop the listener and every link, but keep the peer rows
    /// readable (§1.5). Idempotent.
    pub async fn stop(&self) {
        if let Some(handle) = self.run.lock().await.take() {
            handle.accept.abort();
        }
        self.links.lock().await.clear();
        self.pairing.lock().await.clear();
        if let Some(discovery) = self.discovery.lock().await.take() {
            discovery.stop();
        }
    }

    /// `p2p_make_pairing_code` — 8 chars, 5 min, one shot.
    pub async fn make_pairing_code(&self) -> PairingCode {
        self.pairing.lock().await.issue_at(now_secs())
    }

    /// `p2p_join` — outbound connect + handshake + persist.
    pub async fn join(&self, code: &str, addr: &str) -> Result<Peer> {
        let policy = RetryPolicy::default();
        let connection = join_peer(&self.identity, code, addr, &policy).await?;
        let peer_device_id = connection.peer.device_id.clone();
        let display_name = connection.peer.display_name.clone();
        let peer_addr = if connection.peer.addr.is_empty() {
            addr.to_string()
        } else {
            connection.peer.addr.clone()
        };
        let stored = self
            .store
            .upsert(&PeerUpsert {
                device_id: peer_device_id.clone(),
                display_name,
                addr: peer_addr,
                last_seen_at: Some(now_iso()),
                trusted: true,
            })
            .await?;
        self.links.lock().await.insert(peer_device_id, connection);
        Ok(stored)
    }

    /// `p2p_list_peers` — rows merged with runtime reachability.
    pub async fn list_peers(&self) -> Result<Vec<Peer>> {
        self.store.list().await
    }

    /// `p2p_forget` — delete one row (and its link).
    pub async fn forget(&self, device_id: &str) -> Result<bool> {
        self.links.lock().await.remove(device_id);
        self.store.forget(device_id).await
    }

    /// `p2p_emit_heartbeat` — record one ping outcome; the third consecutive
    /// miss flips the peer offline (验收 #8).
    pub fn emit_heartbeat(&self, device_id: &str, ok: bool) -> PeerStatus {
        self.store.record_heartbeat(device_id, ok)
    }

    /// Optional: ping a live link for real (used by the runtime's own timer).
    pub async fn ping_peer(&self, device_id: &str) -> Result<PeerStatus> {
        let mut links = self.links.lock().await;
        let Some(connection) = links.get_mut(device_id) else {
            return Ok(PeerStatus::Offline);
        };
        let status = connection
            .heartbeat(std::time::Duration::from_secs(HEARTBEAT_INTERVAL_SECS / 3))
            .await?;
        Ok(status)
    }

    /// Send one business message over an established link (TASK-018 seam).
    pub async fn send_to_peer(&self, device_id: &str, message: &str) -> Result<()> {
        let mut links = self.links.lock().await;
        let Some(connection) = links.get_mut(device_id) else {
            return Err(P2pError::new(P2pErrorCode::PeerUnreachable, "peer not connected"));
        };
        connection.send_text(message).await
    }

    /// Start LAN discovery; the caller is the P2P panel being opened (§1.3 4).
    pub async fn start_discovery(&self, port: u16) -> Result<()> {
        let mut slot = self.discovery.lock().await;
        if slot.is_some() {
            return Ok(());
        }
        let frame = DiscoveryFrame {
            device_id: self.identity.device_id.clone(),
            display_name: self.identity.display_name.clone(),
            port,
            protocol_version: PROTOCOL_VERSION,
        };
        *slot = Some(Discovery::start(DISCOVERY_PORT, frame).await?);
        Ok(())
    }

    pub async fn stop_discovery(&self) {
        if let Some(discovery) = self.discovery.lock().await.take() {
            discovery.stop();
        }
    }

    pub async fn discovered(&self) -> Vec<DiscoveryFrame> {
        match self.discovery.lock().await.as_ref() {
            Some(discovery) => discovery.seen().await,
            None => Vec::new(),
        }
    }
}

fn now_secs() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
}

fn now_iso() -> String {
    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, true)
}

// ----------------------------------------------------------- discovery ---

/// UDP discovery beacon (§1.3 4). Only broadcast while the P2P panel is open.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveryFrame {
    pub device_id: String,
    pub display_name: String,
    pub port: u16,
    pub protocol_version: u32,
}

pub fn encode_discovery(frame: &DiscoveryFrame) -> Vec<u8> {
    serde_json::to_vec(frame).unwrap_or_default()
}

pub fn decode_discovery(bytes: &[u8]) -> Option<DiscoveryFrame> {
    serde_json::from_slice::<DiscoveryFrame>(bytes)
        .ok()
        .filter(|frame| !frame.device_id.is_empty())
}

/// Broadcast beacon + the peers heard from since the panel opened.
pub struct Discovery {
    task: tokio::task::JoinHandle<()>,
    seen: Arc<AsyncMutex<HashMap<String, DiscoveryFrame>>>,
}

impl Discovery {
    /// Bind `0.0.0.0:<discovery_port>`, enable broadcast, beacon every
    /// [`DISCOVERY_INTERVAL_SECS`], collect what other machines announce.
    pub async fn start(port: u16, frame: DiscoveryFrame) -> Result<Self> {
        let socket = tokio::net::UdpSocket::bind(("0.0.0.0", port))
            .await
            .map_err(|err| {
                P2pError::new(P2pErrorCode::PortBusy, "cannot bind discovery socket")
                    .with_detail(err.to_string())
            })?;
        socket.set_broadcast(true).map_err(|err| {
            P2pError::new(P2pErrorCode::PortBusy, "cannot enable broadcast")
                .with_detail(err.to_string())
        })?;
        let socket = Arc::new(socket);
        let seen: Arc<AsyncMutex<HashMap<String, DiscoveryFrame>>> =
            Arc::new(AsyncMutex::new(HashMap::new()));
        let seen_task = Arc::clone(&seen);
        let task = tokio::spawn(async move {
            let payload = encode_discovery(&frame);
            let mut ticker =
                tokio::time::interval(std::time::Duration::from_secs(DISCOVERY_INTERVAL_SECS));
            let mut buffer = vec![0u8; 2048];
            loop {
                tokio::select! {
                    _ = ticker.tick() => {
                        let _ = socket.send_to(&payload, ("255.255.255.255", port)).await;
                    }
                    received = socket.recv_from(&mut buffer) => {
                        let Ok((len, _from)) = received else { break };
                        if let Some(peer) = decode_discovery(&buffer[..len]) {
                            if peer.device_id != frame.device_id {
                                seen_task.lock().await.insert(peer.device_id.clone(), peer);
                            }
                        }
                    }
                }
            }
        });
        Ok(Self { task, seen })
    }

    pub async fn seen(&self) -> Vec<DiscoveryFrame> {
        let mut peers: Vec<_> = self.seen.lock().await.values().cloned().collect();
        peers.sort_by(|a, b| a.device_id.cmp(&b.device_id));
        peers
    }

    /// Stop beaconing *and* the receive loop (panel closed ⇒ no radio use).
    pub fn stop(self) {
        self.task.abort();
    }
}
