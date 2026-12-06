use crate::error::ipc::IpcError;
use crate::state::AppState;
use crate::infrastructure::database::settings_repo;
use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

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
pub async fn get_settings(app: AppHandle) -> Result<AppSettings, IpcError> {
    let pool = get_pool(&app)?;
    let pool = &pool;

    let mut settings = AppSettings::default();

    if let Ok(Some(val)) = settings_repo::get_setting(pool, "terminal_font_family").await {
        settings.terminal.font_family = val;
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "terminal_font_size").await {
        settings.terminal.font_size = val.parse().unwrap_or(14);
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "terminal_cursor_style").await {
        settings.terminal.cursor_style = val;
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "terminal_cursor_blink").await {
        settings.terminal.cursor_blink = val == "true";
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "terminal_scrollback").await {
        settings.terminal.scrollback = val.parse().unwrap_or(10000);
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "terminal_copy_on_select").await {
        settings.terminal.copy_on_select = val == "true";
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "terminal_bell_style").await {
        settings.terminal.bell_style = val;
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "terminal_webgl_rendering").await {
        settings.terminal.webgl_rendering = val == "true";
    }

    if let Ok(Some(val)) = settings_repo::get_setting(pool, "ssh_connection_timeout_secs").await {
        settings.ssh.connection_timeout_secs = val.parse().unwrap_or(30);
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "ssh_keepalive_enabled").await {
        settings.ssh.keepalive_enabled = val == "true";
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "ssh_keepalive_interval_secs").await {
        settings.ssh.keepalive_interval_secs = val.parse().unwrap_or(30);
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "ssh_keepalive_timeout_secs").await {
        settings.ssh.keepalive_timeout_secs = val.parse().unwrap_or(10);
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "ssh_auto_reconnect").await {
        settings.ssh.auto_reconnect = val == "true";
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "ssh_max_reconnect_attempts").await {
        settings.ssh.max_reconnect_attempts = val.parse().unwrap_or(3);
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "ssh_reconnect_backoff_initial_ms").await {
        settings.ssh.reconnect_backoff_initial_ms = val.parse().unwrap_or(1000);
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "ssh_reconnect_backoff_max_ms").await {
        settings.ssh.reconnect_backoff_max_ms = val.parse().unwrap_or(30000);
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "ssh_default_auth_method").await {
        settings.ssh.default_auth_method = val;
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "ssh_default_username").await {
        settings.ssh.default_username = val;
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "ssh_remember_passphrase").await {
        settings.ssh.remember_passphrase = val == "true";
    }
    if let Ok(Some(dir)) = settings_repo::get_setting(pool, "keys_directory").await {
        settings.ssh.keys_directory = dir;
    } else {
        settings.ssh.keys_directory = crate::infrastructure::filesystem::path_utils::default_keys_dir()
            .to_string_lossy()
            .to_string();
    }

    if let Ok(Some(val)) = settings_repo::get_setting(pool, "sftp_show_hidden_files").await {
        settings.sftp.show_hidden_files = val == "true";
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "sftp_default_download_dir").await {
        settings.sftp.default_download_dir = val;
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "sftp_transfer_concurrency").await {
        settings.sftp.transfer_concurrency = val.parse().unwrap_or(4);
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "sftp_confirm_before_delete").await {
        settings.sftp.confirm_before_delete = val == "true";
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "sftp_confirm_before_overwrite").await {
        settings.sftp.confirm_before_overwrite = val == "true";
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "sftp_external_editor_path").await {
        settings.sftp.external_editor_path = val;
    }

    if let Ok(Some(val)) = settings_repo::get_setting(pool, "appearance_theme").await {
        settings.appearance.theme = val;
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "appearance_terminal_theme").await {
        settings.appearance.terminal_theme = val;
    }

    if let Ok(Some(val)) = settings_repo::get_setting(pool, "shortcuts_reconnect_key").await {
        settings.shortcuts.reconnect_key = val;
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "shortcuts_close_tab_key").await {
        settings.shortcuts.close_tab_key = val;
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "shortcuts_search_key").await {
        settings.shortcuts.search_key = val;
    }

    if let Ok(Some(val)) = settings_repo::get_setting(pool, "mcp_enabled").await {
        settings.mcp.enabled = val == "true";
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "mcp_port").await {
        settings.mcp.port = val.parse().unwrap_or(23751);
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "mcp_yolo_mode").await {
        settings.mcp.yolo_mode = val == "true";
    }
    if let Ok(Some(val)) = settings_repo::get_setting(pool, "mcp_command_allowlist").await {
        settings.mcp.command_allowlist = serde_json::from_str(&val).unwrap_or_default();
    }

    Ok(settings)
}

