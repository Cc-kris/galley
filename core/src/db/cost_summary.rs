//! TASK-005 — cross-session cost rollup by day / model / project.
//!
//! Sums happen in SQLite as integers; the GUI only formats. Range validation
//! is a pure function so the rejection rules (inverted, longer than a year)
//! are testable without a pool.

use super::*;
use serde::{Deserialize, Serialize};
use sqlx::Row;

pub const ERR_RANGE_INVALID: &str = "COST_RANGE_INVALID";
pub const ERR_RANGE_TOO_LONG: &str = "COST_RANGE_TOO_LONG";
pub const UNASSIGNED_PROJECT: &str = "未归属";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CostGroupBy {
    Day,
    Model,
    Project,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CostBucket {
    pub key: String,
    pub tokens: i64,
    pub cost_micros: i64,
    pub sessions: i64,
    pub unpriced_rounds: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CostTotals {
    pub tokens: i64,
    pub cost_micros: i64,
    pub sessions: i64,
    pub unpriced_rounds: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CostSummary {
    pub buckets: Vec<CostBucket>,
    pub total: CostTotals,
}

/// `YYYY-MM-DD` → days since the Unix epoch. `None` when the string is not a
/// plain ISO date, which is how we reject `2026-13-45`-style input.
pub fn parse_iso_date(s: &str) -> Option<i64> {
    let b = s.as_bytes();
    if b.len() != 10 || b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    let y: i64 = s.get(0..4)?.parse().ok()?;
    let m: i64 = s.get(5..7)?.parse().ok()?;
    let d: i64 = s.get(8..10)?.parse().ok()?;
    if !(1..=12).contains(&m) || !(1..=31).contains(&d) {
        return None;
    }
    // Days-from-civil (Howard Hinnant); exact for proleptic Gregorian and
    // avoids pulling a date crate into core for five lines of maths.
    let y2 = if m <= 2 { y - 1 } else { y };
    let era = if y2 >= 0 { y2 } else { y2 - 399 } / 400;
    let yoe = y2 - era * 400;
    let mp = (m + 9) % 12;
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    Some(era * 146_097 + doe - 719_468)
}

/// Range rules from the card: `from <= to`, and at most 366 days inclusive.
pub fn validate_range(from: &str, to: &str) -> Result<()> {
    let (from_d, to_d) = match (parse_iso_date(from), parse_iso_date(to)) {
        (Some(f), Some(t)) => (f, t),
        _ => return Err(GalleyError::InvalidArgs { message: ERR_RANGE_INVALID.to_string() }),
    };
    if to_d < from_d {
        return Err(GalleyError::InvalidArgs { message: ERR_RANGE_INVALID.to_string() });
    }
    if to_d - from_d >= 366 {
        return Err(GalleyError::InvalidArgs { message: ERR_RANGE_TOO_LONG.to_string() });
    }
    Ok(())
}

impl SqliteGalley {
    pub(super) async fn cost_summary_db(
        &self,
        group_by: CostGroupBy,
        from: &str,
        to: &str,
    ) -> Result<CostSummary> {
        validate_range(from, to)?;

        // `key` expression per dimension, plus the join it needs.
        let (key_expr, from_clause) = match group_by {
            CostGroupBy::Day => ("date(m.created_at)".to_string(), "messages m".to_string()),
            CostGroupBy::Model => ("m.model_id".to_string(), "messages m".to_string()),
            CostGroupBy::Project => (
                format!("COALESCE(p.name, '{UNASSIGNED_PROJECT}')"),
                "messages m \
                 LEFT JOIN sessions s ON s.id = m.session_id \
                 LEFT JOIN projects p ON p.id = s.project_id"
                    .to_string(),
            ),
        };

        const TOKENS: &str = "COALESCE(json_extract(m.telemetry_json, '$.inputTokens'), 0) \
                              + COALESCE(json_extract(m.telemetry_json, '$.outputTokens'), 0)";

        let sql = format!(
            "SELECT {key_expr} AS key, \
                    COALESCE(SUM({TOKENS}), 0) AS tokens, \
                    COALESCE(SUM(m.cost_micros), 0) AS cost, \
                    COUNT(DISTINCT m.session_id) AS sessions, \
                    COALESCE(SUM(CASE WHEN m.cost_micros IS NULL THEN 1 ELSE 0 END), 0) AS unpriced \
             FROM {from_clause} \
             WHERE m.role = 'assistant' AND m.model_id IS NOT NULL \
               AND date(m.created_at) >= date(?) AND date(m.created_at) <= date(?) \
             GROUP BY key"
        );

        let mut buckets: Vec<CostBucket> = sqlx::query(&sql)
            .bind(from)
            .bind(to)
            .fetch_all(&self.pool)
            .await
            .map_err(map_sqlx_err)?
            .iter()
            .map(|r| CostBucket {
                key: r.try_get::<String, _>("key").unwrap_or_default(),
                tokens: r.try_get("tokens").unwrap_or(0),
                cost_micros: r.try_get("cost").unwrap_or(0),
                sessions: r.try_get("sessions").unwrap_or(0),
                unpriced_rounds: r.try_get("unpriced").unwrap_or(0),
            })
            .collect();

        // day ascending; model/project by cost desc then key asc (stable).
        match group_by {
            CostGroupBy::Day => buckets.sort_by(|a, b| a.key.cmp(&b.key)),
            _ => buckets.sort_by(|a, b| {
                b.cost_micros
                    .cmp(&a.cost_micros)
                    .then_with(|| a.key.cmp(&b.key))
            }),
        }

        // Totals come from summing the buckets, never from a second query —
        // keeps the two numbers consistent by construction.
        let total = CostTotals {
            tokens: buckets.iter().map(|b| b.tokens).sum(),
            cost_micros: buckets.iter().map(|b| b.cost_micros).sum(),
            // Distinct sessions cannot be summed across buckets; a session can
            // appear in several days. Ask SQL for the true distinct count.
            sessions: {
                let sql = format!(
                    "SELECT COUNT(DISTINCT m.session_id) AS n FROM {from_clause} \
                     WHERE m.role = 'assistant' AND m.model_id IS NOT NULL \
                       AND date(m.created_at) >= date(?) AND date(m.created_at) <= date(?)"
                );
                sqlx::query(&sql)
                    .bind(from)
                    .bind(to)
                    .fetch_one(&self.pool)
                    .await
                    .map_err(map_sqlx_err)?
                    .try_get::<i64, _>("n")
                    .unwrap_or(0)
            },
            unpriced_rounds: buckets.iter().map(|b| b.unpriced_rounds).sum(),
        };

        Ok(CostSummary { buckets, total })
    }
}
