use std::path::PathBuf;
use std::collections::HashMap;
use crate::error::ipc::IpcError;
use crate::domain::connection::models::*;
use crate::application::profile_service::ProfileService;
use crate::application::folder_service::FolderService;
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

fn trigger_sync_push(app: &AppHandle) {
    let state = app.state::<Mutex<AppState>>();
    if let Ok(s) = state.lock() {
        if let (Some(pool), Some(dir)) = (&s.db, &s.app_data_dir) {
            crate::application::sync_service::trigger_debounced_push(pool.clone(), dir, app.clone(), s.sync_credential_store.clone());
        }
    };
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
    let result = ProfileService::create_profile(&pool, &new_profile).await.map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
    trigger_sync_push(&app);
    Ok(result)
}

#[tauri::command]
pub async fn update_server_profile(app: AppHandle, id: String, profile: serde_json::Value) -> Result<ServerProfile, IpcError> {
    let profile: ServerProfile = serde_json::from_value(profile)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;
    let pool = get_pool(&app)?;
    let result = ProfileService::update_profile(&pool, &id, &profile).await.map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
    trigger_sync_push(&app);
    Ok(result)
}

#[tauri::command]
pub async fn delete_server_profile(app: AppHandle, id: String) -> Result<(), IpcError> {
    let pool = get_pool(&app)?;
    ProfileService::delete_profile(&pool, &id).await.map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
    trigger_sync_push(&app);
    Ok(())
}

#[tauri::command]
pub async fn duplicate_server_profile(app: AppHandle, id: String) -> Result<ServerProfile, IpcError> {
    let pool = get_pool(&app)?;
    let result = ProfileService::duplicate_profile(&pool, &id).await.map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
    trigger_sync_push(&app);
    Ok(result)
}

