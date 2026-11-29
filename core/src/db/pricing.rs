//! Model price table (TASK-002): builtin seed, CRUD, and the pure
//! `resolve_price` matcher used by the write path (TASK-003).
//!
//! Everything that can be tested without a database lives in this module's
//! pure functions ([`resolve_price`], [`validate_price_input`]); the `_db`
//! methods on `SqliteGalley` are thin SQL around them.

use super::message_cost::{REASON_NO_MODEL_ID, REASON_NO_PRICE_ROW};
use super::*;
use serde::{Deserialize, Serialize};
use sqlx::Row;

/// Error codes surfaced through `GalleyError::InvalidArgs.message`; the GUI
/// maps them to copy (card §1.4).
pub const ERR_BUILTIN_IMMUTABLE: &str = "PRICE_BUILTIN_IMMUTABLE";
pub const ERR_CURRENCY_UNSUPPORTED: &str = "PRICE_CURRENCY_UNSUPPORTED";
pub const ERR_INVALID_PRICE: &str = "PRICE_INVALID";
pub const ERR_TABLE_MISSING: &str = "PRICE_TABLE_MISSING";

/// One row of `model_prices`. Prices are USD per million tokens.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct PriceRow {
    /// Either an exact model id or a prefix ending in `*` (`claude-sonnet-*`).
    pub pattern: String,
    pub input_per_mtok: f64,
    pub output_per_mtok: f64,
    pub cached_input_per_mtok: Option<f64>,
    pub currency: String,
    /// `builtin` (seeded) or `user` (operator override).
    pub source: String,
    pub updated_at: String,
}

/// Baseline prices seeded once. `(pattern, input, output, cached_input)`.
/// Kept deliberately small: only models Galley ships defaults for, so a missing
/// price is visible instead of silently wrong.
pub const BUILTIN_PRICES: &[(&str, f64, f64, Option<f64>)] = &[
    ("claude-opus-4-*", 15.0, 75.0, Some(1.5)),
    ("claude-sonnet-4-*", 3.0, 15.0, Some(0.3)),
    ("claude-3-5-haiku-*", 0.8, 4.0, Some(0.08)),
    ("gpt-4o", 2.5, 10.0, Some(1.25)),
    ("gpt-4o-mini", 0.15, 0.6, Some(0.075)),
];

/// `Some(prefix)` when `pattern` is a trailing wildcard, else `None`.
fn wildcard_prefix(pattern: &str) -> Option<&str> {
    pattern.strip_suffix('*')
}

/// Does `pattern` match `model_id`? Exact strings match themselves; a pattern
/// ending in `*` matches any model id starting with the prefix.
pub fn pattern_matches(pattern: &str, model_id: &str) -> bool {
    match wildcard_prefix(pattern) {
        Some(prefix) => model_id.starts_with(prefix),
        None => pattern == model_id,
    }
}

/// Resolve the price for `model_id`.
///
/// Priority (card §1.3.1): exact match > longest wildcard prefix > shorter
/// wildcard; a tie at equal specificity goes to `source == "user"` so an
/// operator override always wins over the seeded baseline.
pub fn resolve_price<'a>(model_id: &str, rows: &'a [PriceRow]) -> Option<&'a PriceRow> {
    let mut best: Option<&PriceRow> = None;
    for row in rows {
        if !pattern_matches(&row.pattern, model_id) {
            continue;
        }
        let rank = |r: &PriceRow| -> (u8, usize, u8) {
            match wildcard_prefix(&r.pattern) {
                None => (2, r.pattern.len(), 0),
                Some(prefix) => (1, prefix.len(), 0),
            }
        };
        let better = match best {
            None => true,
            Some(cur) => {
                let (a, b) = (rank(row), rank(cur));
                if a.0 != b.0 {
                    a.0 > b.0
                } else if a.1 != b.1 {
                    a.1 > b.1
                } else {
                    // Same specificity: user override beats builtin.
                    row.source == "user" && cur.source != "user"
                }
            }
        };
        if better {
            best = Some(row);
        }
    }
    best
}

