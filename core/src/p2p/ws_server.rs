//! Inbound WS service: port probing, upgrade, pairing, encrypted frames,
//! heartbeat accounting (card 细项 3 + §1.3 2/7).
//!
//! **Where the pairing code travels.** A pairing code cannot encrypt the
//! message that carries it, so the WebSocket *upgrade request* is the pairing
//! exchange: `X-Sirius-Pairing` / `X-Sirius-Device-Id` / `X-Sirius-Display-Name`
//! / `X-Sirius-Protocol` headers, answered by `101` plus the same headers for
//! the peer. Everything after that — every business frame — is
//! `nonce(12) || AES-256-GCM ciphertext`, keyed by HKDF-SHA256 over the code.
//! A frame that is not sealed (plaintext JSON) is rejected with
//! [`P2pErrorCode::PlaintextRejected`], which is what 验收 #6 pins down.

use std::collections::HashMap;
use std::net::SocketAddr;

use base64::Engine as _;
use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM};
use ring::digest;
use ring::hkdf;
use ring::rand::{SecureRandom, SystemRandom};
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::net::TcpListener;

use super::identity::{DeviceIdentity, PairingRegistry};
use super::{
    PeerStatus, P2pError, P2pErrorCode, Result, PORT_PROBE_ATTEMPTS, PROTOCOL_VERSION,
};

/// RFC 6455 magic string for `Sec-WebSocket-Accept`.
const WS_GUID: &str = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
/// Header names of the pairing exchange.
pub const H_PAIRING: &str = "x-galley-pairing";
pub const H_DEVICE_ID: &str = "x-galley-device-id";
pub const H_DISPLAY_NAME: &str = "x-galley-display-name";
pub const H_PROTOCOL: &str = "x-galley-protocol";
pub const H_ERROR: &str = "x-galley-error";

/// Cap for a single frame body. Business messages are small JSON; a peer
/// announcing gigabytes is a bug or an attack, not a message.
const MAX_FRAME_BYTES: usize = 1 << 20;
/// Nonce length (AES-GCM standard) and tag length.
const NONCE_LEN: usize = 12;
const TAG_LEN: usize = 16;

/// Bind the first free port at or after `base`, at most `attempts` tries.
///
/// Returns the bound listener and the port actually used — 验收 #5 asserts
/// `47800` taken ⇒ `47801`. Running out of ports is
/// [`P2pErrorCode::PortBusy`] with the attempt count in `detail`, never a
/// panic (§1.5).
pub async fn bind_with_probe(base: u16, attempts: u16) -> Result<(TcpListener, u16)> {
    let mut last_error = String::new();
    let tries = attempts.max(1);
    for offset in 0..tries {
        let Some(port) = base.checked_add(offset) else { break };
        match TcpListener::bind(("0.0.0.0", port)).await {
            Ok(listener) => return Ok((listener, port)),
            Err(err) => last_error = format!("{port}: {err}"),
        }
    }
    Err(P2pError::new(
        P2pErrorCode::PortBusy,
        "no free port in the probe range; trying another port",
    )
    .with_detail(format!("tried {tries} ports from {base}; last error {last_error}")))
}

/// What the peer told us during the upgrade.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PeerHandshake {
    pub device_id: String,
    pub display_name: String,
    pub protocol_version: u32,
    pub addr: String,
}

/// An established, encrypted link.
pub struct PeerConnection<S> {
    stream: S,
    key: [u8; 32],
    pub peer: PeerHandshake,
    /// Misses in a row; drives the offline transition (card §1.3 7).
    pub heartbeat_failures: u32,
}

impl<S> PeerConnection<S> {
    /// Assemble a link whose upgrade already succeeded. Used by the client
    /// half (`ws_client::connect_peer`) which parses the `101` itself.
    pub fn from_parts(stream: S, key: [u8; 32], peer: PeerHandshake) -> Self {
        Self { stream, key, peer, heartbeat_failures: 0 }
    }
}

/// Read an HTTP response head and split it into `(status, headers)`.
/// Shared with `ws_client`, which must distinguish `101` from the two
/// refusal statuses.
pub async fn read_headers_after_status<S>(
    stream: &mut S,
) -> Result<(u16, HashMap<String, String>)>
where
    S: AsyncRead + Unpin,
{
    let head = read_http_head(stream).await?;
    let status = head
        .split("\r\n")
        .next()
        .and_then(|line| line.split_whitespace().nth(1))
        .and_then(|raw| raw.parse::<u16>().ok())
        .unwrap_or(0);
    Ok((status, parse_headers(&head)))
}

