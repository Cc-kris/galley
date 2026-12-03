use super::*;
use sqlx::types::Uuid;
use std::process::Stdio;

// The bridge must leave stdout carrying one JSON document and nothing else:
// `ga_ultraplan.plan()` / `phase()` print progress lines (`[phase] 1 - x`,
// `[done] 1`, `[next] ...`) through `print()`, which would otherwise land in
// front of the payload and break the `serde_json::from_slice` below with
// "expected value at line 1 column 2". Those lines are diagnostics, so they
// are redirected onto stderr for the duration of the GA calls and the result
// is written to the real stdout at the end.
const BRIDGE: &str = r#"
import contextlib, importlib.util, json, os, sys, uuid
path = os.path.join(os.environ['GALLEY_GA_CODE_ROOT'], 'assets', 'ga_ultraplan.py')
spec = importlib.util.spec_from_file_location('galley_ga_ultraplan', path)
module = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = module
spec.loader.exec_module(module)
rundir = os.environ['GA_ULTRAPLAN_RUNDIR']
goal = json.load(sys.stdin)
out = sys.stdout
with contextlib.redirect_stdout(sys.stderr):
    module.plan(rundir)
    for index, title in enumerate(goal['tasks'], 1):
        with module.phase(str(index), title):
            pass
    result = {'sessionId': uuid.uuid4().hex, 'phases': module._phases}
out.write(json.dumps(result, ensure_ascii=False) + '\n')
out.flush()
"#;

#[tauri::command]
pub(crate) async fn create_ga_ultraplan(
    app: tauri::AppHandle,
    goal: String,
    tasks: Vec<String>,
) -> std::result::Result<serde_json::Value, String> {
    if goal.trim().is_empty() || tasks.is_empty() || tasks.iter().any(|task| task.trim().is_empty()) {
        return Err("UltraPlan requires a goal and non-empty tasks".into());
    }
    let diagnostics = managed_runtime::ensure_for_app(&app).map_err(|e| e.to_string())?;
    let code_root = diagnostics.paths.code_root;
    let state_root = diagnostics.paths.state_root;
    let run_dir = std::path::PathBuf::from(&state_root)
        .join("temp").join("ultraplan").join(Uuid::new_v4().to_string());
    let python = std::path::PathBuf::from(&diagnostics.paths.resource_root)
        .parent()
        .map(|root| {
            if cfg!(windows) { root.join("python/python.exe") } else { root.join("python/bin/python3") }
        })
        .filter(|p| p.is_file())
        .unwrap_or_else(|| std::path::PathBuf::from(if cfg!(windows) { "python" } else { "python3" }));
    let mut command = tokio::process::Command::new(python);
    command.args(["-c", BRIDGE])
        .current_dir(&code_root)
        .env("GALLEY_GA_CODE_ROOT", &code_root)
        .env("GALLEY_GA_STATE_ROOT", &state_root)
        .env("GA_ULTRAPLAN_RUNDIR", &run_dir)
        .env("GA_ULTRAPLAN_DAEMON", "1")
        .env("GA_ULTRAPLAN_BROWSER", "0")
        .env("PYTHONDONTWRITEBYTECODE", "1")
        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped())
        .kill_on_drop(true);
    crate::process_command::configure_python(&mut command);
    let mut child = command.spawn().map_err(|e| e.to_string())?;
    if let Some(mut stdin) = child.stdin.take() {
        use tokio::io::AsyncWriteExt;
        stdin.write_all(serde_json::json!({"goal": goal, "tasks": tasks}).to_string().as_bytes()).await.map_err(|e| e.to_string())?;
    }
    let output = tokio::time::timeout(std::time::Duration::from_secs(30), child.wait_with_output())
        .await.map_err(|_| "GA UltraPlan timed out".to_string())?
        .map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Err(format!("GA UltraPlan failed: {}", String::from_utf8_lossy(&output.stderr)));
    }
    serde_json::from_slice(&output.stdout).map_err(|e| format!("Invalid GA UltraPlan result: {e}"))
}
