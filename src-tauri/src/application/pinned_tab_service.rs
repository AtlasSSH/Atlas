use sqlx::SqlitePool;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PinnedTab {
    pub id: String,
    pub name: String,
    pub icon_color: Option<String>,
    pub profile_id: Option<String>,
    pub mcp_excluded: bool,
    #[serde(default)]
    pub environment_id: Option<String>,
    pub sort_order: i32,
    pub created_at: String,
    pub updated_at: String,
    pub username: Option<String>,
}

pub struct PinnedTabService;

impl PinnedTabService {
    pub async fn get_all(pool: &SqlitePool) -> Result<Vec<PinnedTab>, sqlx::Error> {
        let rows = sqlx::query_as::<_, PinnedTabRow>(
            "SELECT id, name, icon_color, profile_id, mcp_excluded, environment_id, sort_order, created_at, updated_at, username FROM pinned_tabs ORDER BY sort_order"
        )
        .fetch_all(pool)
        .await?;

        Ok(rows.into_iter().map(|r| r.into_pinned_tab()).collect())
    }

    pub async fn upsert(pool: &SqlitePool, tab: &PinnedTab) -> Result<(), sqlx::Error> {
        sqlx::query(
            "INSERT INTO pinned_tabs (id, name, icon_color, profile_id, mcp_excluded, environment_id, sort_order, created_at, updated_at, username) \
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) \
             ON CONFLICT(id) DO UPDATE SET \
             name = excluded.name, \
             icon_color = excluded.icon_color, \
             profile_id = excluded.profile_id, \
             mcp_excluded = excluded.mcp_excluded, \
             environment_id = excluded.environment_id, \
             sort_order = excluded.sort_order, \
             updated_at = excluded.updated_at, \
             username = excluded.username"
        )
        .bind(&tab.id)
        .bind(&tab.name)
        .bind(&tab.icon_color)
        .bind(&tab.profile_id)
        .bind(tab.mcp_excluded)
        .bind(&tab.environment_id)
        .bind(tab.sort_order)
        .bind(&tab.created_at)
        .bind(&tab.updated_at)
        .bind(&tab.username)
        .execute(pool)
        .await?;

        Ok(())
    }

    pub async fn delete(pool: &SqlitePool, id: &str) -> Result<(), sqlx::Error> {
        sqlx::query("DELETE FROM pinned_tabs WHERE id = ?")
            .bind(id)
            .execute(pool)
            .await?;
        Ok(())
    }
}

struct PinnedTabRow {
    id: String,
    name: String,
    icon_color: Option<String>,
    profile_id: Option<String>,
    mcp_excluded: bool,
    environment_id: Option<String>,
    sort_order: i32,
    created_at: String,
    updated_at: String,
    username: Option<String>,
}

impl PinnedTabRow {
    fn into_pinned_tab(self) -> PinnedTab {
        PinnedTab {
            id: self.id,
            name: self.name,
            icon_color: self.icon_color,
            profile_id: self.profile_id,
            mcp_excluded: self.mcp_excluded,
            environment_id: self.environment_id,
            sort_order: self.sort_order,
            created_at: self.created_at,
            updated_at: self.updated_at,
            username: self.username,
        }
    }
}

impl<'r> sqlx::FromRow<'r, sqlx::sqlite::SqliteRow> for PinnedTabRow {
    fn from_row(row: &'r sqlx::sqlite::SqliteRow) -> Result<Self, sqlx::Error> {
        use sqlx::Row;
        Ok(PinnedTabRow {
            id: row.try_get("id")?,
            name: row.try_get("name")?,
            icon_color: row.try_get("icon_color")?,
            profile_id: row.try_get("profile_id")?,
            mcp_excluded: row.try_get::<bool, _>("mcp_excluded")?,
            environment_id: row.try_get("environment_id")?,
            sort_order: row.try_get("sort_order")?,
            created_at: row.try_get("created_at")?,
            updated_at: row.try_get("updated_at")?,
            username: row.try_get("username")?,
        })
    }
}