/// Validate operator input before it reaches SQL (card §1.3.4).
pub fn validate_price_input(
    pattern: &str,
    input: f64,
    output: f64,
    cached: Option<f64>,
    currency: &str,
) -> Result<()> {
    if pattern.trim().is_empty() || pattern.contains(char::is_whitespace) {
        return Err(GalleyError::InvalidArgs {
            message: format!("{ERR_INVALID_PRICE}: pattern must be non-empty and contain no spaces"),
        });
    }
    if !input.is_finite() || !output.is_finite() || input < 0.0 || output < 0.0 {
        return Err(GalleyError::InvalidArgs {
            message: format!("{ERR_INVALID_PRICE}: prices must be finite and >= 0"),
        });
    }
    if let Some(c) = cached {
        if !c.is_finite() || c < 0.0 {
            return Err(GalleyError::InvalidArgs {
                message: format!("{ERR_INVALID_PRICE}: cached price must be finite and >= 0"),
            });
        }
    }
    if !currency.eq_ignore_ascii_case("USD") {
        return Err(GalleyError::InvalidArgs {
            message: format!("{ERR_CURRENCY_UNSUPPORTED}: only USD is supported"),
        });
    }
    Ok(())
}

fn row_from(r: &sqlx::sqlite::SqliteRow) -> Result<PriceRow> {
    let get_f = |name: &str| -> Result<f64> {
        r.try_get::<f64, _>(name).or_else(|_| {
            r.try_get::<Option<f64>, _>(name)
                .map(|v| v.unwrap_or(0.0))
        })
        .map_err(map_sqlx_err)
    };
    Ok(PriceRow {
        pattern: r.try_get("pattern").map_err(map_sqlx_err)?,
        input_per_mtok: get_f("input_per_mtok")?,
        output_per_mtok: get_f("output_per_mtok")?,
        cached_input_per_mtok: r.try_get("cached_input_per_mtok").map_err(map_sqlx_err)?,
        currency: r.try_get("currency").map_err(map_sqlx_err)?,
        source: r.try_get("source").map_err(map_sqlx_err)?,
        updated_at: r.try_get("updated_at").map_err(map_sqlx_err)?,
    })
}

/// Map "no such table: model_prices" to the documented code so an un-migrated
/// DB reports `PRICE_TABLE_MISSING` instead of a generic SQL error.
fn table_err(e: sqlx::Error) -> GalleyError {
    if e.to_string().contains("no such table") {
        GalleyError::DbUnavailable {
            message: format!("{ERR_TABLE_MISSING}: model_prices table is missing"),
        }
    } else {
        map_sqlx_err(e)
    }
}

