//! Feishu / Telegram / Discord channel configuration: credentials in
//! the encrypted store, config prefs, owner pairing, and the spawn-time
//! platform env handed to the supervisor process.

use serde::{Deserialize, Serialize};
use serde_json::json;

use crate::api::GalleyApi;
use crate::credential_store;
use crate::db::SqliteGalley;

use super::{
    now_iso, DINGTALK, DINGTALK_AES_KEY_REF, DINGTALK_CONFIG_PREF, DINGTALK_SECRET_REF,
    DINGTALK_TOKEN_REF, DISCORD, DISCORD_CONFIG_PREF, DISCORD_TOKEN_REF, FEISHU, FEISHU_CONFIG_PREF,
    FEISHU_SECRET_REF, QQ, QQ_CONFIG_PREF, QQ_SECRET_REF, TELEGRAM, TELEGRAM_CONFIG_PREF,
    TELEGRAM_TOKEN_REF, WECOM, WECOM_AES_KEY_REF, WECOM_CONFIG_PREF, WECOM_SECRET_REF,
    WECOM_TOKEN_REF,
};

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct FeishuConfigPref {
    app_id: String,
    updated_at: Option<String>,
    /// open_id of the paired owner. None = locked, awaiting pairing.
    /// open_ids are app-scoped, so switching to a different Feishu app
    /// invalidates this (see `save_feishu_im_config`).
    owner_open_id: Option<String>,
    owner_bound_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeishuImConfig {
    pub app_id: String,
    pub has_app_secret: bool,
    pub updated_at: Option<String>,
    pub owner_open_id: Option<String>,
    pub owner_bound_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveFeishuImConfigInput {
    pub app_id: String,
    pub app_secret: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct TelegramConfigPref {
    updated_at: Option<String>,
    /// Telegram user id of the paired owner. None = locked, awaiting
    /// pairing. Telegram user ids are global (not bot-scoped), so the
    /// binding survives a bot-token change — the same human owns the
    /// channel regardless of which bot fronts it.
    owner_user_id: Option<String>,
    owner_bound_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TelegramImConfig {
    pub has_bot_token: bool,
    pub updated_at: Option<String>,
    pub owner_user_id: Option<String>,
    pub owner_bound_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveTelegramImConfigInput {
    /// None / blank keeps the already-saved token (it is never echoed
    /// back to the GUI), mirroring the Feishu app-secret semantics.
    pub bot_token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct DiscordConfigPref {
    updated_at: Option<String>,
    /// Discord user id (snowflake) of the paired owner. None = locked,
    /// awaiting pairing. Like Telegram — and unlike Feishu's app-scoped
    /// open_id — Discord user ids are global, so the binding survives a
    /// bot-token change: the same human owns the channel regardless of
    /// which bot application fronts it.
    owner_user_id: Option<String>,
    owner_bound_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscordImConfig {
    pub has_bot_token: bool,
    pub updated_at: Option<String>,
    pub owner_user_id: Option<String>,
    pub owner_bound_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveDiscordImConfigInput {
    /// None / blank keeps the already-saved token (it is never echoed
    /// back to the GUI), mirroring the Telegram bot-token semantics.
    pub bot_token: Option<String>,
}

pub async fn get_feishu_im_config() -> Result<FeishuImConfig, String> {
    read_feishu_im_config().await
}

pub async fn save_feishu_im_config(
    input: SaveFeishuImConfigInput,
) -> Result<FeishuImConfig, String> {
    let app_id = input.app_id.trim();
    if app_id.is_empty() {
        return Err("Feishu App ID is required".into());
    }

    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    let secret = input
        .app_secret
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    if let Some(secret) = secret {
        credential_store::set_secret(&galley, FEISHU_SECRET_REF, secret)
            .await
            .map_err(|e| e.to_string())?;
    }
    let has_secret = feishu_has_secret(&galley).await;
    if !has_secret {
        return Err("Feishu App Secret is required".into());
    }

    // open_ids are scoped to the Feishu app: keeping the same app keeps
    // the pairing; switching to a different app invalidates it (the old
    // owner's open_id means nothing there and would lock everyone out).
    let existing = read_feishu_config_pref(&galley).await?;
    let keep_owner = existing.app_id.trim() == app_id;
    let pref = FeishuConfigPref {
        app_id: app_id.to_string(),
        updated_at: Some(now_iso()),
        owner_open_id: if keep_owner {
            existing.owner_open_id
        } else {
            None
        },
        owner_bound_at: if keep_owner {
            existing.owner_bound_at
        } else {
            None
        },
    };
    galley
        .set_pref_json(FEISHU_CONFIG_PREF, json!(pref))
        .await
        .map_err(|e| e.to_string())?;
    read_feishu_im_config_with(&galley).await
}

pub async fn delete_feishu_im_config() -> Result<FeishuImConfig, String> {
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    credential_store::delete_secret(&galley, FEISHU_SECRET_REF)
        .await
        .map_err(|e| e.to_string())?;
    galley
        .set_pref_json(FEISHU_CONFIG_PREF, json!(FeishuConfigPref::default()))
        .await
        .map_err(|e| e.to_string())?;
    read_feishu_im_config_with(&galley).await
}

pub async fn get_telegram_im_config() -> Result<TelegramImConfig, String> {
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    read_telegram_im_config_with(&galley).await
}

pub async fn save_telegram_im_config(
    input: SaveTelegramImConfigInput,
) -> Result<TelegramImConfig, String> {
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    let token = input
        .bot_token
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    if let Some(token) = token {
        credential_store::set_secret(&galley, TELEGRAM_TOKEN_REF, token)
            .await
            .map_err(|e| e.to_string())?;
    }
    if !telegram_has_token(&galley).await {
        return Err("Telegram Bot Token is required".into());
    }
    // The owner binding intentionally survives a token change: Telegram
    // user ids are global, so the paired human stays the same even when
    // a different bot fronts the channel.
    let mut pref = read_telegram_config_pref(&galley).await?;
    pref.updated_at = Some(now_iso());
    galley
        .set_pref_json(TELEGRAM_CONFIG_PREF, json!(pref))
        .await
        .map_err(|e| e.to_string())?;
    read_telegram_im_config_with(&galley).await
}

pub async fn delete_telegram_im_config() -> Result<TelegramImConfig, String> {
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    credential_store::delete_secret(&galley, TELEGRAM_TOKEN_REF)
        .await
        .map_err(|e| e.to_string())?;
    galley
        .set_pref_json(TELEGRAM_CONFIG_PREF, json!(TelegramConfigPref::default()))
        .await
        .map_err(|e| e.to_string())?;
    read_telegram_im_config_with(&galley).await
}

pub async fn get_discord_im_config() -> Result<DiscordImConfig, String> {
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    read_discord_im_config_with(&galley).await
}

pub async fn save_discord_im_config(
    input: SaveDiscordImConfigInput,
) -> Result<DiscordImConfig, String> {
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    let token = input
        .bot_token
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty());
    if let Some(token) = token {
        credential_store::set_secret(&galley, DISCORD_TOKEN_REF, token)
            .await
            .map_err(|e| e.to_string())?;
    }
    if !discord_has_token(&galley).await {
        return Err("Discord Bot Token is required".into());
    }
    // The owner binding intentionally survives a token change, same as
    // Telegram: Discord user ids are global, so the paired human stays
    // the same even when a different bot application fronts the channel.
    let mut pref = read_discord_config_pref(&galley).await?;
    pref.updated_at = Some(now_iso());
    galley
        .set_pref_json(DISCORD_CONFIG_PREF, json!(pref))
        .await
        .map_err(|e| e.to_string())?;
    read_discord_im_config_with(&galley).await
}

pub async fn delete_discord_im_config() -> Result<DiscordImConfig, String> {
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    credential_store::delete_secret(&galley, DISCORD_TOKEN_REF)
        .await
        .map_err(|e| e.to_string())?;
    galley
        .set_pref_json(DISCORD_CONFIG_PREF, json!(DiscordConfigPref::default()))
        .await
        .map_err(|e| e.to_string())?;
    read_discord_im_config_with(&galley).await
}

/// Owner-paired access state resolved at spawn time: either a bound
/// owner (bot responds only to them) or a fresh pairing code (bot is
/// locked until someone DMs the code). Empty defaults for platforms
/// without owner pairing (WeChat).
#[derive(Default)]
pub(super) struct OwnerBindingContext {
    pub(super) owner_open_id: Option<String>,
    pub(super) bind_code: Option<String>,
}

pub(super) async fn append_platform_env(
    platform: &str,
    env: &mut Vec<(String, String)>,
) -> Result<OwnerBindingContext, String> {
    match platform {
        FEISHU => {
            let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
            let config = read_feishu_config_pref(&galley).await?;
            let app_id = config.app_id.trim();
            if app_id.is_empty() {
                return Err("Feishu App ID and App Secret are required before connecting".into());
            }
            let app_secret = credential_store::get_secret(&galley, FEISHU_SECRET_REF)
                .await
                .map_err(|_| {
                    "Feishu App ID and App Secret are required before connecting".to_string()
                })?;
            if app_secret.trim().is_empty() {
                return Err("Feishu App ID and App Secret are required before connecting".into());
            }
            // Owner-locked access: the bot only ever answers the paired
            // owner. Unbound → issue a pairing code; the empty allow-list
            // plus the code tells fsapp to run locked (never public)
            // until the code arrives.
            let owner_open_id = config
                .owner_open_id
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_owned);
            let bind_code = if owner_open_id.is_none() {
                Some(generate_bind_code())
            } else {
                None
            };
            let allowed_users: Vec<&String> = owner_open_id.iter().collect();
            let config_json = serde_json::to_string(&json!({
                "fs_app_id": app_id,
                "fs_app_secret": app_secret,
                "fs_allowed_users": allowed_users,
                "fs_owner_bind_code": bind_code,
            }))
            .map_err(|e| e.to_string())?;
            env.push(("GALLEY_FEISHU_CONFIG_JSON".into(), config_json));
            Ok(OwnerBindingContext {
                owner_open_id,
                bind_code,
            })
        }
        TELEGRAM => {
            let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
            let bot_token = credential_store::get_secret(&galley, TELEGRAM_TOKEN_REF)
                .await
                .map_err(|_| "Telegram Bot Token is required before connecting".to_string())?;
            if bot_token.trim().is_empty() {
                return Err("Telegram Bot Token is required before connecting".into());
            }
            let config = read_telegram_config_pref(&galley).await?;
            // Same owner-locked semantics as Feishu, with tgapp reading
            // GALLEY_TELEGRAM_CONFIG_JSON (managed-ga patch 0014).
            let owner_user_id = config
                .owner_user_id
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_owned);
            let bind_code = if owner_user_id.is_none() {
                Some(generate_bind_code())
            } else {
                None
            };
            let allowed_users: Vec<&String> = owner_user_id.iter().collect();
            let config_json = serde_json::to_string(&json!({
                "tg_bot_token": bot_token.trim(),
                "tg_allowed_users": allowed_users,
                "tg_owner_bind_code": bind_code,
            }))
            .map_err(|e| e.to_string())?;
            env.push(("GALLEY_TELEGRAM_CONFIG_JSON".into(), config_json));
            Ok(OwnerBindingContext {
                owner_open_id: owner_user_id,
                bind_code,
            })
        }
        DISCORD => {
            let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
            let bot_token = credential_store::get_secret(&galley, DISCORD_TOKEN_REF)
                .await
                .map_err(|_| "Discord Bot Token is required before connecting".to_string())?;
            if bot_token.trim().is_empty() {
                return Err("Discord Bot Token is required before connecting".into());
            }
            let config = read_discord_config_pref(&galley).await?;
            // Same owner-locked semantics as Feishu / Telegram: an empty
            // allow-list plus a pairing code means "locked, never
            // public". The key names match what dcapp reads
            // (`discord_bot_token` / `discord_allowed_users`), not the
            // `dc_*` names upstream's mykeys configurator writes — the
            // managed runtime bypasses mykeys through this env var.
            let owner_user_id = config
                .owner_user_id
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(str::to_owned);
            let bind_code = if owner_user_id.is_none() {
                Some(generate_bind_code())
            } else {
                None
            };
            let allowed_users: Vec<&String> = owner_user_id.iter().collect();
            let config_json = serde_json::to_string(&json!({
                "discord_bot_token": bot_token.trim(),
                "discord_allowed_users": allowed_users,
                "discord_owner_bind_code": bind_code,
            }))
            .map_err(|e| e.to_string())?;
            env.push(("GALLEY_DISCORD_CONFIG_JSON".into(), config_json));
            Ok(OwnerBindingContext {
                owner_open_id: owner_user_id,
                bind_code,
            })
        }
        platform => match channel_spec(platform) {
            Some(spec) => append_channel_env(spec, env).await,
            // WeChat pairs by QR code inside its own runner, so it gets
            // no config env and no owner binding.
            None => Ok(OwnerBindingContext::default()),
        },
    }
}

/// The spawn-env entries [`append_platform_env`] puts a channel
/// credential in, and the credential's key in each JSON. The runner
/// (`runner/managed_im_supervisor.py`, `SECRET_CONFIG_FIELDS`) masks the
/// same set in its log and status lines; Core masks it in what reaches it
/// past the runner (the child's raw stderr).
const CREDENTIAL_ENV_FIELDS: &[(&str, &str)] = &[
    ("GALLEY_FEISHU_CONFIG_JSON", "fs_app_secret"),
    ("GALLEY_TELEGRAM_CONFIG_JSON", "tg_bot_token"),
    ("GALLEY_DISCORD_CONFIG_JSON", "discord_bot_token"),
    ("GALLEY_QQ_CONFIG_JSON", "qq_app_secret"),
    ("GALLEY_DINGTALK_CONFIG_JSON", "dingtalk_app_secret"),
    ("GALLEY_DINGTALK_CONFIG_JSON", "dingtalk_token"),
    ("GALLEY_DINGTALK_CONFIG_JSON", "dingtalk_aes_key"),
    ("GALLEY_WECOM_CONFIG_JSON", "wecom_app_secret"),
    ("GALLEY_WECOM_CONFIG_JSON", "wecom_token"),
    ("GALLEY_WECOM_CONFIG_JSON", "wecom_aes_key"),
];
/// Shorter strings are not credentials; masking them would garble text.
const CREDENTIAL_MIN_CHARS: usize = 8;
const CREDENTIAL_KEPT_TAIL: usize = 4;

/// The channel credentials in a supervisor's spawn env, longest first
/// (a credential containing another is masked whole).
pub(super) fn spawn_env_credentials(env: &[(String, String)]) -> Vec<String> {
    let mut credentials: Vec<String> = Vec::new();
    for (env_name, key) in CREDENTIAL_ENV_FIELDS {
        let Some((_, raw)) = env.iter().find(|(name, _)| name == env_name) else {
            continue;
        };
        let Ok(config) = serde_json::from_str::<serde_json::Value>(raw) else {
            continue;
        };
        let Some(secret) = config.get(key).and_then(|value| value.as_str()) else {
            continue;
        };
        for candidate in [secret, secret.trim()] {
            if candidate.chars().count() >= CREDENTIAL_MIN_CHARS
                && !credentials.iter().any(|known| known == candidate)
            {
                credentials.push(candidate.to_owned());
            }
        }
    }
    credentials.sort_by_key(|credential| std::cmp::Reverse(credential.len()));
    credentials
}

/// `text` with every credential replaced by `…` plus its last four
/// characters: enough to tell which credential, not enough to use it.
/// python-telegram-bot's `InvalidToken`, for one, quotes the whole token.
pub(super) fn redact_credentials(text: &str, credentials: &[String]) -> String {
    let mut text = text.to_owned();
    for credential in credentials {
        if text.contains(credential.as_str()) {
            let chars: Vec<char> = credential.chars().collect();
            let tail: String = chars[chars.len().saturating_sub(CREDENTIAL_KEPT_TAIL)..]
                .iter()
                .collect();
            text = text.replace(credential.as_str(), &format!("…{tail}"));
        }
    }
    text
}

/// 6-digit pairing code. `RandomState` seeds per-instance from OS
/// entropy — enough for a code that is only shown on the owner's own
/// screen, rate-limited on the bot side, and regenerated per connect.
fn generate_bind_code() -> String {
    use std::hash::{BuildHasher, Hasher};
    let mut hasher = std::collections::hash_map::RandomState::new().build_hasher();
    hasher.write_u128(
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_nanos(),
    );
    format!("{:06}", hasher.finish() % 1_000_000)
}

/// Bound owner from the persisted platform config, for status snapshots
/// of non-running states. None for platforms without owner pairing.
pub(super) async fn pref_owner(platform: &str) -> Option<String> {
    let galley = SqliteGalley::open().await.ok()?;
    match platform {
        FEISHU => read_feishu_config_pref(&galley)
            .await
            .ok()?
            .owner_open_id
            .filter(|s| !s.trim().is_empty()),
        TELEGRAM => read_telegram_config_pref(&galley)
            .await
            .ok()?
            .owner_user_id
            .filter(|s| !s.trim().is_empty()),
        DISCORD => read_discord_config_pref(&galley)
            .await
            .ok()?
            .owner_user_id
            .filter(|s| !s.trim().is_empty()),
        other => {
            let spec = channel_spec(other)?;
            read_channel_config_pref(&galley, spec.config_pref)
                .await
                .ok()?
                .owner_id
                .filter(|s| !s.trim().is_empty())
        }
    }
}

pub(super) async fn persist_owner(platform: &str, owner_id: &str) -> Result<(), String> {
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    match platform {
        FEISHU => {
            let mut pref = read_feishu_config_pref(&galley).await?;
            pref.owner_open_id = Some(owner_id.to_string());
            pref.owner_bound_at = Some(now_iso());
            galley
                .set_pref_json(FEISHU_CONFIG_PREF, json!(pref))
                .await
                .map_err(|e| e.to_string())
        }
        TELEGRAM => {
            let mut pref = read_telegram_config_pref(&galley).await?;
            pref.owner_user_id = Some(owner_id.to_string());
            pref.owner_bound_at = Some(now_iso());
            galley
                .set_pref_json(TELEGRAM_CONFIG_PREF, json!(pref))
                .await
                .map_err(|e| e.to_string())
        }
        DISCORD => {
            let mut pref = read_discord_config_pref(&galley).await?;
            pref.owner_user_id = Some(owner_id.to_string());
            pref.owner_bound_at = Some(now_iso());
            galley
                .set_pref_json(DISCORD_CONFIG_PREF, json!(pref))
                .await
                .map_err(|e| e.to_string())
        }
        other => {
            let spec = channel_spec(other)
                .ok_or_else(|| format!("platform {other} has no owner pairing"))?;
            let mut pref = read_channel_config_pref(&galley, spec.config_pref).await?;
            pref.owner_id = Some(owner_id.to_string());
            pref.owner_bound_at = Some(now_iso());
            galley
                .set_pref_json(spec.config_pref, json!(pref))
                .await
                .map_err(|e| e.to_string())
        }
    }
}

pub(super) async fn clear_owner_pref(platform: &str) -> Result<(), String> {
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    match platform {
        FEISHU => {
            let mut pref = read_feishu_config_pref(&galley).await?;
            pref.owner_open_id = None;
            pref.owner_bound_at = None;
            galley
                .set_pref_json(FEISHU_CONFIG_PREF, json!(pref))
                .await
                .map_err(|e| e.to_string())
        }
        TELEGRAM => {
            let mut pref = read_telegram_config_pref(&galley).await?;
            pref.owner_user_id = None;
            pref.owner_bound_at = None;
            galley
                .set_pref_json(TELEGRAM_CONFIG_PREF, json!(pref))
                .await
                .map_err(|e| e.to_string())
        }
        DISCORD => {
            let mut pref = read_discord_config_pref(&galley).await?;
            pref.owner_user_id = None;
            pref.owner_bound_at = None;
            galley
                .set_pref_json(DISCORD_CONFIG_PREF, json!(pref))
                .await
                .map_err(|e| e.to_string())
        }
        other => {
            let spec = channel_spec(other)
                .ok_or_else(|| format!("platform {other} has no owner pairing"))?;
            let mut pref = read_channel_config_pref(&galley, spec.config_pref).await?;
            pref.owner_id = None;
            pref.owner_bound_at = None;
            galley
                .set_pref_json(spec.config_pref, json!(pref))
                .await
                .map_err(|e| e.to_string())
        }
    }
}

pub(super) async fn feishu_config_ready() -> bool {
    read_feishu_im_config()
        .await
        .map(|config| !config.app_id.trim().is_empty() && config.has_app_secret)
        .unwrap_or(false)
}

async fn read_feishu_im_config() -> Result<FeishuImConfig, String> {
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    read_feishu_im_config_with(&galley).await
}

async fn read_feishu_im_config_with(galley: &SqliteGalley) -> Result<FeishuImConfig, String> {
    let pref = read_feishu_config_pref(galley).await?;
    Ok(FeishuImConfig {
        app_id: pref.app_id,
        has_app_secret: feishu_has_secret(galley).await,
        updated_at: pref.updated_at,
        owner_open_id: pref.owner_open_id.filter(|s| !s.trim().is_empty()),
        owner_bound_at: pref.owner_bound_at,
    })
}

async fn read_feishu_config_pref(galley: &SqliteGalley) -> Result<FeishuConfigPref, String> {
    let value = galley
        .get_pref_json(FEISHU_CONFIG_PREF)
        .await
        .map_err(|e| e.to_string())?;
    Ok(value
        .and_then(|value| serde_json::from_value(value).ok())
        .unwrap_or_default())
}

async fn feishu_has_secret(galley: &SqliteGalley) -> bool {
    credential_store::get_secret(galley, FEISHU_SECRET_REF)
        .await
        .map(|secret| !secret.trim().is_empty())
        .unwrap_or(false)
}

pub(super) async fn telegram_config_ready() -> bool {
    let Ok(galley) = SqliteGalley::open().await else {
        return false;
    };
    telegram_has_token(&galley).await
}

async fn read_telegram_im_config_with(galley: &SqliteGalley) -> Result<TelegramImConfig, String> {
    let pref = read_telegram_config_pref(galley).await?;
    Ok(TelegramImConfig {
        has_bot_token: telegram_has_token(galley).await,
        updated_at: pref.updated_at,
        owner_user_id: pref.owner_user_id.filter(|s| !s.trim().is_empty()),
        owner_bound_at: pref.owner_bound_at,
    })
}

async fn read_telegram_config_pref(galley: &SqliteGalley) -> Result<TelegramConfigPref, String> {
    let value = galley
        .get_pref_json(TELEGRAM_CONFIG_PREF)
        .await
        .map_err(|e| e.to_string())?;
    Ok(value
        .and_then(|value| serde_json::from_value(value).ok())
        .unwrap_or_default())
}

async fn telegram_has_token(galley: &SqliteGalley) -> bool {
    credential_store::get_secret(galley, TELEGRAM_TOKEN_REF)
        .await
        .map(|token| !token.trim().is_empty())
        .unwrap_or(false)
}

pub(super) async fn discord_config_ready() -> bool {
    let Ok(galley) = SqliteGalley::open().await else {
        return false;
    };
    discord_has_token(&galley).await
}

async fn read_discord_im_config_with(galley: &SqliteGalley) -> Result<DiscordImConfig, String> {
    let pref = read_discord_config_pref(galley).await?;
    Ok(DiscordImConfig {
        has_bot_token: discord_has_token(galley).await,
        updated_at: pref.updated_at,
        owner_user_id: pref.owner_user_id.filter(|s| !s.trim().is_empty()),
        owner_bound_at: pref.owner_bound_at,
    })
}

async fn read_discord_config_pref(galley: &SqliteGalley) -> Result<DiscordConfigPref, String> {
    let value = galley
        .get_pref_json(DISCORD_CONFIG_PREF)
        .await
        .map_err(|e| e.to_string())?;
    Ok(value
        .and_then(|value| serde_json::from_value(value).ok())
        .unwrap_or_default())
}

async fn discord_has_token(galley: &SqliteGalley) -> bool {
    credential_store::get_secret(galley, DISCORD_TOKEN_REF)
        .await
        .map(|token| !token.trim().is_empty())
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bind_code_is_six_digits() {
        for _ in 0..20 {
            let code = generate_bind_code();
            assert_eq!(code.len(), 6);
            assert!(code.chars().all(|c| c.is_ascii_digit()), "code: {code}");
        }
    }

    #[test]
    fn telegram_config_pref_deserializes_defaults() {
        let empty: TelegramConfigPref = serde_json::from_str("{}").expect("parse empty pref");
        assert!(empty.owner_user_id.is_none());
        assert!(empty.owner_bound_at.is_none());
    }

    #[test]
    fn discord_config_pref_deserializes_defaults() {
        let empty: DiscordConfigPref = serde_json::from_str("{}").expect("parse empty pref");
        assert!(empty.owner_user_id.is_none());
        assert!(empty.owner_bound_at.is_none());
    }

    #[test]
    fn discord_config_pref_round_trips_owner_binding() {
        // The owner survives a token change, so the pref — not the
        // credential store — is what carries the binding across saves.
        let pref = DiscordConfigPref {
            updated_at: Some("2026-08-13T00:00:00Z".into()),
            owner_user_id: Some("123456789012345678".into()),
            owner_bound_at: Some("2026-08-13T00:00:01Z".into()),
        };
        let encoded = serde_json::to_string(&pref).expect("encode pref");
        assert!(encoded.contains("ownerUserId"));
        let decoded: DiscordConfigPref = serde_json::from_str(&encoded).expect("decode pref");
        assert_eq!(decoded.owner_user_id.as_deref(), Some("123456789012345678"));
        assert_eq!(
            decoded.owner_bound_at.as_deref(),
            Some("2026-08-13T00:00:01Z")
        );
    }

    fn credential_env() -> Vec<(String, String)> {
        // Built the way `append_platform_env` builds them.
        vec![
            ("GALLEY_IM_PLATFORM".into(), "telegram".into()),
            (
                "GALLEY_TELEGRAM_CONFIG_JSON".into(),
                serde_json::to_string(&json!({
                    "tg_bot_token": "123456789:AAFakeTelegramTokenForGalleyTestswXyZ",
                    "tg_allowed_users": Vec::<String>::new(),
                    "tg_owner_bind_code": "123456",
                }))
                .expect("encode telegram config"),
            ),
            (
                "GALLEY_FEISHU_CONFIG_JSON".into(),
                serde_json::to_string(&json!({
                    "fs_app_id": "cli_a1b2c3d4e5",
                    "fs_app_secret": " fakeFeishuAppSecretForTestsf5ec ",
                }))
                .expect("encode feishu config"),
            ),
            (
                "GALLEY_DISCORD_CONFIG_JSON".into(),
                serde_json::to_string(&json!({ "discord_bot_token": "short" }))
                    .expect("encode discord config"),
            ),
        ]
    }

    #[test]
    fn spawn_env_credentials_collects_each_channel_secret() {
        let credentials = spawn_env_credentials(&credential_env());
        assert_eq!(
            credentials,
            vec![
                "123456789:AAFakeTelegramTokenForGalleyTestswXyZ".to_string(),
                " fakeFeishuAppSecretForTestsf5ec ".to_string(),
                "fakeFeishuAppSecretForTestsf5ec".to_string(),
            ]
        );
        // The app id, the pairing code and a too-short value are not
        // credentials; a malformed config is skipped, not fatal.
        let malformed = vec![("GALLEY_TELEGRAM_CONFIG_JSON".to_string(), "{".to_string())];
        assert!(spawn_env_credentials(&malformed).is_empty());
    }

    #[test]
    fn redact_credentials_keeps_only_the_last_four_characters() {
        let credentials = spawn_env_credentials(&credential_env());
        let line = concat!(
            "telegram.error.InvalidToken: The token ",
            "`123456789:AAFakeTelegramTokenForGalleyTestswXyZ` was rejected by the server."
        );
        assert_eq!(
            redact_credentials(line, &credentials),
            "telegram.error.InvalidToken: The token `…wXyZ` was rejected by the server."
        );
        assert_eq!(
            redact_credentials("secret=fakeFeishuAppSecretForTestsf5ec;", &credentials),
            "secret=…f5ec;"
        );
        assert_eq!(
            redact_credentials("short 123456", &credentials),
            "short 123456"
        );
    }

    #[test]
    fn feishu_config_pref_deserializes_without_owner_fields() {
        // Prefs written before owner binding shipped must load cleanly.
        let old = r#"{"appId":"cli_a1b2","updatedAt":"2026-06-01T00:00:00Z"}"#;
        let pref: FeishuConfigPref = serde_json::from_str(old).expect("parse old pref");
        assert_eq!(pref.app_id, "cli_a1b2");
        assert!(pref.owner_open_id.is_none());
        assert!(pref.owner_bound_at.is_none());
    }
}
// ---------------------------------------------------------------------------
// QQ / DingTalk / WeCom
//
// The three channels added in v1.4 share one shape: an app id and app
// secret, plus the token / AES key their callback transport signs with.
// They differ only in which fields the gateway insists on, so one spec
// table drives validation, persistence, spawn env and the GUI cards.
// ---------------------------------------------------------------------------

/// Everything the shared channel code needs to know about one platform.
#[derive(Debug, Clone, Copy)]
pub(super) struct ChannelSpec {
    pub platform: &'static str,
    /// Spawn-env variable carrying the JSON the runner reads.
    pub env_name: &'static str,
    /// Prefix of every key inside that JSON (`qq_app_id`, ...).
    pub json_prefix: &'static str,
    pub config_pref: &'static str,
    pub secret_ref: &'static str,
    pub token_ref: Option<&'static str>,
    pub aes_key_ref: Option<&'static str>,
    /// Field names in the order the GUI shows them. A blank one is
    /// reported as `IM_MISSING_FIELD: <name>`.
    pub required: &'static [&'static str],
    /// Transport used when the stored config names none.
    pub default_mode: &'static str,
}

/// DingTalk and WeCom sign callbacks, so they insist on a token and an
/// AES key; QQ's websocket transport only needs the app pair.
const CHANNEL_SPECS: [ChannelSpec; 3] = [
    ChannelSpec {
        platform: QQ,
        env_name: "GALLEY_QQ_CONFIG_JSON",
        json_prefix: "qq",
        config_pref: QQ_CONFIG_PREF,
        secret_ref: QQ_SECRET_REF,
        token_ref: None,
        aes_key_ref: None,
        required: &["appId", "appSecret"],
        default_mode: "websocket",
    },
    ChannelSpec {
        platform: DINGTALK,
        env_name: "GALLEY_DINGTALK_CONFIG_JSON",
        json_prefix: "dingtalk",
        config_pref: DINGTALK_CONFIG_PREF,
        secret_ref: DINGTALK_SECRET_REF,
        token_ref: Some(DINGTALK_TOKEN_REF),
        aes_key_ref: Some(DINGTALK_AES_KEY_REF),
        required: &["appId", "appSecret", "token", "aesKey"],
        default_mode: "websocket",
    },
    ChannelSpec {
        platform: WECOM,
        env_name: "GALLEY_WECOM_CONFIG_JSON",
        json_prefix: "wecom",
        config_pref: WECOM_CONFIG_PREF,
        secret_ref: WECOM_SECRET_REF,
        token_ref: Some(WECOM_TOKEN_REF),
        aes_key_ref: Some(WECOM_AES_KEY_REF),
        required: &["appId", "appSecret", "token", "aesKey"],
        default_mode: "webhook",
    },
];

pub(super) fn channel_spec(platform: &str) -> Option<&'static ChannelSpec> {
    CHANNEL_SPECS.iter().find(|spec| spec.platform == platform)
}

/// A validation failure carrying a stable code the GUI maps to a line of
/// copy, plus the offending field so the card can point at the right box.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct ChannelConfigError {
    pub code: &'static str,
    pub field: Option<&'static str>,
}

impl ChannelConfigError {
    pub(super) fn missing(field: &'static str) -> Self {
        Self {
            code: "IM_MISSING_FIELD",
            field: Some(field),
        }
    }

    pub(super) fn auth_failed() -> Self {
        Self {
            code: "IM_AUTH_FAILED",
            field: None,
        }
    }

    pub(super) fn unsupported() -> Self {
        Self {
            code: "IM_PLATFORM_UNSUPPORTED",
            field: None,
        }
    }
}

impl std::fmt::Display for ChannelConfigError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self.field {
            Some(field) => write!(f, "{}: {}", self.code, field),
            None => write!(f, "{}", self.code),
        }
    }
}

