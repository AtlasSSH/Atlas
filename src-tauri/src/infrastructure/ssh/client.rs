use std::sync::Arc;
use std::time::Duration;

use russh::client::{self, Handle, AuthResult};
use russh::keys::{self, HashAlg, PrivateKeyWithHashAlg};
use russh::Channel;
use sqlx::SqlitePool;
use tauri::AppHandle;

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
        hostname: &str,
        port: u16,
        username: &str,
        auth_type: &AuthType,
        private_key_path: Option<&str>,
        password: Option<&str>,
        host_key_resolver: HostKeyResolverHandle,
        passphrase_resolver: &PassphraseResolverHandle,
        credential_cache: &SessionCredentialCache,
    ) -> Result<Self, DomainError> {
        let config = Arc::new(client::Config {
            inactivity_timeout: Some(Duration::from_secs(60)),
            keepalive_interval: Some(Duration::from_secs(30)),
            ..Default::default()
        });

        let handler = SshHandler {
            app_handle: app_handle.clone(),
            hostname: hostname.to_string(),
            port,
            pool: pool.clone(),
            host_key_resolver,
        };

        let addr = format!("{}:{}", hostname, port);

        tracing::info!("Connecting to {} as {} (auth: {:?})", addr, username, auth_type);

        let mut handle = client::connect(config, &addr, handler)
            .await
            .map_err(|e| {
                tracing::error!("TCP connection failed to {}: {}", addr, e);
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

                    let passphrase = match credential_cache.get(&identity) {
                        Some(p) => {
                            tracing::info!("Using cached passphrase for {}", key_path);
                            p
                        }
                        None => {
                            tracing::info!("Requesting passphrase from user for {}", key_path);
                            passphrase_resolver
                                .request_passphrase(&app_handle, key_path, None, credential_cache)
                                .await
                                .map_err(|e| {
                                    tracing::error!("Passphrase request failed: {}", e);
                                    DomainError::InvalidPrivateKey(e)
                                })?
                        }
                    };

                    keys::decode_secret_key(&key_content, Some(&passphrase))
                        .map_err(|e| {
                            tracing::error!("Failed to decrypt key: {:?}", e);
                            DomainError::InvalidPrivateKey(format!("{:?}", e))
                        })?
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
                return Err(DomainError::NotSupported("SSH agent authentication will be implemented in a future update".to_string()));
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

    pub async fn disconnect(self) -> Result<(), DomainError> {
        self.handle
            .disconnect(russh::Disconnect::ByApplication, "", "en")
            .await
            .map_err(|e| DomainError::ConnectionLost(e.to_string()))?;
        Ok(())
    }
}
