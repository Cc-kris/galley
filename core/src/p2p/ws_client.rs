//! Outbound side: connect, upgrade, handshake, reconnect (card 细项 4).
//!
//! Retry is **transport-only**. `P2P_CODE_INVALID` / `P2P_VERSION_MISMATCH`
//! mean the peer answered — retrying would just burn the same answer, so they
//! surface immediately. Only a dead socket (`P2P_PEER_UNREACHABLE`) is retried,
//! with exponential backoff capped at 30 s (§1.3 3).

use std::time::Duration;

use base64::Engine as _;
use ring::rand::{SecureRandom, SystemRandom};
use tokio::io::{AsyncRead, AsyncWrite, AsyncWriteExt};
use tokio::net::TcpStream;

use super::identity::DeviceIdentity;
use super::ws_server::{
    derive_key, read_headers_after_status, PeerConnection, PeerHandshake, H_DEVICE_ID,
    H_DISPLAY_NAME, H_ERROR, H_PAIRING, H_PROTOCOL,
};
use super::{
    P2pError, P2pErrorCode, Result, DEFAULT_PORT_BASE, PROTOCOL_VERSION,
};

/// Backoff configuration. Default: 5 attempts, 250 ms doubling, 30 s cap.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct RetryPolicy {
    pub attempts: u32,
    pub base_ms: u64,
    pub cap_ms: u64,
}

impl Default for RetryPolicy {
    fn default() -> Self {
        Self { attempts: 5, base_ms: 250, cap_ms: MAX_BACKOFF_MS }
    }
}

/// Hard ceiling: "指数退避上限 30s".
pub const MAX_BACKOFF_MS: u64 = 30_000;

impl RetryPolicy {
    /// Delay before retry number `failed` (1-based): `base * 2^(failed-1)`,
    /// clamped to [`Self::cap_ms`] and never zero.
    pub fn delay_ms(&self, failed: u32) -> u64 {
        if failed == 0 {
            return 0;
        }
        let exponent = (failed - 1).min(20);
        let scaled = self.base_ms.saturating_mul(1u64 << exponent);
        scaled.min(self.cap_ms).min(MAX_BACKOFF_MS)
    }
}

/// Run `op` until it succeeds or the policy is exhausted. `on_retry` receives
/// `(failed_attempt, delay_ms)` so callers can log/persist the backoff; the
/// error carries the last failure plus how many attempts were made.
pub async fn with_retry<F, Fut, T, E>(
    policy: &RetryPolicy,
    mut op: F,
    mut on_retry: impl FnMut(u32, u64),
) -> std::result::Result<T, (E, u32)>
where
    F: FnMut(u32) -> Fut,
    Fut: std::future::Future<Output = std::result::Result<T, E>>,
{
    let attempts = policy.attempts.max(1);
    let mut last_error = None;
    for attempt in 1..=attempts {
        match op(attempt).await {
            Ok(value) => return Ok(value),
            Err(err) => {
                if attempt == attempts {
                    return Err((err, attempt));
                }
                last_error = Some(err);
                let delay = policy.delay_ms(attempt);
                on_retry(attempt, delay);
                tokio::time::sleep(Duration::from_millis(delay)).await;
            }
        }
    }
    // Unreachable: the loop either returns Ok or Err((.., attempts)).
    Err((
        last_error.expect("retry loop ran at least once"),
        attempts,
    ))
}

