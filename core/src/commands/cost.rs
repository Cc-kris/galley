//! v1.4 M1 — cost & price commands (TASK-002 / TASK-004).
//!
//! Thin `tauri::command` wrappers; all logic lives in `db::pricing` and
//! `db::cost_query`. Arguments are camelCase on the wire (the GUI passes
//! `{ sessionId }`, `inputPerMtok`, ...), which is why each input struct is
//! `rename_all = "camelCase"`.

use super::*;
use crate::db::PriceRow;
use serde::Deserialize;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SessionCostInput {
    pub session_id: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SetModelPriceInput {
    pub pattern: String,
    pub input_per_mtok: f64,
    pub output_per_mtok: f64,
    #[serde(default)]
    pub cached_input_per_mtok: Option<f64>,
    #[serde(default)]
    pub currency: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ModelPriceKeyInput {
    pub pattern: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ResolvePriceInput {
    pub model_id: String,
}

#[tauri::command]
pub(crate) async fn get_session_cost(
    galley: State<'_, SqliteGalley>,
    input: SessionCostInput,
) -> std::result::Result<Option<crate::db::SessionCostDetail>, String> {
    galley
        .get_session_cost(input.session_id)
        .await
        .map_err(stringify_error)
}

#[tauri::command]
pub(crate) async fn get_model_prices(
    galley: State<'_, SqliteGalley>,
) -> std::result::Result<Vec<PriceRow>, String> {
    galley.get_model_prices().await.map_err(stringify_error)
}

#[tauri::command]
pub(crate) async fn set_model_price(
    galley: State<'_, SqliteGalley>,
    input: SetModelPriceInput,
) -> std::result::Result<PriceRow, String> {
    galley
        .set_model_price(
            input.pattern,
            input.input_per_mtok,
            input.output_per_mtok,
            input.cached_input_per_mtok,
            input.currency,
        )
        .await
        .map_err(stringify_error)
}

#[tauri::command]
pub(crate) async fn delete_model_price(
    galley: State<'_, SqliteGalley>,
    input: ModelPriceKeyInput,
) -> std::result::Result<bool, String> {
    galley
        .delete_model_price(input.pattern)
        .await
        .map_err(stringify_error)
}

#[tauri::command]
pub(crate) async fn resolve_model_price(
    galley: State<'_, SqliteGalley>,
    input: ResolvePriceInput,
) -> std::result::Result<Option<PriceRow>, String> {
    galley
        .resolve_model_price(input.model_id)
        .await
        .map_err(stringify_error)
}

/// `{ groupBy, from, to }` from the GUI's usage board (TASK-005).
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CostSummaryInput {
    pub group_by: crate::db::CostGroupBy,
    pub from: String,
    pub to: String,
}

#[tauri::command]
pub(crate) async fn query_cost_summary(
    galley: State<'_, SqliteGalley>,
    input: CostSummaryInput,
) -> std::result::Result<crate::db::CostSummary, String> {
    galley
        .query_cost_summary(input.group_by, input.from, input.to)
        .await
        .map_err(stringify_error)
}
