use sqlx::SqlitePool;
use uuid::Uuid;
use chrono::Utc;
use crate::domain::connection::models::Folder;

pub struct FolderService;

impl FolderService {
    pub async fn get_all_folders(pool: &SqlitePool) -> Result<Vec<Folder>, sqlx::Error> {
        let rows = sqlx::query_as::<_, FolderRow>(
            "SELECT id, name, parent_id, sort_order, icon_color, created_at, updated_at FROM folders ORDER BY sort_order, name"
        )
        .fetch_all(pool)
        .await?;
        Ok(rows.into_iter().map(|r| r.into_folder()).collect())
    }

    pub async fn create_folder(
        pool: &SqlitePool,
        name: &str,
        parent_id: Option<Uuid>,
        icon_color: Option<&str>,
    ) -> Result<Folder, sqlx::Error> {
        let now = Utc::now();
        let id = Uuid::new_v4();

        sqlx::query(
            "INSERT INTO folders (id, name, parent_id, sort_order, icon_color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
        )
        .bind(id)
        .bind(name)
        .bind(parent_id)
        .bind(0i32)
        .bind(icon_color)
        .bind(now)
        .bind(now)
        .execute(pool)
        .await?;

        Ok(Folder {
            id,
            name: name.to_string(),
            parent_id,
            sort_order: 0,
            icon_color: icon_color.map(|s| s.to_string()),
            created_at: now,
            updated_at: now,
        })
    }

