use sqlx::SqlitePool;
use std::collections::HashMap;
use uuid::Uuid;
use chrono::{DateTime, FixedOffset, Utc};
use crate::domain::connection::models::{ServerProfile, Folder};
use crate::error::sync::SyncError;
use crate::infrastructure::sync::serializer::{SyncPayload, SyncTombstone, set_sync_metadata};
use crate::infrastructure::database::settings_repo;
use crate::application::credential_service::CredentialService;
use crate::application::pinned_tab_service::PinnedTabService;
use crate::application::environment_service::{Environment, EnvironmentService};

const TOMBSTONE_ENTITY_TYPES: &[&str] = &[
    "server_profiles",
    "folders",
    "environments",
    "pinned_tabs",
];

type TombstoneMap = HashMap<(String, String), DateTime<FixedOffset>>;

#[derive(Debug)]
pub struct MergeResult {
    pub profiles_upserted: usize,
    pub folders_upserted: usize,
    pub settings_upserted: usize,
    pub pinned_tabs_upserted: usize,
    pub environments_upserted: usize,
    pub entities_deleted: usize,
}

pub async fn merge(pool: &SqlitePool, remote: &SyncPayload) -> Result<MergeResult, SyncError> {
    let mut tombstones = merge_tombstones(pool, &remote.tombstones).await?;

    let local_profiles = crate::application::profile_service::ProfileService::get_all_profiles(pool).await?;
    let local_folders = crate::application::folder_service::FolderService::get_all_folders(pool).await?;

    let mut profiles_upserted = 0;
    let mut folders_upserted = 0;

    // Upsert folders before profiles so server_profiles.folder_id FK is satisfied.
    // Within folders, upsert root folders (parent_id = NULL) first, then children,
    // to satisfy the folders.parent_id self-referencing FK.
    let (root_folders, child_folders): (Vec<_>, Vec<_>) =
        remote.folders.iter().partition(|f| f.parent_id.is_none());

    for remote_folder in root_folders.iter().chain(child_folders.iter()) {
        if check_tombstone(pool, &mut tombstones, "folders", &remote_folder.id.to_string(), remote_folder.updated_at).await? {
            continue;
        }

        let local_folder = local_folders.iter().find(|f| f.id == remote_folder.id);

        let should_upsert = match local_folder {
            None => true,
            Some(local) => remote_folder.updated_at > local.updated_at,
        };

        if should_upsert {
            let mut folder = (*remote_folder).clone();
            if let Some(parent_id) = folder.parent_id {
                if !row_exists(pool, "folders", &parent_id.to_string()).await? {
                    folder.parent_id = None;
                }
            }
            upsert_folder(pool, &folder).await?;
            folders_upserted += 1;
        }
    }

    let cred_svc = CredentialService::new();
    let keys_dir = cred_svc.get_keys_dir(Some(pool)).await;

    for remote_profile in &remote.profiles {
        if check_tombstone(pool, &mut tombstones, "server_profiles", &remote_profile.id.to_string(), remote_profile.updated_at).await? {
            continue;
        }

        let local_profile = local_profiles.iter().find(|p| p.id == remote_profile.id);

        let should_upsert = match local_profile {
            None => true,
            Some(local) => remote_profile.updated_at > local.updated_at,
        };

        if should_upsert {
            let mut profile = remote_profile.clone();
            if let Some(path) = &profile.private_key_path {
                let p = std::path::Path::new(path);
                if !p.is_absolute() {
                    profile.private_key_path = Some(
                        keys_dir.join(p).to_string_lossy().to_string(),
                    );
                }
            }
            if let Some(folder_id) = profile.folder_id {
                if !row_exists(pool, "folders", &folder_id.to_string()).await? {
                    profile.folder_id = None;
                }
            }
            upsert_profile(pool, &profile).await?;
            profiles_upserted += 1;
        }
    }

    let mut settings_upserted = 0;
    for setting in &remote.settings {
        let local_value = settings_repo::get_setting(pool, &setting.key).await?;

        let should_upsert = match local_value {
            None => true,
            Some(_local_val) => {
                if setting.key == "settings_updated_at" {
                    false
                } else {
                    let remote_updated = remote.settings_updated_at.as_deref().unwrap_or("");
                    let local_updated = crate::infrastructure::sync::serializer::get_sync_metadata(pool, "settings_updated_at").await?.unwrap_or_default();
                    remote_updated > local_updated.as_str()
                }
            }
        };

        if should_upsert {
            settings_repo::set_setting(pool, &setting.key, &setting.value).await?;
            settings_upserted += 1;
        }
    }

    if let Some(updated_at) = &remote.settings_updated_at {
        set_sync_metadata(pool, "settings_updated_at", updated_at).await?;
    }

    let mut environments_upserted = 0;
    let local_environments = EnvironmentService::get_all(pool).await?;
    for remote_env in &remote.environments {
        let env_updated = parse_ts(&remote_env.updated_at)
            .map(|t| t.with_timezone(&Utc))
            .unwrap_or_else(Utc::now);
        if check_tombstone(pool, &mut tombstones, "environments", &remote_env.id, env_updated).await? {
            continue;
        }

        let local_env = local_environments.iter().find(|e| e.id == remote_env.id);
        let should_upsert = match local_env {
            None => true,
            Some(local) => remote_env.updated_at > local.updated_at,
        };
        if should_upsert {
            upsert_environment(pool, remote_env).await?;
            environments_upserted += 1;
        }
    }

    let mut pinned_tabs_upserted = 0;
    let local_pinned_tabs = PinnedTabService::get_all(pool).await?;
    for remote_tab in &remote.pinned_tabs {
        let tab_updated = parse_ts(&remote_tab.updated_at)
            .map(|t| t.with_timezone(&Utc))
            .unwrap_or_else(Utc::now);
        if check_tombstone(pool, &mut tombstones, "pinned_tabs", &remote_tab.id, tab_updated).await? {
            continue;
        }

        let local_tab = local_pinned_tabs.iter().find(|t| t.id == remote_tab.id);
        let should_upsert = match local_tab {
            None => true,
            Some(local) => remote_tab.updated_at > local.updated_at,
        };
        if should_upsert {
            let mut tab = remote_tab.clone();
            if let Some(env_id) = &tab.environment_id {
                if !row_exists(pool, "environments", env_id).await? {
                    tab.environment_id = None;
                }
            }
            PinnedTabService::upsert(pool, &tab).await?;
            pinned_tabs_upserted += 1;
        }
    }

    // Deletes run after upserts so children reparented before a parent's
    // deletion are already moved out and survive the cascade.
    let entities_deleted = apply_tombstones(pool, &tombstones).await?;

    Ok(MergeResult {
        profiles_upserted,
        folders_upserted,
        settings_upserted,
        pinned_tabs_upserted,
        environments_upserted,
        entities_deleted,
    })
}

