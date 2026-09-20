use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};

use async_trait::async_trait;

use crate::domain::credentials::cache::SyncCredentialCache;
use crate::domain::credentials::store::CredentialStore;
use crate::error::domain::DomainError;

const SERVICE_NAME: &str = "net.snakestudios.atlas";
const VAULT_ACCOUNT: &str = "atlas-vault";

const OLD_SYNC_KEYS: &[&str] = &["s3_sync_access_key", "s3_sync_secret_key", "s3_sync_passphrase"];

// --- macOS: security-framework with Touch ID ---
#[cfg(target_os = "macos")]
mod platform {
    use super::{OLD_SYNC_KEYS, SERVICE_NAME, VAULT_ACCOUNT};
    use crate::error::domain::DomainError;
    use security_framework::access_control::{ProtectionMode, SecAccessControl};
    use security_framework::passwords::{
        delete_generic_password, generic_password, set_generic_password_options,
        AccessControlOptions, PasswordOptions,
    };
    use std::collections::HashMap;
    use std::sync::atomic::{AtomicBool, Ordering};

    // Access-controlled (Touch ID) writes require a properly entitled signature;
    // ad-hoc-signed builds get errSecMissingEntitlement. Cache the outcome for the
    // process lifetime so we don't attempt a doomed AC write on every save.
    static AC_SUPPORTED: AtomicBool = AtomicBool::new(true);

    pub fn read_vault() -> Result<HashMap<String, String>, DomainError> {
        let opts = PasswordOptions::new_generic_password(SERVICE_NAME, VAULT_ACCOUNT);
        match generic_password(opts) {
            Ok(data) => {
                let json = String::from_utf8(data).unwrap_or_default();
                let map: HashMap<String, String> =
                    serde_json::from_str(&json).unwrap_or_default();
                Ok(map)
            }
            Err(err) => {
                if is_no_entry(&err) {
                    Ok(HashMap::new())
                } else {
                    Err(keychain_err(err))
                }
            }
        }
    }

    pub fn write_vault(map: &HashMap<String, String>) -> Result<(), DomainError> {
        let json = serde_json::to_string(map)
            .map_err(|e| DomainError::CredentialStore(e.to_string()))?;

        // Delete existing entry first — SecItemAdd can't update an item in place.
        let _ = delete_generic_password(SERVICE_NAME, VAULT_ACCOUNT);

        if AC_SUPPORTED.load(Ordering::Relaxed) {
            let mut opts = PasswordOptions::new_generic_password(SERVICE_NAME, VAULT_ACCOUNT);
            match SecAccessControl::create_with_protection(
                Some(ProtectionMode::AccessibleWhenUnlockedThisDeviceOnly),
                AccessControlOptions::USER_PRESENCE.bits(),
            ) {
                Ok(ac) => opts.set_access_control(ac),
                Err(e) => tracing::warn!(
                    "Failed to create SecAccessControl (Touch ID unavailable): {}",
                    e
                ),
            }
            match set_generic_password_options(json.as_bytes(), opts) {
                Ok(()) => return Ok(()),
                Err(e) => {
                    AC_SUPPORTED.store(false, Ordering::Relaxed);
                    tracing::warn!(
                        "Access-controlled keychain write failed, storing without Touch ID: {}",
                        e
                    );
                }
            }
        }

        let opts = PasswordOptions::new_generic_password(SERVICE_NAME, VAULT_ACCOUNT);
        set_generic_password_options(json.as_bytes(), opts).map_err(keychain_err)
    }

    pub fn read_old_key(id: &str) -> Option<String> {
        let opts = PasswordOptions::new_generic_password(SERVICE_NAME, id);
        match generic_password(opts) {
            Ok(data) => Some(String::from_utf8(data).unwrap_or_default()),
            Err(_) => None,
        }
    }

    pub fn delete_old_key(id: &str) {
        let _ = delete_generic_password(SERVICE_NAME, id);
    }

    pub fn migrate_old_keys() -> HashMap<String, String> {
        let mut migrated = HashMap::new();
        for key in OLD_SYNC_KEYS {
            if let Some(secret) = read_old_key(key) {
                migrated.insert((*key).to_string(), secret);
            }
            delete_old_key(key);
        }
        migrated
    }

    fn is_no_entry(err: &security_framework::base::Error) -> bool {
        use security_framework_sys::base::errSecItemNotFound;
        err.code() == errSecItemNotFound
    }

    fn keychain_err(err: security_framework::base::Error) -> DomainError {
        DomainError::CredentialStore(format!("keychain error (OSStatus {}): {}", err.code(), err))
    }
}

// --- non-macOS: keyring crate fallback ---
#[cfg(not(target_os = "macos"))]
mod platform {
    use super::{OLD_SYNC_KEYS, SERVICE_NAME, VAULT_ACCOUNT};
    use crate::error::domain::DomainError;
    use std::collections::HashMap;

