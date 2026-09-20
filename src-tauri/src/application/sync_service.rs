use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tokio::sync::Mutex;
use sqlx::SqlitePool;
use crate::error::sync::SyncError;
use crate::infrastructure::config::{get_sync_config, set_sync_config, SyncFileConfig};
use crate::infrastructure::credentials::keyring_store::CachedKeyringStore;
use crate::domain::credentials::store::CredentialStore;
use crate::infrastructure::sync::{crypto, s3_client, serializer, merger};

const KEYRING_S3_ACCESS_KEY: &str = "s3_sync_access_key";
const KEYRING_S3_SECRET_KEY: &str = "s3_sync_secret_key";
const KEYRING_S3_PASSPHRASE: &str = "s3_sync_passphrase";
const SYNC_DEBOUNCE_SECS: u64 = 5;

static SYNC_PUSH_IN_PROGRESS: AtomicBool = AtomicBool::new(false);

pub struct SyncService {
    pool: SqlitePool,
    app_data_dir: std::path::PathBuf,
    keyring: Arc<CachedKeyringStore>,
}

impl SyncService {
    pub fn new(pool: SqlitePool, app_data_dir: &Path, keyring: Arc<CachedKeyringStore>) -> Self {
        Self {
            pool,
            app_data_dir: app_data_dir.to_path_buf(),
            keyring,
        }
    }

    pub fn get_config(&self) -> Option<SyncFileConfig> {
        get_sync_config(&self.app_data_dir)
    }

    pub async fn save_config(&self, config: &SyncFileConfig) -> Result<(), SyncError> {
        set_sync_config(&self.app_data_dir, config)
            .map_err(|e| SyncError::Config(e.to_string()))
    }

    pub async fn store_credentials(
        &self,
        access_key: &str,
        secret_key: &str,
        passphrase: &str,
    ) -> Result<(), SyncError> {
        self.keyring
            .store_credential(KEYRING_S3_ACCESS_KEY, access_key)
            .await
            .map_err(|e| SyncError::Config(e.to_string()))?;
        self.keyring
            .store_credential(KEYRING_S3_SECRET_KEY, secret_key)
            .await
            .map_err(|e| SyncError::Config(e.to_string()))?;
        self.keyring
            .store_credential(KEYRING_S3_PASSPHRASE, passphrase)
            .await
            .map_err(|e| SyncError::Config(e.to_string()))?;
        Ok(())
    }

    pub async fn has_credentials(&self) -> bool {
        self.keyring.has_credential(KEYRING_S3_ACCESS_KEY).await.unwrap_or(false)
            && self.keyring.has_credential(KEYRING_S3_SECRET_KEY).await.unwrap_or(false)
            && self.keyring.has_credential(KEYRING_S3_PASSPHRASE).await.unwrap_or(false)
    }

    async fn get_credentials(&self) -> Result<(String, String, String), SyncError> {
        let access_key = self
            .keyring
            .get_credential(KEYRING_S3_ACCESS_KEY)
            .await
            .map_err(|e| SyncError::Config(e.to_string()))?
            .ok_or(SyncError::CredentialsMissing)?;
        let secret_key = self
            .keyring
            .get_credential(KEYRING_S3_SECRET_KEY)
            .await
            .map_err(|e| SyncError::Config(e.to_string()))?
            .ok_or(SyncError::CredentialsMissing)?;
        let passphrase = self
            .keyring
            .get_credential(KEYRING_S3_PASSPHRASE)
            .await
            .map_err(|e| SyncError::Config(e.to_string()))?
            .ok_or(SyncError::PassphraseMissing)?;
        Ok((access_key, secret_key, passphrase))
    }

    pub async fn clear_credentials(&self) -> Result<(), SyncError> {
        let _ = self.keyring.delete_credential(KEYRING_S3_ACCESS_KEY).await;
        let _ = self.keyring.delete_credential(KEYRING_S3_SECRET_KEY).await;
        let _ = self.keyring.delete_credential(KEYRING_S3_PASSPHRASE).await;
        Ok(())
    }

    async fn build_s3_client(&self) -> Result<(s3_client::S3Client, String), SyncError> {
        let config = self.get_config().ok_or(SyncError::NotConfigured)?;
        if !config.enabled {
            return Err(SyncError::NotConfigured);
        }

        let (access_key, secret_key, passphrase) = self.get_credentials().await?;

        let endpoint = config.endpoint.as_deref().unwrap_or("");
        let object_key = config.object_key_or_default();

        let client = s3_client::S3Client::new(
            endpoint,
            &config.region,
            &config.bucket,
            &object_key,
            &access_key,
            &secret_key,
        )?;

        Ok((client, passphrase))
    }

    pub async fn push(&self) -> Result<(), SyncError> {
        let (client, passphrase) = self.build_s3_client().await?;

        let payload = serializer::serialize(&self.pool).await?;
        let json_data = serde_json::to_vec(&payload)?;
        let encrypted = crypto::encrypt(&json_data, &passphrase)?;
        let serialized = crypto::serialize_encrypted(&encrypted);

        client.put_object(&serialized).await?;

        let now = chrono::Utc::now().to_rfc3339();
        serializer::set_sync_metadata(&self.pool, "last_push_at", &now).await?;

        tracing::info!("Sync push completed successfully");
        Ok(())
    }

