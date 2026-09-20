use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use sqlx::SqlitePool;
use tauri::ipc::Channel;
use tokio::sync::Mutex;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use russh_sftp::client::SftpSession;

use crate::application::credential_service::CredentialService;
use crate::domain::credentials::cache::SessionCredentialCache;
use crate::domain::files::edit_session::EditSession;
use crate::domain::transfers::manager::TransferManager;
use crate::error::domain::DomainError;
use crate::infrastructure::credentials::keyring_store::CachedKeyringStore;
use crate::infrastructure::ssh::auth::{PassphraseResolver, PassphraseResolverHandle};
use crate::infrastructure::ssh::host_keys::{HostKeyResolver, HostKeyResolverHandle};
use crate::infrastructure::ssh::client::SshClient;
use crate::domain::mcp::command_capture::CommandCaptureRegistry;
use crate::infrastructure::mcp::consent::ConsentManager;
use crate::infrastructure::mcp::server::McpServer;
use crate::infrastructure::ssh::pty::SshPtySession;

#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfo {
    pub session_id: Uuid,
    pub profile_id: Option<Uuid>,
    pub profile_name: Option<String>,
    pub terminal_type: String,
    pub hostname: Option<String>,
    pub username: Option<String>,
    pub exited: bool,
    pub display_name: Option<String>,
}

const SCROLLBACK_MAX_BYTES: usize = 256 * 1024;

pub struct SessionManager {
    pub ssh_clients: Mutex<HashMap<Uuid, Arc<SshClient>>>,
    pub pty_sessions: Mutex<HashMap<Uuid, Arc<SshPtySession>>>,
    pub sessions: Mutex<HashMap<Uuid, SessionInfo>>,
    pub sftp_sessions: Mutex<HashMap<Uuid, Arc<SftpSession>>>,
    pub home_dirs: Mutex<HashMap<Uuid, String>>,
    pub scrollback: Mutex<HashMap<Uuid, Vec<u8>>>,
    pub terminal_channels: Mutex<HashMap<Uuid, Channel<String>>>,
    pub pty_generations: Mutex<HashMap<Uuid, u64>>,
    pub command_captures: Mutex<CommandCaptureRegistry>,
    pub mcp_excluded_sessions: Mutex<HashSet<Uuid>>,
    pub host_key_resolver: HostKeyResolver,
    pub passphrase_resolver: PassphraseResolver,
    pub credential_cache: SessionCredentialCache,
    pub cached_passwords: Mutex<HashMap<Uuid, String>>,
    pub delete_cancel_tokens: Mutex<HashMap<Uuid, CancellationToken>>,
}

impl SessionManager {
    pub fn new() -> Self {
        Self {
            ssh_clients: Mutex::new(HashMap::new()),
            pty_sessions: Mutex::new(HashMap::new()),
            sessions: Mutex::new(HashMap::new()),
            sftp_sessions: Mutex::new(HashMap::new()),
            home_dirs: Mutex::new(HashMap::new()),
            scrollback: Mutex::new(HashMap::new()),
            terminal_channels: Mutex::new(HashMap::new()),
            pty_generations: Mutex::new(HashMap::new()),
            command_captures: Mutex::new(CommandCaptureRegistry::new()),
            mcp_excluded_sessions: Mutex::new(HashSet::new()),
            host_key_resolver: HostKeyResolver::new(),
            passphrase_resolver: PassphraseResolver::new(),
            credential_cache: SessionCredentialCache::new(),
            cached_passwords: Mutex::new(HashMap::new()),
            delete_cancel_tokens: Mutex::new(HashMap::new()),
        }
    }

    pub fn host_key_handle(&self) -> HostKeyResolverHandle {
        self.host_key_resolver.clone_handle()
    }

    pub fn passphrase_handle(&self) -> PassphraseResolverHandle {
        self.passphrase_resolver.clone_handle()
    }

    pub async fn insert_client(&self, session_id: Uuid, client: Arc<SshClient>) {
        self.ssh_clients.lock().await.insert(session_id, client);
    }

    pub async fn get_client(&self, session_id: Uuid) -> Option<Arc<SshClient>> {
        self.ssh_clients.lock().await.get(&session_id).cloned()
    }

    pub async fn remove_client(&self, session_id: Uuid) -> Option<Arc<SshClient>> {
        self.ssh_clients.lock().await.remove(&session_id)
    }

    pub async fn ping_client(&self, session_id: Uuid) -> Option<Result<(), DomainError>> {
        let client = self.ssh_clients.lock().await.get(&session_id).cloned();
        match client {
            Some(c) => Some(c.ping().await),
            None => None,
        }
    }

    pub async fn exec_for_session(&self, session_id: Uuid, command: &str) -> Result<(String, String, i32), DomainError> {
        let clients = self.ssh_clients.lock().await;
        let client = clients.get(&session_id)
            .ok_or_else(|| DomainError::SessionNotFound(session_id.to_string()))?;
        client.exec(command).await
    }