    pub fn read_vault() -> Result<HashMap<String, String>, DomainError> {
        let entry = keyring::Entry::new(SERVICE_NAME, VAULT_ACCOUNT)
            .map_err(|e| DomainError::CredentialStore(e.to_string()))?;
        match entry.get_password() {
            Ok(json) => {
                let map: HashMap<String, String> =
                    serde_json::from_str(&json).unwrap_or_default();
                Ok(map)
            }
            Err(keyring::Error::NoEntry) => Ok(HashMap::new()),
            Err(e) => Err(DomainError::CredentialStore(e.to_string())),
        }
    }

    pub fn write_vault(map: &HashMap<String, String>) -> Result<(), DomainError> {
        let entry = keyring::Entry::new(SERVICE_NAME, VAULT_ACCOUNT)
            .map_err(|e| DomainError::CredentialStore(e.to_string()))?;
        let json = serde_json::to_string(map)
            .map_err(|e| DomainError::CredentialStore(e.to_string()))?;
        entry
            .set_password(&json)
            .map_err(|e| DomainError::CredentialStore(e.to_string()))
    }

    pub fn read_old_key(id: &str) -> Option<String> {
        let entry = keyring::Entry::new(SERVICE_NAME, id).ok()?;
        match entry.get_password() {
            Ok(secret) => Some(secret),
            Err(_) => None,
        }
    }

    pub fn delete_old_key(id: &str) {
        if let Ok(entry) = keyring::Entry::new(SERVICE_NAME, id) {
            let _ = entry.delete_credential();
        }
    }

    pub fn migrate_old_keys() -> HashMap<String, String> {
        let mut migrated = HashMap::new();
        for key in OLD_SYNC_KEYS {
            if let Some(secret) = read_old_key(key) {
                migrated.insert((*key).to_string(), secret);
            }
            delete_old_key(key);
        }
        migrated
    }
}

pub struct KeyringStore;

impl KeyringStore {
    pub fn new() -> Self {
        Self
    }

    async fn read_vault(&self) -> Result<HashMap<String, String>, DomainError> {
        #[cfg(target_os = "macos")]
        {
            tokio::task::spawn_blocking(platform::read_vault)
                .await
                .map_err(|e| DomainError::CredentialStore(e.to_string()))?
        }
        #[cfg(not(target_os = "macos"))]
        {
            platform::read_vault()
        }
    }

    async fn write_vault(&self, map: &HashMap<String, String>) -> Result<(), DomainError> {
        let map = map.clone();
        #[cfg(target_os = "macos")]
        {
            tokio::task::spawn_blocking(move || platform::write_vault(&map))
                .await
                .map_err(|e| DomainError::CredentialStore(e.to_string()))?
        }
        #[cfg(not(target_os = "macos"))]
        {
            platform::write_vault(&map)
        }
    }

    async fn migrate_old_keys(&self) -> HashMap<String, String> {
        #[cfg(target_os = "macos")]
        {
            tokio::task::spawn_blocking(platform::migrate_old_keys)
                .await
                .unwrap_or_default()
        }
        #[cfg(not(target_os = "macos"))]
        {
            platform::migrate_old_keys()
        }
    }
}

impl Default for KeyringStore {
    fn default() -> Self {
        Self::new()
    }
}

pub struct CachedKeyringStore {
    inner: KeyringStore,
    cache: SyncCredentialCache,
    load_lock: tokio::sync::Mutex<()>,
    loaded: AtomicBool,
    load_failed: AtomicBool,
}

impl CachedKeyringStore {
    pub fn new() -> Self {
        Self {
            inner: KeyringStore::new(),
            cache: SyncCredentialCache::new(),
            load_lock: tokio::sync::Mutex::new(()),
            loaded: AtomicBool::new(false),
            load_failed: AtomicBool::new(false),
        }
    }

    pub async fn preload(&self) -> Result<(), DomainError> {
        self.ensure_loaded().await
    }

    async fn ensure_loaded(&self) -> Result<(), DomainError> {
        if self.loaded.load(Ordering::Acquire) {
            return Ok(());
        }
        if self.load_failed.load(Ordering::Acquire) {
            return Err(DomainError::CredentialStore(
                "Keychain unlock cancelled or failed".to_string(),
            ));
        }

        let _guard = self.load_lock.lock().await;

        if self.loaded.load(Ordering::Acquire) {
            return Ok(());
        }
        if self.load_failed.load(Ordering::Acquire) {
            return Err(DomainError::CredentialStore(
                "Keychain unlock cancelled or failed".to_string(),
            ));
        }

        match self.inner.read_vault().await {
            Ok(vault) => {
                if vault.is_empty() {
                    let migrated = self.inner.migrate_old_keys().await;
                    if !migrated.is_empty() {
                        if let Err(e) = self.inner.write_vault(&migrated).await {
                            tracing::warn!("Failed to write migrated vault: {}", e);
                        }
                        for (k, v) in &migrated {
                            self.cache.set(k, v.clone());
                        }
                    }
                } else {
                    for (k, v) in &vault {
                        self.cache.set(k, v.clone());
                    }
                    // Re-write vault to apply Touch ID access control on entries
                    // created by the old keyring crate (which had no SecAccessControl).
                    // Write does not prompt, so this is invisible to the user.
                    if let Err(e) = self.inner.write_vault(&vault).await {
                        tracing::warn!("Failed to re-write vault with Touch ID: {}", e);
                    }
                }
                self.loaded.store(true, Ordering::Release);
                Ok(())
            }
            Err(e) => {
                tracing::warn!("Vault load failed: {}", e);
                self.load_failed.store(true, Ordering::Release);
                Err(e)
            }
        }
    }
}

