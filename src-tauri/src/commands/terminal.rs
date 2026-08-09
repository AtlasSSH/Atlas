use crate::error::ipc::IpcError;

#[tauri::command]
pub async fn create_local_terminal(_shell: Option<String>) -> Result<String, IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Local terminals will be available in Phase 2"))
}

#[tauri::command]
pub async fn create_wsl_terminal(_distribution: Option<String>) -> Result<String, IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "WSL terminals will be available in Phase 3"))
}

#[tauri::command]
pub async fn write_terminal(_session_id: String, _data: String) -> Result<(), IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Terminal I/O will be available in Phase 2"))
}

#[tauri::command]
pub async fn resize_terminal(_session_id: String, _cols: u16, _rows: u16) -> Result<(), IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Terminal resize will be available in Phase 2"))
}

#[tauri::command]
pub async fn close_terminal(_session_id: String) -> Result<(), IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Terminal management will be available in Phase 2"))
}

#[tauri::command]
pub async fn search_terminal(
    _session_id: String,
    _query: String,
    _options: Option<SearchOptions>,
) -> Result<SearchResult, IpcError> {
    Err(IpcError::new("NOT_IMPLEMENTED", "Terminal search will be available in Phase 2"))
}

#[derive(serde::Serialize)]
pub struct SearchResult {
    pub found: bool,
    pub row: Option<u32>,
    pub col: Option<u32>,
}

#[derive(serde::Deserialize)]
pub struct SearchOptions {
    pub case_sensitive: Option<bool>,
    pub regex: Option<bool>,
}