fn parse_ts(s: &str) -> Option<DateTime<FixedOffset>> {
    DateTime::parse_from_rfc3339(s).ok()
}

async fn merge_tombstones(
    pool: &SqlitePool,
    remote: &[SyncTombstone],
) -> Result<TombstoneMap, SyncError> {
    let mut tombstones: TombstoneMap = HashMap::new();

    let local = sqlx::query_as::<_, SyncTombstone>(
        "SELECT entity_type, entity_id, deleted_at FROM sync_tombstones",
    )
    .fetch_all(pool)
    .await?;
    for t in local {
        if !TOMBSTONE_ENTITY_TYPES.contains(&t.entity_type.as_str()) {
            continue;
        }
        if let Some(ts) = parse_ts(&t.deleted_at) {
            tombstones.insert((t.entity_type, t.entity_id), ts);
        }
    }

    for t in remote {
        if !TOMBSTONE_ENTITY_TYPES.contains(&t.entity_type.as_str()) {
            continue;
        }
        let Some(ts) = parse_ts(&t.deleted_at) else {
            continue;
        };
        let key = (t.entity_type.clone(), t.entity_id.clone());
        if tombstones.get(&key).is_some_and(|existing| *existing >= ts) {
            continue;
        }
        tombstones.insert(key, ts);
        // Normalize to the triggers' %fZ format so the SQL MAX() comparison
        // (lexical) stays chronological.
        let deleted_at = ts
            .with_timezone(&Utc)
            .to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
        sqlx::query(
            "INSERT INTO sync_tombstones (entity_type, entity_id, deleted_at) VALUES (?, ?, ?) \
             ON CONFLICT(entity_type, entity_id) DO UPDATE SET deleted_at = MAX(deleted_at, excluded.deleted_at)",
        )
        .bind(&t.entity_type)
        .bind(&t.entity_id)
        .bind(&deleted_at)
        .execute(pool)
        .await?;
    }

    Ok(tombstones)
}