/// The four values a channel config can carry, as typed by the user
/// (blank means "not provided").
#[derive(Debug, Clone, Copy, Default)]
pub(super) struct ChannelFieldValues<'a> {
    pub app_id: &'a str,
    pub app_secret: &'a str,
    pub token: &'a str,
    pub aes_key: &'a str,
}

/// The first required field that is blank, per the platform's spec.
pub(super) fn validate_channel_fields(
    platform: &str,
    values: &ChannelFieldValues<'_>,
) -> Result<(), ChannelConfigError> {
    let spec = channel_spec(platform).ok_or_else(ChannelConfigError::unsupported)?;
    for field in spec.required {
        let value = match *field {
            "appId" => values.app_id,
            "appSecret" => values.app_secret,
            "token" => values.token,
            "aesKey" => values.aes_key,
            other => {
                debug_assert!(false, "unknown required channel field {other}");
                ""
            }
        };
        if value.trim().is_empty() {
            return Err(ChannelConfigError::missing(field));
        }
    }
    Ok(())
}

/// `webhook` / `websocket` only; anything else falls back to the spec's
/// default rather than silently spawning an unknown transport.
pub(super) fn normalize_mode(spec: &ChannelSpec, mode: Option<&str>) -> String {
    match mode.map(str::trim) {
        Some("webhook") => "webhook".into(),
        Some("websocket") => "websocket".into(),
        _ => spec.default_mode.into(),
    }
}

