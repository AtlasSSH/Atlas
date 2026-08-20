use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

const CONFIG_FILE_NAME: &str = "atlas-config.json";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppConfig {
    #[serde(default = "default_version")]
    pub version: u32,

    #[serde(default)]
    pub db_path: Option<String>,

    #[serde(default)]
    pub error_log_path: Option<String>,

    #[serde(default)]
    pub sync: Option<SyncFileConfig>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct SyncFileConfig {
    pub enabled: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub endpoint: Option<String>,
    #[serde(default)]
    pub region: String,
    #[serde(default)]
    pub bucket: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub object_key: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub auto_push: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pull_interval_secs: Option<u32>,
}

impl SyncFileConfig {
    pub fn object_key_or_default(&self) -> String {
        self.object_key
            .clone()
            .unwrap_or_else(|| "atlas/sync-data.enc".to_string())
    }

    pub fn auto_push_or_default(&self) -> bool {
        self.auto_push.unwrap_or(true)
    }

    pub fn pull_interval_secs_or_default(&self) -> u32 {
        self.pull_interval_secs.unwrap_or(300)
    }
}

fn default_version() -> u32 {
    1
}

impl Default for AppConfig {
    fn default() -> Self {
        Self {
            version: 1,
            db_path: None,
            error_log_path: None,
            sync: None,
        }
    }
}

pub fn config_file_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join(CONFIG_FILE_NAME)
}

pub fn load_config(app_data_dir: &Path) -> AppConfig {
    let path = config_file_path(app_data_dir);
    match std::fs::read_to_string(&path) {
        Ok(contents) => match serde_json::from_str::<AppConfig>(&contents) {
            Ok(config) => config,
            Err(e) => {
                tracing::warn!(
                    file = %path.display(),
                    error = %e,
                    "Failed to parse config file, using defaults"
                );
                AppConfig::default()
            }
        },
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            tracing::info!(
                file = %path.display(),
                "Config file not found, using defaults"
            );
            AppConfig::default()
        }
        Err(e) => {
            tracing::warn!(
                file = %path.display(),
                error = %e,
                "Failed to read config file, using defaults"
            );
            AppConfig::default()
        }
    }
}

pub fn save_config(app_data_dir: &Path, config: &AppConfig) -> Result<(), String> {
    let path = config_file_path(app_data_dir);

    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create config directory: {}", e))?;
    }

    let contents = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Failed to serialize config: {}", e))?;

    let temp_path = path.with_extension("json.tmp");
    std::fs::write(&temp_path, &contents)
        .map_err(|e| format!("Failed to write config temp file: {}", e))?;

    std::fs::rename(&temp_path, &path)
        .map_err(|e| format!("Failed to rename config temp file: {}", e))?;

    tracing::info!(file = %path.display(), "Config file saved");
    Ok(())
}

pub fn get_db_path(app_data_dir: &Path) -> PathBuf {
    let config = load_config(app_data_dir);
    match config.db_path {
        Some(ref p) if !p.is_empty() => PathBuf::from(p),
        _ => app_data_dir.join("atlas.db"),
    }
}

pub fn set_db_path(app_data_dir: &Path, db_path: &Path) -> Result<(), String> {
    let mut config = load_config(app_data_dir);
    config.db_path = Some(db_path.to_string_lossy().into_owned());
    save_config(app_data_dir, &config)
}

pub fn reset_db_path(app_data_dir: &Path) -> Result<(), String> {
    let mut config = load_config(app_data_dir);
    config.db_path = None;
    save_config(app_data_dir, &config)
}

pub fn get_error_log_path(app_data_dir: &Path) -> PathBuf {
    let config = load_config(app_data_dir);
    match config.error_log_path {
        Some(ref p) if !p.is_empty() => PathBuf::from(p),
        _ => app_data_dir.join("atlas-error.log"),
    }
}

pub fn set_error_log_path(app_data_dir: &Path, log_path: &Path) -> Result<(), String> {
    let mut config = load_config(app_data_dir);
    config.error_log_path = Some(log_path.to_string_lossy().into_owned());
    save_config(app_data_dir, &config)
}

pub fn reset_error_log_path(app_data_dir: &Path) -> Result<(), String> {
    let mut config = load_config(app_data_dir);
    config.error_log_path = None;
    save_config(app_data_dir, &config)
}

pub fn get_sync_config(app_data_dir: &Path) -> Option<SyncFileConfig> {
    let config = load_config(app_data_dir);
    config.sync
}

pub fn set_sync_config(app_data_dir: &Path, sync: &SyncFileConfig) -> Result<(), String> {
    let mut config = load_config(app_data_dir);
    config.sync = Some(sync.clone());
    save_config(app_data_dir, &config)
}
