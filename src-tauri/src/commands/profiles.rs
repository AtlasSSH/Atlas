use std::path::PathBuf;
use crate::error::ipc::IpcError;
use crate::domain::connection::models::*;
use crate::application::profile_service::ProfileService;
use crate::infrastructure::filesystem::export_import;
use crate::state::AppState;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;
use uuid::Uuid;
use chrono::Utc;

fn get_pool(app: &AppHandle) -> Result<sqlx::SqlitePool, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    s.db_clone()
}

#[tauri::command]
pub async fn get_server_profiles(app: AppHandle) -> Result<Vec<ServerProfile>, IpcError> {
    let pool = get_pool(&app)?;
    ProfileService::get_all_profiles(&pool).await.map_err(|e| IpcError::new("DB_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn get_server_profile(app: AppHandle, id: String) -> Result<ServerProfile, IpcError> {
    let pool = get_pool(&app)?;
    ProfileService::get_profile(&pool, &id).await.map_err(|e| IpcError::new("DB_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn create_server_profile(app: AppHandle, profile: CreateProfileInput) -> Result<ServerProfile, IpcError> {
    let now = Utc::now();
    let new_profile = ServerProfile {
        id: Uuid::new_v4(),
        name: profile.name,
        hostname: profile.hostname,
        port: profile.port,
        username: profile.username,
        auth_type: profile.auth_type,
        credential_id: profile.credential_id,
        private_key_path: profile.private_key_path,
        folder_id: profile.folder_id,
        sort_order: 0,
        startup_command: profile.startup_command,
        terminal_prefs: profile.terminal_prefs,
        sftp_prefs: profile.sftp_prefs,
connection_prefs: profile.connection_prefs,
            icon_color: profile.icon_color,
            created_at: now,
            updated_at: now,
        };
        let pool = get_pool(&app)?;
    ProfileService::create_profile(&pool, &new_profile).await.map_err(|e| IpcError::new("DB_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn update_server_profile(app: AppHandle, id: String, profile: serde_json::Value) -> Result<ServerProfile, IpcError> {
    let profile: ServerProfile = serde_json::from_value(profile)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;
    let pool = get_pool(&app)?;
    ProfileService::update_profile(&pool, &id, &profile).await.map_err(|e| IpcError::new("DB_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn delete_server_profile(app: AppHandle, id: String) -> Result<(), IpcError> {
    let pool = get_pool(&app)?;
    ProfileService::delete_profile(&pool, &id).await.map_err(|e| IpcError::new("DB_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn duplicate_server_profile(app: AppHandle, id: String) -> Result<ServerProfile, IpcError> {
    let pool = get_pool(&app)?;
    ProfileService::duplicate_profile(&pool, &id).await.map_err(|e| IpcError::new("DB_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn export_profiles(app: AppHandle, profile_ids: Vec<String>) -> Result<serde_json::Value, IpcError> {
    let folder_path = app.dialog()
        .file()
        .blocking_pick_folder();

    let folder_path = match folder_path {
        Some(path) => path.to_string(),
        None => return Err(IpcError::new("CANCELLED", "Folder selection was cancelled")),
    };

    let target_dir = PathBuf::from(&folder_path);
    let pool = get_pool(&app)?;

    let all_profiles = ProfileService::get_all_profiles(&pool).await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;

    let profiles: Vec<ServerProfile> = all_profiles
        .into_iter()
        .filter(|p| profile_ids.contains(&p.id.to_string()))
        .collect();

    let folder_names: Vec<(Uuid, String, Option<Uuid>)> = Vec::new();

    let result = export_import::export_profiles_to_folder(&profiles, &folder_names, &target_dir);

    if let Err(e) = ProfileService::set_last_export_folder(&pool, &folder_path).await {
        tracing::warn!("Failed to save last export folder: {}", e);
    }

    serde_json::to_value(result).map_err(|e| IpcError::new("SERIALIZE_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn export_all_profiles(app: AppHandle) -> Result<serde_json::Value, IpcError> {
    let folder_path = app.dialog()
        .file()
        .blocking_pick_folder();

    let folder_path = match folder_path {
        Some(path) => path.to_string(),
        None => return Err(IpcError::new("CANCELLED", "Folder selection was cancelled")),
    };

    let target_dir = PathBuf::from(&folder_path);
    let pool = get_pool(&app)?;

    let profiles = ProfileService::get_all_profiles(&pool).await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;

    let folder_names: Vec<(Uuid, String, Option<Uuid>)> = Vec::new();

    let result = export_import::export_profiles_to_folder(&profiles, &folder_names, &target_dir);

    if let Err(e) = ProfileService::set_last_export_folder(&pool, &folder_path).await {
        tracing::warn!("Failed to save last export folder: {}", e);
    }

    serde_json::to_value(result).map_err(|e| IpcError::new("SERIALIZE_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn import_profiles(app: AppHandle) -> Result<serde_json::Value, IpcError> {
    let folder_path = app.dialog()
        .file()
        .blocking_pick_folder();

    let folder_path = match folder_path {
        Some(path) => path.to_string(),
        None => return Err(IpcError::new("CANCELLED", "Folder selection was cancelled")),
    };

    let source_dir = PathBuf::from(&folder_path);

    let (exports, parse_errors) = export_import::import_profiles_from_folder(&source_dir);

    let pool = get_pool(&app)?;

    let mut imported_profiles = Vec::new();
    let mut imported_count = 0;
    let mut skipped_count = 0;
    let mut errors = parse_errors;

    for export in exports {
        let profile = ServerProfile {
            id: Uuid::new_v4(),
            name: export.profile.name,
            hostname: export.profile.hostname,
            port: export.profile.port,
            username: export.profile.username,
            auth_type: export.profile.auth_type,
            credential_id: None,
            private_key_path: export.profile.private_key_path,
            folder_id: None,
            sort_order: 0,
            startup_command: export.profile.startup_command,
            terminal_prefs: export.profile.terminal_prefs,
            sftp_prefs: export.profile.sftp_prefs,
            connection_prefs: export.profile.connection_prefs,
            icon_color: export.profile.icon_color,
            created_at: Utc::now(),
            updated_at: Utc::now(),
        };

        match ProfileService::create_profile(&pool, &profile).await {
            Ok(p) => {
                imported_profiles.push(p);
                imported_count += 1;
            }
            Err(e) => {
                skipped_count += 1;
                errors.push(format!("Failed to import '{}': {}", profile.name, e));
            }
        }
    }

    if let Err(e) = ProfileService::set_last_import_folder(&pool, &folder_path).await {
        tracing::warn!("Failed to save last import folder: {}", e);
    }

    let result = export_import::ImportResultData {
        imported_count,
        skipped_count,
        errors,
        imported_profiles,
    };

    serde_json::to_value(result).map_err(|e| IpcError::new("SERIALIZE_ERROR", e.to_string()))
}