/// Persisted channel prefs. Secrets never live here — they go to the
/// encrypted store, which is why the pref only carries the app id and the
/// non-secret extras.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct ChannelConfigPref {
    #[serde(default)]
    app_id: String,
    #[serde(default)]
    mode: Option<String>,
    #[serde(default)]
    allow_users: Vec<String>,
    /// Bot-scoped owner (QQ/DingTalk/WeCom user id), same semantics as
    /// Telegram: Some = locked to that user, None = awaiting pairing.
    #[serde(default)]
    owner_id: Option<String>,
    #[serde(default)]
    owner_bound_at: Option<String>,
    #[serde(default)]
    updated_at: Option<String>,
}

async fn read_channel_config_pref(
    galley: &SqliteGalley,
    pref_key: &str,
) -> Result<ChannelConfigPref, String> {
    let raw = galley
        .get_pref_json(pref_key)
        .await
        .map_err(|e| e.to_string())?;
    match raw {
        Some(value) => serde_json::from_value(value).map_err(|e| e.to_string()),
        None => Ok(ChannelConfigPref::default()),
    }
}

async fn stored_secret(galley: &SqliteGalley, reference: Option<&str>) -> String {
    let Some(reference) = reference else {
        return String::new();
    };
    credential_store::get_secret(galley, reference)
        .await
        .unwrap_or_default()
}