#[tauri::command]
pub async fn update_settings(app: AppHandle, settings: serde_json::Value) -> Result<AppSettings, IpcError> {
    let settings: AppSettings = serde_json::from_value(settings)
        .map_err(|e| IpcError::new("INVALID_INPUT", e.to_string()))?;

    crate::infrastructure::mcp::server::validate_command_allowlist(
        &settings.mcp.command_allowlist,
    )
    .map_err(|e| IpcError::new("INVALID_INPUT", e))?;

    let pool = get_pool(&app)?;
    let pool = &pool;

    let command_allowlist_json =
        serde_json::to_string(&settings.mcp.command_allowlist).unwrap_or_else(|_| "[]".to_string());

    let pairs = [
        ("terminal_font_family", settings.terminal.font_family.as_str()),
        ("terminal_font_size", &settings.terminal.font_size.to_string()),
        ("terminal_cursor_style", settings.terminal.cursor_style.as_str()),
        ("terminal_cursor_blink", if settings.terminal.cursor_blink { "true" } else { "false" }),
        ("terminal_scrollback", &settings.terminal.scrollback.to_string()),
        ("terminal_copy_on_select", if settings.terminal.copy_on_select { "true" } else { "false" }),
        ("terminal_bell_style", settings.terminal.bell_style.as_str()),
        ("terminal_webgl_rendering", if settings.terminal.webgl_rendering { "true" } else { "false" }),
        ("ssh_connection_timeout_secs", &settings.ssh.connection_timeout_secs.to_string()),
        ("ssh_keepalive_enabled", if settings.ssh.keepalive_enabled { "true" } else { "false" }),
        ("ssh_keepalive_interval_secs", &settings.ssh.keepalive_interval_secs.to_string()),
        ("ssh_keepalive_timeout_secs", &settings.ssh.keepalive_timeout_secs.to_string()),
        ("ssh_auto_reconnect", if settings.ssh.auto_reconnect { "true" } else { "false" }),
        ("ssh_max_reconnect_attempts", &settings.ssh.max_reconnect_attempts.to_string()),
        ("ssh_reconnect_backoff_initial_ms", &settings.ssh.reconnect_backoff_initial_ms.to_string()),
        ("ssh_reconnect_backoff_max_ms", &settings.ssh.reconnect_backoff_max_ms.to_string()),
        ("ssh_default_auth_method", settings.ssh.default_auth_method.as_str()),
        ("ssh_default_username", settings.ssh.default_username.as_str()),
        ("ssh_remember_passphrase", if settings.ssh.remember_passphrase { "true" } else { "false" }),
        ("sftp_show_hidden_files", if settings.sftp.show_hidden_files { "true" } else { "false" }),
        ("sftp_default_download_dir", settings.sftp.default_download_dir.as_str()),
        ("sftp_transfer_concurrency", &settings.sftp.transfer_concurrency.to_string()),
        ("sftp_confirm_before_delete", if settings.sftp.confirm_before_delete { "true" } else { "false" }),
        ("sftp_confirm_before_overwrite", if settings.sftp.confirm_before_overwrite { "true" } else { "false" }),
        ("sftp_external_editor_path", settings.sftp.external_editor_path.as_str()),
        ("appearance_theme", settings.appearance.theme.as_str()),
        ("appearance_terminal_theme", settings.appearance.terminal_theme.as_str()),
        ("shortcuts_reconnect_key", settings.shortcuts.reconnect_key.as_str()),
        ("shortcuts_close_tab_key", settings.shortcuts.close_tab_key.as_str()),
        ("shortcuts_search_key", settings.shortcuts.search_key.as_str()),
        ("mcp_enabled", if settings.mcp.enabled { "true" } else { "false" }),
        ("mcp_port", &settings.mcp.port.to_string()),
        ("mcp_yolo_mode", if settings.mcp.yolo_mode { "true" } else { "false" }),
        ("mcp_command_allowlist", command_allowlist_json.as_str()),
    ];

    for (key, value) in &pairs {
        if let Err(e) = settings_repo::set_setting(pool, key, value).await {
            tracing::warn!("Failed to save setting {}: {}", key, e);
        }
    }

    let now = chrono::Utc::now().to_rfc3339();
    let _ = crate::infrastructure::sync::serializer::set_sync_metadata(pool, "settings_updated_at", &now).await;

    trigger_sync_push(&app);

    crate::infrastructure::platform::set_titlebar_color(&app, &settings.appearance.theme);

    Ok(settings)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default)]
    pub terminal: TerminalSettings,
    #[serde(default)]
    pub ssh: SshSettings,
    #[serde(default)]
    pub sftp: SftpSettings,
    #[serde(default)]
    pub appearance: AppearanceSettings,
    #[serde(default)]
    pub shortcuts: ShortcutsSettings,
    #[serde(default)]
    pub mcp: McpSettings,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            terminal: TerminalSettings::default(),
            ssh: SshSettings::default(),
            sftp: SftpSettings::default(),
            appearance: AppearanceSettings::default(),
            shortcuts: ShortcutsSettings::default(),
            mcp: McpSettings::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalSettings {
    pub font_family: String,
    pub font_size: u16,
    pub cursor_style: String,
    pub cursor_blink: bool,
    pub scrollback: u32,
    pub copy_on_select: bool,
    pub bell_style: String,
    pub webgl_rendering: bool,
}

