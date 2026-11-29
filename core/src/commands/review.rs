//! TASK-011 — `/review` commands.
//!
//! Four thin wrappers over [`crate::api::GalleyApi`]; the diff reading and the
//! judgement live in the agent, the GUI only ever talks to these.

use serde::Deserialize;

use super::{stringify_error, State};
use crate::api::GalleyApi;
use crate::db::{SqliteGalley, REVIEW_IN_PROGRESS};

/// `{ sessionId, scope }` — `scope` is an optional path; empty means the whole
/// workspace.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StartReviewInput {
    pub session_id: String,
    #[serde(default)]
    pub scope: Option<String>,
}

/// `{ runId, summaryJson, findings }` — the agent's verdict.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct FinishReviewInput {
    pub run_id: String,
    #[serde(default)]
    pub summary_json: Option<String>,
    #[serde(default)]
    pub findings: Vec<crate::db::ReviewFindingInput>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ReviewIdInput {
    pub run_id: String,
}

/// Rewrites the concurrency refusal into the `REVIEW_IN_PROGRESS` envelope the
/// GUI matches on. Every other error keeps the standard
/// `{ "error": "<category>", "message": "..." }` shape.
fn stringify_review_error(e: crate::error::GalleyError) -> String {
    if let crate::error::GalleyError::InvalidArgs { message } = &e {
        if message == REVIEW_IN_PROGRESS {
            return serde_json::json!({
                "error": REVIEW_IN_PROGRESS,
                "message": "a review is already running for this session",
            })
            .to_string();
        }
    }
    stringify_error(e)
}

#[tauri::command]
pub(crate) async fn start_review(
    galley: State<'_, SqliteGalley>,
    input: StartReviewInput,
) -> std::result::Result<crate::db::ReviewRun, String> {
    galley
        .start_review(input.session_id, input.scope)
        .await
        .map_err(stringify_review_error)
}

#[tauri::command]
pub(crate) async fn finish_review(
    galley: State<'_, SqliteGalley>,
    input: FinishReviewInput,
) -> std::result::Result<crate::db::ReviewRun, String> {
    galley
        .finish_review(input.run_id, input.summary_json, input.findings)
        .await
        .map_err(stringify_review_error)
}

#[tauri::command]
pub(crate) async fn get_review(
    galley: State<'_, SqliteGalley>,
    input: ReviewIdInput,
) -> std::result::Result<Option<crate::db::ReviewRun>, String> {
    galley
        .get_review(input.run_id)
        .await
        .map_err(stringify_review_error)
}

#[tauri::command]
pub(crate) async fn dismiss_review(
    galley: State<'_, SqliteGalley>,
    input: ReviewIdInput,
) -> std::result::Result<crate::db::ReviewRun, String> {
    galley
        .dismiss_review(input.run_id)
        .await
        .map_err(stringify_review_error)
}