/// What the GUI shows for one channel. Secrets are reduced to flags: the
/// panel must be able to say "stored" without ever holding the value.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelImConfig {
    pub platform: String,
    pub app_id: String,
    pub mode: String,
    pub allow_users: Vec<String>,
    pub has_app_secret: bool,
    pub has_token: bool,
    pub has_aes_key: bool,
    pub updated_at: Option<String>,
    pub owner_id: Option<String>,
    pub owner_bound_at: Option<String>,
}

impl ChannelImConfig {
    fn from_parts(
        spec: &ChannelSpec,
        pref: ChannelConfigPref,
        app_secret: &str,
        token: &str,
        aes_key: &str,
    ) -> Self {
        Self {
            platform: spec.platform.to_string(),
            app_id: pref.app_id,
            mode: normalize_mode(spec, pref.mode.as_deref()),
            allow_users: pref.allow_users,
            has_app_secret: !app_secret.trim().is_empty(),
            has_token: !token.trim().is_empty(),
            has_aes_key: !aes_key.trim().is_empty(),
            updated_at: pref.updated_at,
            owner_id: pref.owner_id,
            owner_bound_at: pref.owner_bound_at,
        }
    }
}

/// The card's save payload. A blank secret means "keep the stored one" —
/// the GUI never receives the value, so it cannot send it back.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveChannelImConfigInput {
    #[serde(default)]
    pub app_id: String,
    #[serde(default)]
    pub app_secret: Option<String>,
    #[serde(default)]
    pub token: Option<String>,
    #[serde(default)]
    pub aes_key: Option<String>,
    #[serde(default)]
    pub mode: Option<String>,
    #[serde(default)]
    pub allow_users: Option<Vec<String>>,
}

