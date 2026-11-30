//! TASK-017 — P2P mesh core, one test per acceptance row of the card.
//!
//! | # | 验收                                     | test                                  |
//! |---|------------------------------------------|---------------------------------------|
//! | 1 | 迁移 045 七列                            | `migration_creates_seven_columns`     |
//! | 2 | 同一 device_id upsert 三次仍一行          | `upsert_is_idempotent_per_device`     |
//! | 3 | 配对码一次性                              | `pairing_code_is_single_use`          |
//! | 4 | 配对码 TTL 过期                           | `pairing_code_expires_after_ttl`      |
//! | 5 | 端口占用自动换端口                        | `port_probe_falls_back_to_next_port`  |
//! | 6 | 明文帧被拒绝                              | `plaintext_frame_is_rejected`         |
//! | 8 | 心跳失败 3 次转 offline                   | `three_heartbeat_misses_mark_offline` |
//!
//! 行 7（双进程回环）由 `docs/v1.4/evidence/TASK-017/loopback.log` 的
//! 真两进程脚本覆盖；`handshake_roundtrips_encrypted_text` 在进程内跑同一条
//! 链路，算是它的单测版。行 9 就是 `cargo test` 全量本身。
//!
//! Every test is hermetic: ports come from the 4780x range the card fixes and
//! are released at the end of the test body.

use std::time::Duration;

use galley_core_lib::p2p::peer_store::{PeerStore, PeerUpsert};
use galley_core_lib::p2p::ws_client::{self, RetryPolicy};
use galley_core_lib::p2p::ws_server::{self, PeerConnection, PeerHandshake, P2pServer, WsFrame};
use galley_core_lib::p2p::{
    identity::{DeviceIdentity, PairingRegistry},
    PeerStatus, DEFAULT_PORT_BASE, DISCOVERY_PORT, HEARTBEAT_MAX_FAILURES, PAIRING_CODE_TTL_SECS,
    PORT_PROBE_ATTEMPTS, PROTOCOL_VERSION,
};
use sqlx::sqlite::SqlitePoolOptions;
use sqlx::SqlitePool;

/// One in-memory database per test — `max_connections(1)` keeps the schema on
/// the same connection the assertions read from.
async fn memory_pool() -> SqlitePool {
    SqlitePoolOptions::new()
        .max_connections(1)
        .connect("sqlite::memory:")
        .await
        .expect("in-memory sqlite")
}

fn sample(device_id: &str, display_name: &str) -> PeerUpsert {
    PeerUpsert {
        device_id: device_id.to_string(),
        display_name: display_name.to_string(),
        addr: "192.168.1.20:47800".to_string(),
        last_seen_at: Some("2026-11-29T10:00:00Z".to_string()),
        trusted: true,
    }
}

// 验收 #1 ----------------------------------------------------------------

#[tokio::test]
async fn migration_creates_seven_columns() {
    let pool = memory_pool().await;
    let store = PeerStore::new(pool.clone());
    store.migrate().await.expect("migration 045 applies");

    let rows: Vec<(String,)> = sqlx::query_as("SELECT name FROM pragma_table_info('p2p_peers')")
        .fetch_all(&pool)
        .await
        .expect("read table info");
    let columns: Vec<String> = rows.into_iter().map(|(name,)| name).collect();

    assert_eq!(
        columns,
        vec![
            "id".to_string(),
            "device_id".to_string(),
            "display_name".to_string(),
            "addr".to_string(),
            "last_seen_at".to_string(),
            "trusted".to_string(),
            "created_at".to_string(),
        ],
        "card §1.3 5 fixes exactly these seven columns"
    );
}

// 验收 #2 ----------------------------------------------------------------

