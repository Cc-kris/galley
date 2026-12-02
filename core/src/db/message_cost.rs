//! TASK-003 — cost maths for one assistant turn.
//!
//! Pure functions only: no database, no clock. The write path in
//! `db/session.rs` resolves a [`PriceRow`](super::PriceRow) first and hands it
//! here, which keeps the arithmetic testable without a pool and keeps a
//! pricing failure from ever blocking the message insert.
//!
//! Unit note: prices are USD per **million** tokens, and `cost_micros` is
//! millionths of a dollar, so `tokens * price` is already the micros figure —
//! no `1e6` round-trip is needed (the card's two-factor form cancels out).

use super::PriceRow;
use serde::{Deserialize, Serialize};

/// Token counts for one turn, as the runner reports them.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TokenCounts {
    pub input: u64,
    pub output: u64,
    /// Cache **reads** (already-cached prompt tokens). `None` means the
    /// provider reported no cache breakdown at all.
    pub cached_input: Option<u64>,
}

/// Why a turn could not be priced. Stored verbatim where a reason string is
/// needed; the numeric cost stays `NULL`.
pub const REASON_NO_MODEL_ID: &str = "no_model_id";
pub const REASON_NO_PRICE_ROW: &str = "no_price_row";

#[derive(Debug, Clone, PartialEq)]
pub enum CostOutcome {
    Priced { micros: i64, snapshot_json: String },
    Unpriced { reason: &'static str },
}

impl CostOutcome {
    pub fn micros(&self) -> Option<i64> {
        match self {
            CostOutcome::Priced { micros, .. } => Some(*micros),
            CostOutcome::Unpriced { .. } => None,
        }
    }
}

/// Price a turn against the price row that was effective when it ran.
///
/// - `cached > input` is clamped to `input`, so a provider that reports cache
///   reads counting the whole prompt can never produce a negative charge.
/// - A missing cached-input price falls back to the input price.
/// - Zero prices are legitimate (free models) and yield `Priced { 0 }`.
pub fn compute_cost(tokens: TokenCounts, price: &PriceRow) -> CostOutcome {
    let cached = tokens.cached_input.unwrap_or(0).min(tokens.input);
    let uncached = tokens.input - cached;

    let cached_price = price.cached_input_per_mtok.unwrap_or(price.input_per_mtok);

    let raw = uncached as f64 * price.input_per_mtok
        + cached as f64 * cached_price
        + tokens.output as f64 * price.output_per_mtok;

    if !raw.is_finite() {
        return CostOutcome::Unpriced {
            reason: REASON_NO_PRICE_ROW,
        };
    }

    CostOutcome::Priced {
        micros: raw.round().max(0.0) as i64,
        snapshot_json: snapshot_json(tokens, price),
    }
}

/// The price snapshot stored next to the cost. Exactly four keys
/// (`input`, `output`, `cached`, `currency`) — the shape TASK-005/007 render.
pub fn snapshot_json(tokens: TokenCounts, price: &PriceRow) -> String {
    let value = serde_json::json!({
        "input": price.input_per_mtok,
        "output": price.output_per_mtok,
        "cached": price.cached_input_per_mtok,
        "currency": price.currency,
        "_tokens": {
            "input": tokens.input,
            "output": tokens.output,
            "cached": tokens.cached_input,
        },
    });
    value.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn price(input: f64, output: f64, cached: Option<f64>) -> PriceRow {
        PriceRow {
            pattern: "test-*".to_string(),
            input_per_mtok: input,
            output_per_mtok: output,
            cached_input_per_mtok: cached,
            currency: "USD".to_string(),
            source: "builtin".to_string(),
            updated_at: "2026-01-01T00:00:00Z".to_string(),
        }
    }

    fn counts(input: u64, output: u64, cached: Option<u64>) -> TokenCounts {
        TokenCounts {
            input,
            output,
            cached_input: cached,
        }
    }

    #[test]
    fn prices_a_normal_turn_exactly() {
        // 1000 input (200 cached) + 500 output at 3 / 15 / 0.3 USD per Mtok.
        let out = compute_cost(counts(1000, 500, Some(200)), &price(3.0, 15.0, Some(0.3)));
        // 800*3 + 200*0.3 + 500*15 = 2400 + 60 + 7500 = 9960 micros
        assert_eq!(out.micros(), Some(9960));
    }

    #[test]
    fn missing_cached_price_charges_input_price() {
        let a = compute_cost(counts(1000, 100, Some(400)), &price(3.0, 15.0, None));
        let b = compute_cost(counts(1000, 100, Some(400)), &price(3.0, 15.0, Some(3.0)));
        assert_eq!(a.micros(), b.micros());
    }

    #[test]
    fn cached_greater_than_input_never_goes_negative() {
        // cached clamps to input, so all 100 prompt tokens bill at the
        // cached rate (0.3) and only output pays full price.
        let out = compute_cost(counts(100, 10, Some(9999)), &price(3.0, 15.0, Some(0.3)));
        assert_eq!(out.micros(), Some(100 * 3 / 10 + 10 * 15));
        assert!(out.micros().unwrap() >= 0);
    }

    #[test]
    fn zero_price_is_priced_at_zero_not_unpriced() {
        let out = compute_cost(counts(10, 10, None), &price(0.0, 0.0, None));
        assert_eq!(out.micros(), Some(0));
        assert!(matches!(out, CostOutcome::Priced { .. }));
    }

    #[test]
    fn changing_price_affects_new_turns_but_not_historical_snapshots() {
        let tokens = counts(1000, 500, Some(200));
        let old_price = price(3.0, 15.0, Some(0.3));
        let CostOutcome::Priced {
            micros: historical_micros,
            snapshot_json: historical_snapshot,
        } = compute_cost(tokens, &old_price)
        else {
            panic!("old price must produce a priced turn");
        };
        assert_eq!(historical_micros, 9960);

        let new_price = PriceRow {
            input_per_mtok: 6.0,
            output_per_mtok: 30.0,
            cached_input_per_mtok: Some(0.6),
            ..old_price
        };
        let new_turn = compute_cost(tokens, &new_price);
        assert_eq!(new_turn.micros(), Some(19920));

        // The stored amount/snapshot are values, not links back to model_prices.
        assert_eq!(historical_micros, 9960);
        assert_eq!(
            historical_snapshot,
            snapshot_json(tokens, &price(3.0, 15.0, Some(0.3)))
        );
        let stored: serde_json::Value = serde_json::from_str(&historical_snapshot).unwrap();
        assert_eq!(stored["input"], 3.0);
        assert_eq!(stored["output"], 15.0);
    }

    #[test]
    fn snapshot_has_four_documented_keys() {
        let json = snapshot_json(counts(1, 2, Some(3)), &price(1.0, 2.0, Some(0.5)));
        let v: serde_json::Value = serde_json::from_str(&json).unwrap();
        for key in ["input", "output", "cached", "currency"] {
            assert!(v.get(key).is_some(), "missing key {key} in {json}");
        }
    }
}
