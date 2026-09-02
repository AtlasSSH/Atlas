use std::path::Path;
use std::sync::Arc;

use async_trait::async_trait;
use russh_sftp::client::SftpSession;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio_util::sync::CancellationToken;

use crate::domain::files::models::FileEntry;
use crate::domain::files::provider::FileProvider;
use crate::error::domain::DomainError;

pub struct SftpFileProvider {
    session: Arc<SftpSession>,
}

impl SftpFileProvider {
    pub fn new(session: Arc<SftpSession>) -> Self {
        Self { session }
    }

    pub async fn remove_dir_recursive_cancellable(
        &self,
        path: &str,
        cancel: &CancellationToken,
    ) -> Result<(), DomainError> {
        if cancel.is_cancelled() {
            return Ok(());
        }

        let entries = self.list_dir(path).await?;

        for entry in &entries {
            if cancel.is_cancelled() {
                return Ok(());
            }

            if entry.is_symlink {
                if let Err(e) = self.remove_file(&entry.path).await {
                    tracing::warn!(path = %entry.path, error = %e, "Failed to remove symlink during recursive delete");
                    return Err(e);
                }
            } else if entry.is_dir {
                Box::pin(self.remove_dir_recursive_cancellable(&entry.path, cancel)).await?;
            } else {
                if let Err(e) = self.remove_file(&entry.path).await {
                    tracing::warn!(path = %entry.path, error = %e, "Failed to remove file during recursive delete");
                    return Err(e);
                }
            }
        }

        self.remove_dir(path).await?;
        tracing::info!(path = %path, "Recursively removed SFTP directory");
        Ok(())
    }
}

fn entry_to_file_entry(entry: &russh_sftp::client::fs::DirEntry) -> FileEntry {
    let name = entry.file_name();
    let meta = entry.metadata();
    let ft = entry.file_type();

    FileEntry {
        name: name.clone(),
        path: entry.path(),
        is_dir: ft.is_dir(),
        size: meta.size,
        modified: meta.modified().ok().map(chrono::DateTime::<chrono::Utc>::from),
        permissions: meta.permissions.map(|p| format!("{:o}", p)),
        is_hidden: name.starts_with('.'),
        is_symlink: ft.is_symlink(),
    }
}

fn meta_to_entry(path: &str, meta: &russh_sftp::client::fs::Metadata) -> FileEntry {
    let name = Path::new(path)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(path)
        .to_string();

    let ft = meta.file_type();

    FileEntry {
        name,
        path: path.to_string(),
        is_dir: ft.is_dir(),
        size: meta.size,
        modified: meta.modified().ok().map(chrono::DateTime::<chrono::Utc>::from),
        permissions: meta.permissions.map(|p| format!("{:o}", p)),
        is_hidden: path.rsplit('/').next().map_or(false, |s| s.starts_with('.')),
        is_symlink: ft.is_symlink(),
    }
}

#[async_trait]
impl FileProvider for SftpFileProvider {
    async fn list_dir(&self, path: &str) -> Result<Vec<FileEntry>, DomainError> {
        tracing::debug!(path = %path, "Listing SFTP directory");

        let dir = self
            .session
            .read_dir(path)
            .await
            .map_err(|e| DomainError::Sftp(format!("list_dir failed: {}", e)))?;

        let mut entries: Vec<FileEntry> = dir.map(|entry| entry_to_file_entry(&entry)).collect();

        entries.sort_by(|a, b| {
            a.is_dir
                .cmp(&b.is_dir)
                .reverse()
                .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
        });

        Ok(entries)
    }

    async fn stat(&self, path: &str) -> Result<FileEntry, DomainError> {
        let meta = self
            .session
            .metadata(path)
            .await
            .map_err(|e| DomainError::Sftp(format!("stat failed: {}", e)))?;

        Ok(meta_to_entry(path, &meta))
    }

    async fn mkdir(&self, path: &str) -> Result<(), DomainError> {
        tracing::debug!(path = %path, "Creating SFTP directory");
        self.session
            .create_dir(path)
            .await
            .map_err(|e| DomainError::Sftp(format!("mkdir failed: {}", e)))
    }

    async fn create_file(&self, path: &str) -> Result<(), DomainError> {
        tracing::debug!(path = %path, "Creating SFTP file");
        let mut file = self
            .session
            .create(path)
            .await
            .map_err(|e| DomainError::Sftp(format!("create_file failed: {}", e)))?;
        file.flush()
            .await
            .map_err(|e| DomainError::Sftp(format!("create_file flush failed: {}", e)))?;
        file.shutdown()
            .await
            .map_err(|e| DomainError::Sftp(format!("create_file close failed: {}", e)))?;
        Ok(())
    }

    async fn remove_file(&self, path: &str) -> Result<(), DomainError> {
        tracing::debug!(path = %path, "Removing SFTP file");
        self.session
            .remove_file(path)
            .await
            .map_err(|e| DomainError::Sftp(format!("remove_file failed: {}", e)))
    }

    async fn remove_dir(&self, path: &str) -> Result<(), DomainError> {
        tracing::debug!(path = %path, "Removing SFTP directory");
        self.session
            .remove_dir(path)
            .await
            .map_err(|e| DomainError::Sftp(format!("remove_dir failed: {}", e)))
    }