pub async fn get_channel_im_config(platform: &str) -> Result<ChannelImConfig, String> {
    let spec = channel_spec(platform).ok_or_else(|| ChannelConfigError::unsupported().to_string())?;
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    let pref = read_channel_config_pref(&galley, spec.config_pref).await?;
    let app_secret = stored_secret(&galley, Some(spec.secret_ref)).await;
    let token = stored_secret(&galley, spec.token_ref).await;
    let aes_key = stored_secret(&galley, spec.aes_key_ref).await;
    Ok(ChannelImConfig::from_parts(spec, pref, &app_secret, &token, &aes_key))
}

pub async fn save_channel_im_config(
    platform: &str,
    input: SaveChannelImConfigInput,
) -> Result<ChannelImConfig, String> {
    let spec = channel_spec(platform).ok_or_else(|| ChannelConfigError::unsupported().to_string())?;
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    let mut pref = read_channel_config_pref(&galley, spec.config_pref).await?;

    // Merge: what the user typed wins, otherwise what is already stored.
    let app_id = input.app_id.trim().to_string();
    let app_secret = match input.app_secret.as_deref().map(str::trim) {
        Some(value) if !value.is_empty() => value.to_string(),
        _ => stored_secret(&galley, Some(spec.secret_ref)).await,
    };
    let token = match input.token.as_deref().map(str::trim) {
        Some(value) if !value.is_empty() => value.to_string(),
        _ => stored_secret(&galley, spec.token_ref).await,
    };
    let aes_key = match input.aes_key.as_deref().map(str::trim) {
        Some(value) if !value.is_empty() => value.to_string(),
        _ => stored_secret(&galley, spec.aes_key_ref).await,
    };

    // Validate the merged state, so re-saving a partial form whose
    // secrets are already stored does not fail.
    validate_channel_fields(
        platform,
        &ChannelFieldValues {
            app_id: &app_id,
            app_secret: &app_secret,
            token: &token,
            aes_key: &aes_key,
        },
    )
    .map_err(|e| e.to_string())?;

    if let Some(value) = input.app_secret.as_deref().map(str::trim) {
        if !value.is_empty() {
            credential_store::set_secret(&galley, spec.secret_ref, value)
                .await
                .map_err(|e| e.to_string())?;
        }
    }
    for (provided, reference) in [
        (input.token.as_deref().map(str::trim), spec.token_ref),
        (input.aes_key.as_deref().map(str::trim), spec.aes_key_ref),
    ] {
        if let (Some(value), Some(reference)) = (provided, reference) {
            if !value.is_empty() {
                credential_store::set_secret(&galley, reference, value)
                    .await
                    .map_err(|e| e.to_string())?;
            }
        }
    }

    pref.app_id = app_id;
    pref.mode = Some(normalize_mode(spec, input.mode.as_deref().or(pref.mode.as_deref())));
    if let Some(allow_users) = input.allow_users {
        pref.allow_users = allow_users
            .into_iter()
            .map(|user| user.trim().to_string())
            .filter(|user| !user.is_empty())
            .collect();
    }
    pref.updated_at = Some(now_iso());
    let stored = pref.clone();
    galley
        .set_pref_json(spec.config_pref, json!(pref))
        .await
        .map_err(|e| e.to_string())?;

    let app_secret = stored_secret(&galley, Some(spec.secret_ref)).await;
    let token = stored_secret(&galley, spec.token_ref).await;
    let aes_key = stored_secret(&galley, spec.aes_key_ref).await;
    Ok(ChannelImConfig::from_parts(spec, stored, &app_secret, &token, &aes_key))
}