/// Returns true when the entity is tombstoned and must be skipped.
/// When the remote entity is strictly newer than the tombstone the delete is
/// obsolete — the tombstone is dropped so the resurrected entity can propagate.
async fn check_tombstone(
    pool: &SqlitePool,
    tombstones: &mut TombstoneMap,
    entity_type: &str,
    id: &str,
    updated_at: DateTime<Utc>,
) -> Result<bool, SyncError> {
    let key = (entity_type.to_string(), id.to_string());
    match tombstones.get(&key) {
        Some(deleted_at) if *deleted_at >= updated_at => Ok(true),
        Some(_) => {
            tombstones.remove(&key);
            sqlx::query("DELETE FROM sync_tombstones WHERE entity_type = ? AND entity_id = ?")
                .bind(entity_type)
                .bind(id)
                .execute(pool)
                .await?;
            Ok(false)
        }
        None => Ok(false),
    }
}

async fn apply_tombstones(pool: &SqlitePool, tombstones: &TombstoneMap) -> Result<usize, SyncError> {
    let mut deleted = 0;
    for ((entity_type, entity_id), deleted_at) in tombstones {
        let removed = match entity_type.as_str() {
            "server_profiles" | "folders" => {
                apply_tombstone_dt(pool, entity_type, entity_id, *deleted_at).await?
            }
            "environments" | "pinned_tabs" => {
                apply_tombstone_str(pool, entity_type, entity_id, *deleted_at).await?
            }
            _ => false,
        };
        if removed {
            deleted += 1;
        }
    }
    Ok(deleted)
}

// server_profiles/folders ids are BLOB (sqlx encodes Uuid as a 16-byte blob) —
// `WHERE id = ?` must bind Uuid, not &str, or it silently matches nothing.
async fn apply_tombstone_dt(
    pool: &SqlitePool,
    table: &str,
    id: &str,
    deleted_at: DateTime<FixedOffset>,
) -> Result<bool, SyncError> {
    let Ok(uuid) = Uuid::parse_str(id) else {
        return Ok(false);
    };
    let row: Option<(DateTime<Utc>,)> = sqlx::query_as(&format!(
        "SELECT updated_at FROM {table} WHERE id = ?"
    ))
    .bind(uuid)
    .fetch_optional(pool)
    .await?;
    match row {
        Some((t,)) if t <= deleted_at => {
            sqlx::query(&format!("DELETE FROM {table} WHERE id = ?"))
                .bind(uuid)
                .execute(pool)
                .await?;
            Ok(true)
        }
        _ => Ok(false),
    }
}

async fn apply_tombstone_str(
    pool: &SqlitePool,
    table: &str,
    id: &str,
    deleted_at: DateTime<FixedOffset>,
) -> Result<bool, SyncError> {
    let row: Option<(String,)> =
        sqlx::query_as(&format!("SELECT updated_at FROM {table} WHERE id = ?"))
            .bind(id)
            .fetch_optional(pool)
            .await?;
    match row.and_then(|(t,)| parse_ts(&t)) {
        Some(t) if t.with_timezone(&Utc) <= deleted_at => {
            sqlx::query(&format!("DELETE FROM {table} WHERE id = ?"))
                .bind(id)
                .execute(pool)
                .await?;
            Ok(true)
        }
        _ => Ok(false),
    }
}