impl Default for TerminalSettings {
    fn default() -> Self {
        Self {
            font_family: "Cascadia Code, Fira Code, monospace".to_string(),
            font_size: 14,
            cursor_style: "bar".to_string(),
            cursor_blink: true,
            scrollback: 10000,
            copy_on_select: false,
            bell_style: "none".to_string(),
            webgl_rendering: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SshSettings {
    pub connection_timeout_secs: u32,
    pub keepalive_enabled: bool,
    pub keepalive_interval_secs: u32,
    pub keepalive_timeout_secs: u32,
    pub auto_reconnect: bool,
    pub max_reconnect_attempts: u32,
    pub reconnect_backoff_initial_ms: u64,
    pub reconnect_backoff_max_ms: u64,
    pub default_auth_method: String,
    pub default_username: String,
    pub keys_directory: String,
    pub remember_passphrase: bool,
}

impl Default for SshSettings {
    fn default() -> Self {
        Self {
            connection_timeout_secs: 30,
            keepalive_enabled: true,
            keepalive_interval_secs: 30,
            keepalive_timeout_secs: 10,
            auto_reconnect: true,
            max_reconnect_attempts: 3,
            reconnect_backoff_initial_ms: 1000,
            reconnect_backoff_max_ms: 30000,
            default_auth_method: "private_key".to_string(),
            default_username: String::new(),
            keys_directory: String::new(),
            remember_passphrase: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpSettings {
    pub show_hidden_files: bool,
    pub default_download_dir: String,
    pub transfer_concurrency: u32,
    pub confirm_before_delete: bool,
    pub confirm_before_overwrite: bool,
    pub external_editor_path: String,
}

impl Default for SftpSettings {
    fn default() -> Self {
        Self {
            show_hidden_files: false,
            default_download_dir: String::new(),
            transfer_concurrency: 4,
            confirm_before_delete: true,
            confirm_before_overwrite: true,
            external_editor_path: String::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppearanceSettings {
    pub theme: String,
    pub terminal_theme: String,
}

impl Default for AppearanceSettings {
    fn default() -> Self {
        Self {
            theme: "system".to_string(),
            terminal_theme: "atlas-dark".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutsSettings {
    pub reconnect_key: String,
    pub close_tab_key: String,
    pub search_key: String,
}

impl Default for ShortcutsSettings {
    fn default() -> Self {
        Self {
            reconnect_key: "r".to_string(),
            close_tab_key: "x".to_string(),
            search_key: "f".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct McpSettings {
    pub enabled: bool,
    pub port: u16,
    pub yolo_mode: bool,
    #[serde(default)]
    pub command_allowlist: Vec<String>,
}

impl Default for McpSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            port: 23751,
            yolo_mode: false,
            command_allowlist: Vec::new(),
        }
    }
}