impl<S: AsyncRead + AsyncWrite + Unpin> PeerConnection<S> {
    /// Seal and send one business message (JSON text on the wire).
    pub async fn send_text(&mut self, message: &str) -> Result<()> {
        let sealed = seal(&self.key, message.as_bytes())?;
        write_frame(&mut self.stream, &WsFrame::Binary(sealed), false).await
    }

    /// Receive the next business message. Control frames are answered
    /// inline; an unsealed frame is a protocol violation.
    pub async fn recv_text(&mut self) -> Result<Option<String>> {
        loop {
            let Some(frame) = read_frame(&mut self.stream).await? else { return Ok(None) };
            match frame {
                WsFrame::Binary(payload) => {
                    let opened = open(&self.key, &payload)?;
                    let text = String::from_utf8(opened).map_err(|err| {
                        P2pError::new(P2pErrorCode::PlaintextRejected, "peer sent non-UTF-8 payload")
                            .with_detail(err.to_string())
                    })?;
                    return Ok(Some(text));
                }
                WsFrame::Text(text) => {
                    // Anything arriving as a WS text frame is by definition not
                    // sealed — drop the link (card §1.5 明文传输限制).
                    return Err(P2pError::new(
                        P2pErrorCode::PlaintextRejected,
                        "unencrypted frame rejected",
                    )
                    .with_detail(truncate(&text, 64)));
                }
                WsFrame::Ping(body) => {
                    write_frame(&mut self.stream, &WsFrame::Pong(body), false).await?;
                }
                WsFrame::Pong(_) => {
                    self.heartbeat_failures = 0;
                }
                WsFrame::Close => return Ok(None),
            }
        }
    }

    /// Send a WS ping and report whether a pong came back before `timeout`.
    pub async fn heartbeat(&mut self, timeout: std::time::Duration) -> Result<PeerStatus> {
        write_frame(&mut self.stream, &WsFrame::Ping(Vec::new()), false).await?;
        let ok = matches!(
            tokio::time::timeout(timeout, self.await_pong()).await,
            Ok(Ok(true))
        );
        self.note_heartbeat(ok)
    }

    async fn await_pong(&mut self) -> Result<bool> {
        loop {
            let Some(frame) = read_frame(&mut self.stream).await? else { return Ok(false) };
            match frame {
                WsFrame::Pong(_) => return Ok(true),
                WsFrame::Ping(body) => {
                    write_frame(&mut self.stream, &WsFrame::Pong(body), false).await?;
                }
                WsFrame::Close => return Ok(false),
                // Business traffic still counts as a live link.
                WsFrame::Binary(_) | WsFrame::Text(_) => return Ok(true),
            }
        }
    }

    /// Fold one heartbeat outcome into the link state. Three misses in a row
    /// ⇒ `offline` (§1.3 7); a success resets the counter.
    pub fn note_heartbeat(&mut self, ok: bool) -> Result<PeerStatus> {
        if ok {
            self.heartbeat_failures = 0;
            return Ok(PeerStatus::Online);
        }
        self.heartbeat_failures = self.heartbeat_failures.saturating_add(1);
        if self.heartbeat_failures >= super::HEARTBEAT_MAX_FAILURES {
            Ok(PeerStatus::Offline)
        } else {
            Ok(PeerStatus::Online)
        }
    }
}