/// `table` is always a literal passed by the caller — never remote input.
async fn row_exists(pool: &SqlitePool, table: &str, id: &str) -> Result<bool, SyncError> {
    let sql = format!("SELECT COUNT(*) FROM {table} WHERE id = ?");
    let (count,): (i64,) = match table {
        "server_profiles" | "folders" => match Uuid::parse_str(id) {
            Ok(uuid) => sqlx::query_as(&sql).bind(uuid).fetch_one(pool).await?,
            Err(_) => return Ok(false),
        },
        _ => sqlx::query_as(&sql).bind(id).fetch_one(pool).await?,
    };
    Ok(count > 0)
}

async fn upsert_environment(pool: &SqlitePool, env: &Environment) -> Result<(), SyncError> {
    sqlx::query(
        "INSERT INTO environments (id, name, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at"
    )
    .bind(&env.id)
    .bind(&env.name)
    .bind(&env.created_at)
    .bind(&env.updated_at)
    .execute(pool)
    .await?;

    Ok(())
}

async fn upsert_profile(pool: &SqlitePool, profile: &ServerProfile) -> Result<(), SyncError> {
    let auth_type_str = match profile.auth_type {
        crate::domain::connection::models::AuthType::Password => "password",
        crate::domain::connection::models::AuthType::PrivateKey => "private_key",
        crate::domain::connection::models::AuthType::SshAgent => "ssh_agent",
    };

    sqlx::query(
        "INSERT INTO server_profiles (id, name, hostname, port, username, auth_type, credential_id, private_key_path, folder_id, sort_order, startup_command, icon_color, terminal_prefs, sftp_prefs, connection_prefs, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, hostname = excluded.hostname, port = excluded.port, username = excluded.username, auth_type = excluded.auth_type, credential_id = excluded.credential_id, private_key_path = excluded.private_key_path, folder_id = excluded.folder_id, sort_order = excluded.sort_order, startup_command = excluded.startup_command, icon_color = excluded.icon_color, terminal_prefs = excluded.terminal_prefs, sftp_prefs = excluded.sftp_prefs, connection_prefs = excluded.connection_prefs, updated_at = excluded.updated_at"
    )
    .bind(profile.id)
    .bind(&profile.name)
    .bind(&profile.hostname)
    .bind(profile.port)
    .bind(&profile.username)
    .bind(auth_type_str)
    .bind(&profile.credential_id)
    .bind(&profile.private_key_path)
    .bind(profile.folder_id)
    .bind(profile.sort_order)
    .bind(&profile.startup_command)
    .bind(&profile.icon_color)
    .bind(serde_json::to_string(&profile.terminal_prefs).unwrap_or_default())
    .bind(serde_json::to_string(&profile.sftp_prefs).unwrap_or_default())
    .bind(serde_json::to_string(&profile.connection_prefs).unwrap_or_default())
    .bind(profile.created_at)
    .bind(profile.updated_at)
    .execute(pool)
    .await?;

    Ok(())
}