    pub async fn pull(&self) -> Result<bool, SyncError> {
        let (client, passphrase) = self.build_s3_client().await?;

        let data = match client.get_object().await {
            Ok(data) => data,
            Err(SyncError::RemoteNotFound) => {
                tracing::info!("No remote sync object found, skipping pull");
                return Ok(false);
            }
            Err(e) => return Err(e),
        };

        let encrypted = crypto::deserialize_encrypted(&data)?;
        let decrypted = crypto::decrypt(&encrypted, &passphrase)?;
        let payload = serializer::from_json(&decrypted).await?;

        let result = merger::merge(&self.pool, &payload).await?;

        let now = chrono::Utc::now().to_rfc3339();
        serializer::set_sync_metadata(&self.pool, "last_pull_at", &now).await?;

        let has_changes = result.profiles_upserted > 0
            || result.folders_upserted > 0
            || result.settings_upserted > 0
            || result.pinned_tabs_upserted > 0
            || result.environments_upserted > 0
            || result.entities_deleted > 0;

        tracing::info!(
            "Sync pull completed: {} profiles upserted, {} folders upserted, {} settings upserted, {} pinned tabs upserted, {} environments upserted, {} entities deleted",
            result.profiles_upserted,
            result.folders_upserted,
            result.settings_upserted,
            result.pinned_tabs_upserted,
            result.environments_upserted,
            result.entities_deleted
        );

        Ok(has_changes)
    }

    pub async fn sync_now(&self) -> Result<bool, SyncError> {
        let has_changes = self.pull().await?;
        self.push().await?;
        Ok(has_changes)
    }

    pub async fn test_connection(&self) -> Result<(), SyncError> {
        let (client, _) = self.build_s3_client().await?;
        client.test_connection().await
    }

    pub async fn start_periodic_pull(&self, app_handle: tauri::AppHandle) {
        let config = match self.get_config() {
            Some(c) => c,
            None => return,
        };

        if !config.enabled {
            return;
        }

        let interval_secs = config.pull_interval_secs_or_default();
        let pool = self.pool.clone();
        let app_data_dir = self.app_data_dir.clone();
        let keyring = self.keyring.clone();

        tokio::spawn(async move {
            let mut interval = tokio::time::interval(tokio::time::Duration::from_secs(
                interval_secs as u64,
            ));
            interval.tick().await;

            loop {
                interval.tick().await;
                let sync_service = SyncService::new(pool.clone(), &app_data_dir, keyring.clone());
                if let Some(config) = sync_service.get_config() {
                    if !config.enabled {
                        break;
                    }
                    if sync_service.has_credentials().await {
                        crate::events::emit_sync_started(&app_handle, "pull");
                        match sync_service.pull().await {
                            Ok(has_changes) => {
                                crate::events::emit_sync_pull_complete(&app_handle, has_changes);
                                if has_changes {
                                    tracing::info!("Periodic sync pull found changes");
                                }
                            }
                            Err(e) => {
                                crate::events::emit_sync_error(&app_handle, &e.to_string());
                                tracing::warn!("Periodic sync pull failed: {}", e);
                            }
                        }
                    }
                } else {
                    break;
                }
            }
        });
    }
}

static DEBOUNCE_TIMER: Mutex<Option<tokio::time::Sleep>> = Mutex::const_new(None);

pub fn trigger_debounced_push(pool: SqlitePool, app_data_dir: &Path, app_handle: tauri::AppHandle, keyring: Arc<CachedKeyringStore>) {
    let app_data_dir = app_data_dir.to_path_buf();

    tokio::spawn(async move {
        let sync_service = SyncService::new(pool.clone(), &app_data_dir, keyring);

        let config = match sync_service.get_config() {
            Some(c) => c,
            None => return,
        };

        if !config.enabled || !config.auto_push_or_default() {
            return;
        }

        if !sync_service.has_credentials().await {
            return;
        }

        let mut timer = DEBOUNCE_TIMER.lock().await;
        *timer = Some(tokio::time::sleep(tokio::time::Duration::from_secs(SYNC_DEBOUNCE_SECS)));
        drop(timer);

        tokio::time::sleep(tokio::time::Duration::from_secs(SYNC_DEBOUNCE_SECS)).await;

        if SYNC_PUSH_IN_PROGRESS.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst).is_ok() {
            crate::events::emit_sync_started(&app_handle, "push");
            match sync_service.push().await {
                Ok(()) => crate::events::emit_sync_push_complete(&app_handle),
                Err(e) => {
                    crate::events::emit_sync_error(&app_handle, &e.to_string());
                    tracing::warn!("Debounced sync push failed: {}", e);
                }
            }
            SYNC_PUSH_IN_PROGRESS.store(false, Ordering::SeqCst);
        }
    });
}
