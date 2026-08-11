use russh::client::Handler;
use russh::keys::HashAlg;
use sqlx::SqlitePool;
use tauri::AppHandle;

use crate::infrastructure::ssh::host_keys::HostKeyResolverHandle;

pub struct SshHandler {
    pub app_handle: AppHandle,
    pub hostname: String,
    pub port: u16,
    pub pool: SqlitePool,
    pub host_key_resolver: HostKeyResolverHandle,
}

impl Handler for SshHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        server_public_key: &russh::keys::PublicKey,
    ) -> Result<bool, Self::Error> {
        let fingerprint = server_public_key.fingerprint(HashAlg::Sha256).to_string();
        let algorithm = match server_public_key.key_data() {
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
            &algorithm,
        ).await {
            Ok(accepted) => Ok(accepted),
            Err(e) => {
                tracing::warn!("Host key verification failed: {}", e);
                Ok(false)
            }
        }
    }
}
