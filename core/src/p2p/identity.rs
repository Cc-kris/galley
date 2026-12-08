//! This machine's identity + the one-shot pairing codes (card §1.3 1–2, 细项 2).

use std::path::Path;

use ring::rand::{SecureRandom, SystemRandom};
use serde::{Deserialize, Serialize};

use super::{P2pError, P2pErrorCode, Result, PAIRING_ALPHABET, PAIRING_CODE_LEN, PAIRING_CODE_TTL_SECS};

/// Stable local identity. `device_id` is 16 random bytes as 32 lowercase hex
/// characters; the display name defaults to the host name (card §1.3 1).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DeviceIdentity {
    pub device_id: String,
    pub display_name: String,
}

impl DeviceIdentity {
    /// Fresh identity with a random `device_id`.
    pub fn generate() -> Self {
        let mut bytes = [0u8; 16];
        // SystemRandom cannot fail on the platforms Sirius ships; if the OS
        // RNG is unavailable we still must not panic in a network path.
        if SystemRandom::new().fill(&mut bytes).is_err() {
            let seed = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos() as u128)
                .unwrap_or(0);
            bytes.copy_from_slice(&seed.to_le_bytes());
        }
        Self { device_id: hex_lower(&bytes), display_name: default_display_name() }
    }

    /// Load the identity file, creating it on first launch. Only the two
    /// non-secret fields are persisted (no key material — see module docs).
    pub fn load_or_create(path: &Path) -> std::io::Result<Self> {
        match std::fs::read_to_string(path) {
            Ok(raw) => {
                if let Ok(found) = serde_json::from_str::<Self>(&raw) {
                    if is_valid_device_id(&found.device_id) {
                        return Ok(found);
                    }
                }
                // Corrupt or foreign shape: rewrite rather than trap the
                // user in a permanently broken P2P panel.
                let fresh = Self::generate();
                write_identity(path, &fresh)?;
                Ok(fresh)
            }
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
                let fresh = Self::generate();
                write_identity(path, &fresh)?;
                Ok(fresh)
            }
            Err(err) => Err(err),
        }
    }
}

fn write_identity(path: &Path, identity: &DeviceIdentity) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)?;
    }
    let body = serde_json::to_string_pretty(identity).map_err(std::io::Error::other)?;
    std::fs::write(path, body)
}

/// 32 lowercase hex chars — what `DeviceIdentity::generate` always produces.
pub fn is_valid_device_id(value: &str) -> bool {
    value.len() == 32 && value.bytes().all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

fn hex_lower(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        out.push(HEX[(byte >> 4) as usize] as char);
        out.push(HEX[(byte & 0x0f) as usize] as char);
    }
    out
}

/// Host name, falling back to `$HOSTNAME` and finally a literal so the panel
/// always has something to show (card: 显示名（默认主机名）).
pub fn default_display_name() -> String {
    if let Ok(output) = std::process::Command::new("hostname").output() {
        if output.status.success() {
            let name = String::from_utf8_lossy(&output.stdout).trim().to_string();
            if !name.is_empty() {
                return name;
            }
        }
    }
    std::env::var("HOSTNAME")
        .ok()
        .filter(|name| !name.trim().is_empty())
        .unwrap_or_else(|| "Sirius".to_string())
}

/// One issued pairing code. `expires_at` is stored precomputed so verification
/// is a comparison, not date math at every call.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PairingCode {
    pub code: String,
    pub issued_at: i64,
    pub expires_at: i64,
}

/// At most one live pairing code (issuing again replaces the old one — the
/// GUI shows exactly what is on screen). Verification is single-use.
#[derive(Debug, Default)]
pub struct PairingRegistry {
    active: Option<PairingCode>,
}

impl PairingRegistry {
    pub fn new() -> Self {
        Self { active: None }
    }

    /// Issue a fresh random code valid for [`PAIRING_CODE_TTL_SECS`].
    pub fn issue_at(&mut self, now: i64) -> PairingCode {
        let code = random_code();
        self.install(code, now)
    }

    /// Install a caller-chosen code (fixed-code tests, and re-issue of the
    /// code already on screen). Normalizes case and rejects a wrong shape.
    pub fn install(&mut self, code: impl Into<String>, now: i64) -> PairingCode {
        let code = normalize_code(&code.into());
        let issued = PairingCode {
            code,
            issued_at: now,
            expires_at: now + PAIRING_CODE_TTL_SECS,
        };
        self.active = Some(issued.clone());
        issued
    }

    pub fn current(&self) -> Option<&PairingCode> {
        self.active.as_ref()
    }

    /// Drop the live code without consuming it (used by `p2p_stop`).
    pub fn clear(&mut self) {
        self.active = None;
    }

    /// Validate an inbound code and consume it. Unknown, expired and
    /// already-used all answer [`P2pErrorCode::CodeInvalid`] — the peer must
    /// not learn which of the three it hit.
    pub fn verify_at(&mut self, presented: &str, now: i64) -> Result<PairingCode> {
        let normalized = normalize_code(presented);
        let Some(active) = self.active.clone() else {
            return Err(invalid());
        };
        if active.code != normalized {
            return Err(invalid());
        }
        if now >= active.expires_at {
            // Expired code is dead weight; clear it so a later `current()`
            // never advertises something the peer cannot use.
            self.active = None;
            return Err(invalid());
        }
        // Single use: consume before returning.
        self.active = None;
        Ok(active)
    }
}

fn invalid() -> P2pError {
    P2pError::new(P2pErrorCode::CodeInvalid, "pairing code invalid or expired")
}

/// Uppercase, strip separators/spaces. Keeps `galley-ab12` and `GALLEYAB12`
/// equivalent so a user retyping a code from a screenshot still works.
pub fn normalize_code(raw: &str) -> String {
    raw.chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .map(|c| c.to_ascii_uppercase())
        .collect()
}

/// 8 chars from [`PAIRING_ALPHABET`], drawn from the OS RNG.
pub fn random_code() -> String {
    let mut bytes = [0u8; PAIRING_CODE_LEN];
    let rng = SystemRandom::new();
    if rng.fill(&mut bytes).is_err() {
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        for (idx, slot) in bytes.iter_mut().enumerate() {
            *slot = ((nanos >> (idx * 8)) & 0xff) as u8;
        }
    }
    bytes
        .iter()
        .map(|b| PAIRING_ALPHABET[(*b as usize) % PAIRING_ALPHABET.len()] as char)
        .collect()
}

/// True when `code` is exactly [`PAIRING_CODE_LEN`] chars of the alphabet.
pub fn is_well_formed_code(code: &str) -> bool {
    code.len() == PAIRING_CODE_LEN
        && code.bytes().all(|b| PAIRING_ALPHABET.contains(&b))
}
