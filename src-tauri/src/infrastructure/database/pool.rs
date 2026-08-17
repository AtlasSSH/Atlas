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

    fixup_missing_migration_rows(&pool, &migrator).await?;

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
        let expected_checksum: &[u8] = &migration.checksum;
        let version = migration.version;

        let row: Option<(Vec<u8>, String)> = sqlx::query_as(
            "SELECT checksum, description FROM _sqlx_migrations WHERE version = ?",
        )
        .bind(version)
        .fetch_optional(pool)
        .await
        .map_err(|e| DomainError::Database(e.to_string()))?;

        if let Some((stored_checksum, stored_description)) = row {
            let checksum_matches = stored_checksum == expected_checksum;
            let description_matches = stored_description == migration.description;
            if !checksum_matches || !description_matches {
                tracing::warn!(
                    version,
                    checksum_matches,
                    description_matches,
                    "Updating mismatched migration row checksum and description"
                );
                sqlx::query(
                    "UPDATE _sqlx_migrations SET checksum = ?, description = ? WHERE version = ?",
                )
                .bind(expected_checksum)
                .bind(&migration.description)
                .bind(version)
                .execute(pool)
                .await
                .map_err(|e| DomainError::Database(e.to_string()))?;
            }
        }
    }
    Ok(())
}

/// Checks for migrations whose effects are already present in the database
/// but whose rows were deleted from `_sqlx_migrations` (e.g. by a previous
/// buggy repair). Inserts the missing row with the correct checksum so sqlx
/// won't try to re-apply the migration and fail on duplicate columns.
async fn fixup_missing_migration_rows(
    pool: &SqlitePool,
    migrator: &Migrator,
) -> Result<(), DomainError> {
    // Check if _sqlx_migrations table exists yet
    let table_exists: Option<(i64,)> = sqlx::query_as(
        "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='_sqlx_migrations'",
    )
    .fetch_optional(pool)
    .await
    .map_err(|e| DomainError::Database(e.to_string()))?;

    if table_exists.is_none() || table_exists.unwrap().0 == 0 {
        return Ok(()); // Fresh database, nothing to fix
    }

    for migration in migrator.migrations.iter() {
        let version = migration.version;
        let expected_checksum: &[u8] = &migration.checksum;

        let row: Option<(i64,)> = sqlx::query_as(
            "SELECT COUNT(*) FROM _sqlx_migrations WHERE version = ?",
        )
        .bind(version)
        .fetch_optional(pool)
        .await
        .map_err(|e| DomainError::Database(e.to_string()))?;

        let exists = row.map(|(c,)| c > 0).unwrap_or(false);
        if exists {
            continue;
        }

        // Check if the migration's effects are already present
        let already_applied = check_migration_effects(pool, version).await?;

        if already_applied {
            tracing::warn!(
                version,
                "Migration effects already present but row missing from _sqlx_migrations, inserting row"
            );
            sqlx::query(
                "INSERT INTO _sqlx_migrations (version, description, installed_on, success, checksum, execution_time) VALUES (?, ?, datetime('now'), 1, ?, 0)",
            )
            .bind(version)
            .bind(&migration.description)
            .bind(expected_checksum)
            .execute(pool)
            .await
            .map_err(|e| DomainError::Database(e.to_string()))?;
        }
    }

    Ok(())
}

/// Checks if a migration's effects are already present in the database
/// by looking for schema artifacts that the migration would create.
async fn check_migration_effects(pool: &SqlitePool, version: i64) -> Result<bool, DomainError> {
    match version {
        20250104000000 => {
            // add_icon_color: check if icon_color column exists on server_profiles
            let row: Option<(i64,)> = sqlx::query_as(
                "SELECT COUNT(*) FROM pragma_table_info('server_profiles') WHERE name='icon_color'",
            )
            .fetch_optional(pool)
            .await
            .map_err(|e| DomainError::Database(e.to_string()))?;
            Ok(row.map(|(c,)| c > 0).unwrap_or(false))
        }
        20250105000000 => {
            // add_sync_metadata: check if sync_metadata table exists
            let row: Option<(i64,)> = sqlx::query_as(
                "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='sync_metadata'",
            )
            .fetch_optional(pool)
            .await
            .map_err(|e| DomainError::Database(e.to_string()))?;
            Ok(row.map(|(c,)| c > 0).unwrap_or(false))
        }
        _ => Ok(false),
    }
}
