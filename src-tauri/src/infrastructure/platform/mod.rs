pub mod wsl;

#[derive(Clone)]
pub struct DragFileInfo {
    pub remote_path: String,
    pub display_name: String,
    pub size: u64,
    pub modified: Option<chrono::DateTime<chrono::Utc>>,
    pub transfer_id: Option<uuid::Uuid>,
}

#[cfg(windows)]
pub mod drag_drop;

#[cfg(target_os = "macos")]
pub mod drag_drop;
