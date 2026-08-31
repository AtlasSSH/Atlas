use crate::error::ipc::IpcError;
use crate::application::connection_service::{ConnectionService, build_reconnect_config};
use crate::application::profile_service::ProfileService;
use crate::domain::connection::models::{AuthType, ServerProfile, ConnectionPrefs};
use crate::domain::credentials::store::CredentialStore;
use crate::state::{AppState, SessionInfo};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};
use uuid::Uuid;

async fn resolve_stored_password(
    app: &AppHandle,
    profile: &ServerProfile,
    password: Option<&str>,
) -> Result<Option<String>, IpcError> {
    if password.is_some() || profile.auth_type != AuthType::Password {
        return Ok(password.map(|s| s.to_string()));
    }
    let Some(ref cred_id) = profile.credential_id else {
        return Ok(None);
    };
    let store = {
        let state = app.state::<Mutex<AppState>>();
        let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
        s.sync_credential_store.clone()
    };
    let stored = store
        .get_credential(cred_id)
        .await
        .map_err(|e| IpcError::new("CREDENTIAL_STORE_ERROR", e.to_string()))?;
    Ok(stored)
}

fn get_pool(app: &AppHandle) -> Result<sqlx::SqlitePool, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    s.db_clone()
}

fn get_session_manager(app: &AppHandle) -> Result<Arc<crate::state::SessionManager>, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    Ok(s.session_manager.clone())
}

#[tauri::command]
pub async fn connect_ssh(
    app: AppHandle,
    profile_id: String,
    password: Option<String>,
    username: Option<String>,
) -> Result<String, IpcError> {
    let pool = get_pool(&app)?;
    let mut profile = ProfileService::get_profile(&pool, &profile_id)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;

    if let Some(u) = username {
        profile.username = u;
    }

    let session_manager = get_session_manager(&app)?;

    let password = resolve_stored_password(&app, &profile, password.as_deref()).await?;

    let session_id = ConnectionService::connect(
        &app,
        &pool,
        &session_manager,
        &profile,
        password.as_deref(),
    )
    .await?;

    ConnectionService::open_terminal(
        &session_manager,
        session_id,
        &app,
        80,
        24,
        profile.startup_command.as_deref(),
        build_reconnect_config(&profile, &pool).await,
        pool.clone(),
        profile.clone(),
    )
    .await?;

    Ok(session_id.to_string())
}

#[tauri::command]
pub async fn connect_ssh_inline(
    app: AppHandle,
    hostname: String,
    port: u16,
    username: String,
    auth_type: String,
    private_key_path: Option<String>,
    password: Option<String>,
    profile_id: Option<String>,
) -> Result<String, IpcError> {
    let pool = get_pool(&app)?;

    let auth = match auth_type.as_str() {
        "password" => AuthType::Password,
        "private_key" => AuthType::PrivateKey,
        "ssh_agent" => AuthType::SshAgent,
        _ => return Err(IpcError::new("INVALID_INPUT", format!("Unknown auth type: {}", auth_type))),
    };

    let session_manager = get_session_manager(&app)?;

    let profile = if let Some(pid) = profile_id.as_deref() {
        let mut p = ProfileService::get_profile(&pool, pid)
            .await
            .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;
        p.username = username;
        p
    } else {
        let id = Uuid::new_v4();
        let now = chrono::Utc::now();
        ServerProfile {
            id,
            name: format!("{}@{}", username, hostname),
            hostname,
            port,
            username,
            auth_type: auth,
            credential_id: None,
            private_key_path,
            folder_id: None,
            sort_order: 0,
            startup_command: None,
            terminal_prefs: Default::default(),
            sftp_prefs: Default::default(),
            connection_prefs: ConnectionPrefs::default(),
            icon_color: None,
            created_at: now,
            updated_at: now,
        }
    };

    let password = resolve_stored_password(&app, &profile, password.as_deref()).await?;

    let session_id = ConnectionService::connect(
        &app,
        &pool,
        &session_manager,
        &profile,
        password.as_deref(),
    )
    .await?;

    ConnectionService::open_terminal(
        &session_manager,
        session_id,
        &app,
        80,
        24,
        profile.startup_command.as_deref(),
        build_reconnect_config(&profile, &pool).await,
        pool.clone(),
        profile.clone(),
    )
    .await?;

    Ok(session_id.to_string())
}

#[tauri::command]
pub async fn disconnect_session(app: AppHandle, session_id: String) -> Result<(), IpcError> {
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", format!("Invalid session ID: {}", e)))?;

    let session_manager = get_session_manager(&app)?;

    ConnectionService::disconnect(&app, &session_manager, sid)
        .await?;

    Ok(())
}

#[tauri::command]
pub async fn reconnect_session(
    app: AppHandle,
    session_id: String,
    profile_id: String,
    password: Option<String>,
) -> Result<(), IpcError> {
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", format!("Invalid session ID: {}", e)))?;

    let pool = get_pool(&app)?;
    let mut profile = ProfileService::get_profile(&pool, &profile_id)
        .await
        .map_err(|e| IpcError::new("DB_ERROR", e.to_string()))?;

    let session_manager = get_session_manager(&app)?;

    // Override username if the session was created via "Connect As"
    if let Some(info) = session_manager.get_session_info(sid).await {
        if let Some(ref stored_username) = info.username {
            if stored_username != &profile.username {
                profile.username = stored_username.clone();
            }
        }
    }

    let password = resolve_stored_password(&app, &profile, password.as_deref()).await?;

    ConnectionService::reconnect(
        &app,
        &pool,
        &session_manager,
        sid,
        &profile,
        password.as_deref(),
    )
    .await?;

    ConnectionService::open_terminal(
        &session_manager,
        sid,
        &app,
        80,
        24,
        profile.startup_command.as_deref(),
        build_reconnect_config(&profile, &pool).await,
        pool.clone(),
        profile.clone(),
    )
    .await?;

    Ok(())
}

#[tauri::command]
pub async fn list_active_sessions(app: AppHandle) -> Result<Vec<SessionInfo>, IpcError> {
    let session_manager = get_session_manager(&app)?;
    let sessions = session_manager.list_sessions().await;
    Ok(sessions)
}

#[tauri::command]
pub async fn get_session_buffer(app: AppHandle, session_id: String) -> Result<String, IpcError> {
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", format!("Invalid session ID: {}", e)))?;
    let session_manager = get_session_manager(&app)?;
    let buffer = session_manager.get_scrollback(sid).await.unwrap_or_default();
    Ok(String::from_utf8_lossy(&buffer).into_owned())
}