    pub async fn update_folder(
        pool: &SqlitePool,
        id: &str,
        name: &str,
        icon_color: Option<&str>,
    ) -> Result<Folder, sqlx::Error> {
        let uuid = Uuid::parse_str(id).map_err(|_| sqlx::Error::RowNotFound)?;
        let now = Utc::now();

        sqlx::query("UPDATE folders SET name = ?, icon_color = ?, updated_at = ? WHERE id = ?")
            .bind(name)
            .bind(icon_color)
            .bind(now)
            .bind(uuid)
            .execute(pool)
            .await?;

        let row = sqlx::query_as::<_, FolderRow>(
            "SELECT id, name, parent_id, sort_order, icon_color, created_at, updated_at FROM folders WHERE id = ?"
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

    pub async fn move_folder(
        pool: &SqlitePool,
        id: &str,
        parent_id: Option<Uuid>,
    ) -> Result<(), MoveFolderError> {
        let uuid = Uuid::parse_str(id).map_err(|_| MoveFolderError::NotFound)?;

        if let Some(pid) = parent_id {
            if pid == uuid {
                return Err(MoveFolderError::InvalidMove);
            }

            let all = Self::get_all_folders(pool).await?;
            let mut descendants = vec![uuid];
            let mut changed = true;
            while changed {
                changed = false;
                for f in &all {
                    if let Some(fp) = f.parent_id {
                        if descendants.contains(&fp) && !descendants.contains(&f.id) {
                            descendants.push(f.id);
                            changed = true;
                        }
                    }
                }
            }
            if descendants.contains(&pid) {
                return Err(MoveFolderError::InvalidMove);
            }
        }

        let now = Utc::now();
        sqlx::query("UPDATE folders SET parent_id = ?, updated_at = ? WHERE id = ?")
            .bind(parent_id)
            .bind(now)
            .bind(uuid)
            .execute(pool)
            .await?;

        Ok(())
    }

    pub async fn reorder_folder(
        pool: &SqlitePool,
        id: &str,
        parent_id: Option<Uuid>,
        new_sort_order: i32,
    ) -> Result<(), MoveFolderError> {
        let uuid = Uuid::parse_str(id).map_err(|_| MoveFolderError::NotFound)?;

        let now = Utc::now();

        // Look up current parent and sort_order first — needed for both cycle detection skip and normalization
        let current: Option<(Option<Uuid>, i32)> = sqlx::query_as(
            "SELECT parent_id, sort_order FROM folders WHERE id = ?",
        )
        .bind(uuid)
        .fetch_optional(pool)
        .await?;

        let (old_parent, old_sort) = match current {
            Some(v) => v,
            None => return Ok(()),
        };

        let same_parent = old_parent == parent_id;

        // Only run cycle detection when the parent is actually changing
        if !same_parent {
            if let Some(pid) = parent_id {
                if pid == uuid {
                    return Err(MoveFolderError::InvalidMove);
                }
                let all = Self::get_all_folders(pool).await?;
                let mut descendants = vec![uuid];
                let mut changed = true;
                while changed {
                    changed = false;
                    for f in &all {
                        if let Some(fp) = f.parent_id {
                            if descendants.contains(&fp) && !descendants.contains(&f.id) {
                                descendants.push(f.id);
                                changed = true;
                            }
                        }
                    }
                }
                if descendants.contains(&pid) {
                    return Err(MoveFolderError::InvalidMove);
                }
            }
        }

        let mut tx = pool.begin().await?;

        // Normalize old container: decrement siblings after old position
        if let Some(old_pid) = old_parent {
            sqlx::query(
                "UPDATE folders SET sort_order = sort_order - 1, updated_at = ? WHERE parent_id = ? AND sort_order > ? AND id != ?",
            )
            .bind(now)
            .bind(old_pid)
            .bind(old_sort)
            .bind(uuid)
            .execute(&mut *tx)
            .await?;
            sqlx::query(
                "UPDATE server_profiles SET sort_order = sort_order - 1, updated_at = ? WHERE folder_id = ? AND sort_order > ?",
            )
            .bind(now)
            .bind(old_pid)
            .bind(old_sort)
            .execute(&mut *tx)
            .await?;
        } else {
            sqlx::query(
                "UPDATE folders SET sort_order = sort_order - 1, updated_at = ? WHERE parent_id IS NULL AND sort_order > ? AND id != ?",
            )
            .bind(now)
            .bind(old_sort)
            .bind(uuid)
            .execute(&mut *tx)
            .await?;
            sqlx::query(
                "UPDATE server_profiles SET sort_order = sort_order - 1, updated_at = ? WHERE folder_id IS NULL AND sort_order > ?",
            )
            .bind(now)
            .bind(old_sort)
            .execute(&mut *tx)
            .await?;
        }

        // If moving within same parent and dragging downward, adjust new_sort_order
        // (because we just decremented items above the old position)
        let effective_sort = if same_parent && new_sort_order > old_sort {
            new_sort_order - 1
        } else {
            new_sort_order
        };

        // Shift siblings in new container with sort_order >= effective_sort up by 1
        if parent_id.is_some() {
            sqlx::query(
                "UPDATE folders SET sort_order = sort_order + 1, updated_at = ? WHERE parent_id = ? AND sort_order >= ? AND id != ?",
            )
            .bind(now)
            .bind(parent_id)
            .bind(effective_sort)
            .bind(uuid)
            .execute(&mut *tx)
            .await?;
            sqlx::query(
                "UPDATE server_profiles SET sort_order = sort_order + 1, updated_at = ? WHERE folder_id = ? AND sort_order >= ?",
            )
            .bind(now)
            .bind(parent_id)
            .bind(effective_sort)
            .execute(&mut *tx)
            .await?;
        } else {
            sqlx::query(
                "UPDATE folders SET sort_order = sort_order + 1, updated_at = ? WHERE parent_id IS NULL AND sort_order >= ? AND id != ?",
            )
            .bind(now)
            .bind(effective_sort)
            .bind(uuid)
            .execute(&mut *tx)
            .await?;
            sqlx::query(
                "UPDATE server_profiles SET sort_order = sort_order + 1, updated_at = ? WHERE folder_id IS NULL AND sort_order >= ?",
            )
            .bind(now)
            .bind(effective_sort)
            .execute(&mut *tx)
            .await?;
        }

        sqlx::query(
            "UPDATE folders SET parent_id = ?, sort_order = ?, updated_at = ? WHERE id = ?",
        )
        .bind(parent_id)
        .bind(effective_sort)
        .bind(now)
        .bind(uuid)
        .execute(&mut *tx)
        .await?;

        tx.commit().await?;

        Ok(())
    }

    pub async fn reorder_profile(
        pool: &SqlitePool,
        id: &str,
        folder_id: Option<Uuid>,
        new_sort_order: i32,
    ) -> Result<(), sqlx::Error> {
        let uuid = Uuid::parse_str(id).map_err(|_| sqlx::Error::RowNotFound)?;
        let now = Utc::now();

        // Look up current folder and sort_order to normalize old container
        let current: Option<(Option<Uuid>, i32)> = sqlx::query_as(
            "SELECT folder_id, sort_order FROM server_profiles WHERE id = ?",
        )
        .bind(uuid)
        .fetch_optional(pool)
        .await?;

        let (old_folder, old_sort) = match current {
            Some(v) => v,
            None => return Ok(()),
        };

        let same_folder = old_folder == folder_id;

        let mut tx = pool.begin().await?;

        // Normalize old container: decrement siblings after old position
        if let Some(old_fid) = old_folder {
            sqlx::query(
                "UPDATE server_profiles SET sort_order = sort_order - 1, updated_at = ? WHERE folder_id = ? AND sort_order > ? AND id != ?",
            )
            .bind(now)
            .bind(old_fid)
            .bind(old_sort)
            .bind(uuid)
            .execute(&mut *tx)
            .await?;
            sqlx::query(
                "UPDATE folders SET sort_order = sort_order - 1, updated_at = ? WHERE parent_id = ? AND sort_order > ?",
            )
            .bind(now)
            .bind(old_fid)
            .bind(old_sort)
            .execute(&mut *tx)
            .await?;
        } else {
            sqlx::query(
                "UPDATE server_profiles SET sort_order = sort_order - 1, updated_at = ? WHERE folder_id IS NULL AND sort_order > ? AND id != ?",
            )
            .bind(now)
            .bind(old_sort)
            .bind(uuid)
            .execute(&mut *tx)
            .await?;
            sqlx::query(
                "UPDATE folders SET sort_order = sort_order - 1, updated_at = ? WHERE parent_id IS NULL AND sort_order > ?",
            )
            .bind(now)
            .bind(old_sort)
            .execute(&mut *tx)
            .await?;
        }

        // If moving within same folder and dragging downward, adjust new_sort_order
        let effective_sort = if same_folder && new_sort_order > old_sort {
            new_sort_order - 1
        } else {
            new_sort_order
        };

        // Shift siblings in new container with sort_order >= effective_sort up by 1
        if folder_id.is_some() {
            sqlx::query(
                "UPDATE server_profiles SET sort_order = sort_order + 1, updated_at = ? WHERE folder_id = ? AND sort_order >= ? AND id != ?",
            )
            .bind(now)
            .bind(folder_id)
            .bind(effective_sort)
            .bind(uuid)
            .execute(&mut *tx)
            .await?;
            sqlx::query(
                "UPDATE folders SET sort_order = sort_order + 1, updated_at = ? WHERE parent_id = ? AND sort_order >= ?",
            )
            .bind(now)
            .bind(folder_id)
            .bind(effective_sort)
            .execute(&mut *tx)
            .await?;
        } else {
            sqlx::query(
                "UPDATE server_profiles SET sort_order = sort_order + 1, updated_at = ? WHERE folder_id IS NULL AND sort_order >= ? AND id != ?",
            )
            .bind(now)
            .bind(effective_sort)
            .bind(uuid)
            .execute(&mut *tx)
            .await?;
            sqlx::query(
                "UPDATE folders SET sort_order = sort_order + 1, updated_at = ? WHERE parent_id IS NULL AND sort_order >= ?",
            )
            .bind(now)
            .bind(effective_sort)
            .execute(&mut *tx)
            .await?;
        }

        sqlx::query(
            "UPDATE server_profiles SET folder_id = ?, sort_order = ?, updated_at = ? WHERE id = ?",
        )
        .bind(folder_id)
        .bind(effective_sort)
        .bind(now)
        .bind(uuid)
        .execute(&mut *tx)
        .await?;

        tx.commit().await?;

        Ok(())
    }
}

#[derive(Debug)]
pub enum MoveFolderError {
    NotFound,
    InvalidMove,
    Db(sqlx::Error),
}

impl From<sqlx::Error> for MoveFolderError {
    fn from(e: sqlx::Error) -> Self {
        MoveFolderError::Db(e)
    }
}

#[derive(sqlx::FromRow)]
struct FolderRow {
    id: Uuid,
    name: String,
    parent_id: Option<Uuid>,
    sort_order: i32,
    icon_color: Option<String>,
    created_at: chrono::DateTime<Utc>,
    updated_at: chrono::DateTime<Utc>,
}

impl FolderRow {
    fn into_folder(self) -> Folder {
        Folder {
            id: self.id,
            name: self.name,
            parent_id: self.parent_id,
            sort_order: self.sort_order,
            icon_color: self.icon_color,
            created_at: self.created_at,
            updated_at: self.updated_at,
        }
    }
}