#[tauri::command]
pub async fn export_profiles(app: AppHandle, profile_ids: Vec<String>) -> Result<serde_json::Value, IpcError> {
    let file_path = app.dialog()
        .file()
        .add_filter("JSON", &["json"])
        .set_file_name("atlas-export.json")
        .blocking_save_file();

    let file_path = match file_path {
        Some(path) => PathBuf::from(path.to_string()),
        None => return Err(IpcError::new("CANCELLED", "File selection was cancelled")),
    };

    let pool = get_pool(&app)?;

    let all_profiles = ProfileService::get_all_profiles(&pool).await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;

    let selected_profiles: Vec<ServerProfile> = all_profiles
        .into_iter()
        .filter(|p| profile_ids.contains(&p.id.to_string()))
        .collect();

    let all_folders = FolderService::get_all_folders(&pool).await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;

    let needed_folder_ids: std::collections::HashSet<Uuid> = selected_profiles
        .iter()
        .filter_map(|p| p.folder_id)
        .collect();

    let mut needed_folders: Vec<Folder> = all_folders
        .iter()
        .filter(|f| needed_folder_ids.contains(&f.id))
        .cloned()
        .collect();

    for folder in &all_folders {
        let mut current_id = folder.parent_id;
        while let Some(pid) = current_id {
            if needed_folders.iter().any(|f| f.id == pid) {
                break;
            }
            if let Some(parent) = all_folders.iter().find(|f| f.id == pid) {
                needed_folders.push(parent.clone());
                current_id = parent.parent_id;
            } else {
                break;
            }
        }
    }

    let result = export_import::export_connections_to_file(&selected_profiles, &needed_folders, &file_path);

    if let Err(e) = ProfileService::set_last_export_folder(&pool, &file_path.to_string_lossy()).await {
        tracing::warn!("Failed to save last export path: {}", e);
    }

    serde_json::to_value(result).map_err(|e| IpcError::new("SERIALIZE_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn export_all_profiles(app: AppHandle) -> Result<serde_json::Value, IpcError> {
    let file_path = app.dialog()
        .file()
        .add_filter("JSON", &["json"])
        .set_file_name("atlas-export.json")
        .blocking_save_file();

    let file_path = match file_path {
        Some(path) => PathBuf::from(path.to_string()),
        None => return Err(IpcError::new("CANCELLED", "File selection was cancelled")),
    };

    let pool = get_pool(&app)?;

    let profiles = ProfileService::get_all_profiles(&pool).await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;

    let folders = FolderService::get_all_folders(&pool).await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;

    let result = export_import::export_connections_to_file(&profiles, &folders, &file_path);

    if let Err(e) = ProfileService::set_last_export_folder(&pool, &file_path.to_string_lossy()).await {
        tracing::warn!("Failed to save last export path: {}", e);
    }

    serde_json::to_value(result).map_err(|e| IpcError::new("SERIALIZE_ERROR", e.to_string()))
}

#[tauri::command]
pub async fn import_profiles(app: AppHandle) -> Result<serde_json::Value, IpcError> {
    let file_path = app.dialog()
        .file()
        .add_filter("JSON", &["json"])
        .add_filter("MobaXterm", &["mxtsessions"])
        .blocking_pick_file();

    let file_path = match file_path {
        Some(path) => PathBuf::from(path.to_string()),
        None => return Err(IpcError::new("CANCELLED", "File selection was cancelled")),
    };

    let (imported_folders, imported_profile_data, parse_errors) =
        export_import::import_connections_from_file(&file_path);

    let pool = get_pool(&app)?;

    let existing_folders = FolderService::get_all_folders(&pool).await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;

    let mut folder_map: HashMap<String, Uuid> = HashMap::new();
    for f in &existing_folders {
        let key = match f.parent_id {
            Some(pid) => {
                let parent_name = existing_folders.iter().find(|pf| pf.id == pid).map(|pf| pf.name.as_str()).unwrap_or("");
                format!("{}\\{}", parent_name, f.name)
            }
            None => f.name.clone(),
        };
        folder_map.insert(key, f.id);
    }

    let mut sorted_folders = imported_folders.clone();
    sorted_folders.sort_by_key(|f| f.parent_name.is_some());

    let mut imported_folders_count = 0usize;
    let mut errors = parse_errors;

    for ef in &sorted_folders {
        let parent_uuid = ef.parent_name.as_ref().and_then(|pn| {
            folder_map.get(pn).copied()
        });

        let full_path = match &ef.parent_name {
            Some(pn) => format!("{}\\{}", pn, ef.name),
            None => ef.name.clone(),
        };

        if folder_map.contains_key(&full_path) {
            continue;
        }

        match FolderService::create_folder(&pool, &ef.name, parent_uuid, ef.icon_color.as_deref()).await {
            Ok(folder) => {
                folder_map.insert(full_path, folder.id);
                imported_folders_count += 1;
            }
            Err(e) => {
                errors.push(format!("Failed to create folder '{}': {}", ef.name, e));
            }
        }
    }

    let mut imported_profiles = Vec::new();
    let mut imported_count = 0;
    let mut skipped_count = 0;

    for ep in &imported_profile_data {
        let folder_id = ep.folder_name.as_ref().and_then(|fn_name| {
            sorted_folders.iter().find_map(|ef| {
                if ef.name == *fn_name {
                    let full_path = match &ef.parent_name {
                        Some(pn) => format!("{}\\{}", pn, ef.name),
                        None => ef.name.clone(),
                    };
                    folder_map.get(&full_path).copied()
                } else {
                    None
                }
            }).or_else(|| {
                let root_key = fn_name.clone();
                folder_map.get(&root_key).copied()
            })
        });

        let profile = ServerProfile {
            id: Uuid::new_v4(),
            name: ep.name.clone(),
            hostname: ep.hostname.clone(),
            port: ep.port,
            username: ep.username.clone(),
            auth_type: ep.auth_type.clone(),
            credential_id: None,
            private_key_path: ep.private_key_path.clone(),
            folder_id,
            sort_order: 0,
            startup_command: ep.startup_command.clone(),
            terminal_prefs: ep.terminal_prefs.clone(),
            sftp_prefs: ep.sftp_prefs.clone(),
            connection_prefs: ep.connection_prefs.clone(),
            icon_color: ep.icon_color.clone(),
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

    if let Err(e) = ProfileService::set_last_import_folder(&pool, &file_path.to_string_lossy()).await {
        tracing::warn!("Failed to save last import path: {}", e);
    }

    let result = export_import::ImportResultData {
        imported_count,
        skipped_count,
        imported_folders_count,
        errors,
        imported_profiles,
    };

    if imported_count > 0 || imported_folders_count > 0 {
        trigger_sync_push(&app);
    }

    serde_json::to_value(result).map_err(|e| IpcError::new("SERIALIZE_ERROR", e.to_string()))
}
