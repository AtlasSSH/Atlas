use std::sync::Arc;
use std::time::Duration;

use russh::client::{self, Handle, AuthResult};
use russh::keys::{self, Algorithm, HashAlg, PrivateKeyWithHashAlg};
use russh::keys::agent::client::AgentClient;
use russh::Channel;
use russh_sftp::client::SftpSession;
use socket2::{SockRef, TcpKeepalive};
use sqlx::SqlitePool;
use tauri::AppHandle;
use tokio::net::TcpStream;
use uuid::Uuid;

use crate::domain::connection::models::AuthType;
use crate::error::domain::DomainError;
use crate::infrastructure::ssh::handler::SshHandler;
use crate::infrastructure::ssh::host_keys::HostKeyResolverHandle;
use crate::infrastructure::ssh::auth::PassphraseResolverHandle;
use crate::domain::credentials::cache::SessionCredentialCache;
use crate::domain::credentials::models::KeyIdentity;

pub struct SshClient {
    handle: Handle<SshHandler>,
}

impl SshClient {
    pub async fn connect(
        app_handle: AppHandle,
        pool: SqlitePool,
        session_id: Uuid,
        hostname: &str,
        port: u16,
        username: &str,
        auth_type: &AuthType,
        private_key_path: Option<&str>,
        password: Option<&str>,
        host_key_resolver: HostKeyResolverHandle,
        passphrase_resolver: &PassphraseResolverHandle,
        credential_cache: &SessionCredentialCache,
        keepalive_interval: Option<Duration>,
        keepalive_max: usize,
        connection_timeout: Option<Duration>,
    ) -> Result<Self, DomainError> {
        let config = Arc::new(client::Config {
            keepalive_interval,
            keepalive_max,
            maximum_packet_size: 32 * 1024,
            ..Default::default()
        });

        let handler = SshHandler {
            app_handle: app_handle.clone(),
            session_id,
            hostname: hostname.to_string(),
            port,
            pool: pool.clone(),
            host_key_resolver,
        };

        let addr = format!("{}:{}", hostname, port);

        tracing::info!("Connecting to {} as {} (auth: {:?})", addr, username, auth_type);

        let stream = if let Some(timeout) = connection_timeout {
            tokio::time::timeout(timeout, TcpStream::connect(&addr))
                .await
                .map_err(|_| {
                    tracing::error!("TCP connection timed out to {} after {:?}", addr, timeout);
                    DomainError::ConnectionRefused(format!("Connection timed out after {:?}", timeout))
                })?
                .map_err(|e| {
                    tracing::error!("TCP connection failed to {}: {}", addr, e);
                    DomainError::ConnectionRefused(e.to_string())
                })?
        } else {
            TcpStream::connect(&addr)
                .await
                .map_err(|e| {
                    tracing::error!("TCP connection failed to {}: {}", addr, e);
                    DomainError::ConnectionRefused(e.to_string())
                })?
        };

        let keepalive = TcpKeepalive::new()
            .with_time(Duration::from_secs(30))
            .with_interval(Duration::from_secs(10))
            .with_retries(3);
        SockRef::from(&stream).set_tcp_keepalive(&keepalive).map_err(|e| {
            tracing::warn!("Failed to set TCP keepalive on socket: {}", e);
            DomainError::ConnectionRefused(format!("Failed to set TCP keepalive: {}", e))
        })?;

        let mut handle = client::connect_stream(config, stream, handler)
            .await
            .map_err(|e| {
                tracing::error!("SSH handshake failed to {}: {}", addr, e);
                DomainError::ConnectionRefused(e.to_string())
            })?;

        let auth_result = match auth_type {
            AuthType::Password => {
                tracing::info!("Authenticating with password to {}", addr);
                let pwd = password.ok_or_else(|| DomainError::CredentialNotFound("No password provided".to_string()))?;
                handle.authenticate_password(username, pwd)
                    .await
                    .map_err(|e| {
                        tracing::error!("Password authentication failed: {:?}", e);
                        DomainError::AuthenticationFailed
                    })?
            }
            AuthType::PrivateKey => {
                let key_path = private_key_path.ok_or_else(|| DomainError::PrivateKeyNotFound("No key path".to_string()))?;
                tracing::info!("Authenticating with private key {} to {}", key_path, addr);

                let key_content = std::fs::read_to_string(key_path)
                    .map_err(|e| {
                        tracing::error!("Failed to read key file {}: {}", key_path, e);
                        DomainError::PrivateKeyNotFound(e.to_string())
                    })?;

                let is_encrypted = crate::infrastructure::ssh::key_parser::is_encrypted_key(std::path::Path::new(key_path))
                    .map_err(|e| {
                        tracing::error!("Failed to check if key is encrypted: {}", e);
                        DomainError::InvalidPrivateKey(e)
                    })?;

                tracing::info!("Key {} encrypted: {}", key_path, is_encrypted);

                let key = if is_encrypted {
                    let identity = KeyIdentity {
                        key_path: key_path.to_string(),
                        fingerprint: None,
                    };
                    let mut error: Option<String> = None;

                    loop {
                        if let Some(cached) = credential_cache.get(&identity) {
                            match keys::decode_secret_key(&key_content, Some(&cached)) {
                                Ok(key) => break key,
                                Err(_) => {
                                    tracing::warn!("Cached passphrase invalid for {}, removing", key_path);
                                    credential_cache.remove(&identity);
                                    error = Some("Incorrect passphrase, please try again".to_string());
                                    continue;
                                }
                            }
                        }

                        tracing::info!("Requesting passphrase from user for {}", key_path);
                        let (pass, remember) = passphrase_resolver
                            .request_passphrase(&app_handle, key_path, None, error.as_deref())
                            .await
                            .map_err(|e| {
                                tracing::error!("Passphrase request failed: {}", e);
                                DomainError::InvalidPrivateKey(e)
                            })?;

                        match keys::decode_secret_key(&key_content, Some(&pass)) {
                            Ok(key) => {
                                if remember {
                                    credential_cache.set(&identity, pass);
                                }
                                break key;
                            }
                            Err(e) => {
                                tracing::warn!("Failed to decrypt key {}: {:?}", key_path, e);
                                error = Some("Incorrect passphrase, please try again".to_string());
                            }
                        }
                    }
                } else {
                    keys::decode_secret_key(&key_content, None)
                        .map_err(|e| {
                            tracing::error!("Failed to parse key: {:?}", e);
                            DomainError::InvalidPrivateKey(format!("{:?}", e))
                        })?
                };

                let key_with_hash = PrivateKeyWithHashAlg::new(
                    Arc::new(key),
                    Some(HashAlg::Sha256),
                );

                handle.authenticate_publickey(username, key_with_hash)
                    .await
                    .map_err(|e| {
                        tracing::error!("Public key authentication failed: {:?}", e);
                        DomainError::AuthenticationFailed
                    })?
            }
            AuthType::SshAgent => {
                tracing::info!("Authenticating with SSH agent to {}", addr);

                let mut agent = connect_to_agent()
                    .await
                    .map_err(|e| {
                        tracing::error!("Failed to connect to SSH agent: {}", e);
                        DomainError::CredentialNotFound(format!(
                            "SSH agent is not running. Start ssh-agent and add your keys. ({})",
                            e
                        ))
                    })?;

                let identities = agent
                    .request_identities()
                    .await
                    .map_err(|e| {
                        tracing::error!("Failed to request identities from SSH agent: {}", e);
                        DomainError::CredentialNotFound(format!(
                            "Failed to get identities from SSH agent: {}",
                            e
                        ))
                    })?;

                if identities.is_empty() {
                    return Err(DomainError::CredentialNotFound(
                        "No identities found in SSH agent. Add keys with ssh-add.".to_string(),
                    ));
                }

                tracing::info!("SSH agent has {} identities", identities.len());

                let hash_alg = handle.best_supported_rsa_hash().await.ok().flatten().flatten();

                let mut authenticated = false;
                for key in &identities {
                    let alg = match key.algorithm() {
                        Algorithm::Dsa | Algorithm::Rsa { .. } => hash_alg,
                        _ => None,
                    };

                    tracing::info!("Trying SSH agent identity: {:?}", key.algorithm());

                    let auth_result = handle
                        .authenticate_publickey_with(username, key.clone(), alg, &mut agent)
                        .await
                        .map_err(|e| {
                            tracing::warn!("SSH agent auth error for identity: {:?}", e);
                            DomainError::AuthenticationFailed
                        })?;

                    if matches!(auth_result, AuthResult::Success) {
                        tracing::info!("SSH agent authentication succeeded");
                        authenticated = true;
                        break;
                    }
                }

                if !authenticated {
                    return Err(DomainError::AuthenticationFailed);
                }

                AuthResult::Success
            }
        };

        if !matches!(auth_result, AuthResult::Success) {
            tracing::error!("Authentication failed for {}@{}: {:?}", username, addr, auth_result);
            return Err(DomainError::AuthenticationFailed);
        }

        tracing::info!("SSH connection established to {}@{}", username, addr);

        Ok(Self { handle })
    }

