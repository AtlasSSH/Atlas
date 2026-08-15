use sqlx::sqlite::{SqliteConnectOptions, SqlitePool, SqlitePoolOptions};
use sqlx::migrate::Migrator;
use std::path::Path;
use crate::error::domain::DomainError;

pub async fn create_pool(db_path: &Path) -> Result<SqlitePool, DomainError> {
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| DomainError::Database(e.to_string()))?;
    }

    let options = SqliteConnectOptions::new()
        .filename(db_path)
        .create_if_missing(true);

    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(options)
        .await
        .map_err(|e| DomainError::Database(e.to_string()))?;

    let migrator = sqlx::migrate!("./migrations");

    match migrator.run(&pool).await {
        Ok(()) => {}
        Err(e) => {
            let err_str = e.to_string();
            if err_str.contains("was previously applied but has been modified") {
                tracing::warn!(
                    "Migration checksum mismatch detected, repairing checksums and retrying"
                );
                repair_migration_checksums(&pool, &migrator).await?;
                migrator.run(&pool).await
                    .map_err(|e| DomainError::Migration(e.to_string()))?;
            } else {
                return Err(DomainError::Migration(err_str));
            }
        }
    }

    Ok(pool)
}

async fn repair_migration_checksums(
    pool: &SqlitePool,
    migrator: &Migrator,
) -> Result<(), DomainError> {
    for migration in migrator.migrations.iter() {
        let checksum: &[u8] = &migration.checksum;
        let version = migration.version;
        sqlx::query(
            "UPDATE _sqlx_migrations SET checksum = ? WHERE version = ?",
        )
        .bind(checksum)
        .bind(version)
        .execute(pool)
        .await
        .map_err(|e| DomainError::Database(e.to_string()))?;
    }
    Ok(())
}
