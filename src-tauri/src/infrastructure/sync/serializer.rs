use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;
use crate::domain::connection::models::{ServerProfile, Folder};
use crate::application::profile_service::ProfileService;
use crate::application::folder_service::FolderService;
use crate::application::pinned_tab_service::{PinnedTab, PinnedTabService};
use crate::application::environment_service::{Environment, EnvironmentService};
use crate::error::sync::SyncError;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncPayload {
    pub format_version: u32,
    pub exported_at: String,
    pub profiles: Vec<ServerProfile>,
    pub folders: Vec<Folder>,
    pub settings: Vec<SettingEntry>,
    pub settings_updated_at: Option<String>,
    #[serde(default)]
    pub pinned_tabs: Vec<PinnedTab>,
    #[serde(default)]
    pub environments: Vec<Environment>,
    #[serde(default)]
    pub tombstones: Vec<SyncTombstone>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingEntry {
    pub key: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct SyncTombstone {
    pub entity_type: String,
    pub entity_id: String,
    pub deleted_at: String,
}

const SYNC_FORMAT_VERSION: u32 = 1;

const EXCLUDED_SETTING_KEYS: &[&str] = &[
    "last_export_folder",
    "last_import_folder",
    "device_id",
    "keys_directory",
    "sftp_external_editor_path",
    "sftp_default_download_dir",
    "mcp_port",
];

pub async fn serialize(pool: &SqlitePool) -> Result<SyncPayload, SyncError> {
    let mut profiles = ProfileService::get_all_profiles(pool).await?;
    for profile in &mut profiles {
        if let Some(path) = &profile.private_key_path {
            profile.private_key_path = Some(
                std::path::Path::new(path)
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| path.clone()),
            );
        }
    }

    let folders = FolderService::get_all_folders(pool).await?;

    let all_settings = get_all_settings(pool).await?;
    let settings: Vec<SettingEntry> = all_settings
        .into_iter()
        .filter(|(key, _)| !EXCLUDED_SETTING_KEYS.contains(&key.as_str()))
        .map(|(key, value)| SettingEntry { key, value })
        .collect();

    let settings_updated_at = get_sync_metadata(pool, "settings_updated_at").await?;
    let pinned_tabs = PinnedTabService::get_all(pool).await?;
    let environments = EnvironmentService::get_all(pool).await?;
    let tombstones = get_all_tombstones(pool).await?;

    Ok(SyncPayload {
        format_version: SYNC_FORMAT_VERSION,
        exported_at: chrono::Utc::now().to_rfc3339(),
        profiles,
        folders,
        settings,
        settings_updated_at,
        pinned_tabs,
        environments,
        tombstones,
    })
}

pub async fn from_json(data: &[u8]) -> Result<SyncPayload, SyncError> {
    serde_json::from_slice(data).map_err(|e| SyncError::Deserialization(e.to_string()))
}

async fn get_all_settings(pool: &SqlitePool) -> Result<Vec<(String, String)>, SyncError> {
    let rows: Vec<(String, String)> = sqlx::query_as("SELECT key, value FROM settings")
        .fetch_all(pool)
        .await?;
    Ok(rows)
}

async fn get_all_tombstones(pool: &SqlitePool) -> Result<Vec<SyncTombstone>, SyncError> {
    let rows = sqlx::query_as::<_, SyncTombstone>(
        "SELECT entity_type, entity_id, deleted_at FROM sync_tombstones",
    )
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

pub async fn get_sync_metadata(pool: &SqlitePool, key: &str) -> Result<Option<String>, SyncError> {
    let row: Option<(String,)> = sqlx::query_as("SELECT value FROM sync_metadata WHERE key = ?")
        .bind(key)
        .fetch_optional(pool)
        .await?;
    Ok(row.map(|(v,)| v))
}

pub async fn set_sync_metadata(pool: &SqlitePool, key: &str, value: &str) -> Result<(), SyncError> {
    let now = chrono::Utc::now().to_rfc3339();
    sqlx::query("INSERT INTO sync_metadata (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
        .bind(key)
        .bind(value)
        .bind(now)
        .execute(pool)
        .await?;
    Ok(())
}
