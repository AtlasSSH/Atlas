use async_trait::async_trait;
use uuid::Uuid;
use crate::domain::connection::states::ConnectionState;
use crate::domain::credentials::models::KeyIdentity;
use crate::error::domain::DomainError;

#[async_trait]
pub trait ConnectionProvider: Send + Sync {
    fn session_id(&self) -> Uuid;
    fn state(&self) -> ConnectionState;
    async fn connect(&mut self) -> Result<(), DomainError>;
    async fn disconnect(&mut self) -> Result<(), DomainError>;
    async fn reconnect(&mut self) -> Result<(), DomainError>;
    fn key_identity(&self) -> Option<KeyIdentity>;
    fn supports_file_ops(&self) -> bool { false }
}
