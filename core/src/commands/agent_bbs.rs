use super::*;
use std::process::Stdio;

const BRIDGE: &str = r#"
import importlib.util, json, os, sys
path = os.path.join(os.environ['GALLEY_GA_CODE_ROOT'], 'assets', 'agent_bbs.py')
spec = importlib.util.spec_from_file_location('galley_agent_bbs', path)
module = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = module
spec.loader.exec_module(module)
root = os.environ['GA_BBS_ROOT']
os.makedirs(root, exist_ok=True)
request = json.load(sys.stdin)
board = module.register(session_id=request['sessionId'], topic=request['topic'])
module.BOARDS[request['sessionId']] = board
if request['action'] == 'post':
    posted = module.post(request['sessionId'], request['author'], request['content'])
    print(json.dumps({'posts': [dict(posted)]}, ensure_ascii=False))
else:
    posts = module.read(request['sessionId'], request.get('author'), limit=1000)
    print(json.dumps({'posts': [dict(post) for post in reversed(posts)]}, ensure_ascii=False))
"#;

async fn call_ga_bbs(
    app: &tauri::AppHandle,
    input: serde_json::Value,
) -> std::result::Result<serde_json::Value, String> {
    let diagnostics = managed_runtime::ensure_for_app(app).map_err(|e| e.to_string())?;
    let code_root = diagnostics.paths.code_root;
    let state_root = diagnostics.paths.state_root;
    let python = std::path::PathBuf::from(&diagnostics.paths.resource_root)
        .parent()
        .map(|root| if cfg!(windows) { root.join("python/python.exe") } else { root.join("python/bin/python3") })
        .filter(|path| path.is_file())
        .unwrap_or_else(|| std::path::PathBuf::from(if cfg!(windows) { "python" } else { "python3" }));
    let mut command = tokio::process::Command::new(python);
    command.args(["-c", BRIDGE]).current_dir(&code_root)
        .env("GALLEY_GA_CODE_ROOT", &code_root)
        .env("GA_BBS_ROOT", std::path::PathBuf::from(&state_root).join("agent_bbs"))
        .env("PYTHONDONTWRITEBYTECODE", "1")
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped())
        .kill_on_drop(true);
    crate::process_command::configure_python(&mut command);
    let mut child = command.spawn().map_err(|e| e.to_string())?;
    if let Some(mut stdin) = child.stdin.take() {
        use tokio::io::AsyncWriteExt;
        stdin.write_all(input.to_string().as_bytes()).await.map_err(|e| e.to_string())?;
    }
    let output = tokio::time::timeout(std::time::Duration::from_secs(30), child.wait_with_output())
        .await.map_err(|_| "GA agent_bbs timed out".to_string())?
        .map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err(format!("GA agent_bbs failed: {}", String::from_utf8_lossy(&output.stderr)));
    }
    serde_json::from_slice(&output.stdout).map_err(|e| format!("Invalid GA agent_bbs result: {e}"))
}

fn partition_posts(
    raw: &serde_json::Value,
    receipts: Vec<crate::db::AgentBbsReceipt>,
    session_id: &str,
    topic: &str,
    reader: &str,
) -> std::result::Result<Vec<crate::db::AgentBbsPost>, String> {
    let posts = raw.get("posts").and_then(|value| value.as_array()).ok_or("Missing GA posts")?;
    Ok(posts.iter().map(|post| {
        let id = post.get("id").and_then(|value| value.as_i64()).unwrap_or_default().to_string();
        let author = post.get("author").and_then(|value| value.as_str()).unwrap_or_default().to_owned();
        let mut read_by = receipts.iter().find(|receipt| receipt.id == id).map(|receipt| receipt.read_by.clone()).unwrap_or_default();
        if !read_by.contains(&author) { read_by.push(author.clone()); }
        if reader == author && !read_by.iter().any(|name| name == reader) { read_by.push(reader.to_owned()); }
        crate::db::AgentBbsPost {
            id, session_id: session_id.to_owned(), topic: topic.to_owned(), author,
            content: post.get("content").and_then(|value| value.as_str()).unwrap_or_default().to_owned(),
            created_at: post.get("created_at").and_then(|value| value.as_f64())
                .map(|seconds| chrono::DateTime::from_timestamp(seconds as i64, 0).unwrap_or_default().to_rfc3339())
                .unwrap_or_default(),
            read_by,
        }
    }).collect())
}

#[tauri::command]
pub(crate) async fn list_agent_bbs_posts(
    app: tauri::AppHandle,
    galley: State<'_, SqliteGalley>,
    session_id: Option<String>,
    topic: Option<String>,
) -> std::result::Result<Vec<crate::db::AgentBbsPost>, String> {
    let session_id = session_id.unwrap_or_else(|| "default".into());
    let topic = topic.unwrap_or_else(|| "general".into());
    let raw = call_ga_bbs(&app, serde_json::json!({"action": "read", "sessionId": session_id, "topic": topic})).await?;
    let receipts = galley.list_agent_bbs_receipts().await.map_err(stringify_error)?;
    partition_posts(&raw, receipts, &session_id, &topic, "")
}

#[tauri::command]
pub(crate) async fn post_agent_bbs_message(
    app: tauri::AppHandle,
    galley: State<'_, SqliteGalley>,
    session_id: String,
    topic: String,
    author: String,
    content: String,
) -> std::result::Result<crate::db::AgentBbsPost, String> {
    if [session_id.trim(), topic.trim(), author.trim(), content.trim()].iter().any(|value| value.is_empty()) {
        return Err("session, topic, author and content are required".into());
    }
    let raw = call_ga_bbs(&app, serde_json::json!({"action": "post", "sessionId": session_id, "topic": topic, "author": author, "content": content})).await?;
    let receipts = galley.list_agent_bbs_receipts().await.map_err(stringify_error)?;
    partition_posts(&raw, receipts, &session_id, &topic, &author)?.into_iter().next().ok_or_else(|| "GA post returned no message".into())
}

#[tauri::command]
pub(crate) async fn mark_agent_bbs_read(
    galley: State<'_, SqliteGalley>,
    session_id: String,
    topic: String,
    reader: String,
    post_ids: Vec<String>,
) -> std::result::Result<(), String> {
    for id in post_ids { galley.save_agent_bbs_receipt(&id, &session_id, &topic, &reader).await.map_err(stringify_error)?; }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn combines_ga_posts_with_core_receipts() {
        let raw = serde_json::json!({"posts": [{"id": 1, "author": "planner", "content": "ready", "created_at": 1.0}]});
        let receipt = crate::db::AgentBbsReceipt { id: "1".into(), read_by: vec!["builder".into()] };
        let posts = partition_posts(&raw, vec![receipt], "s", "t", "").unwrap();
        assert_eq!(posts[0].read_by, vec!["builder", "planner"]);
        assert_eq!(posts[0].session_id, "s");
    }
}