    pub async fn open_sftp_for_session(&self, session_id: Uuid) -> Result<Arc<SftpSession>, DomainError> {
        let client = self.ssh_clients.lock().await.get(&session_id).cloned()
            .ok_or_else(|| DomainError::SessionNotFound(session_id.to_string()))?;
        let sftp = client.open_sftp().await?;
        let mut sftps = self.sftp_sessions.lock().await;
        let still_current = self.ssh_clients.lock().await
            .get(&session_id)
            .is_some_and(|c| Arc::ptr_eq(c, &client));
        if !still_current {
            return Err(DomainError::Sftp("connection changed during SFTP open".to_string()));
        }
        sftps.insert(session_id, sftp.clone());
        Ok(sftp)
    }

    pub async fn get_sftp_session(&self, session_id: Uuid) -> Option<Arc<SftpSession>> {
        self.sftp_sessions.lock().await.get(&session_id).cloned()
    }

    pub async fn remove_sftp_session(&self, session_id: Uuid) {
        self.sftp_sessions.lock().await.remove(&session_id);
    }

    pub async fn get_cached_home_dir(&self, session_id: Uuid) -> Option<String> {
        self.home_dirs.lock().await.get(&session_id).cloned()
    }

    pub async fn set_home_dir(&self, session_id: Uuid, path: String) {
        self.home_dirs.lock().await.insert(session_id, path);
    }

    pub async fn remove_home_dir(&self, session_id: Uuid) {
        self.home_dirs.lock().await.remove(&session_id);
    }

    pub async fn insert_pty(&self, session_id: Uuid, pty: Arc<SshPtySession>) {
        self.pty_sessions.lock().await.insert(session_id, pty);
    }

    pub async fn get_pty(&self, session_id: Uuid) -> Option<Arc<SshPtySession>> {
        self.pty_sessions.lock().await.get(&session_id).cloned()
    }

    pub async fn remove_pty(&self, session_id: Uuid) -> Option<Arc<SshPtySession>> {
        self.pty_sessions.lock().await.remove(&session_id)
    }

    pub async fn insert_session_info(&self, session_id: Uuid, info: SessionInfo) {
        self.sessions.lock().await.insert(session_id, info);
    }

    pub async fn get_session_info(&self, session_id: Uuid) -> Option<SessionInfo> {
        self.sessions.lock().await.get(&session_id).cloned()
    }

    pub async fn remove_session_info(&self, session_id: Uuid) -> Option<SessionInfo> {
        self.sessions.lock().await.remove(&session_id)
    }

    pub async fn set_session_exited(&self, session_id: Uuid) {
        let mut sessions = self.sessions.lock().await;
        if let Some(info) = sessions.get_mut(&session_id) {
            info.exited = true;
        }
    }

    pub async fn set_session_active(&self, session_id: Uuid) {
        let mut sessions = self.sessions.lock().await;
        if let Some(info) = sessions.get_mut(&session_id) {
            info.exited = false;
        }
    }

    pub async fn set_session_display_name(&self, session_id: Uuid, name: String) {
        let mut sessions = self.sessions.lock().await;
        if let Some(info) = sessions.get_mut(&session_id) {
            info.display_name = Some(name);
        }
    }

    pub async fn list_sessions(&self) -> Vec<SessionInfo> {
        self.sessions.lock().await.values().cloned().collect()
    }

    pub async fn set_mcp_excluded(&self, session_id: Uuid, excluded: bool) {
        let mut excluded_set = self.mcp_excluded_sessions.lock().await;
        if excluded {
            excluded_set.insert(session_id);
        } else {
            excluded_set.remove(&session_id);
        }
    }

    pub async fn list_mcp_available_sessions(&self) -> Vec<SessionInfo> {
        let excluded = self.mcp_excluded_sessions.lock().await;
        self.sessions
            .lock()
            .await
            .values()
            .filter(|s| !excluded.contains(&s.session_id))
            .cloned()
            .collect()
    }

    pub async fn append_scrollback(&self, session_id: Uuid, data: &[u8]) {
        let mut buffers = self.scrollback.lock().await;
        let buf = buffers.entry(session_id).or_default();
        buf.extend_from_slice(data);
        if buf.len() > SCROLLBACK_MAX_BYTES {
            let trim = buf.len() - SCROLLBACK_MAX_BYTES;
            buf.drain(..trim);
        }
    }

    pub async fn get_scrollback(&self, session_id: Uuid) -> Option<Vec<u8>> {
        self.scrollback.lock().await.get(&session_id).cloned()
    }

    pub async fn remove_scrollback(&self, session_id: Uuid) {
        self.scrollback.lock().await.remove(&session_id);
    }

    pub async fn clear_scrollback(&self, session_id: Uuid) {
        self.scrollback.lock().await.insert(session_id, Vec::new());
    }

