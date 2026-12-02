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

/// Export the same summary shown by the usage board. Serialization stays in
/// core; the GUI owns path selection and the final write.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CostExportInput {
    #[serde(flatten)]
    pub summary: CostSummaryInput,
    pub format: CostExportFormat,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum CostExportFormat {
    Csv,
    Json,
}

fn csv_field(value: &str) -> String {
    if value.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", value.replace('"', "\"\""))
    } else {
        value.to_owned()
    }
}

fn cost_summary_csv(summary: &crate::db::CostSummary) -> String {
    let mut output = String::from("key,tokens,cost_micros,sessions,unpriced_rounds\n");
    for bucket in &summary.buckets {
        output.push_str(&format!(
            "{},{},{},{},{}\n",
            csv_field(&bucket.key),
            bucket.tokens,
            bucket.cost_micros,
            bucket.sessions,
            bucket.unpriced_rounds
        ));
    }
    output
}

#[tauri::command]
pub(crate) async fn export_cost_summary(
    galley: State<'_, SqliteGalley>,
    input: CostExportInput,
) -> std::result::Result<String, String> {
    let summary = galley
        .query_cost_summary(input.summary.group_by, input.summary.from, input.summary.to)
        .await
        .map_err(stringify_error)?;
    match input.format {
        CostExportFormat::Csv => Ok(cost_summary_csv(&summary)),
        CostExportFormat::Json => serde_json::to_string_pretty(&summary).map_err(|error| error.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{CostBucket, CostSummary, CostTotals};

    #[test]
    fn cost_csv_escapes_quotes_commas_and_newlines() {
        let summary = CostSummary {
            buckets: vec![CostBucket {
                key: "model,\"pro\"\nnext".into(),
                tokens: 12,
                cost_micros: 34,
                sessions: 1,
                unpriced_rounds: 0,
            }],
            total: CostTotals {
                tokens: 12,
                cost_micros: 34,
                sessions: 1,
                unpriced_rounds: 0,
            },
        };
        assert_eq!(
            cost_summary_csv(&summary),
            "key,tokens,cost_micros,sessions,unpriced_rounds\n\"model,\"\"pro\"\"\nnext\",12,34,1,0\n"
        );
        assert_eq!(csv_field("plain"), "plain");
    }
}
