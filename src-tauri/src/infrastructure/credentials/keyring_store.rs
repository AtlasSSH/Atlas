use async_trait::async_trait;
use crate::domain::credentials::store::CredentialStore;
use crate::error::domain::DomainError;

const SERVICE_NAME: &str = "net.snakestudios.klyra";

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
