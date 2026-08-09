use sqlx::SqlitePool;
use uuid::Uuid;
use chrono::Utc;
use crate::domain::connection::models::Folder;

pub struct FolderService;

impl FolderService {
    pub async fn get_all_folders(pool: &SqlitePool) -> Result<Vec<Folder>, sqlx::Error> {
        let rows = sqlx::query_as::<_, FolderRow>(
            "SELECT id, name, parent_id, created_at, updated_at FROM folders ORDER BY name"
        )
        .fetch_all(pool)
        .await?;
        Ok(rows.into_iter().map(|r| r.into_folder()).collect())
    }

    pub async fn create_folder(
        pool: &SqlitePool,
        name: &str,
        parent_id: Option<Uuid>,
    ) -> Result<Folder, sqlx::Error> {
        let now = Utc::now();
        let id = Uuid::new_v4();

        sqlx::query(
            "INSERT INTO folders (id, name, parent_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
        )
        .bind(id)
        .bind(name)
        .bind(parent_id)
        .bind(now)
        .bind(now)
        .execute(pool)
        .await?;

        Ok(Folder {
            id,
            name: name.to_string(),
            parent_id,
            created_at: now,
            updated_at: now,
        })
    }

    pub async fn update_folder(
        pool: &SqlitePool,
        id: &str,
        name: &str,
    ) -> Result<Folder, sqlx::Error> {
        let uuid = Uuid::parse_str(id).map_err(|_| sqlx::Error::RowNotFound)?;
        let now = Utc::now();

        sqlx::query("UPDATE folders SET name = ?, updated_at = ? WHERE id = ?")
            .bind(name)
            .bind(now)
            .bind(uuid)
            .execute(pool)
            .await?;

        let row = sqlx::query_as::<_, FolderRow>(
            "SELECT id, name, parent_id, created_at, updated_at FROM folders WHERE id = ?"
        )
        .bind(uuid)
        .fetch_one(pool)
        .await?;

        Ok(row.into_folder())
    }

    pub async fn delete_folder(pool: &SqlitePool, id: &str) -> Result<(), sqlx::Error> {
        let uuid = Uuid::parse_str(id).map_err(|_| sqlx::Error::RowNotFound)?;
        sqlx::query("DELETE FROM folders WHERE id = ?")
            .bind(uuid)
            .execute(pool)
            .await?;
        Ok(())
    }

    pub async fn move_profile_to_folder(
        pool: &SqlitePool,
        profile_id: &str,
        folder_id: Option<Uuid>,
    ) -> Result<(), sqlx::Error> {
        let uuid = Uuid::parse_str(profile_id).map_err(|_| sqlx::Error::RowNotFound)?;
        let now = Utc::now();

        sqlx::query("UPDATE server_profiles SET folder_id = ?, updated_at = ? WHERE id = ?")
            .bind(folder_id)
            .bind(now)
            .bind(uuid)
            .execute(pool)
            .await?;

        Ok(())
    }
}

#[derive(sqlx::FromRow)]
struct FolderRow {
    id: Uuid,
    name: String,
    parent_id: Option<Uuid>,
    created_at: chrono::DateTime<Utc>,
    updated_at: chrono::DateTime<Utc>,
}

impl FolderRow {
    fn into_folder(self) -> Folder {
        Folder {
            id: self.id,
            name: self.name,
            parent_id: self.parent_id,
            created_at: self.created_at,
            updated_at: self.updated_at,
        }
    }
}
