use sqlx::SqlitePool;
use serde::{Deserialize, Serialize};
use uuid::Uuid;
use chrono::Utc;

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct Environment {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub updated_at: String,
}

pub struct EnvironmentService;

impl EnvironmentService {
    pub async fn get_all(pool: &SqlitePool) -> Result<Vec<Environment>, sqlx::Error> {
        sqlx::query_as::<_, Environment>(
            "SELECT id, name, created_at, updated_at FROM environments ORDER BY name",
        )
        .fetch_all(pool)
        .await
    }

    pub async fn create(pool: &SqlitePool, name: &str) -> Result<Environment, sqlx::Error> {
        let env = Environment {
            id: Uuid::new_v4().to_string(),
            name: name.to_string(),
            created_at: Utc::now().to_rfc3339(),
            updated_at: Utc::now().to_rfc3339(),
        };

        let count: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM environments")
            .fetch_one(pool)
            .await?;

        sqlx::query(
            "INSERT INTO environments (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)",
        )
        .bind(&env.id)
        .bind(&env.name)
        .bind(&env.created_at)
        .bind(&env.updated_at)
        .execute(pool)
        .await?;

        if count.0 == 0 {
            sqlx::query("UPDATE pinned_tabs SET environment_id = ? WHERE environment_id IS NULL")
                .bind(&env.id)
                .execute(pool)
                .await?;
        }

        Ok(env)
    }

    pub async fn rename(
        pool: &SqlitePool,
        id: &str,
        name: &str,
    ) -> Result<Environment, sqlx::Error> {
        let now = Utc::now().to_rfc3339();
        sqlx::query("UPDATE environments SET name = ?, updated_at = ? WHERE id = ?")
            .bind(name)
            .bind(&now)
            .bind(id)
            .execute(pool)
            .await?;
        Ok(Environment {
            id: id.to_string(),
            name: name.to_string(),
            created_at: String::new(),
            updated_at: now,
        })
    }

    pub async fn delete(pool: &SqlitePool, id: &str) -> Result<(), sqlx::Error> {
        sqlx::query("DELETE FROM environments WHERE id = ?")
            .bind(id)
            .execute(pool)
            .await?;
        Ok(())
    }
}