/// True when the channel has every credential its spec requires, so the
/// GUI can offer "Connect" instead of "Finish setup".
pub async fn channel_config_ready(platform: &str) -> bool {
    let Some(spec) = channel_spec(platform) else {
        return false;
    };
    let Ok(galley) = SqliteGalley::open().await else {
        return false;
    };
    let Ok(pref) = read_channel_config_pref(&galley, spec.config_pref).await else {
        return false;
    };
    // Secrets live in the credential store, not in the pref, so readiness
    // is decided by the stored secret being present and non-empty.
    let secret_present = credential_store::get_secret(&galley, spec.secret_ref)
        .await
        .map(|value| !value.trim().is_empty())
        .unwrap_or(false);
    if !secret_present {
        return false;
    }
    let token_ready = match spec.token_ref {
        None => true,
        Some(reference) => credential_store::get_secret(&galley, reference)
            .await
            .map(|value| !value.trim().is_empty())
            .unwrap_or(false),
    };
    let aes_ready = match spec.aes_key_ref {
        None => true,
        Some(reference) => credential_store::get_secret(&galley, reference)
            .await
            .map(|value| !value.trim().is_empty())
            .unwrap_or(false),
    };
    !pref.app_id.trim().is_empty() && token_ready && aes_ready
}

pub async fn delete_channel_im_config(platform: &str) -> Result<(), String> {
    let spec = channel_spec(platform).ok_or_else(|| ChannelConfigError::unsupported().to_string())?;
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    for reference in [
        Some(spec.secret_ref),
        spec.token_ref,
        spec.aes_key_ref,
    ]
    .into_iter()
    .flatten()
    {
        let _ = credential_store::delete_secret(&galley, reference).await;
    }
    // There is no pref delete API; an empty pref is the same state a fresh
    // install has and it keeps `read_channel_config_pref` total.
    galley
        .set_pref_json(spec.config_pref, json!(ChannelConfigPref::default()))
        .await
        .map_err(|e| e.to_string())
}

/// Build the spawn env for one of the shared channels and report the
/// owner binding the supervisor line will announce.
async fn append_channel_env(
    spec: &ChannelSpec,
    env: &mut Vec<(String, String)>,
) -> Result<OwnerBindingContext, String> {
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    let pref = read_channel_config_pref(&galley, spec.config_pref).await?;
    let app_secret = stored_secret(&galley, Some(spec.secret_ref)).await;
    let token = stored_secret(&galley, spec.token_ref).await;
    let aes_key = stored_secret(&galley, spec.aes_key_ref).await;

    validate_channel_fields(
        spec.platform,
        &ChannelFieldValues {
            app_id: &pref.app_id,
            app_secret: &app_secret,
            token: &token,
            aes_key: &aes_key,
        },
    )
    .map_err(|e| e.to_string())?;

    let owner_id = pref
        .owner_id
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned);
    let bind_code = if owner_id.is_none() {
        Some(generate_bind_code())
    } else {
        None
    };
    // Empty allow-list + a pairing code means "locked, never public" —
    // the same owner-locked default as Feishu / Telegram / Discord.
    let allowed_users: Vec<&String> = owner_id.iter().collect();
    let prefix = spec.json_prefix;
    let mut config = serde_json::Map::new();
    config.insert(format!("{prefix}_app_id"), json!(pref.app_id.trim()));
    config.insert(format!("{prefix}_app_secret"), json!(app_secret.trim()));
    config.insert(format!("{prefix}_token"), json!(token.trim()));
    config.insert(format!("{prefix}_aes_key"), json!(aes_key.trim()));
    config.insert(format!("{prefix}_mode"), json!(normalize_mode(spec, pref.mode.as_deref())));
    config.insert(format!("{prefix}_allowed_users"), json!(allowed_users));
    config.insert(format!("{prefix}_owner_bind_code"), json!(bind_code));
    env.push((
        spec.env_name.into(),
        serde_json::Value::Object(config).to_string(),
    ));
    Ok(OwnerBindingContext {
        owner_open_id: owner_id,
        bind_code,
    })
}

// ---------------------------------------------------------------------------
// Live credential probe (`im_test_connection`).
//
// The cheapest authenticated call every one of these platforms offers is its
// access-token mint, so a successful mint IS the test: it proves the app id /
// secret pair is real and enabled without touching a user-visible API. The
// request shape and the response reading are pure data + pure functions, so
// the GUIs's whole error surface is unit-testable without a network, and the
// response body is never echoed back — a success payload carries the token.
// ---------------------------------------------------------------------------

const PROBE_TIMEOUT_SECS: u64 = 10;

/// Verdict of one live probe, shaped for the card's inline result line.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ChannelTestResult {
    pub ok: bool,
    /// Vendor error code (`errcode` / `code`); absent when the mint worked.
    pub code: Option<String>,
    /// One line for the card. Never carries a secret or the raw body.
    pub message: String,
    /// The endpoint that answered, so a wrong app type is visible.
    pub endpoint: String,
}

/// One authenticated token mint: URL, optional query, optional JSON body.
/// GET when `body` is None (WeCom passes the pair as query params).
struct ProbePlan {
    endpoint: &'static str,
    query: Vec<(&'static str, String)>,
    body: Option<serde_json::Value>,
}

fn probe_plan(platform: &str, app_id: &str, app_secret: &str) -> Option<ProbePlan> {
    match platform {
        // Corpid + corpsecret as query params, answered with errcode.
        WECOM => Some(ProbePlan {
            endpoint: "https://qyapi.weixin.qq.com/cgi-bin/gettoken",
            query: vec![
                ("corpid", app_id.to_owned()),
                ("corpsecret", app_secret.to_owned()),
            ],
            body: None,
        }),
        // New-style OAuth2: appKey / appSecret in the body.
        DINGTALK => Some(ProbePlan {
            endpoint: "https://api.dingtalk.com/v1.0/oauth2/accessToken",
            query: Vec::new(),
            body: Some(json!({ "appKey": app_id, "appSecret": app_secret })),
        }),
        // QQ bot: app id + client secret, access_token back.
        QQ => Some(ProbePlan {
            endpoint: "https://bots.qq.com/app/getAppAccessToken",
            query: Vec::new(),
            body: Some(json!({ "appId": app_id, "clientSecret": app_secret })),
        }),
        _ => None,
    }
}

/// Where each platform keeps the minted token in its success payload.
fn token_key(platform: &str) -> &'static str {
    match platform {
        DINGTALK => "accessToken",
        _ => "access_token",
    }
}

