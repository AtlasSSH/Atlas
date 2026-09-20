use russh::client::{DisconnectReason, Handler};
use russh::keys::HashAlg;
use sqlx::SqlitePool;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};
use uuid::Uuid;

use crate::events;
use crate::infrastructure::ssh::host_keys::HostKeyResolverHandle;
use crate::state::AppState;

pub struct SshHandler {
    pub app_handle: AppHandle,
    pub session_id: Uuid,
    pub hostname: String,
    pub port: u16,
    pub pool: SqlitePool,
    pub host_key_resolver: HostKeyResolverHandle,
}

impl Handler for SshHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        server_public_key: &russh::keys::PublicKeyOrCertificate,
    ) -> Result<bool, Self::Error> {
        let key = server_public_key.public_key();
        let fingerprint = key.fingerprint(HashAlg::Sha256).to_string();
        let algorithm = match key.key_data() {
            russh::keys::ssh_key::public::KeyData::Rsa(_) => "ssh-rsa",
            russh::keys::ssh_key::public::KeyData::Ed25519(_) => "ssh-ed25519",
            russh::keys::ssh_key::public::KeyData::Ecdsa(_) => "ecdsa-sha2-nistp256",
            russh::keys::ssh_key::public::KeyData::Dsa(_) => "ssh-dss",
            _ => "unknown",
        };

        tracing::info!(
            "Verifying host key for {}:{} — algorithm={}, fingerprint={}",
            self.hostname,
            self.port,
            algorithm,
            fingerprint
        );

        match self.host_key_resolver.verify(
            &self.app_handle,
            &self.pool,
            &self.hostname,
            self.port,
            &fingerprint,
            algorithm,
        ).await {
            Ok(accepted) => Ok(accepted),
            Err(e) => {
                tracing::warn!("Host key verification failed: {}", e);
                Ok(false)
            }
        }
    }

    async fn disconnected(
        &mut self,
        reason: DisconnectReason<Self::Error>,
    ) -> Result<(), Self::Error> {
        match &reason {
            DisconnectReason::ReceivedDisconnect(info) => {
                tracing::warn!(
                    session_id = %self.session_id,
                    hostname = %self.hostname,
                    port = self.port,
                    reason_code = ?info.reason_code,
                    message = %info.message,
                    "SSH server sent disconnect message"
                );
            }
            DisconnectReason::Error(e) => {
                tracing::warn!(
                    session_id = %self.session_id,
                    hostname = %self.hostname,
                    port = self.port,
                    error = ?e,
                    "SSH connection error"
                );
            }
        }
        // Only surface the drop when this client is still the session's
        // registered connection. Deliberate teardown (reconnect/disconnect/
        // cleanup) removes it from the map first and emits its own state
        // events; without this guard a late callback from the old transport
        // can clobber a fresh "connected" state with "disconnected".
        let session_manager = self
            .app_handle
            .state::<Mutex<AppState>>()
            .lock()
            .ok()
            .map(|s| s.session_manager.clone());
        if let Some(sm) = session_manager {
            let unexpected = sm
                .ssh_clients
                .lock()
                .await
                .get(&self.session_id)
                .is_some_and(|c| c.is_closed());
            if unexpected {
                events::emit_connection_state(&self.app_handle, self.session_id, "disconnected");
            }
        }

        match reason {
            DisconnectReason::ReceivedDisconnect(_) => Ok(()),
            DisconnectReason::Error(e) => Err(e),
        }
    }
}