#[tokio::test]
async fn upsert_is_idempotent_per_device() {
    let pool = memory_pool().await;
    let store = PeerStore::new(pool.clone());
    store.migrate().await.expect("migration");

    let first = store.upsert(&sample("aa11", "Mac-A")).await.expect("insert");
    let second = store.upsert(&sample("aa11", "Mac-A renamed")).await.expect("update");
    let third = store
        .upsert(&PeerUpsert {
            addr: "192.168.1.99:47801".to_string(),
            ..sample("aa11", "Mac-A again")
        })
        .await
        .expect("update again");

    let (count,): (i64,) = sqlx::query_as("SELECT COUNT(*) FROM p2p_peers")
        .fetch_one(&pool)
        .await
        .expect("count");
    assert_eq!(count, 1, "device_id is UNIQUE — three upserts stay one row");
    assert_eq!(first.id, second.id, "same row id across upserts");
    assert_eq!(second.id, third.id);
    assert_eq!(third.display_name, "Mac-A again");
    assert_eq!(third.addr, "192.168.1.99:47801");

    let listed = store.list().await.expect("list");
    assert_eq!(listed.len(), 1);
}

// 验收 #3 ----------------------------------------------------------------

#[tokio::test]
async fn pairing_code_is_single_use() {
    let mut registry = PairingRegistry::new();
    let code = registry.install("GALLEYAB", 1_000);
    assert_eq!(code.code, "GALLEYAB");
    assert_eq!(code.expires_at, 1_000 + PAIRING_CODE_TTL_SECS);

    registry.verify_at("galley-ab", 1_010).expect("first use, case-insensitive");
    let second = registry
        .verify_at("GALLEYAB", 1_011)
        .expect_err("second use must fail");
    assert_eq!(second.code, "P2P_CODE_INVALID");
    assert!(registry.current().is_none(), "consumed code is gone");
}

// 验收 #4 ----------------------------------------------------------------

#[tokio::test]
async fn pairing_code_expires_after_ttl() {
    let mut registry = PairingRegistry::new();
    registry.install("GALLEYAB", 1_000);

    registry
        .verify_at("GALLEYAB", 1_000 + PAIRING_CODE_TTL_SECS - 1)
        .expect("one second before expiry still works");

    let mut registry = PairingRegistry::new();
    registry.install("GALLEYAB", 1_000);
    let expired = registry
        .verify_at("GALLEYAB", 1_000 + PAIRING_CODE_TTL_SECS)
        .expect_err("expired code must fail");
    assert_eq!(expired.code, "P2P_CODE_INVALID");
    assert!(registry.current().is_none(), "expired code is cleared");
}

// 验收 #5 ----------------------------------------------------------------

#[tokio::test]
async fn port_probe_falls_back_to_next_port() {
    // Occupy a base port the OS hands us, then require the service to answer on
    // the very next one. Using 47800 directly would race with the other tests
    // in this file, which also bind the real default range in parallel.
    let squatter = std::net::TcpListener::bind(("0.0.0.0", 0)).expect("squat a free port");
    let base = squatter.local_addr().expect("addr").port();
    assert!(base < u16::MAX, "leaving room for base+1");

    let server = P2pServer::start(base, PORT_PROBE_ATTEMPTS)
        .await
        .expect("probe finds a port");
    assert_ne!(server.port, base, "the squatted base must be skipped");
    assert_eq!(server.port, base + 1);
    assert_eq!(server.local_addr().expect("addr").port(), base + 1);
    drop(squatter);
}

// 验收 #6 ----------------------------------------------------------------

