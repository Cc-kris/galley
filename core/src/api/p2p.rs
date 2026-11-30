//! TASK-017 command surface: the seven `p2p_*` commands, their argument
//! shapes and the wire-visible peer/status types.
//!
//! This module is the whitelist the Tauri layer and the CLI both read: a
//! command that is not listed in [`COMMANDS`] must not be exposed. The
//! implementation lives in [`crate::p2p`] (`P2pRuntime`), so registring a new
//! command means adding it here **and** to [`crate::p2p::COMMANDS`].

use serde::{Deserialize, Serialize};

pub use crate::p2p::identity::{DeviceIdentity, PairingCode};
pub use crate::p2p::peer_store::{Peer, PeerUpsert};
pub use crate::p2p::{P2pError, P2pErrorCode, PeerStatus};
pub use crate::p2p::{DiscoveryFrame, P2pRuntime};

/// The seven commands of TASK-017 (card 任务细项 5).
pub const COMMANDS: [&str; 7] = crate::p2p::COMMANDS;

/// `p2p_start` → port actually bound (47800 unless taken).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct P2pStartResult {
    pub port: u16,
    pub device_id: String,
    pub display_name: String,
}

/// `p2p_make_pairing_code` → the 8-char code plus its lifetime.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingCodeView {
    pub code: String,
    pub expires_at: i64,
    pub ttl_seconds: i64,
}

impl From<PairingCode> for PairingCodeView {
    fn from(code: PairingCode) -> Self {
        Self {
            code: code.code,
            expires_at: code.expires_at,
            ttl_seconds: crate::p2p::PAIRING_CODE_TTL_SECS,
        }
    }
}

/// `p2p_join` arguments — code plus the peer's `host:port`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct P2pJoinArgs {
    pub code: String,
    pub addr: String,
}

/// `p2p_forget` argument.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct P2pForgetArgs {
    pub device_id: String,
}

/// `p2p_emit_heartbeat` argument — one ping outcome for a peer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct P2pHeartbeatArgs {
    pub device_id: String,
    pub ok: bool,
}

/// `p2p_list_peers` result — rows merged with runtime reachability.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct P2pPeerList {
    pub peers: Vec<Peer>,
    pub port: Option<u16>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn command_list_matches_the_card() {
        assert_eq!(COMMANDS.len(), 7);
        assert_eq!(COMMANDS, crate::p2p::COMMANDS);
    }

    #[test]
    fn pairing_view_carries_the_ttl() {
        let view: PairingCodeView = PairingCode {
            code: "GALLEYAB".to_string(),
            issued_at: 10,
            expires_at: 310,
        }
        .into();
        assert_eq!(view.code, "GALLEYAB");
        assert_eq!(view.ttl_seconds, 300);
    }
}