/// Accept one inbound peer: WS upgrade, pairing-code check, encrypted link.
pub async fn accept_peer<S>(
    mut stream: S,
    local: &DeviceIdentity,
    pairing: &mut PairingRegistry,
    now: i64,
) -> Result<PeerConnection<S>>
where
    S: AsyncRead + AsyncWrite + Unpin,
{
    let head = read_http_head(&mut stream).await?;
    let headers = parse_headers(&head);
    let key_header = headers.get("sec-websocket-key").cloned().ok_or_else(|| {
        P2pError::new(P2pErrorCode::PeerUnreachable, "not a websocket upgrade")
    })?;
    let protocol = headers
        .get(H_PROTOCOL)
        .and_then(|raw| raw.parse::<u32>().ok())
        .unwrap_or(0);
    if protocol != PROTOCOL_VERSION {
        write_http_error(&mut stream, 426, P2pErrorCode::VersionMismatch).await?;
        return Err(P2pError::new(
            P2pErrorCode::VersionMismatch,
            "peer protocol version incompatible",
        )
        .with_detail(format!("peer={protocol} local={PROTOCOL_VERSION}")));
    }
    let code = headers.get(H_PAIRING).cloned().unwrap_or_default();
    if let Err(err) = pairing.verify_at(&code, now) {
        write_http_error(&mut stream, 403, P2pErrorCode::CodeInvalid).await?;
        return Err(err);
    }
    let peer = PeerHandshake {
        device_id: headers.get(H_DEVICE_ID).cloned().unwrap_or_default(),
        display_name: headers.get(H_DISPLAY_NAME).cloned().unwrap_or_default(),
        protocol_version: protocol,
        addr: headers.get("x-galley-addr").cloned().unwrap_or_default(),
    };
    let accept = ws_accept_key(&key_header)?;
    let response = format!(
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\
         Sec-WebSocket-Accept: {accept}\r\n{H_DEVICE_ID}: {}\r\n{H_DISPLAY_NAME}: {}\r\n\
         {H_PROTOCOL}: {PROTOCOL_VERSION}\r\n\r\n",
        local.device_id, local.display_name
    );
    stream.write_all(response.as_bytes()).await.map_err(io_err)?;
    stream.flush().await.map_err(io_err)?;
    Ok(PeerConnection {
        stream,
        key: derive_key(&code)?,
        peer,
        heartbeat_failures: 0,
    })
}

/// Bind, then hand out the listener plus the port in use.
pub struct P2pServer {
    listener: TcpListener,
    pub port: u16,
}

impl P2pServer {
    /// Start the local service inside the probe range (47800 + 9).
    pub async fn start(base: u16, attempts: u16) -> Result<Self> {
        let (listener, port) = bind_with_probe(base, attempts).await?;
        Ok(Self { listener, port })
    }

    /// Local address the listener is bound to (for logs and tests).
    pub fn local_addr(&self) -> std::io::Result<SocketAddr> {
        self.listener.local_addr()
    }

    /// Accept exactly one peer and return the live connection.
    pub async fn accept_one(
        &self,
        local: &DeviceIdentity,
        pairing: &mut PairingRegistry,
        now: i64,
    ) -> Result<PeerConnection<tokio::net::TcpStream>> {
        let (stream, addr) = self.listener.accept().await.map_err(io_err)?;
        let mut connection = accept_peer(stream, local, pairing, now).await?;
        // The client does not announce its own listening address (peers are
        // reached at the address *we* connected to in the guest case, and a
        // host has none), so record the socket peer we just accepted. Without
        // this the host row would persist an empty `addr` and TASK-018 could
        // not dial the peer back.
        if connection.peer.addr.is_empty() {
            connection.peer.addr = addr.to_string();
        }
        Ok(connection)
    }

    /// Consume the listener so the caller can drive `accept` in a task.
    pub fn into_listener(self) -> (TcpListener, u16) {
        (self.listener, self.port)
    }
}

/// Try `attempts` ports starting at `base`; returns how many were busy.
pub fn port_probe_detail(base: u16, attempts: u16) -> String {
    format!("base={base} attempts={attempts} max={PORT_PROBE_ATTEMPTS}")
}

// ---------------------------------------------------------------- crypto ---

struct HkdfLen;
impl hkdf::KeyType for HkdfLen {
    fn len(&self) -> usize {
        32
    }
}

/// Derive the frame key from a pairing code (HKDF-SHA256, card 细项 6).
pub fn derive_key(code: &str) -> Result<[u8; 32]> {
    let salt = hkdf::Salt::new(hkdf::HKDF_SHA256, b"galley-p2p-v1");
    let prk = salt.extract(code.as_bytes());
    let mut okm = [0u8; 32];
    prk.expand(&[b"p2p-aead"], HkdfLen)
        .and_then(|stream| stream.fill(&mut okm))
        .map_err(|_| P2pError::new(P2pErrorCode::PeerUnreachable, "cannot derive p2p key"))?;
    Ok(okm)
}

/// `nonce(12) || ciphertext||tag`.
pub fn seal(key: &[u8; 32], plaintext: &[u8]) -> Result<Vec<u8>> {
    let mut nonce_bytes = [0u8; NONCE_LEN];
    SystemRandom::new()
        .fill(&mut nonce_bytes)
        .map_err(|_| P2pError::new(P2pErrorCode::PeerUnreachable, "no randomness for nonce"))?;
    let aead = less_safe_key(key)?;
    let mut body = plaintext.to_vec();
    aead.seal_in_place_append_tag(
        Nonce::assume_unique_for_key(nonce_bytes),
        Aad::empty(),
        &mut body,
    )
    .map_err(|_| P2pError::new(P2pErrorCode::PeerUnreachable, "cannot seal frame"))?;
    let mut out = Vec::with_capacity(NONCE_LEN + body.len());
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&body);
    Ok(out)
}