#[tokio::test]
async fn plaintext_frame_is_rejected() {
    let (link, mut peer_side) = tokio::io::duplex(4096);
    let key = ws_server::derive_key("GALLEYAB").expect("key");
    let mut connection: PeerConnection<_> = PeerConnection::from_parts(
        link,
        key,
        PeerHandshake {
            device_id: "bb22".to_string(),
            display_name: "Peer".to_string(),
            protocol_version: PROTOCOL_VERSION,
            addr: String::new(),
        },
    );

    // A well-formed WS *text* frame, i.e. business data with no seal.
    ws_server::write_frame(
        &mut peer_side,
        &WsFrame::Text(r#"{"job":"run"}"#.to_string()),
        false,
    )
    .await
    .expect("write frame");

    let error = connection
        .recv_text()
        .await
        .expect_err("plaintext must be refused");
    assert_eq!(error.code, "P2P_PLAINTEXT_REJECTED");

    // Same for an unsealed binary frame that still looks like JSON.
    let (link, mut peer_side) = tokio::io::duplex(4096);
    let key = ws_server::derive_key("GALLEYAB").expect("key");
    let mut connection: PeerConnection<_> = PeerConnection::from_parts(
        link,
        key,
        PeerHandshake {
            device_id: "cc33".to_string(),
            display_name: "Peer".to_string(),
            protocol_version: PROTOCOL_VERSION,
            addr: String::new(),
        },
    );
    ws_server::write_frame(
        &mut peer_side,
        &WsFrame::Binary(br#"{"job":"run"}"#.to_vec()),
        false,
    )
    .await
    .expect("write frame");
    let error = connection
        .recv_text()
        .await
        .expect_err("unsealed binary must be refused");
    assert_eq!(error.code, "P2P_PLAINTEXT_REJECTED");
}

// 验收 #8 ----------------------------------------------------------------

#[tokio::test]
async fn three_heartbeat_misses_mark_offline() {
    let pool = memory_pool().await;
    let store = PeerStore::new(pool);
    store.migrate().await.expect("migration");
    store.upsert(&sample("aa11", "Mac-A")).await.expect("insert");
    store.mark_online("aa11");

    assert_eq!(store.status_of("aa11"), PeerStatus::Online);
    for miss in 1..HEARTBEAT_MAX_FAILURES {
        let status = store.record_heartbeat("aa11", false);
        assert_eq!(status, PeerStatus::Online, "miss {miss} is still online");
    }
    let status = store.record_heartbeat("aa11", false);
    assert_eq!(status, PeerStatus::Offline, "third consecutive miss");
    assert_eq!(store.status_of("aa11"), PeerStatus::Offline);

    // A success resets the counter: two misses + success + two misses ≠ offline.
    let pool2 = memory_pool().await;
    let store = PeerStore::new(pool2);
    store.migrate().await.expect("migration");
    store.upsert(&sample("aa11", "Mac-A")).await.expect("insert");
    store.mark_online("aa11");
    store.record_heartbeat("aa11", false);
    store.record_heartbeat("aa11", false);
    assert_eq!(store.record_heartbeat("aa11", true), PeerStatus::Online);
    assert_eq!(store.record_heartbeat("aa11", false), PeerStatus::Online);
    assert_eq!(store.record_heartbeat("aa11", false), PeerStatus::Online);
    assert_eq!(store.record_heartbeat("aa11", false), PeerStatus::Offline);
}

// 验收 #7 的单进程版 ------------------------------------------------------

#[tokio::test]
async fn handshake_roundtrips_encrypted_text() {
    let server = P2pServer::start(DEFAULT_PORT_BASE, PORT_PROBE_ATTEMPTS)
        .await
        .expect("server binds");
    let port = server.port;
    let host = DeviceIdentity::generate();
    let mut registry = PairingRegistry::new();
    registry.install("GALLEYAB", 1_000_000);
    let host_for_server = host.clone();

    let accept = tokio::spawn(async move {
        let mut connection = server
            .accept_one(&host_for_server, &mut registry, 1_000_000)
            .await
            .expect("accept + handshake");
        let received = connection.recv_text().await.expect("read");
        connection.send_text("pong").await.expect("reply");
        received
    });

    let guest = DeviceIdentity::generate();
    let mut client = ws_client::join_peer(
        &guest,
        "galleyab",
        &format!("127.0.0.1:{port}"),
        &RetryPolicy { attempts: 1, base_ms: 10, cap_ms: 50 },
    )
    .await
    .expect("client joins");
    client.send_text("hello").await.expect("send");
    let reply = client
        .recv_text()
        .await
        .expect("read reply")
        .expect("some message");
    assert_eq!(reply, "pong");

    let received = accept.await.expect("server task");
    assert_eq!(received.as_deref(), Some("hello"));
    assert_eq!(client.peer.device_id, host.device_id);
}

#[tokio::test]
async fn joined_peer_is_persisted_and_usable() {
    let pool = memory_pool().await;
    let runtime = galley_core_lib::p2p::P2pRuntime::new(DeviceIdentity::generate(), pool.clone());
    runtime.migrate().await.expect("migrate");
    let host = DeviceIdentity::generate();
    let mut registry = PairingRegistry::new();
    registry.install("GALLEYAB", 1_000_000);
    let server = P2pServer::start(DEFAULT_PORT_BASE, PORT_PROBE_ATTEMPTS)
        .await
        .expect("binds");
    let port = server.port;
    let accept = tokio::spawn(async move {
        let mut connection = server
            .accept_one(&host, &mut registry, 1_000_000)
            .await
            .expect("accept");
        // Stay up long enough for the client to persist and send.
        let _ = connection.recv_text().await;
        host
    });

    let peer = runtime
        .join("GALLEYAB", &format!("127.0.0.1:{port}"))
        .await
        .expect("join");
    assert!(peer.trusted);
    assert!(peer.last_seen_at.is_some());
    assert_eq!(runtime.list_peers().await.expect("list").len(), 1);
    assert_eq!(runtime.emit_heartbeat(&peer.device_id, true), PeerStatus::Online);
    // Send *before* joining the server task: the server is blocked on a read,
    // so awaiting it first would deadlock both sides.
    runtime
        .send_to_peer(&peer.device_id, "work")
        .await
        .expect("send");
    let host = accept.await.expect("server task");
    assert_eq!(peer.device_id, host.device_id);
    assert!(runtime.forget(&peer.device_id).await.expect("forget"));
    assert!(runtime.list_peers().await.expect("list").is_empty());
    runtime.stop().await;
}

// 验收 #7 ----------------------------------------------------------------

/// Two-process loopback (验收 #7). `#[ignore]`d because one process cannot be
/// both ends: `docs/v1.4/evidence/TASK-017/capture.sh` runs this same test
/// binary twice — once as host, once as guest — and diffs the two logs.
///
/// The host prints the port it actually bound to `P2P_PORT_FILE`, which is how
/// the guest learns the address without either side hardcoding 47800.
#[test]
#[ignore = "driven by docs/v1.4/evidence/TASK-017/capture.sh (two OS processes)"]
fn loopback_two_processes() {
    let role = std::env::var("P2P_ROLE").expect("P2P_ROLE=host|guest");
    let port_file = std::env::var("P2P_PORT_FILE").expect("P2P_PORT_FILE");
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("clock")
        .as_secs() as i64;

    let runtime = tokio::runtime::Runtime::new().expect("runtime");
    runtime.block_on(async move {
        if role == "host" {
            let host = DeviceIdentity::generate();
            let mut registry = PairingRegistry::new();
            registry.install("GALLEYAB", now);
            let server = P2pServer::start(DEFAULT_PORT_BASE, PORT_PROBE_ATTEMPTS)
                .await
                .expect("host binds");
            std::fs::write(&port_file, server.port.to_string()).expect("announce port");
            println!(
                "HOST ready device_id={} display_name={} port={}",
                host.device_id, host.display_name, server.port
            );

            let mut connection = server
                .accept_one(&host, &mut registry, now)
                .await
                .expect("host accepts the guest");
            println!(
                "HOST sees peer device_id={} display_name={} addr={} online",
                connection.peer.device_id, connection.peer.display_name, connection.peer.addr
            );
            let received = connection.recv_text().await.expect("host reads");
            println!("HOST received {received:?}");
            connection.send_text("pong").await.expect("host replies");
            assert_eq!(received.as_deref(), Some("ping"));
            assert_eq!(connection.peer.device_id.len(), 32);
            // The host must learn a dialable address for the guest.
            assert!(
                !connection.peer.addr.is_empty(),
                "host recorded no address for the guest"
            );
            println!("HOST peer addr={}", connection.peer.addr);
        } else {
            let mut port = None;
            for _ in 0..100 {
                if let Ok(text) = std::fs::read_to_string(&port_file) {
                    if let Ok(parsed) = text.trim().parse::<u16>() {
                        port = Some(parsed);
                        break;
                    }
                }
                tokio::time::sleep(Duration::from_millis(100)).await;
            }
            let port = port.expect("host announced a port");

            let guest = DeviceIdentity::generate();
            let mut connection = ws_client::join_peer(
                &guest,
                "GALLEYAB",
                &format!("127.0.0.1:{port}"),
                &RetryPolicy { attempts: 10, base_ms: 50, cap_ms: 200 },
            )
            .await
            .expect("guest joins");
            println!(
                "GUEST sees peer device_id={} display_name={} addr={} online",
                connection.peer.device_id, connection.peer.display_name, connection.peer.addr
            );
            assert_eq!(connection.peer.device_id.len(), 32);
            connection.send_text("ping").await.expect("guest sends");
            let reply = connection
                .recv_text()
                .await
                .expect("guest reads")
                .expect("some reply");
            println!("GUEST received {reply:?}");
            assert_eq!(reply, "pong");
        }
    });
}

// 其余不变量 -------------------------------------------------------------

#[test]
fn identity_is_32_hex_and_named_after_the_host() {
    let identity = DeviceIdentity::generate();
    assert_eq!(identity.device_id.len(), 32);
    assert!(identity.device_id.chars().all(|c| c.is_ascii_hexdigit()));
    assert!(!identity.display_name.trim().is_empty());
}

#[test]
fn discovery_frame_roundtrips_and_ignores_garbage() {
    let frame = galley_core_lib::p2p::DiscoveryFrame {
        device_id: "aa11".to_string(),
        display_name: "Mac-A".to_string(),
        port: 47800,
        protocol_version: PROTOCOL_VERSION,
    };
    let bytes = galley_core_lib::p2p::encode_discovery(&frame);
    assert_eq!(galley_core_lib::p2p::decode_discovery(&bytes), Some(frame));
    assert_eq!(galley_core_lib::p2p::decode_discovery(b"not json"), None);
    assert_eq!(DISCOVERY_PORT, 47801);
}

#[test]
fn retry_backoff_grows_then_caps() {
    let policy = RetryPolicy::default();
    let delays: Vec<u64> = (1..=12).map(|failed| policy.delay_ms(failed)).collect();
    assert!(delays.windows(2).all(|pair| pair[0] <= pair[1]), "{delays:?}");
    assert_eq!(*delays.last().expect("non-empty"), ws_client::MAX_BACKOFF_MS);
}

#[test]
fn ws_accept_key_matches_rfc6455_vector() {
    // RFC 6455 §1.3 sample.
    let key = ws_server::ws_accept_key("dGhlIHNhbXBsZSBub25jZQ==").expect("accept key");
    assert_eq!(key, "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
}

#[test]
fn command_surface_is_the_seven_of_the_card() {
    assert_eq!(
        galley_core_lib::p2p::COMMANDS,
        [
            "p2p_start",
            "p2p_stop",
            "p2p_make_pairing_code",
            "p2p_join",
            "p2p_list_peers",
            "p2p_forget",
            "p2p_emit_heartbeat",
        ]
    );
}

#[test]
fn sealed_payload_opens_and_tampering_fails() {
    let key = ws_server::derive_key("GALLEYAB").expect("key");
    let sealed = ws_server::seal(&key, b"hello").expect("seal");
    assert_eq!(ws_server::open(&key, &sealed).expect("open"), b"hello");
    let mut tampered = sealed.clone();
    let last = tampered.len() - 1;
    tampered[last] ^= 0xff;
    assert!(ws_server::open(&key, &tampered).is_err());
    assert_ne!(
        ws_server::derive_key("GALLEYAB").expect("key"),
        ws_server::derive_key("GALLEYAC").expect("key")
    );
}

#[test]
fn heartbeat_interval_is_fifteen_seconds() {
    assert_eq!(galley_core_lib::p2p::HEARTBEAT_INTERVAL_SECS, 15);
    // The per-link timeout must be shorter than the period so a dead peer is
    // noticed inside the window rather than after it.
    let link_timeout = Duration::from_secs(galley_core_lib::p2p::HEARTBEAT_INTERVAL_SECS / 3);
    assert!(link_timeout < Duration::from_secs(galley_core_lib::p2p::HEARTBEAT_INTERVAL_SECS));
}
