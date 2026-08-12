use async_trait::async_trait;
use crate::domain::files::models::FileEntry;
use crate::error::domain::DomainError;

#[async_trait]
pub trait FileProvider: Send + Sync {
    async fn list_dir(&self, path: &str) -> Result<Vec<FileEntry>, DomainError>;
    async fn stat(&self, path: &str) -> Result<FileEntry, DomainError>;
    async fn mkdir(&self, path: &str) -> Result<(), DomainError>;
    async fn remove_file(&self, path: &str) -> Result<(), DomainError>;
    async fn remove_dir(&self, path: &str) -> Result<(), DomainError>;
    async fn remove_dir_recursive(&self, path: &str) -> Result<(), DomainError>;
    async fn rename(&self, from: &str, to: &str) -> Result<(), DomainError>;
    async fn canonicalize(&self, path: &str) -> Result<String, DomainError>;
    async fn upload(
        &self,
        local_path: &str,
        remote_path: &str,
        progress: Box<dyn Fn(u64, u64) + Send + 'static>,
    ) -> Result<(), DomainError>;
    async fn download(
        &self,
        remote_path: &str,
        local_path: &str,
        progress: Box<dyn Fn(u64, u64) + Send + 'static>,
    ) -> Result<(), DomainError>;
    async fn download_dir_recursive(
        &self,
        remote_path: &str,
        local_path: &str,
        progress: Box<dyn Fn(u64, u64) + Send + 'static>,
    ) -> Result<(), DomainError>;
}