    pub async fn open_shell(&mut self, cols: u16, rows: u16) -> Result<Channel<russh::client::Msg>, DomainError> {
        let channel = self.handle.channel_open_session()
            .await
            .map_err(|e| DomainError::Terminal(e.to_string()))?;

        channel.request_pty(
            false,
            "xterm-256color",
            cols as u32,
            rows as u32,
            0,
            0,
            &[],
        ).await.map_err(|e| DomainError::Terminal(e.to_string()))?;

        channel.request_shell(true)
            .await
            .map_err(|e| DomainError::Terminal(e.to_string()))?;

        Ok(channel)
    }

    pub async fn open_sftp(&self) -> Result<Arc<SftpSession>, DomainError> {
        tracing::info!("Opening SFTP subsystem");

        let channel = self.handle.channel_open_session()
            .await
            .map_err(|e| DomainError::Sftp(e.to_string()))?;

        channel.request_subsystem(true, "sftp")
            .await
            .map_err(|e| DomainError::Sftp(format!("SFTP subsystem request failed: {}", e)))?;

        let stream = channel.into_stream();

        let session = SftpSession::new(stream)
            .await
            .map_err(|e| DomainError::Sftp(format!("SFTP session init failed: {}", e)))?;

        tracing::info!("SFTP subsystem connected");
        Ok(Arc::new(session))
    }