impl Default for CachedKeyringStore {
    fn default() -> Self {
        Self::new()
    }
}

#[async_trait]
impl CredentialStore for CachedKeyringStore {
    async fn store_credential(&self, id: &str, secret: &str) -> Result<(), DomainError> {
        // User-initiated: retry even if a previous keychain read failed (e.g. a
        // cancelled Touch ID prompt must not permanently block saving).
        self.load_failed.store(false, Ordering::Release);
        self.ensure_loaded().await?;
        let mut map = self.cache.snapshot();
        map.insert(id.to_string(), secret.to_string());
        self.inner.write_vault(&map).await?;
        self.cache.set(id, secret.to_string());
        Ok(())
    }

    async fn get_credential(&self, id: &str) -> Result<Option<String>, DomainError> {
        self.ensure_loaded().await?;
        Ok(self.cache.get(id))
    }

    async fn delete_credential(&self, id: &str) -> Result<(), DomainError> {
        // Same rationale as store_credential: allow retry after a failed read.
        self.load_failed.store(false, Ordering::Release);
        self.ensure_loaded().await?;
        let mut map = self.cache.snapshot();
        map.remove(id);
        self.inner.write_vault(&map).await?;
        self.cache.remove(id);
        Ok(())
    }

    async fn has_credential(&self, id: &str) -> Result<bool, DomainError> {
        self.ensure_loaded().await?;
        Ok(self.cache.has(id))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_vault_json_roundtrip() {
        let mut map = HashMap::new();
        map.insert("s3_sync_access_key".to_string(), "AKIA123".to_string());
        map.insert("s3_sync_secret_key".to_string(), "secret456".to_string());
        map.insert("s3_sync_passphrase".to_string(), "pass789".to_string());

        let json = serde_json::to_string(&map).unwrap();
        let parsed: HashMap<String, String> = serde_json::from_str(&json).unwrap();

        assert_eq!(map, parsed);
    }

    #[test]
    fn test_vault_json_empty() {
        let map = HashMap::<String, String>::new();
        let json = serde_json::to_string(&map).unwrap();
        let parsed: HashMap<String, String> = serde_json::from_str(&json).unwrap();
        assert!(parsed.is_empty());
    }

    #[test]
    fn test_vault_json_corrupted_returns_empty() {
        let parsed: HashMap<String, String> =
            serde_json::from_str("not valid json").unwrap_or_default();
        assert!(parsed.is_empty());
    }

    #[test]
    fn test_migrate_merges_all_three_old_keys() {
        let vault = HashMap::new();
        let mut migrated = HashMap::new();
        migrated.insert("s3_sync_access_key".to_string(), "AKIA123".to_string());
        migrated.insert("s3_sync_secret_key".to_string(), "secret456".to_string());
        migrated.insert("s3_sync_passphrase".to_string(), "pass789".to_string());

        let mut merged = vault;
        for (k, v) in &migrated {
            merged.insert(k.clone(), v.clone());
        }

        assert_eq!(merged.len(), 3);
        assert_eq!(merged.get("s3_sync_access_key"), Some(&"AKIA123".to_string()));
        assert_eq!(merged.get("s3_sync_secret_key"), Some(&"secret456".to_string()));
        assert_eq!(merged.get("s3_sync_passphrase"), Some(&"pass789".to_string()));
    }

    #[test]
    fn test_migrate_partial_old_keys() {
        let vault = HashMap::new();
        let mut migrated = HashMap::new();
        migrated.insert("s3_sync_access_key".to_string(), "AKIA123".to_string());
        // Only one of three old keys exists

        let mut merged = vault;
        for (k, v) in &migrated {
            merged.insert(k.clone(), v.clone());
        }

        assert_eq!(merged.len(), 1);
        assert_eq!(merged.get("s3_sync_access_key"), Some(&"AKIA123".to_string()));
    }

    #[test]
    fn test_old_sync_keys_constant() {
        assert_eq!(OLD_SYNC_KEYS.len(), 3);
        assert!(OLD_SYNC_KEYS.contains(&"s3_sync_access_key"));
        assert!(OLD_SYNC_KEYS.contains(&"s3_sync_secret_key"));
        assert!(OLD_SYNC_KEYS.contains(&"s3_sync_passphrase"));
    }
}
