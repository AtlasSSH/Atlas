use async_trait::async_trait;
use crate::domain::credentials::store::CredentialStore;
use crate::domain::credentials::cache::SyncCredentialCache;
use crate::error::domain::DomainError;

const SERVICE_NAME: &str = "net.snakestudios.atlas";

pub struct KeyringStore;

impl KeyringStore {
    pub fn new() -> Self {
        Self
    }
}

impl Default for KeyringStore {
    fn default() -> Self {
        Self::new()
    }
}

#[async_trait]
impl CredentialStore for KeyringStore {
    async fn store_credential(&self, id: &str, secret: &str) -> Result<(), DomainError> {
        let entry = keyring::Entry::new(SERVICE_NAME, id)
            .map_err(|e| DomainError::CredentialStore(e.to_string()))?;
        entry.set_password(secret)
            .map_err(|e| DomainError::CredentialStore(e.to_string()))
    }

    async fn get_credential(&self, id: &str) -> Result<Option<String>, DomainError> {
        let entry = keyring::Entry::new(SERVICE_NAME, id)
            .map_err(|e| DomainError::CredentialStore(e.to_string()))?;
        match entry.get_password() {
            Ok(secret) => Ok(Some(secret)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(DomainError::CredentialStore(e.to_string())),
        }
    }

    async fn delete_credential(&self, id: &str) -> Result<(), DomainError> {
        let entry = keyring::Entry::new(SERVICE_NAME, id)
            .map_err(|e| DomainError::CredentialStore(e.to_string()))?;
        match entry.delete_credential() {
            Ok(()) => Ok(()),
            Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(DomainError::CredentialStore(e.to_string())),
        }
    }

    async fn has_credential(&self, id: &str) -> Result<bool, DomainError> {
        let entry = keyring::Entry::new(SERVICE_NAME, id)
            .map_err(|e| DomainError::CredentialStore(e.to_string()))?;
        match entry.get_password() {
            Ok(_) => Ok(true),
            Err(keyring::Error::NoEntry) => Ok(false),
            Err(e) => Err(DomainError::CredentialStore(e.to_string())),
        }
    }
}

pub struct CachedKeyringStore {
    inner: KeyringStore,
    cache: SyncCredentialCache,
}

impl CachedKeyringStore {
    pub fn new() -> Self {
        Self {
            inner: KeyringStore::new(),
            cache: SyncCredentialCache::new(),
        }
    }

    pub fn clear_cache(&self) {
        self.cache.clear();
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
        self.inner.store_credential(id, secret).await?;
        self.cache.set(id, secret.to_string());
        Ok(())
    }

    async fn get_credential(&self, id: &str) -> Result<Option<String>, DomainError> {
        if let Some(cached) = self.cache.get(id) {
            return Ok(Some(cached));
        }
        let result = self.inner.get_credential(id).await?;
        if let Some(ref secret) = result {
            self.cache.set(id, secret.clone());
        }
        Ok(result)
    }

    async fn delete_credential(&self, id: &str) -> Result<(), DomainError> {
        self.inner.delete_credential(id).await?;
        self.cache.remove(id);
        Ok(())
    }

    async fn has_credential(&self, id: &str) -> Result<bool, DomainError> {
        if self.cache.has(id) {
            return Ok(true);
        }
        let result = self.inner.has_credential(id).await?;
        if result {
            let cred = self.inner.get_credential(id).await?;
            if let Some(secret) = cred {
                self.cache.set(id, secret);
            }
        }
        Ok(result)
    }
}
