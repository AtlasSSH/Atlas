use async_trait::async_trait;
use crate::error::domain::DomainError;

#[async_trait]
pub trait CredentialStore: Send + Sync {
    async fn store_credential(&self, id: &str, secret: &str) -> Result<(), DomainError>;
    async fn get_credential(&self, id: &str) -> Result<Option<String>, DomainError>;
    async fn delete_credential(&self, id: &str) -> Result<(), DomainError>;
    async fn has_credential(&self, id: &str) -> Result<bool, DomainError>;
}