/// Inverse of [`seal`]. Anything that looks like plaintext JSON — or is too
/// short to carry a nonce + tag — is [`P2pErrorCode::PlaintextRejected`].
pub fn open(key: &[u8; 32], payload: &[u8]) -> Result<Vec<u8>> {
    if looks_like_plaintext(payload) {
        return Err(P2pError::new(
            P2pErrorCode::PlaintextRejected,
            "unencrypted frame rejected",
        )
        .with_detail(truncate(&String::from_utf8_lossy(payload), 64)));
    }
    if payload.len() < NONCE_LEN + TAG_LEN {
        return Err(P2pError::new(
            P2pErrorCode::PlaintextRejected,
            "frame too short to be sealed",
        )
        .with_detail(format!("len={}", payload.len())));
    }
    let (nonce_bytes, body) = payload.split_at(NONCE_LEN);
    let mut nonce = [0u8; NONCE_LEN];
    nonce.copy_from_slice(nonce_bytes);
    let aead = less_safe_key(key)?;
    let mut buffer = body.to_vec();
    let plain = aead
        .open_in_place(Nonce::assume_unique_for_key(nonce), Aad::empty(), &mut buffer)
        .map_err(|_| {
            P2pError::new(P2pErrorCode::PeerUnreachable, "frame failed to decrypt")
        })?;
    Ok(plain.to_vec())
}

fn less_safe_key(key: &[u8; 32]) -> Result<LessSafeKey> {
    UnboundKey::new(&AES_256_GCM, key)
        .map(LessSafeKey::new)
        .map_err(|_| P2pError::new(P2pErrorCode::PeerUnreachable, "invalid aead key"))
}

fn looks_like_plaintext(payload: &[u8]) -> bool {
    let Some(&first) = payload.first() else { return false };
    if !matches!(first, b'{' | b'[' | b'"') {
        return false;
    }
    std::str::from_utf8(payload)
        .map(|text| serde_json::from_str::<serde_json::Value>(text).is_ok())
        .unwrap_or(false)
}

fn truncate(text: &str, max: usize) -> String {
    text.chars().take(max).collect()
}

// ------------------------------------------------------------- ws frames ---

/// Minimal RFC 6455 frame model — text/binary/close plus ping/pong.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WsFrame {
    Text(String),
    Binary(Vec<u8>),
    Ping(Vec<u8>),
    Pong(Vec<u8>),
    Close,
}

fn opcode_of(frame: &WsFrame) -> u8 {
    match frame {
        WsFrame::Text(_) => 0x1,
        WsFrame::Binary(_) => 0x2,
        WsFrame::Close => 0x8,
        WsFrame::Ping(_) => 0x9,
        WsFrame::Pong(_) => 0xa,
    }
}

fn body_of(frame: &WsFrame) -> Vec<u8> {
    match frame {
        WsFrame::Text(text) => text.as_bytes().to_vec(),
        WsFrame::Binary(body) | WsFrame::Ping(body) | WsFrame::Pong(body) => body.clone(),
        WsFrame::Close => Vec::new(),
    }
}

/// Write one frame. `mask` is true on the client side (RFC 6455 §5.3).
pub async fn write_frame<S>(stream: &mut S, frame: &WsFrame, mask: bool) -> Result<()>
where
    S: AsyncWrite + Unpin,
{
    let body = body_of(frame);
    let mut header = Vec::with_capacity(14 + body.len());
    header.push(0x80 | opcode_of(frame));
    let mask_bit = if mask { 0x80 } else { 0x00 };
    match body.len() {
        len if len < 126 => header.push(mask_bit | len as u8),
        len if len <= u16::MAX as usize => {
            header.push(mask_bit | 126);
            header.extend_from_slice(&(len as u16).to_be_bytes());
        }
        len => {
            header.push(mask_bit | 127);
            header.extend_from_slice(&(len as u64).to_be_bytes());
        }
    }
    let mut payload = body;
    if mask {
        let mut key = [0u8; 4];
        SystemRandom::new()
            .fill(&mut key)
            .map_err(|_| P2pError::new(P2pErrorCode::PeerUnreachable, "no mask key"))?;
        header.extend_from_slice(&key);
        for (idx, byte) in payload.iter_mut().enumerate() {
            *byte ^= key[idx % 4];
        }
    }
    stream.write_all(&header).await.map_err(io_err)?;
    stream.write_all(&payload).await.map_err(io_err)?;
    stream.flush().await.map_err(io_err)?;
    Ok(())
}

