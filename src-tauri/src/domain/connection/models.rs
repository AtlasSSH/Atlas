use serde::{Deserialize, Serialize};
use chrono::{DateTime, Utc};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerProfile {
    pub id: Uuid,
    pub name: String,
    pub hostname: String,
    pub port: u16,
    pub username: String,
    pub auth_type: AuthType,
    pub credential_id: Option<String>,
    pub private_key_path: Option<String>,
    pub folder_id: Option<Uuid>,
    pub sort_order: i32,
    pub startup_command: Option<String>,
    pub terminal_prefs: TerminalPrefs,
    pub sftp_prefs: SftpPrefs,
    pub connection_prefs: ConnectionPrefs,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub icon_color: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum AuthType {
    Password,
    PrivateKey,
    SshAgent,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct TerminalPrefs {
    pub font_family: Option<String>,
    pub font_size: Option<u16>,
    pub shell: Option<String>,
    pub terminal_type: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ColumnWidths {
    pub name: Option<u32>,
    pub size: Option<u32>,
    pub modified: Option<u32>,
    pub permissions: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SftpPrefs {
    pub show_hidden: Option<bool>,
    pub column_widths: Option<ColumnWidths>,
    #[serde(default)]
    pub pinned_paths: Option<Vec<PinnedPath>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct PinnedPath {
    pub path: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionPrefs {
    pub keepalive_enabled: Option<bool>,
    pub keepalive_interval_secs: Option<u32>,
    pub keepalive_timeout_secs: Option<u32>,
    pub auto_reconnect: Option<bool>,
    pub max_reconnect_attempts: Option<u32>,
    pub reconnect_backoff_initial_ms: Option<u64>,
    pub reconnect_backoff_max_ms: Option<u64>,
    pub connection_timeout_secs: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Folder {
    pub id: Uuid,
    pub name: String,
    pub parent_id: Option<Uuid>,
    pub sort_order: i32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub icon_color: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileExport {
    pub format_version: u32,
    pub exported_at: DateTime<Utc>,
    pub profile: ExportedProfile,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportedProfile {
    pub name: String,
    pub hostname: String,
    pub port: u16,
    pub username: String,
    pub auth_type: AuthType,
    pub private_key_path: Option<String>,
    pub folder_name: Option<String>,
    pub startup_command: Option<String>,
    pub icon_color: Option<String>,
    pub terminal_prefs: TerminalPrefs,
    pub sftp_prefs: SftpPrefs,
    pub connection_prefs: ConnectionPrefs,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionExportFile {
    pub format_version: u32,
    pub exported_at: DateTime<Utc>,
    pub folders: Vec<ExportedFolder>,
    pub profiles: Vec<ExportedProfile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportedFolder {
    pub name: String,
    pub parent_name: Option<String>,
    pub icon_color: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateProfileInput {
    pub name: String,
    pub hostname: String,
    pub port: u16,
    pub username: String,
    pub auth_type: AuthType,
    pub private_key_path: Option<String>,
    pub credential_id: Option<String>,
    pub folder_id: Option<Uuid>,
    pub startup_command: Option<String>,
    #[serde(default)]
    pub icon_color: Option<String>,
    #[serde(default)]
    pub terminal_prefs: TerminalPrefs,
    #[serde(default)]
    pub sftp_prefs: SftpPrefs,
    #[serde(default)]
    pub connection_prefs: ConnectionPrefs,
}
