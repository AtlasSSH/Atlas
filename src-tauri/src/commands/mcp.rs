use crate::error::ipc::IpcError;
use crate::infrastructure::mcp::consent::ConsentManager;
use crate::infrastructure::mcp::server::McpServer;
use crate::infrastructure::database::settings_repo;
use crate::state::AppState;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Manager};
use uuid::Uuid;

fn get_pool(app: &AppHandle) -> Result<sqlx::SqlitePool, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    s.db_clone()
}

fn get_consent_manager(app: &AppHandle) -> Result<Arc<ConsentManager>, IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
    s.consent_manager
        .clone()
        .ok_or_else(|| IpcError::new("NOT_INITIALIZED", "MCP consent manager not initialized"))
}

#[tauri::command]
pub async fn get_mcp_status(app: AppHandle) -> Result<McpStatus, IpcError> {
    let pool = get_pool(&app)?;

    let enabled = settings_repo::get_setting(&pool, "mcp_enabled")
        .await
        .ok()
        .flatten()
        .map(|v| v == "true")
        .unwrap_or(false);

    let port = settings_repo::get_setting(&pool, "mcp_port")
        .await
        .ok()
        .flatten()
        .and_then(|v| v.parse::<u16>().ok())
        .unwrap_or(23751);

    let running = {
        let state = app.state::<Mutex<AppState>>();
        let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
        let mcp_guard = s.mcp_server.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
        mcp_guard.is_some()
    };

    Ok(McpStatus {
        enabled,
        running,
        port,
        url: format!("http://localhost:{}/sse", port),
    })
}

#[tauri::command]
pub async fn start_mcp_server(app: AppHandle) -> Result<(), IpcError> {
    let pool = get_pool(&app)?;

    let port = settings_repo::get_setting(&pool, "mcp_port")
        .await
        .ok()
        .flatten()
        .and_then(|v| v.parse::<u16>().ok())
        .unwrap_or(23751);

    let yolo_mode = settings_repo::get_setting(&pool, "mcp_yolo_mode")
        .await
        .ok()
        .flatten()
        .map(|v| v == "true")
        .unwrap_or(false);

    let command_allowlist = settings_repo::get_setting(&pool, "mcp_command_allowlist")
        .await
        .ok()
        .flatten()
        .and_then(|v| serde_json::from_str::<Vec<String>>(&v).ok())
        .unwrap_or_default();

    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;

    let session_manager = s.session_manager.clone();
    let consent_manager = s.consent_manager.clone().ok_or_else(|| {
        IpcError::new("NOT_INITIALIZED", "MCP consent manager not initialized")
    })?;

    let mut mcp_guard = s
        .mcp_server
        .lock()
        .map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;

    if mcp_guard.is_some() {
        return Err(IpcError::new("ALREADY_RUNNING", "MCP server is already running"));
    }

    let server = McpServer::start(app.clone(), session_manager, consent_manager, pool, port, yolo_mode, command_allowlist);
    *mcp_guard = Some(server);

    tracing::info!("MCP server started on port {}", port);
    Ok(())
}

#[tauri::command]
pub async fn stop_mcp_server(app: AppHandle) -> Result<(), IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;

    let mut mcp_guard = s
        .mcp_server
        .lock()
        .map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;

    if let Some(mut server) = mcp_guard.take() {
        server.stop();
        tracing::info!("MCP server stopped");
    }

    Ok(())
}

#[tauri::command]
pub async fn respond_to_consent(
    app: AppHandle,
    request_id: String,
    approved: bool,
) -> Result<(), IpcError> {
    let consent_manager = get_consent_manager(&app)?;
    consent_manager
        .respond(&request_id, approved)
        .await
        .map_err(|e| IpcError::new("CONSENT_ERROR", e))
}

#[tauri::command]
pub async fn set_mcp_yolo_mode(app: AppHandle, enabled: bool) -> Result<(), IpcError> {
    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;

    let mcp_guard = s
        .mcp_server
        .lock()
        .map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;

    if let Some(server) = mcp_guard.as_ref() {
        server.set_yolo_mode(enabled);
    }

    Ok(())
}

#[tauri::command]
pub async fn set_mcp_command_allowlist(
    app: AppHandle,
    patterns: Vec<String>,
) -> Result<(), IpcError> {
    crate::infrastructure::mcp::server::validate_command_allowlist(&patterns)
        .map_err(|e| IpcError::new("INVALID_INPUT", e))?;

    let state = app.state::<Mutex<AppState>>();
    let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;

    let mcp_guard = s
        .mcp_server
        .lock()
        .map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;

    if let Some(server) = mcp_guard.as_ref() {
        server.set_command_allowlist(&patterns);
    }

    Ok(())
}

#[tauri::command]
pub async fn set_session_mcp_access(app: AppHandle, session_id: String, enabled: bool) -> Result<(), IpcError> {
    let sid = uuid::Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", format!("Invalid session ID: {}", e)))?;

    let state = app.state::<Mutex<AppState>>();
    let session_manager = {
        let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
        s.session_manager.clone()
    };
    session_manager.set_mcp_excluded(sid, !enabled).await;

    tracing::info!(
        "MCP access for session {} set to {}",
        session_id,
        enabled
    );

    Ok(())
}

#[tauri::command]
pub async fn set_session_display_name(
    app: AppHandle,
    session_id: String,
    display_name: String,
) -> Result<(), IpcError> {
    let sid = Uuid::parse_str(&session_id)
        .map_err(|e| IpcError::new("INVALID_INPUT", format!("Invalid session ID: {}", e)))?;
    let session_manager = {
        let state = app.state::<Mutex<AppState>>();
        let s = state.lock().map_err(|e| IpcError::new("LOCK_ERROR", e.to_string()))?;
        s.session_manager.clone()
    };
    session_manager.set_session_display_name(sid, display_name).await;
    Ok(())
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpStatus {
    pub enabled: bool,
    pub running: bool,
    pub port: u16,
    pub url: String,
}
