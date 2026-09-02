use tauri::{AppHandle, Emitter};
use uuid::Uuid;
use serde::Serialize;

pub const TERMINAL_EXIT: &str = "terminal:exit";
pub const CONNECTION_STATE: &str = "connection:state";
pub const CONNECTION_ERROR: &str = "connection:error";
pub const HOST_KEY_REQUIRED: &str = "host-key:required";
pub const HOST_KEY_CHANGED: &str = "host-key:changed";
pub const PASSPHRASE_REQUIRED: &str = "passphrase:required";
pub const TRANSFER_PROGRESS: &str = "transfer:progress";
pub const TRANSFER_COMPLETE: &str = "transfer:complete";
pub const TRANSFER_ERROR: &str = "transfer:error";
pub const RECONNECT_ATTEMPT: &str = "connection:reconnect-attempt";
pub const EDIT_UPLOADED: &str = "edit:uploaded";
pub const EDIT_ERROR: &str = "edit:error";
pub const EDIT_STOPPED: &str = "edit:stopped";
pub const EDIT_TRANSFER_STARTED: &str = "edit:transfer_started";
pub const EDIT_SESSION_STARTED: &str = "edit:session_started";
pub const SYNC_PULL_COMPLETE: &str = "sync:pull-complete";
pub const SYNC_PUSH_COMPLETE: &str = "sync:push-complete";
pub const SYNC_ERROR: &str = "sync:error";
pub const SYNC_STARTED: &str = "sync:started";
#[cfg(target_os = "macos")]
pub const SFTP_DRAG_MOVED: &str = "sftp-drag:moved";
pub const SFTP_DRAG_ENDED: &str = "sftp-drag:ended";

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalExitPayload {
    pub session_id: String,
    pub exit_code: i32,
    pub exit_reason: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionStatePayload {
    pub session_id: String,
    pub state: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionErrorPayload {
    pub session_id: String,
    pub error: String,
    pub error_type: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostKeyRequiredPayload {
    pub request_id: String,
    pub hostname: String,
    pub port: u16,
    pub fingerprint: String,
    pub algorithm: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostKeyChangedPayload {
    pub request_id: String,
    pub hostname: String,
    pub port: u16,
    pub old_fingerprint: String,
    pub new_fingerprint: String,
    pub algorithm: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PassphraseRequiredPayload {
    pub request_id: String,
    pub key_path: String,
    pub fingerprint: Option<String>,
    pub error: Option<String>,
}

pub fn emit_terminal_exit(app: &AppHandle, session_id: Uuid, exit_code: i32, exit_reason: &str) {
    let payload = TerminalExitPayload {
        session_id: session_id.to_string(),
        exit_code,
        exit_reason: exit_reason.to_string(),
    };
    let _ = app.emit(TERMINAL_EXIT, payload);
}

pub fn emit_connection_state(app: &AppHandle, session_id: Uuid, state: &str) {
    let payload = ConnectionStatePayload {
        session_id: session_id.to_string(),
        state: state.to_string(),
    };
    let _ = app.emit(CONNECTION_STATE, payload);
}

pub fn emit_connection_error(app: &AppHandle, session_id: Uuid, error: &str, error_type: &str) {
    let payload = ConnectionErrorPayload {
        session_id: session_id.to_string(),
        error: error.to_string(),
        error_type: error_type.to_string(),
    };
    let _ = app.emit(CONNECTION_ERROR, payload);
}

pub fn emit_host_key_required(
    app: &AppHandle,
    request_id: &str,
    hostname: &str,
    port: u16,
    fingerprint: &str,
    algorithm: &str,
) {
    let payload = HostKeyRequiredPayload {
        request_id: request_id.to_string(),
        hostname: hostname.to_string(),
        port,
        fingerprint: fingerprint.to_string(),
        algorithm: algorithm.to_string(),
    };
    let _ = app.emit(HOST_KEY_REQUIRED, payload);
}

pub fn emit_host_key_changed(
    app: &AppHandle,
    request_id: &str,
    hostname: &str,
    port: u16,
    old_fingerprint: &str,
    new_fingerprint: &str,
    algorithm: &str,
) {
    let payload = HostKeyChangedPayload {
        request_id: request_id.to_string(),
        hostname: hostname.to_string(),
        port,
        old_fingerprint: old_fingerprint.to_string(),
        new_fingerprint: new_fingerprint.to_string(),
        algorithm: algorithm.to_string(),
    };
    let _ = app.emit(HOST_KEY_CHANGED, payload);
}

pub fn emit_passphrase_required(
    app: &AppHandle,
    request_id: &str,
    key_path: &str,
    fingerprint: Option<String>,
    error: Option<&str>,
) {
    let payload = PassphraseRequiredPayload {
        request_id: request_id.to_string(),
        key_path: key_path.to_string(),
        fingerprint,
        error: error.map(|e| e.to_string()),
    };
    let _ = app.emit(PASSPHRASE_REQUIRED, payload);
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferProgressPayload {
    pub transfer_id: String,
    pub session_id: String,
    pub transferred_bytes: u64,
    pub total_bytes: Option<u64>,
    pub speed_bps: Option<u64>,
    pub eta_secs: Option<u64>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferCompletePayload {
    pub transfer_id: String,
    pub session_id: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferErrorPayload {
    pub transfer_id: String,
    pub session_id: String,
    pub error: String,
}

pub fn emit_transfer_progress(
    app: &AppHandle,
    transfer_id: Uuid,
    session_id: Uuid,
    transferred_bytes: u64,
    total_bytes: Option<u64>,
    speed_bps: Option<u64>,
    eta_secs: Option<u64>,
) {
    let payload = TransferProgressPayload {
        transfer_id: transfer_id.to_string(),
        session_id: session_id.to_string(),
        transferred_bytes,
        total_bytes,
        speed_bps,
        eta_secs,
    };
    let _ = app.emit(TRANSFER_PROGRESS, payload);
}

pub fn emit_transfer_complete(app: &AppHandle, transfer_id: Uuid, session_id: Uuid) {
    let payload = TransferCompletePayload {
        transfer_id: transfer_id.to_string(),
        session_id: session_id.to_string(),
    };
    let _ = app.emit(TRANSFER_COMPLETE, payload);
}

pub fn emit_transfer_error(app: &AppHandle, transfer_id: Uuid, session_id: Uuid, error: &str) {
    let payload = TransferErrorPayload {
        transfer_id: transfer_id.to_string(),
        session_id: session_id.to_string(),
        error: error.to_string(),
    };
    let _ = app.emit(TRANSFER_ERROR, payload);
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReconnectAttemptPayload {
    pub session_id: String,
    pub attempt: u32,
    pub max_attempts: u32,
    pub delay_ms: u64,
}

pub fn emit_reconnect_attempt(
    app: &AppHandle,
    session_id: Uuid,
    attempt: u32,
    max_attempts: u32,
    delay_ms: u64,
) {
    let payload = ReconnectAttemptPayload {
        session_id: session_id.to_string(),
        attempt,
        max_attempts,
        delay_ms,
    };
    let _ = app.emit(RECONNECT_ATTEMPT, payload);
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditUploadedPayload {
    pub edit_id: String,
    pub session_id: String,
    pub remote_path: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditErrorPayload {
    pub edit_id: String,
    pub session_id: String,
    pub remote_path: String,
    pub error: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditStoppedPayload {
    pub edit_id: String,
    pub session_id: String,
    pub remote_path: String,
}

pub fn emit_edit_uploaded(
    app: &AppHandle,
    edit_id: Uuid,
    session_id: Uuid,
    remote_path: &str,
) {
    let payload = EditUploadedPayload {
        edit_id: edit_id.to_string(),
        session_id: session_id.to_string(),
        remote_path: remote_path.to_string(),
    };
    let _ = app.emit(EDIT_UPLOADED, payload);
}

pub fn emit_edit_error(
    app: &AppHandle,
    edit_id: Uuid,
    session_id: Uuid,
    remote_path: &str,
    error: &str,
) {
    let payload = EditErrorPayload {
        edit_id: edit_id.to_string(),
        session_id: session_id.to_string(),
        remote_path: remote_path.to_string(),
        error: error.to_string(),
    };
    let _ = app.emit(EDIT_ERROR, payload);
}

pub fn emit_edit_stopped(
    app: &AppHandle,
    edit_id: Uuid,
    session_id: Uuid,
    remote_path: &str,
) {
    let payload = EditStoppedPayload {
        edit_id: edit_id.to_string(),
        session_id: session_id.to_string(),
        remote_path: remote_path.to_string(),
    };
    let _ = app.emit(EDIT_STOPPED, payload);
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditTransferStartedPayload {
    pub edit_id: String,
    pub session_id: String,
    pub transfer_id: String,
    pub direction: String,
    pub remote_path: String,
    pub label: String,
}

pub fn emit_edit_transfer_started(
    app: &AppHandle,
    edit_id: Uuid,
    session_id: Uuid,
    transfer_id: Uuid,
    direction: &str,
    remote_path: &str,
    label: &str,
) {
    let payload = EditTransferStartedPayload {
        edit_id: edit_id.to_string(),
        session_id: session_id.to_string(),
        transfer_id: transfer_id.to_string(),
        direction: direction.to_string(),
        remote_path: remote_path.to_string(),
        label: label.to_string(),
    };
    let _ = app.emit(EDIT_TRANSFER_STARTED, payload);
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditSessionStartedPayload {
    pub edit_id: String,
    pub session_id: String,
    pub remote_path: String,
    pub temp_path: String,
}

pub fn emit_edit_session_started(
    app: &AppHandle,
    edit_id: Uuid,
    session_id: Uuid,
    remote_path: &str,
    temp_path: &str,
) {
    let payload = EditSessionStartedPayload {
        edit_id: edit_id.to_string(),
        session_id: session_id.to_string(),
        remote_path: remote_path.to_string(),
        temp_path: temp_path.to_string(),
    };
    let _ = app.emit(EDIT_SESSION_STARTED, payload);
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncPullCompletePayload {
    pub has_changes: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncPushCompletePayload {}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncErrorPayload {
    pub error: String,
}

pub fn emit_sync_pull_complete(app: &AppHandle, has_changes: bool) {
    let _ = app.emit(SYNC_PULL_COMPLETE, SyncPullCompletePayload { has_changes });
}

pub fn emit_sync_push_complete(app: &AppHandle) {
    let _ = app.emit(SYNC_PUSH_COMPLETE, SyncPushCompletePayload {});
}

pub fn emit_sync_error(app: &AppHandle, error: &str) {
    let _ = app.emit(SYNC_ERROR, SyncErrorPayload { error: error.to_string() });
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncStartedPayload {
    pub direction: String,
}

pub fn emit_sync_started(app: &AppHandle, direction: &str) {
    let _ = app.emit(SYNC_STARTED, SyncStartedPayload { direction: direction.to_string() });
}

#[cfg(target_os = "macos")]
#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpDragMovedPayload {
    pub session_id: String,
    pub x: f64,
    pub y: f64,
}

#[cfg(target_os = "macos")]
pub fn emit_sftp_drag_moved(app: &AppHandle, session_id: Uuid, x: f64, y: f64) {
    let _ = app.emit(SFTP_DRAG_MOVED, SftpDragMovedPayload {
        session_id: session_id.to_string(),
        x,
        y,
    });
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DragEndedItem {
    pub remote_path: String,
    pub name: String,
    pub is_dir: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SftpDragEndedPayload {
    pub session_id: String,
    pub operation: String,
    pub x: f64,
    pub y: f64,
    pub items: Vec<DragEndedItem>,
}

pub fn emit_sftp_drag_ended(
    app: &AppHandle,
    session_id: Uuid,
    operation: &str,
    x: f64,
    y: f64,
    items: &[DragEndedItem],
) {
    let _ = app.emit(SFTP_DRAG_ENDED, SftpDragEndedPayload {
        session_id: session_id.to_string(),
        operation: operation.to_string(),
        x,
        y,
        items: items.to_vec(),
    });
}