/// Read a token-mint response as the card's verdict. Pure: every vendor
/// error shape below is asserted by a unit test. The body is parsed, never
/// echoed — a success payload carries the token itself.
fn interpret_probe(
    platform: &str,
    endpoint: &str,
    http_status: u16,
    body: &str,
) -> ChannelTestResult {
    let fail = |code: Option<String>, message: String| ChannelTestResult {
        ok: false,
        code,
        message,
        endpoint: endpoint.to_owned(),
    };

    let payload: serde_json::Value = match serde_json::from_str(body) {
        Ok(value) => value,
        Err(_) => {
            return fail(
                Some(format!("HTTP {http_status}")),
                "Unexpected response from the platform; check the network and retry".into(),
            )
        }
    };

    // WeCom answers 200 with `errcode`; DingTalk / QQ use `code`.
    let errcode = payload.get("errcode").and_then(|v| v.as_i64()).unwrap_or(0);
    let vendor_code = payload
        .get("code")
        .filter(|value| !value.is_null())
        .map(|value| match value {
            serde_json::Value::String(text) => text.clone(),
            other => other.to_string(),
        });
    let vendor_message = payload
        .get("errmsg")
        .or_else(|| payload.get("message"))
        .and_then(|value| value.as_str())
        .unwrap_or("")
        .trim()
        .to_owned();

    if errcode != 0 {
        return fail(
            Some(errcode.to_string()),
            if vendor_message.is_empty() {
                format!("Rejected by the platform (errcode {errcode})")
            } else {
                format!("Rejected by the platform: {vendor_message}")
            },
        );
    }

    let token = payload
        .get(token_key(platform))
        .and_then(|value| value.as_str())
        .unwrap_or("")
        .trim()
        .to_owned();
    if !token.is_empty() {
        return ChannelTestResult {
            ok: true,
            code: None,
            message: "Credentials accepted by the platform".into(),
            endpoint: endpoint.to_owned(),
        };
    }

    // No token and no errcode: the vendor refused without a code (or the
    // HTTP layer did). A vendor code means "rejected" — say so in the
    // platform's own words; otherwise the honest line is that no token came
    // back, because "ok" as a message would read like a pass.
    let code = vendor_code
        .clone()
        .or_else(|| (!(200..300).contains(&http_status)).then(|| format!("HTTP {http_status}")));
    let message = if vendor_code.is_some() && !vendor_message.is_empty() {
        format!("Rejected by the platform: {vendor_message}")
    } else {
        format!("No access token returned (HTTP {http_status})")
    };
    fail(code, message)
}

/// Mint an access token with the stored credentials — the "test connection"
/// button. Missing credentials come back as the same stable
/// `IM_MISSING_FIELD: <name>` code the save path uses, so the card can point
/// at the offending box without inventing a second error vocabulary.
pub async fn test_channel_connection(platform: &str) -> Result<ChannelTestResult, String> {
    let spec = channel_spec(platform).ok_or_else(|| ChannelConfigError::unsupported().to_string())?;
    let galley = SqliteGalley::open().await.map_err(|e| e.to_string())?;
    let pref = read_channel_config_pref(&galley, spec.config_pref).await?;
    let app_id = pref.app_id.trim().to_owned();
    let app_secret = stored_secret(&galley, Some(spec.secret_ref)).await;
    let app_secret = app_secret.trim();

    if app_id.is_empty() {
        return Err(ChannelConfigError::missing("appId").to_string());
    }
    if app_secret.is_empty() {
        return Err(ChannelConfigError::missing("appSecret").to_string());
    }

    let plan = probe_plan(platform, &app_id, app_secret)
        .ok_or_else(|| ChannelConfigError::unsupported().to_string())?;
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(PROBE_TIMEOUT_SECS))
        .build()
        .map_err(|e| format!("IM_PROBE_CLIENT: {e}"))?;

    let mut request = if plan.body.is_some() {
        client.post(plan.endpoint)
    } else {
        client.get(plan.endpoint)
    };
    if !plan.query.is_empty() {
        request = request.query(&plan.query);
    }
    if let Some(body) = &plan.body {
        request = request.json(body);
    }

    let response = request
        .send()
        .await
        .map_err(|e| format!("IM_PROBE_NETWORK: {e}"))?;
    let status = response.status().as_u16();
    let body = response
        .text()
        .await
        .map_err(|e| format!("IM_PROBE_READ: {e}"))?;
    Ok(interpret_probe(platform, plan.endpoint, status, &body))
}

#[cfg(test)]
mod channel_tests {
    use super::*;

    fn values<'a>(app_id: &'a str, app_secret: &'a str, token: &'a str, aes_key: &'a str) -> ChannelFieldValues<'a> {
        ChannelFieldValues {
            app_id,
            app_secret,
            token,
            aes_key,
        }
    }

    #[test]
    fn qq_needs_only_the_app_pair() {
        assert_eq!(validate_channel_fields(QQ, &values("id", "secret", "", "")), Ok(()));
        assert_eq!(
            validate_channel_fields(QQ, &values("id", "secret", "tok", "aes")),
            Ok(()),
            "extra fields are ignored, not rejected"
        );
    }

    #[test]
    fn qq_reports_the_missing_app_id_by_name() {
        let err = validate_channel_fields(QQ, &values("  ", "secret", "", "")).unwrap_err();
        assert_eq!(err.code, "IM_MISSING_FIELD");
        assert_eq!(err.field, Some("appId"));
        assert_eq!(err.to_string(), "IM_MISSING_FIELD: appId");
    }

    #[test]
    fn dingtalk_insists_on_token_and_aes_key() {
        let missing_token = validate_channel_fields(DINGTALK, &values("id", "secret", "", "aes")).unwrap_err();
        assert_eq!(missing_token.field, Some("token"));

        let missing_aes = validate_channel_fields(DINGTALK, &values("id", "secret", "tok", " ")).unwrap_err();
        assert_eq!(missing_aes.field, Some("aesKey"));

        assert_eq!(
            validate_channel_fields(DINGTALK, &values("id", "secret", "tok", "aes")),
            Ok(())
        );
    }

    #[test]
    fn wecom_reports_its_own_missing_field() {
        let err = validate_channel_fields(WECOM, &values("id", "", "tok", "aes")).unwrap_err();
        assert_eq!(err.field, Some("appSecret"));
    }

    #[test]
    fn unknown_platform_is_unsupported_not_missing_a_field() {
        let err = validate_channel_fields("slack", &values("id", "secret", "", "")).unwrap_err();
        assert_eq!(err.code, "IM_PLATFORM_UNSUPPORTED");
        assert_eq!(err.field, None);
        assert_eq!(err.to_string(), "IM_PLATFORM_UNSUPPORTED");
    }

    #[test]
    fn modes_normalize_to_the_two_known_transports() {
        let qq = channel_spec(QQ).expect("qq spec");
        assert_eq!(normalize_mode(qq, None), "websocket");
        assert_eq!(normalize_mode(qq, Some("webhook")), "webhook");
        assert_eq!(normalize_mode(qq, Some(" carrier-pigeon ")), "websocket");

        let wecom = channel_spec(WECOM).expect("wecom spec");
        assert_eq!(normalize_mode(wecom, None), "webhook");
        assert_eq!(normalize_mode(wecom, Some("websocket")), "websocket");
    }