async fn upsert_folder(pool: &SqlitePool, folder: &Folder) -> Result<(), SyncError> {
    sqlx::query(
        "INSERT INTO folders (id, name, parent_id, sort_order, icon_color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, parent_id = excluded.parent_id, sort_order = excluded.sort_order, icon_color = excluded.icon_color, updated_at = excluded.updated_at"
    )
    .bind(folder.id)
    .bind(&folder.name)
    .bind(folder.parent_id)
    .bind(folder.sort_order)
    .bind(&folder.icon_color)
    .bind(folder.created_at)
    .bind(folder.updated_at)
    .execute(pool)
    .await?;

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use sqlx::sqlite::SqlitePoolOptions;
    use uuid::Uuid;

    const OLD: &str = "2026-01-01T00:00:00+00:00";
    const NEW: &str = "2026-06-01T00:00:00Z";

    async fn test_pool() -> SqlitePool {
        let pool = SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        sqlx::migrate!("./migrations").run(&pool).await.unwrap();
        pool
    }

    fn make_env(id: &str, updated_at: &str) -> Environment {
        Environment {
            id: id.to_string(),
            name: "Env".to_string(),
            created_at: OLD.to_string(),
            updated_at: updated_at.to_string(),
        }
    }

    fn make_folder(id: &str, parent_id: Option<Uuid>, updated_at: &str) -> Folder {
        Folder {
            id: Uuid::parse_str(id).unwrap(),
            name: "F".to_string(),
            parent_id,
            sort_order: 0,
            created_at: DateTime::parse_from_rfc3339(OLD).unwrap().with_timezone(&Utc),
            updated_at: DateTime::parse_from_rfc3339(updated_at).unwrap().with_timezone(&Utc),
            icon_color: None,
        }
    }

    fn make_tombstone(entity_type: &str, entity_id: &str, deleted_at: &str) -> SyncTombstone {
        SyncTombstone {
            entity_type: entity_type.to_string(),
            entity_id: entity_id.to_string(),
            deleted_at: deleted_at.to_string(),
        }
    }

    fn empty_payload() -> SyncPayload {
        SyncPayload {
            format_version: 1,
            exported_at: NEW.to_string(),
            profiles: vec![],
            folders: vec![],
            settings: vec![],
            settings_updated_at: None,
            pinned_tabs: vec![],
            environments: vec![],
            tombstones: vec![],
        }
    }

    async fn insert_env(pool: &SqlitePool, e: &Environment) {
        sqlx::query("INSERT INTO environments (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)")
            .bind(&e.id)
            .bind(&e.name)
            .bind(&e.created_at)
            .bind(&e.updated_at)
            .execute(pool)
            .await
            .unwrap();
    }

    async fn insert_folder(pool: &SqlitePool, f: &Folder) {
        sqlx::query("INSERT INTO folders (id, name, parent_id, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
            .bind(f.id)
            .bind(&f.name)
            .bind(f.parent_id)
            .bind(f.sort_order)
            .bind(f.created_at)
            .bind(f.updated_at)
            .execute(pool)
            .await
            .unwrap();
    }

    async fn count_where(pool: &SqlitePool, table: &str, id: &str) -> i64 {
        let sql = format!("SELECT COUNT(*) FROM {table} WHERE id = ?");
        match Uuid::parse_str(id) {
            Ok(uuid) => sqlx::query_scalar::<_, i64>(&sql)
                .bind(uuid)
                .fetch_one(pool)
                .await
                .unwrap(),
            Err(_) => sqlx::query_scalar::<_, i64>(&sql)
                .bind(id)
                .fetch_one(pool)
                .await
                .unwrap(),
        }
    }

    async fn tombstone_count(pool: &SqlitePool, entity_id: &str) -> i64 {
        sqlx::query_scalar::<_, i64>("SELECT COUNT(*) FROM sync_tombstones WHERE entity_id = ?")
            .bind(entity_id)
            .fetch_one(pool)
            .await
            .unwrap()
    }

    #[tokio::test]
    async fn remote_tombstone_deletes_local_environment() {
        let pool = test_pool().await;
        insert_env(&pool, &make_env("e1", OLD)).await;

        let mut payload = empty_payload();
        payload.tombstones.push(make_tombstone("environments", "e1", NEW));
        let result = merge(&pool, &payload).await.unwrap();

        assert_eq!(result.entities_deleted, 1);
        assert_eq!(count_where(&pool, "environments", "e1").await, 0);
    }

    #[tokio::test]
    async fn newer_local_environment_survives_remote_tombstone() {
        let pool = test_pool().await;
        insert_env(&pool, &make_env("e1", "2027-01-01T00:00:00+00:00")).await;

        let mut payload = empty_payload();
        payload.tombstones.push(make_tombstone("environments", "e1", NEW));
        let result = merge(&pool, &payload).await.unwrap();

        assert_eq!(result.entities_deleted, 0);
        assert_eq!(count_where(&pool, "environments", "e1").await, 1);
    }

    #[tokio::test]
    async fn tombstoned_remote_environment_is_not_upserted() {
        let pool = test_pool().await;
        sqlx::query("INSERT INTO sync_tombstones (entity_type, entity_id, deleted_at) VALUES ('environments', 'e1', ?)")
            .bind(NEW)
            .execute(&pool)
            .await
            .unwrap();

        let mut payload = empty_payload();
        payload.environments.push(make_env("e1", OLD));
        let result = merge(&pool, &payload).await.unwrap();

        assert_eq!(result.environments_upserted, 0);
        assert_eq!(count_where(&pool, "environments", "e1").await, 0);
    }

    #[tokio::test]
    async fn resurrected_remote_environment_drops_tombstone() {
        let pool = test_pool().await;
        sqlx::query("INSERT INTO sync_tombstones (entity_type, entity_id, deleted_at) VALUES ('environments', 'e1', ?)")
            .bind(OLD)
            .execute(&pool)
            .await
            .unwrap();

        let mut payload = empty_payload();
        payload.environments.push(make_env("e1", NEW));
        let result = merge(&pool, &payload).await.unwrap();

        assert_eq!(result.environments_upserted, 1);
        assert_eq!(count_where(&pool, "environments", "e1").await, 1);
        assert_eq!(tombstone_count(&pool, "e1").await, 0);
    }

    #[tokio::test]
    async fn environment_delete_cascades_pinned_tab_tombstones() {
        let pool = test_pool().await;
        insert_env(&pool, &make_env("e1", OLD)).await;
        sqlx::query("INSERT INTO pinned_tabs (id, name, environment_id, sort_order, created_at, updated_at) VALUES ('t1', 'T', 'e1', 0, ?, ?)")
            .bind(OLD)
            .bind(OLD)
            .execute(&pool)
            .await
            .unwrap();

        sqlx::query("DELETE FROM environments WHERE id = 'e1'")
            .execute(&pool)
            .await
            .unwrap();

        assert_eq!(count_where(&pool, "pinned_tabs", "t1").await, 0);
        assert_eq!(tombstone_count(&pool, "e1").await, 1);
        assert_eq!(tombstone_count(&pool, "t1").await, 1);
    }

    #[tokio::test]
    async fn reparented_folder_survives_parent_tombstone() {
        let pool = test_pool().await;
        let root = "11111111-1111-1111-1111-111111111111";
        let parent = "22222222-2222-2222-2222-222222222222";
        let child = "33333333-3333-3333-3333-333333333333";
        let parent_uuid = Uuid::parse_str(parent).unwrap();
        let root_uuid = Uuid::parse_str(root).unwrap();

        insert_folder(&pool, &make_folder(root, None, OLD)).await;
        insert_folder(&pool, &make_folder(parent, None, OLD)).await;
        insert_folder(&pool, &make_folder(child, Some(parent_uuid), OLD)).await;

        // Remote reparented child under root (newer), then deleted parent.
        let mut payload = empty_payload();
        payload.folders.push(make_folder(child, Some(root_uuid), NEW));
        payload.tombstones.push(make_tombstone("folders", parent, NEW));
        let result = merge(&pool, &payload).await.unwrap();

        assert_eq!(result.entities_deleted, 1);
        assert_eq!(count_where(&pool, "folders", parent).await, 0);
        assert_eq!(count_where(&pool, "folders", child).await, 1);
        let (c_parent,): (Option<Uuid>,) =
            sqlx::query_as("SELECT parent_id FROM folders WHERE id = ?")
                .bind(Uuid::parse_str(child).unwrap())
                .fetch_one(&pool)
                .await
                .unwrap();
        assert_eq!(c_parent, Some(root_uuid));
    }
}