/// Read one frame; `None` on a clean EOF.
pub async fn read_frame<S>(stream: &mut S) -> Result<Option<WsFrame>>
where
    S: AsyncRead + Unpin,
{
    let mut first = [0u8; 2];
    match stream.read_exact(&mut first).await {
        Ok(_) => {}
        Err(err) if err.kind() == std::io::ErrorKind::UnexpectedEof => return Ok(None),
        Err(err) => return Err(io_err(err)),
    }
    let opcode = first[0] & 0x0f;
    let masked = first[1] & 0x80 != 0;
    let mut len = (first[1] & 0x7f) as usize;
    if len == 126 {
        let mut ext = [0u8; 2];
        stream.read_exact(&mut ext).await.map_err(io_err)?;
        len = u16::from_be_bytes(ext) as usize;
    } else if len == 127 {
        let mut ext = [0u8; 8];
        stream.read_exact(&mut ext).await.map_err(io_err)?;
        len = u64::from_be_bytes(ext) as usize;
    }
    if len > MAX_FRAME_BYTES {
        return Err(P2pError::new(
            P2pErrorCode::PlaintextRejected,
            "frame exceeds size cap",
        )
        .with_detail(format!("len={len}")));
    }
    let mut key = [0u8; 4];
    if masked {
        stream.read_exact(&mut key).await.map_err(io_err)?;
    }
    let mut body = vec![0u8; len];
    if len > 0 {
        stream.read_exact(&mut body).await.map_err(io_err)?;
    }
    if masked {
        for (idx, byte) in body.iter_mut().enumerate() {
            *byte ^= key[idx % 4];
        }
    }
    Ok(Some(match opcode {
        0x1 => WsFrame::Text(String::from_utf8_lossy(&body).to_string()),
        0x2 => WsFrame::Binary(body),
        0x8 => WsFrame::Close,
        0x9 => WsFrame::Ping(body),
        0xa => WsFrame::Pong(body),
        other => {
            return Err(P2pError::new(
                P2pErrorCode::PeerUnreachable,
                "unsupported websocket opcode",
            )
            .with_detail(format!("opcode={other}")))
        }
    }))
}

/// `Sec-WebSocket-Accept` per RFC 6455 §4.2.2.
pub fn ws_accept_key(client_key: &str) -> Result<String> {
    let mut input = Vec::with_capacity(client_key.len() + WS_GUID.len());
    input.extend_from_slice(client_key.trim().as_bytes());
    input.extend_from_slice(WS_GUID.as_bytes());
    let digest = digest::digest(&digest::SHA1_FOR_LEGACY_USE_ONLY, &input);
    Ok(base64::engine::general_purpose::STANDARD.encode(digest.as_ref()))
}

async fn read_http_head<S>(stream: &mut S) -> Result<String>
where
    S: AsyncRead + Unpin,
{
    let mut collected = Vec::new();
    let mut chunk = [0u8; 1];
    while collected.len() < 8192 {
        match stream.read(&mut chunk).await {
            Ok(0) => break,
            Ok(_) => {
                collected.push(chunk[0]);
                if collected.ends_with(b"\r\n\r\n") {
                    break;
                }
            }
            Err(err) => return Err(io_err(err)),
        }
    }
    Ok(String::from_utf8_lossy(&collected).to_string())
}

fn parse_headers(head: &str) -> HashMap<String, String> {
    let mut headers = HashMap::new();
    for line in head.split("\r\n").skip(1) {
        if let Some((name, value)) = line.split_once(':') {
            headers.insert(name.trim().to_ascii_lowercase(), value.trim().to_string());
        }
    }
    headers
}

async fn write_http_error<S>(stream: &mut S, status: u16, code: P2pErrorCode) -> Result<()>
where
    S: AsyncWrite + Unpin,
{
    let reason = match status {
        403 => "Forbidden",
        426 => "Upgrade Required",
        _ => "Error",
    };
    let response = format!(
        "HTTP/1.1 {status} {reason}\r\n{H_ERROR}: {}\r\nContent-Length: 0\r\n\r\n",
        code.as_str()
    );
    stream.write_all(response.as_bytes()).await.map_err(io_err)?;
    stream.flush().await.map_err(io_err)?;
    Ok(())
}

fn io_err(err: std::io::Error) -> P2pError {
    P2pError::new(P2pErrorCode::PeerUnreachable, "p2p transport error")
        .with_detail(err.to_string())
}
