use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::path::Path;
use std::process::Command;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HivePeer {
    pub name: String,
    pub role: String,
    pub status: String,
    pub pid: Option<u32>,
    pub last_seen: Option<f64>,
    pub alive: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HivePost {
    pub id: i64,
    pub author: String,
    pub content: String,
    pub created_at: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HiveInstance {
    pub id: String,
    pub port: u16,
    pub key: String,
    pub cwd: Option<String>,
    pub label: String,
    pub bbs_pid: Option<u32>,
    pub worker_pids: Vec<u32>,
    pub master_pids: Vec<u32>,
    pub worker_count: usize,
    pub running: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HiveBoardSnapshot {
    pub instance: HiveInstance,
    pub posts: Vec<HivePost>,
    pub total: usize,
    pub authors: Vec<String>,
    pub peers: Vec<HivePeer>,
    pub bbs_reachable: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HiveStopResult {
    pub ok: bool,
    pub stopped_pids: Vec<u32>,
    pub notified_bbs: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HivePostResult {
    pub ok: bool,
    pub post: Option<HivePost>,
    pub message: String,
}

#[derive(Debug, Clone)]
struct ProcEntry {
    pid: u32,
    cmdline: String,
}

#[derive(Debug, Clone)]
struct LiveWorkerProc {
    pid: u32,
    name: String,
    port: u16,
    key: String,
}

#[derive(Debug, Deserialize)]
struct BbsPostWire {
    id: i64,
    author: String,
    content: String,
    created_at: f64,
}

#[derive(Debug, Deserialize)]
struct BbsCountWire {
    total: usize,
}

#[derive(Debug, Deserialize)]
struct BbsPeerWire {
    name: String,
    pid: Option<u32>,
    role: Option<String>,
    status: Option<String>,
    last_seen: Option<f64>,
}

#[derive(Debug, Deserialize)]
struct BbsStopPeerWire {
    pid: Option<u32>,
}

#[derive(Debug, Deserialize)]
struct BbsRegisterWire {
    token: String,
}

#[derive(Debug, Deserialize)]
struct BbsCreatePostWire {
    id: i64,
    author: String,
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for b in input.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

fn infer_role(name: &str) -> &'static str {
    let lower = name.to_ascii_lowercase();
    if lower.contains("master") || lower == "coordinator" {
        "master"
    } else if lower == "user" || lower == "me" || lower == "human" {
        "user"
    } else {
        "worker"
    }
}

/// Extract the value of a CLI flag such as `--cwd`, `--port`, `--key`, `--name`.
/// Reads until the next ` --` flag token so paths with spaces (e.g. `Application Support`) stay intact.
fn extract_flag_value(cmdline: &str, flag: &str) -> Option<String> {
    let eq_pat = format!("{flag}=");
    if let Some(pos) = cmdline.find(&eq_pat) {
        let rest = &cmdline[pos + eq_pat.len()..];
        let end = rest.find(" --").unwrap_or(rest.len());
        let val = rest[..end].trim().trim_matches('"').trim_matches('\'');
        if !val.is_empty() {
            return Some(val.to_string());
        }
    }
    let sp_pat = format!(" {flag} ");
    if let Some(pos) = cmdline.find(&sp_pat) {
        let rest = &cmdline[pos + sp_pat.len()..];
        let end = rest.find(" --").unwrap_or(rest.len());
        let val = rest[..end].trim().trim_matches('"').trim_matches('\'');
        if !val.is_empty() {
            return Some(val.to_string());
        }
    }
    None
}

fn extract_port_from_url(url: &str) -> Option<u16> {
    let after_scheme = url.split("://").nth(1).unwrap_or(url);
    let host_port = after_scheme.split('/').next().unwrap_or(after_scheme);
    let port_str = host_port.rsplit(':').next()?;
    port_str.parse::<u16>().ok()
}

fn label_from_cwd(cwd: Option<&str>, port: u16) -> String {
    if let Some(dir) = cwd {
        if let Some(name) = Path::new(dir).file_name().and_then(|s| s.to_str()) {
            if !name.is_empty() {
                return name.to_string();
            }
        }
    }
    format!("Hive :{port}")
}

fn scan_processes() -> Vec<ProcEntry> {
    #[cfg(unix)]
    {
        let output = match Command::new("ps").args(["-axo", "pid=,command="]).output() {
            Ok(out) if out.status.success() => out,
            _ => return Vec::new(),
        };
        let stdout = String::from_utf8_lossy(&output.stdout);
        stdout
            .lines()
            .filter_map(|line| {
                let trimmed = line.trim_start();
                let split_idx = trimmed.find(char::is_whitespace)?;
                let pid = trimmed[..split_idx].trim().parse::<u32>().ok()?;
                let cmdline = trimmed[split_idx..].trim().to_string();
                if cmdline.is_empty() {
                    None
                } else {
                    Some(ProcEntry { pid, cmdline })
                }
            })
            .collect()
    }
    #[cfg(not(unix))]
    {
        Vec::new()
    }
}

fn group_hive_instances(procs: &[ProcEntry]) -> (Vec<HiveInstance>, Vec<LiveWorkerProc>) {
    let mut instances: BTreeMap<(u16, String), HiveInstance> = BTreeMap::new();
    let mut workers: Vec<LiveWorkerProc> = Vec::new();

    for p in procs {
        if p.cmdline.contains("agent_bbs.py") {
            let port = extract_flag_value(&p.cmdline, "--port")
                .and_then(|v| v.parse::<u16>().ok())
                .unwrap_or(58800);
            let key = extract_flag_value(&p.cmdline, "--key")
                .unwrap_or_else(|| "agent-bbs-test".to_string());
            let cwd = extract_flag_value(&p.cmdline, "--cwd");
            let label = label_from_cwd(cwd.as_deref(), port);
            let entry = instances
                .entry((port, key.clone()))
                .or_insert_with(|| HiveInstance {
                    id: format!("{port}:{key}"),
                    port,
                    key: key.clone(),
                    cwd: cwd.clone(),
                    label: label.clone(),
                    bbs_pid: None,
                    worker_pids: Vec::new(),
                    master_pids: Vec::new(),
                    worker_count: 0,
                    running: true,
                });
            entry.bbs_pid = Some(p.pid);
            if entry.cwd.is_none() {
                entry.cwd = cwd;
                entry.label = label;
            }
            entry.running = true;
        } else if p.cmdline.contains("agent_team_worker.py") {
            let port = extract_flag_value(&p.cmdline, "--base_url")
                .and_then(|u| extract_port_from_url(&u))
                .unwrap_or(58800);
            let key = extract_flag_value(&p.cmdline, "--board_key")
                .or_else(|| extract_flag_value(&p.cmdline, "--key"))
                .unwrap_or_else(|| "agent-bbs-test".to_string());
            let name = extract_flag_value(&p.cmdline, "--name")
                .unwrap_or_else(|| format!("worker-{}", p.pid));
            workers.push(LiveWorkerProc {
                pid: p.pid,
                name,
                port,
                key: key.clone(),
            });
            let entry = instances
                .entry((port, key.clone()))
                .or_insert_with(|| HiveInstance {
                    id: format!("{port}:{key}"),
                    port,
                    key: key.clone(),
                    cwd: None,
                    label: label_from_cwd(None, port),
                    bbs_pid: None,
                    worker_pids: Vec::new(),
                    master_pids: Vec::new(),
                    worker_count: 0,
                    running: true,
                });
            entry.worker_pids.push(p.pid);
            entry.worker_count = entry.worker_pids.len();
            entry.running = true;
        }
    }

    // Attach goal_mode.py master processes when their cmdline references an instance's cwd or key.
    for p in procs {
        if !p.cmdline.contains("goal_mode.py") {
            continue;
        }
        for inst in instances.values_mut() {
            let matches_cwd = inst
                .cwd
                .as_deref()
                .map(|c| !c.is_empty() && p.cmdline.contains(c))
                .unwrap_or(false);
            let matches_key = !inst.key.is_empty() && p.cmdline.contains(&inst.key);
            if matches_cwd || matches_key {
                inst.master_pids.push(p.pid);
            }
        }
    }

    (instances.into_values().collect(), workers)
}

fn terminate_pid(pid: u32) -> bool {
    #[cfg(unix)]
    {
        Command::new("kill")
            .args(["-TERM", &pid.to_string()])
            .status()
            .map(|s| s.success())
            .unwrap_or(false)
    }
    #[cfg(not(unix))]
    {
        let _ = pid;
        false
    }
}

fn http_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(4))
        .build()
        .map_err(|e| format!("failed to create http client: {e}"))
}

#[tauri::command]
pub(crate) async fn list_hive_instances() -> Result<Vec<HiveInstance>, String> {
    let procs = scan_processes();
    let (instances, _) = group_hive_instances(&procs);
    Ok(instances)
}

#[tauri::command]
pub(crate) async fn get_hive_board(
    port: u16,
    key: String,
    author: Option<String>,
    limit: Option<usize>,
) -> Result<HiveBoardSnapshot, String> {
    let procs = scan_processes();
    let (instances, live_workers) = group_hive_instances(&procs);
    let live_pid_set: HashSet<u32> = procs.iter().map(|p| p.pid).collect();

    let instance = instances
        .into_iter()
        .find(|i| i.port == port && i.key == key)
        .unwrap_or_else(|| HiveInstance {
            id: format!("{port}:{key}"),
            port,
            key: key.clone(),
            cwd: None,
            label: label_from_cwd(None, port),
            bbs_pid: None,
            worker_pids: Vec::new(),
            master_pids: Vec::new(),
            worker_count: 0,
            running: false,
        });

    let client = http_client()?;
    let base = format!("http://127.0.0.1:{port}");
    let lim = limit.unwrap_or(200).clamp(1, 500);
    let author_q = author
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|a| format!("author={}", percent_encode(a)));

    let posts_url = match &author_q {
        Some(aq) => format!("{base}/posts?{aq}&limit={lim}&offset=0"),
        None => format!("{base}/posts?limit={lim}&offset=0"),
    };
    let count_url = match &author_q {
        Some(aq) => format!("{base}/count?{aq}"),
        None => format!("{base}/count"),
    };
    let authors_url = format!("{base}/authors");
    let peers_url = format!("{base}/peers");

    let mut bbs_reachable = false;
    let mut posts: Vec<HivePost> = Vec::new();
    let mut total: usize = 0;
    let mut authors: Vec<String> = Vec::new();
    let mut bbs_peers: Vec<BbsPeerWire> = Vec::new();

    if let Ok(resp) = client.get(&posts_url).header("X-API-Key", &key).send().await {
        if resp.status().is_success() {
            bbs_reachable = true;
            if let Ok(raw) = resp.json::<Vec<BbsPostWire>>().await {
                posts = raw
                    .into_iter()
                    .map(|p| HivePost {
                        id: p.id,
                        author: p.author,
                        content: p.content,
                        created_at: p.created_at,
                    })
                    .collect();
                // Return chronological order (oldest first) so master start -> indented workers -> master end reads naturally.
                posts.sort_by_key(|p| p.id);
            }
        }
    }

    if bbs_reachable {
        if let Ok(resp) = client.get(&count_url).header("X-API-Key", &key).send().await {
            if resp.status().is_success() {
                if let Ok(c) = resp.json::<BbsCountWire>().await {
                    total = c.total;
                }
            }
        }
        if let Ok(resp) = client.get(&authors_url).header("X-API-Key", &key).send().await {
            if resp.status().is_success() {
                if let Ok(a) = resp.json::<Vec<String>>().await {
                    authors = a;
                }
            }
        }
        if let Ok(resp) = client.get(&peers_url).header("X-API-Key", &key).send().await {
            if resp.status().is_success() {
                if let Ok(p) = resp.json::<Vec<BbsPeerWire>>().await {
                    bbs_peers = p;
                }
            }
        }
    }

    let mut peer_map: HashMap<String, HivePeer> = HashMap::new();
    for bp in bbs_peers {
        let role = bp
            .role
            .unwrap_or_else(|| infer_role(&bp.name).to_string());
        let alive = bp.pid.map(|pid| live_pid_set.contains(&pid)).unwrap_or(false);
        let status = match bp.status.as_deref() {
            Some("stopped") => "stopped".to_string(),
            Some("online") if bp.pid.is_none() || alive => "online".to_string(),
            _ if alive => "online".to_string(),
            _ => "offline".to_string(),
        };
        peer_map.insert(
            bp.name.clone(),
            HivePeer {
                name: bp.name,
                role,
                status,
                pid: bp.pid,
                last_seen: bp.last_seen,
                alive,
            },
        );
    }

    for lw in live_workers.into_iter().filter(|w| w.port == port && w.key == key) {
        peer_map
            .entry(lw.name.clone())
            .and_modify(|existing| {
                existing.pid = Some(lw.pid);
                existing.alive = true;
                if existing.status != "stopped" {
                    existing.status = "online".to_string();
                }
            })
            .or_insert_with(|| HivePeer {
                name: lw.name.clone(),
                role: infer_role(&lw.name).to_string(),
                status: "online".to_string(),
                pid: Some(lw.pid),
                last_seen: None,
                alive: true,
            });
    }

    for a in &authors {
        peer_map.entry(a.clone()).or_insert_with(|| HivePeer {
            name: a.clone(),
            role: infer_role(a).to_string(),
            status: if bbs_reachable && instance.running {
                "online".to_string()
            } else {
                "offline".to_string()
            },
            pid: None,
            last_seen: None,
            alive: false,
        });
    }

    let mut peers: Vec<HivePeer> = peer_map.into_values().collect();
    peers.sort_by(|a, b| {
        let rank = |r: &str| if r == "master" { 0 } else { 1 };
        rank(&a.role).cmp(&rank(&b.role)).then_with(|| a.name.cmp(&b.name))
    });

    if total == 0 && !posts.is_empty() {
        total = posts.len();
    }

    Ok(HiveBoardSnapshot {
        instance,
        posts,
        total,
        authors,
        peers,
        bbs_reachable,
    })
}

#[tauri::command]
pub(crate) async fn stop_hive_worker(
    port: u16,
    key: String,
    worker_name: String,
    pid: Option<u32>,
) -> Result<HiveStopResult, String> {
    let client = http_client()?;
    let stop_url = format!(
        "http://127.0.0.1:{port}/peers/{}/stop",
        percent_encode(&worker_name)
    );

    let mut notified_bbs = false;
    let mut target_pids: HashSet<u32> = HashSet::new();
    if let Some(p) = pid {
        target_pids.insert(p);
    }

    if let Ok(resp) = client.post(&stop_url).header("X-API-Key", &key).send().await {
        if resp.status().is_success() {
            notified_bbs = true;
            if let Ok(body) = resp.json::<BbsStopPeerWire>().await {
                if let Some(p) = body.pid {
                    target_pids.insert(p);
                }
            }
        }
    }

    let procs = scan_processes();
    let (_, live_workers) = group_hive_instances(&procs);
    for lw in live_workers {
        if lw.port == port && lw.key == key && lw.name == worker_name {
            target_pids.insert(lw.pid);
        }
    }

    let proc_by_pid: HashMap<u32, &str> = procs.iter().map(|p| (p.pid, p.cmdline.as_str())).collect();
    let mut stopped_pids = Vec::new();
    for candidate in target_pids {
        if let Some(cmd) = proc_by_pid.get(&candidate) {
            if cmd.contains("agent_team_worker.py") && terminate_pid(candidate) {
                stopped_pids.push(candidate);
            }
        }
    }
    stopped_pids.sort_unstable();

    let ok = notified_bbs || !stopped_pids.is_empty();
    let message = if ok {
        format!("Stopped worker {worker_name}")
    } else {
        format!("No running process or BBS peer found for {worker_name}")
    };

    Ok(HiveStopResult {
        ok,
        stopped_pids,
        notified_bbs,
        message,
    })
}

#[tauri::command]
pub(crate) async fn stop_hive_instance(
    port: u16,
    key: String,
) -> Result<HiveStopResult, String> {
    let client = http_client()?;
    let shutdown_url = format!("http://127.0.0.1:{port}/shutdown");
    let notified_bbs = client
        .post(&shutdown_url)
        .header("X-API-Key", &key)
        .send()
        .await
        .map(|r| r.status().is_success())
        .unwrap_or(false);

    let procs = scan_processes();
    let (instances, _) = group_hive_instances(&procs);
    let proc_by_pid: HashMap<u32, &str> = procs.iter().map(|p| (p.pid, p.cmdline.as_str())).collect();

    let mut stopped_pids = Vec::new();
    if let Some(inst) = instances.into_iter().find(|i| i.port == port && i.key == key) {
        for pid in inst.worker_pids {
            if proc_by_pid
                .get(&pid)
                .map(|c| c.contains("agent_team_worker.py"))
                .unwrap_or(false)
                && terminate_pid(pid)
            {
                stopped_pids.push(pid);
            }
        }
        for pid in inst.master_pids {
            if proc_by_pid
                .get(&pid)
                .map(|c| c.contains("goal_mode.py"))
                .unwrap_or(false)
                && terminate_pid(pid)
            {
                stopped_pids.push(pid);
            }
        }
        if let Some(bbs_pid) = inst.bbs_pid {
            if proc_by_pid
                .get(&bbs_pid)
                .map(|c| c.contains("agent_bbs.py"))
                .unwrap_or(false)
                && terminate_pid(bbs_pid)
            {
                stopped_pids.push(bbs_pid);
            }
        }
    }
    stopped_pids.sort_unstable();
    stopped_pids.dedup();

    let ok = notified_bbs || !stopped_pids.is_empty();
    let message = if ok {
        format!("Stopped Hive instance on port {port}")
    } else {
        format!("No running Hive instance found on port {port}")
    };

    Ok(HiveStopResult {
        ok,
        stopped_pids,
        notified_bbs,
        message,
    })
}

#[tauri::command]
pub(crate) async fn post_hive_message(
    port: u16,
    key: String,
    content: String,
    author: Option<String>,
) -> Result<HivePostResult, String> {
    let trimmed = content.trim();
    if trimmed.is_empty() {
        return Ok(HivePostResult {
            ok: false,
            post: None,
            message: "Message content cannot be empty".to_string(),
        });
    }
    let author_name = author
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("user")
        .to_string();

    let client = http_client()?;
    let base = format!("http://127.0.0.1:{port}");

    let reg_resp = client
        .post(format!("{base}/register"))
        .header("X-API-Key", &key)
        .json(&serde_json::json!({
            "name": author_name,
            "role": "user"
        }))
        .send()
        .await
        .map_err(|e| format!("Failed to reach Hive BBS: {e}"))?;

    if !reg_resp.status().is_success() {
        return Ok(HivePostResult {
            ok: false,
            post: None,
            message: format!("Register failed with HTTP {}", reg_resp.status()),
        });
    }

    let reg: BbsRegisterWire = reg_resp
        .json()
        .await
        .map_err(|e| format!("Invalid register response: {e}"))?;

    let post_resp = client
        .post(format!("{base}/post"))
        .header("X-API-Key", &key)
        .json(&serde_json::json!({
            "token": reg.token,
            "content": trimmed
        }))
        .send()
        .await
        .map_err(|e| format!("Failed to post Hive message: {e}"))?;

    if !post_resp.status().is_success() {
        return Ok(HivePostResult {
            ok: false,
            post: None,
            message: format!("Post failed with HTTP {}", post_resp.status()),
        });
    }

    let created: BbsCreatePostWire = post_resp
        .json()
        .await
        .map_err(|e| format!("Invalid post response: {e}"))?;

    let created_at = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs_f64())
        .unwrap_or(0.0);

    Ok(HivePostResult {
        ok: true,
        post: Some(HivePost {
            id: created.id,
            author: created.author,
            content: trimmed.to_string(),
            created_at,
        }),
        message: "Message sent".to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_flags_with_spaces_in_cwd() {
        let cmd = "/usr/bin/python3 agent_bbs.py --cwd /Users/mac/Library/Application Support/app.galley/bbs-demo --port 58999 --key demokey";
        assert_eq!(
            extract_flag_value(cmd, "--cwd").as_deref(),
            Some("/Users/mac/Library/Application Support/app.galley/bbs-demo")
        );
        assert_eq!(extract_flag_value(cmd, "--port").as_deref(), Some("58999"));
        assert_eq!(extract_flag_value(cmd, "--key").as_deref(), Some("demokey"));
    }

    #[test]
    fn groups_bbs_and_workers_by_port_and_key() {
        let procs = vec![
            ProcEntry {
                pid: 1001,
                cmdline: "python3 agent_bbs.py --cwd /tmp/hive_demo --port 58999 --key k1".into(),
            },
            ProcEntry {
                pid: 1002,
                cmdline: "python3 agentmain.py --reflect agent_team_worker.py --base_url http://127.0.0.1:58999 --board_key k1 --name hive-worker-1".into(),
            },
            ProcEntry {
                pid: 1003,
                cmdline: "python3 agentmain.py --reflect agent_team_worker.py --base_url http://127.0.0.1:58999 --board_key k1 --name hive-worker-2".into(),
            },
        ];
        let (instances, workers) = group_hive_instances(&procs);
        assert_eq!(instances.len(), 1);
        assert_eq!(instances[0].bbs_pid, Some(1001));
        assert_eq!(instances[0].worker_count, 2);
        assert_eq!(instances[0].label, "hive_demo");
        assert_eq!(workers.len(), 2);
        assert_eq!(workers[0].name, "hive-worker-1");
    }
}