impl SqliteGalley {
    pub(super) async fn list_model_prices_db(&self) -> Result<Vec<PriceRow>> {
        let rows = sqlx::query(
            "SELECT pattern, input_per_mtok, output_per_mtok, cached_input_per_mtok, \
             currency, source, updated_at FROM model_prices \
             ORDER BY source ASC, pattern ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(table_err)?;
        rows.iter().map(row_from).collect()
    }

    /// Upsert as `source='user'`. Re-setting the same pattern updates in place
    /// (no new row), matching card §1.5.
    pub(super) async fn set_model_price_db(
        &self,
        pattern: &str,
        input: f64,
        output: f64,
        cached: Option<f64>,
        currency: &str,
    ) -> Result<PriceRow> {
        validate_price_input(pattern, input, output, cached, currency)?;
        sqlx::query(
            "INSERT INTO model_prices \
               (pattern, input_per_mtok, output_per_mtok, cached_input_per_mtok, currency, source, updated_at) \
             VALUES (?1, ?2, ?3, ?4, 'USD', 'user', strftime('%Y-%m-%dT%H:%M:%fZ','now')) \
             ON CONFLICT(pattern) DO UPDATE SET \
               input_per_mtok = excluded.input_per_mtok, \
               output_per_mtok = excluded.output_per_mtok, \
               cached_input_per_mtok = excluded.cached_input_per_mtok, \
               currency = excluded.currency, \
               source = 'user', \
               updated_at = excluded.updated_at",
        )
        .bind(pattern)
        .bind(input)
        .bind(output)
        .bind(cached)
        .execute(&self.pool)
        .await
        .map_err(table_err)?;
        self.model_price_by_pattern_db(pattern)
            .await?
            .ok_or_else(|| GalleyError::Internal {
                message: format!("price row for {pattern} vanished after upsert"),
            })
    }

    async fn model_price_by_pattern_db(&self, pattern: &str) -> Result<Option<PriceRow>> {
        let row = sqlx::query(
            "SELECT pattern, input_per_mtok, output_per_mtok, cached_input_per_mtok, \
             currency, source, updated_at FROM model_prices WHERE pattern = ?",
        )
        .bind(pattern)
        .fetch_optional(&self.pool)
        .await
        .map_err(table_err)?;
        row.as_ref().map(row_from).transpose()
    }

    /// Delete a user row. Builtin rows are immutable (card §1.3.2).
    pub(super) async fn delete_model_price_db(&self, pattern: &str) -> Result<bool> {
        let affected = sqlx::query("DELETE FROM model_prices WHERE pattern = ? AND source = 'user'")
            .bind(pattern)
            .execute(&self.pool)
            .await
            .map_err(table_err)?
            .rows_affected();
        if affected > 0 {
            return Ok(true);
        }
        // Nothing deleted: distinguish "builtin, refused" from "absent".
        let existing = self.model_price_by_pattern_db(pattern).await?;
        match existing {
            Some(row) if row.source != "user" => Err(GalleyError::InvalidArgs {
                message: format!(
                    "{ERR_BUILTIN_IMMUTABLE}: builtin prices cannot be deleted; add a user row with the same pattern instead"
                ),
            }),
            _ => Ok(false),
        }
    }

    pub(super) async fn resolve_model_price_db(&self, model_id: &str) -> Result<Option<PriceRow>> {
        let rows = self.list_model_prices_db().await?;
        Ok(resolve_price(model_id, &rows).cloned())
    }

    /// Seed the baseline once. Idempotent: `INSERT OR IGNORE` on the pattern
    /// primary key, so a second call changes nothing (card §1.3.3).
    pub(super) async fn seed_builtin_prices_db(&self) -> Result<u64> {
        let mut inserted = 0u64;
        for (pattern, input, output, cached) in BUILTIN_PRICES {
            inserted += sqlx::query(
                "INSERT OR IGNORE INTO model_prices \
                   (pattern, input_per_mtok, output_per_mtok, cached_input_per_mtok, currency, source, updated_at) \
                 VALUES (?, ?, ?, ?, 'USD', 'builtin', strftime('%Y-%m-%dT%H:%M:%fZ','now'))",
            )
            .bind(pattern)
            .bind(input)
            .bind(output)
            .bind(cached)
            .execute(&self.pool)
            .await
            .map_err(table_err)?
            .rows_affected();
        }
        Ok(inserted)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(pattern: &str, source: &str) -> PriceRow {
        PriceRow {
            pattern: pattern.to_string(),
            input_per_mtok: 1.0,
            output_per_mtok: 2.0,
            cached_input_per_mtok: None,
            currency: "USD".to_string(),
            source: source.to_string(),
            updated_at: "2026-01-01T00:00:00Z".to_string(),
        }
    }

    #[test]
    fn exact_beats_wildcard() {
        let rows = vec![row("claude-*", "builtin"), row("claude-sonnet-4-5", "builtin")];
        assert_eq!(
            resolve_price("claude-sonnet-4-5", &rows).unwrap().pattern,
            "claude-sonnet-4-5"
        );
    }

    #[test]
    fn longer_wildcard_wins() {
        let rows = vec![row("claude-*", "builtin"), row("claude-sonnet-*", "builtin")];
        assert_eq!(
            resolve_price("claude-sonnet-4-5", &rows).unwrap().pattern,
            "claude-sonnet-*"
        );
    }

    #[test]
    fn user_override_wins_at_equal_specificity() {
        let rows = vec![row("claude-*", "builtin"), row("claude-*", "user")];
        assert_eq!(resolve_price("claude-x", &rows).unwrap().source, "user");
    }

    #[test]
    fn no_match_returns_none() {
        assert!(resolve_price("unknown-model", &[]).is_none());
        assert!(resolve_price("gpt-4o", &[row("claude-*", "builtin")]).is_none());
    }

    #[test]
    fn validation_rejects_bad_input() {
        assert!(validate_price_input("", 1.0, 1.0, None, "USD").is_err());
        assert!(validate_price_input("a b", 1.0, 1.0, None, "USD").is_err());
        assert!(validate_price_input("m", -1.0, 1.0, None, "USD").is_err());
        assert!(validate_price_input("m", f64::NAN, 1.0, None, "USD").is_err());
        assert!(validate_price_input("m", 1.0, 1.0, Some(-1.0), "USD").is_err());
        assert!(validate_price_input("m", 1.0, 1.0, None, "EUR").is_err());
        assert!(validate_price_input("m", 1.0, 1.0, None, "USD").is_ok());
    }
}

/// TASK-003 write path: turn one turn's telemetry into
/// `(model_id, cost_micros, price_snapshot)` for the `messages` row.
///
/// Returns `None` only when the turn carries no telemetry at all (nothing to
/// attribute). Every failure mode degrades to a snapshot carrying a `reason`
/// so the UI can say *why* a turn is unpriced instead of showing a fake zero.
impl SqliteGalley {
    pub(super) async fn cost_for_telemetry(
        &self,
        telemetry: Option<&crate::api::message::MessageTelemetry>,
    ) -> Option<(Option<String>, Option<i64>, Option<String>)> {
        let t = telemetry?;
        let model_id = t.model.clone().filter(|m| !m.trim().is_empty());

        let input = t.input_tokens.unwrap_or(0).max(0) as u64;
        let output = t.output_tokens.unwrap_or(0).max(0) as u64;
        let cached = t.cache_read_tokens.map(|c| c.max(0) as u64);
        if input == 0 && output == 0 {
            return Some((model_id, None, Some(unpriced_snapshot("no_usage"))));
        }

        let Some(model) = model_id.clone() else {
            return Some((None, None, Some(unpriced_snapshot(REASON_NO_MODEL_ID))));
        };

        let rows = match self.list_model_prices_db().await {
            Ok(rows) => rows,
            Err(_) => {
                return Some((
                    Some(model),
                    None,
                    Some(unpriced_snapshot(REASON_NO_PRICE_ROW)),
                ))
            }
        };
        let Some(price) = resolve_price(&model, &rows) else {
            return Some((
                Some(model),
                None,
                Some(unpriced_snapshot(REASON_NO_PRICE_ROW)),
            ));
        };

        let tokens = crate::db::TokenCounts {
            input,
            output,
            cached_input: cached,
        };
        match compute_cost(tokens, price) {
            CostOutcome::Priced {
                micros,
                snapshot_json,
            } => Some((Some(model), Some(micros), Some(snapshot_json))),
            CostOutcome::Unpriced { reason } => Some((
                Some(model),
                None,
                Some(unpriced_snapshot(reason)),
            )),
        }
    }
}

fn unpriced_snapshot(reason: &str) -> String {
    serde_json::json!({ "reason": reason }).to_string()
}
