use std::path::{Path, PathBuf};
use sqlx::SqlitePool;
use crate::domain::credentials::models::KeyMetadata;
use crate::domain::credentials::cache::SessionCredentialCache;
use crate::infrastructure::credentials::keyring_store::KeyringStore;
use crate::infrastructure::filesystem::key_manager;
use crate::infrastructure::database::settings_repo;

const KEYS_DIR_SETTING: &str = "keys_directory";

pub struct CredentialService {
    cache: SessionCredentialCache,
    store: KeyringStore,
}

impl CredentialService {
    pub fn new() -> Self {
        Self {
            cache: SessionCredentialCache::new(),
            store: KeyringStore::new(),
        }
    }

    pub async fn get_keys_dir(&self, pool: Option<&SqlitePool>) -> PathBuf {
        if let Some(pool) = pool {
            if let Ok(Some(dir)) = settings_repo::get_setting(pool, KEYS_DIR_SETTING).await {
                return PathBuf::from(dir);
            }
        }
        crate::infrastructure::filesystem::path_utils::default_keys_dir()
    }

    pub async fn set_keys_dir(&self, pool: &SqlitePool, dir: &str) -> Result<(), String> {
        settings_repo::set_setting(pool, KEYS_DIR_SETTING, dir)
            .await
            .map_err(|e| e.to_string())
    }

    pub fn import_key_from_path(&self, source: &Path, keys_dir: &Path) -> Result<KeyMetadata, String> {
        key_manager::import_key_from_path(source, keys_dir)
    }

    pub fn list_managed_keys(&self, keys_dir: &Path) -> Result<Vec<KeyMetadata>, String> {
        key_manager::list_managed_keys(keys_dir)
    }

    pub fn delete_managed_key(&self, key_path: &Path, keys_dir: &Path) -> Result<(), String> {
        key_manager::delete_managed_key(key_path, keys_dir)
    }

    pub fn get_key_metadata(&self, key_path: &Path) -> Result<KeyMetadata, String> {
        key_manager::get_key_metadata(key_path)
    }

    pub fn parse_key_with_passphrase(&self, key_path: &Path, passphrase: &str) -> Result<KeyMetadata, String> {
        key_manager::parse_key_with_passphrase(key_path, passphrase)
    }

    pub async fn store_credential(&self, credential_id: &str, secret: &str) -> Result<(), String> {
        use crate::domain::credentials::store::CredentialStore;
        self.store.store_credential(credential_id, secret).await.map_err(|e| e.to_string())
    }

    pub async fn delete_credential(&self, credential_id: &str) -> Result<(), String> {
        use crate::domain::credentials::store::CredentialStore;
        self.store.delete_credential(credential_id).await.map_err(|e| e.to_string())
    }

    pub async fn has_credential(&self, credential_id: &str) -> Result<bool, String> {
        use crate::domain::credentials::store::CredentialStore;
        self.store.has_credential(credential_id).await.map_err(|e| e.to_string())
    }

    pub fn clear_session_credentials(&self) {
        self.cache.clear();
    }

    pub fn forget_cached_passphrase(&self, key_path: &str) {
        let identity = crate::domain::credentials::models::KeyIdentity {
            key_path: key_path.to_string(),
            fingerprint: None,
        };
        self.cache.remove(&identity);
    }
}

impl Default for CredentialService {
    fn default() -> Self {
        Self::new()
    }
}
