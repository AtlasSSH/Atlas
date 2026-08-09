use async_trait::async_trait;
use crate::error::domain::DomainError;

#[async_trait]
pub trait TerminalProvider: Send + Sync {
    async fn write(&mut self, data: &[u8]) -> Result<(), DomainError>;
    async fn read(&mut self) -> Result<Vec<u8>, DomainError>;
    async fn resize(&mut self, cols: u16, rows: u16) -> Result<(), DomainError>;
    async fn close(&mut self) -> Result<(), DomainError>;
    fn is_alive(&self) -> bool;
}