    pub async fn register_terminal_channel(
        &self,
        session_id: Uuid,
        channel: Channel<String>,
    ) -> String {
        let buffers = self.scrollback.lock().await;
        let mut channels = self.terminal_channels.lock().await;
        channels.insert(session_id, channel);
        let scrollback = buffers
            .get(&session_id)
            .map(|b| String::from_utf8_lossy(b).into_owned())
            .unwrap_or_default();
        scrollback
    }

    pub async fn get_terminal_channel(&self, session_id: Uuid) -> Option<Channel<String>> {
        self.terminal_channels.lock().await.get(&session_id).cloned()
    }

    pub async fn remove_terminal_channel(&self, session_id: Uuid) {
        self.terminal_channels.lock().await.remove(&session_id);
    }

    pub async fn remove_pty_generation(&self, session_id: Uuid) {
        self.pty_generations.lock().await.remove(&session_id);
    }

    pub async fn bump_pty_generation(&self, session_id: Uuid) -> u64 {
        let mut gens = self.pty_generations.lock().await;
        let gen = *gens.entry(session_id).or_insert(0) + 1;
        *gens.get_mut(&session_id).unwrap() = gen;
        gen
    }

    pub async fn get_pty_generation(&self, session_id: Uuid) -> u64 {
        *self.pty_generations.lock().await.get(&session_id).unwrap_or(&0)
    }

    pub async fn feed_command_capture(&self, session_id: Uuid, data: &[u8]) {
        let gen = self.get_pty_generation(session_id).await;
        self.command_captures.lock().await.feed_data(session_id, data, gen);
    }

    pub async fn cancel_command_capture(&self, session_id: Uuid, reason: &str) {
        self.command_captures.lock().await.cancel(session_id, reason);
    }

    pub async fn set_cached_password(&self, session_id: Uuid, password: String) {
        self.cached_passwords.lock().await.insert(session_id, password);
    }

    pub async fn get_cached_password(&self, session_id: Uuid) -> Option<String> {
        self.cached_passwords.lock().await.get(&session_id).cloned()
    }

    pub async fn remove_cached_password(&self, session_id: Uuid) {
        self.cached_passwords.lock().await.remove(&session_id);
    }

    pub async fn register_delete_cancel(&self, session_id: Uuid, token: CancellationToken) {
        self.delete_cancel_tokens.lock().await.insert(session_id, token);
    }

    pub async fn cancel_delete(&self, session_id: Uuid) {
        if let Some(token) = self.delete_cancel_tokens.lock().await.get(&session_id) {
            token.cancel();
        }
    }

    pub async fn remove_delete_cancel(&self, session_id: Uuid) {
        self.delete_cancel_tokens.lock().await.remove(&session_id);
    }
}

pub struct AppState {
    pub db: Option<SqlitePool>,
    pub app_data_dir: Option<std::path::PathBuf>,
    pub credential_service: CredentialService,
    pub session_manager: Arc<SessionManager>,
    pub transfer_manager: std::sync::Mutex<Option<Arc<TransferManager>>>,
    pub edit_sessions: std::sync::Mutex<HashMap<Uuid, EditSession>>,
    pub consent_manager: Option<Arc<ConsentManager>>,
    pub mcp_server: std::sync::Mutex<Option<McpServer>>,
    pub sync_credential_store: Arc<CachedKeyringStore>,
}

impl AppState {
    pub fn new() -> Self {
        Self {
            db: None,
            app_data_dir: None,
            credential_service: CredentialService::new(),
            session_manager: Arc::new(SessionManager::new()),
            transfer_manager: std::sync::Mutex::new(None),
            edit_sessions: std::sync::Mutex::new(HashMap::new()),
            consent_manager: Some(Arc::new(ConsentManager::new())),
            mcp_server: std::sync::Mutex::new(None),
            sync_credential_store: Arc::new(CachedKeyringStore::new()),
        }
    }

    pub async fn init(&mut self, app_data_dir: &std::path::Path) -> Result<(), crate::error::domain::DomainError> {
        let db_path = crate::infrastructure::config::get_db_path(app_data_dir);
        tracing::info!(db_path = %db_path.display(), "Initializing database");
        let pool = crate::infrastructure::database::pool::create_pool(&db_path).await?;
        self.db = Some(pool);
        self.app_data_dir = Some(app_data_dir.to_path_buf());
        tracing::info!("Application state initialized");
        Ok(())
    }

    pub fn db_clone(&self) -> Result<SqlitePool, crate::error::ipc::IpcError> {
        self.db.as_ref().map(|p| p.clone()).ok_or_else(|| crate::error::ipc::IpcError::new("DB_NOT_INITIALIZED", "Database is not initialized"))
    }
}

impl Default for AppState {
    fn default() -> Self {
        Self::new()
    }
}
