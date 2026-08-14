use std::path::PathBuf;
use std::sync::Arc;
use std::sync::Mutex;
use std::sync::atomic::AtomicBool;
use uuid::Uuid;

pub struct EditSession {
    pub edit_id: Uuid,
    pub session_id: Uuid,
    pub remote_path: String,
    pub temp_path: PathBuf,
    pub cancel: Arc<AtomicBool>,
    pub force_stopped: Arc<AtomicBool>,
    pub current_upload_transfer_id: Mutex<Option<Uuid>>,
}