    pub async fn exec(&self, command: &str) -> Result<(String, String, i32), DomainError> {
        tracing::debug!(command = %command, "Executing remote command");

        let mut channel = self.handle.channel_open_session()
            .await
            .map_err(|e| DomainError::Terminal(format!("exec channel open failed: {}", e)))?;

        channel.exec(true, command)
            .await
            .map_err(|e| DomainError::Terminal(format!("exec request failed: {}", e)))?;

        let mut stdout = Vec::new();
        let mut stderr = Vec::new();

        loop {
            let Some(msg) = channel.wait().await else {
                break;
            };

            match msg {
                russh::ChannelMsg::Data { ref data } => {
                    stdout.extend_from_slice(data);
                }
                russh::ChannelMsg::ExtendedData { ref data, ext } => {
                    if ext == 1 {
                        stderr.extend_from_slice(data);
                    }
                }
                russh::ChannelMsg::ExitStatus { exit_status } => {
                    let stdout_str = String::from_utf8_lossy(&stdout).into_owned();
                    let stderr_str = String::from_utf8_lossy(&stderr).into_owned();
                    tracing::debug!(exit_status, "Remote command finished");
                    return Ok((stdout_str, stderr_str, exit_status as i32));
                }
                russh::ChannelMsg::Eof | russh::ChannelMsg::Close => {
                    break;
                }
                _ => {}
            }
        }

        let stdout_str = String::from_utf8_lossy(&stdout).into_owned();
        let stderr_str = String::from_utf8_lossy(&stderr).into_owned();
        tracing::debug!("Remote command finished (no exit status received)");
        Ok((stdout_str, stderr_str, -1))
    }

    pub async fn disconnect(self) -> Result<(), DomainError> {
        self.handle
            .disconnect(russh::Disconnect::ByApplication, "", "en")
            .await
            .map_err(|e| DomainError::ConnectionLost(e.to_string()))?;
        Ok(())
    }
}

#[cfg(unix)]
async fn connect_to_agent() -> Result<AgentClient<tokio::net::UnixStream>, String> {
    AgentClient::connect_env()
        .await
        .map_err(|e| format!("{:?}", e))
}

#[cfg(windows)]
async fn connect_to_agent() -> Result<AgentClient<tokio::net::windows::named_pipe::NamedPipeClient>, String> {
    AgentClient::connect_named_pipe(r"\\.\pipe\openssh-ssh-agent")
        .await
        .map_err(|e| format!("{:?}", e))
}