    async fn remove_dir_recursive(&self, path: &str) -> Result<(), DomainError> {
        tracing::debug!(path = %path, "Recursively removing SFTP directory");

        let entries = self.list_dir(path).await?;

        for entry in &entries {
            if entry.is_symlink {
                if let Err(e) = self.remove_file(&entry.path).await {
                    tracing::warn!(path = %entry.path, error = %e, "Failed to remove symlink during recursive delete");
                    return Err(e);
                }
            } else if entry.is_dir {
                self.remove_dir_recursive(&entry.path).await?;
            } else {
                if let Err(e) = self.remove_file(&entry.path).await {
                    tracing::warn!(path = %entry.path, error = %e, "Failed to remove file during recursive delete");
                    return Err(e);
                }
            }
        }

        self.remove_dir(path).await?;
        tracing::info!(path = %path, "Recursively removed SFTP directory");
        Ok(())
    }

    async fn rename(&self, from: &str, to: &str) -> Result<(), DomainError> {
        tracing::debug!(from = %from, to = %to, "Renaming SFTP entry");
        self.session
            .rename(from, to)
            .await
            .map_err(|e| DomainError::Sftp(format!("rename failed: {}", e)))
    }

    async fn canonicalize(&self, path: &str) -> Result<String, DomainError> {
        tracing::debug!(path = %path, "Canonicalizing SFTP path");
        self.session
            .canonicalize(path)
            .await
            .map_err(|e| DomainError::Sftp(format!("canonicalize failed: {}", e)))
    }

    async fn upload(
        &self,
        local_path: &str,
        remote_path: &str,
        progress: Box<dyn Fn(u64, u64) + Send + 'static>,
    ) -> Result<(), DomainError> {
        tracing::info!(local = %local_path, remote = %remote_path, "Uploading file");

        let metadata = tokio::fs::metadata(local_path)
            .await
            .map_err(|e| DomainError::FileNotFound(format!("{}: {}", local_path, e)))?;

        let total = metadata.len();
        progress(0, total);

        let mut local_file = tokio::fs::File::open(local_path)
            .await
            .map_err(|e| DomainError::Sftp(format!("failed to open local file: {}", e)))?;

        let mut remote_file = self
            .session
            .create(remote_path)
            .await
            .map_err(|e| DomainError::Sftp(format!("failed to open remote file: {}", e)))?;

        let mut buf = vec![0u8; 256 * 1024];
        let mut transferred: u64 = 0;

        loop {
            let n = local_file
                .read(&mut buf)
                .await
                .map_err(|e| DomainError::Sftp(format!("failed to read local file: {}", e)))?;
            if n == 0 {
                break;
            }

            remote_file
                .write_all(&buf[..n])
                .await
                .map_err(|e| DomainError::Sftp(format!("upload failed: {}", e)))?;

            transferred += n as u64;
            progress(transferred, total);
        }

        remote_file
            .flush()
            .await
            .map_err(|e| DomainError::Sftp(format!("upload flush failed: {}", e)))?;
        remote_file
            .shutdown()
            .await
            .map_err(|e| DomainError::Sftp(format!("upload close failed: {}", e)))?;

        progress(total, total);
        tracing::info!(local = %local_path, remote = %remote_path, "Upload complete");
        Ok(())
    }

    async fn download(
        &self,
        remote_path: &str,
        local_path: &str,
        progress: Box<dyn Fn(u64, u64) + Send + 'static>,
    ) -> Result<(), DomainError> {
        tracing::info!(remote = %remote_path, local = %local_path, "Downloading file");

        let mut remote_file = self
            .session
            .open(remote_path)
            .await
            .map_err(|e| DomainError::Sftp(format!("failed to open remote file: {}", e)))?;

        let meta = remote_file
            .metadata()
            .await
            .map_err(|e| DomainError::Sftp(format!("failed to get remote metadata: {}", e)))?;
        let total = meta.size.unwrap_or(0);
        progress(0, total);

        if let Some(parent) = Path::new(local_path).parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|e| DomainError::Sftp(format!("failed to create download dir: {}", e)))?;
        }

        let mut local_file = tokio::fs::File::create(local_path)
            .await
            .map_err(|e| DomainError::Sftp(format!("failed to create local file: {}", e)))?;

        let mut buf = vec![0u8; 256 * 1024];
        let mut transferred: u64 = 0;

        loop {
            let n = remote_file
                .read(&mut buf)
                .await
                .map_err(|e| DomainError::Sftp(format!("download read failed: {}", e)))?;
            if n == 0 {
                break;
            }

            local_file
                .write_all(&buf[..n])
                .await
                .map_err(|e| DomainError::Sftp(format!("failed to write local file: {}", e)))?;

            transferred += n as u64;
            progress(transferred, total);
        }

        local_file
            .flush()
            .await
            .map_err(|e| DomainError::Sftp(format!("failed to flush local file: {}", e)))?;

        progress(total, total);
        tracing::info!(remote = %remote_path, local = %local_path, "Download complete");
        Ok(())
    }
}