    #[test]
    fn the_three_channels_have_distinct_env_names_and_pref_keys() {
        assert_eq!(CHANNEL_SPECS.len(), 3);
        for (index, spec) in CHANNEL_SPECS.iter().enumerate() {
            assert_eq!(channel_spec(spec.platform).map(|s| s.platform), Some(spec.platform));
            assert!(!spec.required.is_empty());
            for other in CHANNEL_SPECS.iter().skip(index + 1) {
                assert_ne!(spec.env_name, other.env_name);
                assert_ne!(spec.config_pref, other.config_pref);
                assert_ne!(spec.json_prefix, other.json_prefix);
            }
        }
        assert!(channel_spec("wechat").is_none());
    }

    #[test]
    fn every_channel_secret_is_masked_in_the_spawn_env() {
        for spec in CHANNEL_SPECS.iter() {
            let masked: Vec<&str> = CREDENTIAL_ENV_FIELDS
                .iter()
                .filter(|(env_name, _)| *env_name == spec.env_name)
                .map(|(_, key)| *key)
                .collect();
            assert!(masked.contains(&format!("{}_app_secret", spec.json_prefix).as_str()) || {
                // format! borrows a temporary; re-check without it
                let key = format!("{}_app_secret", spec.json_prefix);
                CREDENTIAL_ENV_FIELDS
                    .iter()
                    .any(|(env_name, field)| *env_name == spec.env_name && *field == key.as_str())
            });
            if spec.token_ref.is_some() {
                let key = format!("{}_token", spec.json_prefix);
                assert!(
                    CREDENTIAL_ENV_FIELDS
                        .iter()
                        .any(|(env_name, field)| *env_name == spec.env_name && *field == key.as_str()),
                    "{} token must be masked",
                    spec.platform
                );
            }
            if spec.aes_key_ref.is_some() {
                let key = format!("{}_aes_key", spec.json_prefix);
                assert!(
                    CREDENTIAL_ENV_FIELDS
                        .iter()
                        .any(|(env_name, field)| *env_name == spec.env_name && *field == key.as_str()),
                    "{} aes key must be masked",
                    spec.platform
                );
            }
        }
    }
}

#[cfg(test)]
mod probe_tests {
    use super::*;

    const WECOM_OK: &str =
        r#"{"errcode":0,"errmsg":"ok","access_token":"TOKEN-LEAK-CANARY","expires_in":7200}"#;
    const WECOM_DENIED: &str =
        r#"{"errcode":40013,"errmsg":"invalid corpid, hint: [abc], from ip: 1.2.3.4"}"#;
    const DINGTALK_OK: &str = r#"{"accessToken":"TOKEN-LEAK-CANARY","expireIn":7200}"#;
    const DINGTALK_DENIED: &str =
        r#"{"code":"Forbidden.AccessDenied.AppKeyNotExist","message":"appKey not exist"}"#;
    const QQ_OK: &str = r#"{"access_token":"TOKEN-LEAK-CANARY","expires_in":"7200"}"#;
    const QQ_DENIED: &str = r#"{"code":100016,"message":"invalid appid or secret"}"#;

    #[test]
    fn wecom_token_mint_is_the_pass_signal() {
        let result = interpret_probe(WECOM, "https://qyapi.weixin.qq.com/cgi-bin/gettoken", 200, WECOM_OK);
        assert!(result.ok);
        assert_eq!(result.code, None);
        assert_eq!(result.endpoint, "https://qyapi.weixin.qq.com/cgi-bin/gettoken");
    }

    #[test]
    fn wecom_errcode_is_reported_with_the_vendor_wording() {
        let result = interpret_probe(WECOM, "https://qyapi.weixin.qq.com/cgi-bin/gettoken", 200, WECOM_DENIED);
        assert!(!result.ok);
        assert_eq!(result.code.as_deref(), Some("40013"));
        assert!(result.message.contains("invalid corpid"), "{}", result.message);
    }

    #[test]
    fn dingtalk_and_qq_post_shapes_use_their_own_token_field() {
        let dingtalk = interpret_probe(
            DINGTALK,
            "https://api.dingtalk.com/v1.0/oauth2/accessToken",
            200,
            DINGTALK_OK,
        );
        assert!(dingtalk.ok, "dingtalk reads `accessToken`, not `access_token`");

        let qq = interpret_probe(QQ, "https://bots.qq.com/app/getAppAccessToken", 200, QQ_OK);
        assert!(qq.ok);
    }

    #[test]
    fn vendor_codes_survive_both_string_and_number_shapes() {
        let dingtalk = interpret_probe(
            DINGTALK,
            "https://api.dingtalk.com/v1.0/oauth2/accessToken",
            403,
            DINGTALK_DENIED,
        );
        assert!(!dingtalk.ok);
        assert_eq!(
            dingtalk.code.as_deref(),
            Some("Forbidden.AccessDenied.AppKeyNotExist")
        );
        assert!(dingtalk.message.contains("appKey not exist"));

        let qq = interpret_probe(QQ, "https://bots.qq.com/app/getAppAccessToken", 400, QQ_DENIED);
        assert!(!qq.ok);
        assert_eq!(qq.code.as_deref(), Some("100016"), "numeric codes keep their digits");
        assert!(qq.message.contains("invalid appid"));
    }

    #[test]
    fn the_minted_token_never_reaches_the_gui() {
        // The success payload carries the token; the verdict must not.
        for (platform, body) in [(WECOM, WECOM_OK), (DINGTALK, DINGTALK_OK), (QQ, QQ_OK)] {
            let result = interpret_probe(platform, "https://example.invalid", 200, body);
            assert!(result.ok, "{platform}");
            let rendered = format!("{:?}", result);
            assert!(
                !rendered.contains("TOKEN-LEAK-CANARY"),
                "{platform} leaked the minted token into the verdict"
            );
        }
    }

    #[test]
    fn a_body_that_is_not_json_reports_the_http_status_only() {
        let result = interpret_probe(QQ, "https://bots.qq.com/app/getAppAccessToken", 502, "<html>bad gateway</html>");
        assert!(!result.ok);
        assert_eq!(result.code.as_deref(), Some("HTTP 502"));
        assert!(!result.message.contains("bad gateway"), "raw body stays out of the message");
    }

    #[test]
    fn a_200_without_a_token_is_still_a_failure() {
        let result = interpret_probe(WECOM, "https://qyapi.weixin.qq.com/cgi-bin/gettoken", 200, r#"{"errcode":0,"errmsg":"ok"}"#);
        assert!(!result.ok);
        assert_eq!(result.code, None);
        assert!(result.message.contains("No access token"), "{}", result.message);
    }

    #[test]
    fn each_platform_targets_its_own_token_endpoint() {
        let wecom = probe_plan(WECOM, "corp", "secret").expect("wecom plan");
        assert_eq!(wecom.endpoint, "https://qyapi.weixin.qq.com/cgi-bin/gettoken");
        assert_eq!(
            wecom.query,
            vec![("corpid", "corp".to_owned()), ("corpsecret", "secret".to_owned())],
            "WeCom authenticates by query, not body"
        );
        assert!(wecom.body.is_none(), "a body would make it a POST");

        let dingtalk = probe_plan(DINGTALK, "key", "secret").expect("dingtalk plan");
        assert_eq!(dingtalk.endpoint, "https://api.dingtalk.com/v1.0/oauth2/accessToken");
        assert_eq!(dingtalk.body.as_ref().unwrap()["appKey"], "key");
        assert!(dingtalk.query.is_empty());

        let qq = probe_plan(QQ, "app", "secret").expect("qq plan");
        assert_eq!(qq.endpoint, "https://bots.qq.com/app/getAppAccessToken");
        assert_eq!(qq.body.as_ref().unwrap()["appId"], "app");
        assert!(qq.query.is_empty());

        assert!(probe_plan("sms", "a", "b").is_none(), "unknown platforms have no probe");
    }

    #[test]
    fn the_probe_spec_table_covers_exactly_the_channel_specs() {
        for spec in CHANNEL_SPECS.iter() {
            assert!(
                probe_plan(spec.platform, "id", "secret").is_some(),
                "{} has a config card but no probe",
                spec.platform
            );
        }
    }
}