/// Upgrade an already-connected stream as the WS client and return the
/// encrypted link. The pairing code travels in the upgrade headers (see
/// `ws_server` module docs for why that is the only pre-encryption step).
pub async fn connect_peer<S>(
    mut stream: S,
    local: &DeviceIdentity,
    code: &str,
    host: &str,
    port: u16,
) -> Result<PeerConnection<S>>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    let mut key_bytes = [0u8; 16];
    SystemRandom::new()
        .fill(&mut key_bytes)
        .map_err(|_| P2pError::new(P2pErrorCode::PeerUnreachable, "no randomness for ws key"))?;
    let ws_key = base64::engine::general_purpose::STANDARD.encode(key_bytes);
    let request = format!(
        "GET / HTTP/1.1\r\nHost: {host}:{port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\
         Sec-WebSocket-Key: {ws_key}\r\nSec-WebSocket-Version: 13\r\n\
         {H_PAIRING}: {code}\r\n{H_DEVICE_ID}: {}\r\n{H_DISPLAY_NAME}: {}\r\n\
         {H_PROTOCOL}: {PROTOCOL_VERSION}\r\n\r\n",
        local.device_id, local.display_name
    );
    stream.write_all(request.as_bytes()).await.map_err(io_err)?;
    stream.flush().await.map_err(io_err)?;

    let (status, headers) = read_headers_after_status(&mut stream).await?;
    if status != 101 {
        let code_header = headers.get(H_ERROR).cloned().unwrap_or_default();
        let mapped = match code_header.as_str() {
            "P2P_CODE_INVALID" => P2pErrorCode::CodeInvalid,
            "P2P_VERSION_MISMATCH" => P2pErrorCode::VersionMismatch,
            _ => P2pErrorCode::PeerUnreachable,
        };
        return Err(P2pError::new(mapped, "peer refused the pairing request")
            .with_detail(format!("status={status}")));
    }
    let peer_protocol = headers
        .get(H_PROTOCOL)
        .and_then(|raw| raw.parse::<u32>().ok())
        .unwrap_or(0);
    if peer_protocol != PROTOCOL_VERSION {
        return Err(P2pError::new(
            P2pErrorCode::VersionMismatch,
            "peer protocol version incompatible",
        )
        .with_detail(format!("peer={peer_protocol} local={PROTOCOL_VERSION}")));
    }
    let peer = PeerHandshake {
        device_id: headers.get(H_DEVICE_ID).cloned().unwrap_or_default(),
        display_name: headers.get(H_DISPLAY_NAME).cloned().unwrap_or_default(),
        protocol_version: peer_protocol,
        addr: format!("{host}:{port}"),
    };
    Ok(PeerConnection::from_parts(stream, derive_key(code)?, peer))
}

/// Join a peer at `addr` (`host` or `host:port`) with backoff.
pub async fn join_peer(
    local: &DeviceIdentity,
    code: &str,
    addr: &str,
    policy: &RetryPolicy,
) -> Result<PeerConnection<TcpStream>> {
    let (host, port) = split_addr(addr);
    let code = code.to_string();
    let local = local.clone();
    let result = with_retry(
        policy,
        |_attempt| {
            let local = local.clone();
            let code = code.clone();
            let host = host.clone();
            async move {
                let stream = TcpStream::connect((host.as_str(), port))
                    .await
                    .map_err(io_err)?;
                connect_peer(stream, &local, &code, &host, port).await
            }
        },
        |_attempt, _delay| {},
    )
    .await;

    match result {
        Ok(connection) => Ok(connection),
        Err((err, attempts)) => {
            // A peer answer (bad code / wrong version) is final — do not
            // dress it up as unreachable.
            if err.code != P2pErrorCode::PeerUnreachable.as_str() {
                return Err(err);
            }
            Err(err.with_detail(format!("{attempts} attempts")))
        }
    }
}

/// `host:port` or bare `host` (defaults to [`DEFAULT_PORT_BASE`]).
pub fn split_addr(addr: &str) -> (String, u16) {
    match addr.rsplit_once(':') {
        Some((host, port)) => match port.parse::<u16>() {
            Ok(port) if !host.is_empty() => (host.to_string(), port),
            _ => (addr.to_string(), DEFAULT_PORT_BASE),
        },
        None => (addr.to_string(), DEFAULT_PORT_BASE),
    }
}

fn io_err(err: std::io::Error) -> P2pError {
    P2pError::new(P2pErrorCode::PeerUnreachable, "cannot reach peer")
        .with_detail(err.to_string())
}
