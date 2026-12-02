use serde::{Deserialize, Serialize};
use sqlx::Row;
use super::SqliteGalley;
use crate::error::{GalleyError, Result};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentBbsPost {
    pub id: String,
    pub session_id: String,
    pub topic: String,
    pub author: String,
    pub content: String,
    pub created_at: String,
    pub read_by: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentBbsReceipt {
    pub id: String,
    pub read_by: Vec<String>,
}

fn db_error(error: sqlx::Error) -> GalleyError {
    GalleyError::DbUnavailable { message: error.to_string() }
}

impl SqliteGalley {
    pub async fn list_agent_bbs_receipts(&self) -> Result<Vec<AgentBbsReceipt>> {
        let rows = sqlx::query("SELECT post_id, read_by FROM agent_bbs_receipts")
            .fetch_all(&self.pool).await.map_err(db_error)?;
        rows.into_iter().map(|row| {
            let raw: String = row.try_get("read_by").map_err(db_error)?;
            Ok(AgentBbsReceipt {
                id: row.try_get("post_id").map_err(db_error)?,
                read_by: serde_json::from_str(&raw).unwrap_or_default(),
            })
        }).collect()
    }

    pub async fn save_agent_bbs_receipt(&self, id: &str, session_id: &str, topic: &str, reader: &str) -> Result<()> {
        if reader.trim().is_empty() {
            return Err(GalleyError::InvalidArgs { message: "reader is required".into() });
        }
        let mut readers = self.list_agent_bbs_receipts().await?
            .into_iter().find(|receipt| receipt.id == id).map(|receipt| receipt.read_by).unwrap_or_default();
        if !readers.iter().any(|name| name == reader) { readers.push(reader.to_owned()); }
        sqlx::query("INSERT INTO agent_bbs_receipts (post_id, session_id, topic, read_by) VALUES (?, ?, ?, ?) ON CONFLICT(post_id) DO UPDATE SET read_by = excluded.read_by")
            .bind(id).bind(session_id).bind(topic).bind(serde_json::to_string(&readers).unwrap_or_else(|_| "[]".into()))
            .execute(&self.pool).await.map_err(db_error)?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::SqlitePoolOptions;

    async fn store() -> SqliteGalley {
        let pool = SqlitePoolOptions::new().connect("sqlite::memory:").await.unwrap();
        sqlx::raw_sql(include_str!("../../migrations/046_agent_bbs.sql")).execute(&pool).await.unwrap();
        SqliteGalley::from_pool(pool)
    }

    #[tokio::test]
    async fn persists_independent_read_receipts_without_message_content() {
        let store = store().await;
        store.save_agent_bbs_receipt("1", "s1", "build", "planner").await.unwrap();
        store.save_agent_bbs_receipt("1", "s1", "build", "builder").await.unwrap();
        let receipts = store.list_agent_bbs_receipts().await.unwrap();
        assert_eq!(receipts[0].read_by, vec!["planner", "builder"]);
        let tables: i64 = sqlx::query_scalar("SELECT count(*) FROM sqlite_master WHERE name = 'agent_bbs_posts'")
            .fetch_one(store.pool()).await.unwrap();
        assert_eq!(tables, 0);
    }

    #[tokio::test]
    async fn rejects_empty_readers() {
        assert!(store().await.save_agent_bbs_receipt("1", "s", "t", " ").await.is_err());
    }
}
