use sqlx::SqlitePool;
use tauri::AppHandle;
use tokio::sync::oneshot;
use uuid::Uuid;
use std::collections::HashMap;
use std::sync::{Arc, RwLock};

use crate::events;
use crate::infrastructure::database::known_host_repo;

#[derive(Debug, Clone)]
pub enum HostKeyAction {
    Accept,
    AcceptOnce,
    Reject,
}

pub struct HostKeyResolver {
    pending: Arc<RwLock<HashMap<String, oneshot::Sender<HostKeyAction>>>>,
}

impl HostKeyResolver {
    pub fn new() -> Self {
        Self {
            pending: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub fn clone_handle(&self) -> HostKeyResolverHandle {
        HostKeyResolverHandle {
            pending: Arc::clone(&self.pending),
        }
    }

    pub fn resolve(&self, request_id: &str, action: HostKeyAction) -> bool {
        let mut pending = self.pending.write().unwrap();
        if let Some(sender) = pending.remove(request_id) {
            let _ = sender.send(action);
            true
        } else {
            false
        }
    }
}

pub struct HostKeyResolverHandle {
    pending: Arc<RwLock<HashMap<String, oneshot::Sender<HostKeyAction>>>>,
}

impl HostKeyResolverHandle {
    pub fn resolve(&self, request_id: &str, action: HostKeyAction) -> bool {
        let mut pending = self.pending.write().unwrap();
        if let Some(sender) = pending.remove(request_id) {
            let _ = sender.send(action);
            true
        } else {
            false
        }
    }

    pub async fn verify(
        &self,
        app: &AppHandle,
        pool: &SqlitePool,
        hostname: &str,
        port: u16,
        fingerprint: &str,
        algorithm: &str,
    ) -> Result<bool, String> {
        let known = known_host_repo::get_known_host(pool, hostname, port)
            .await
            .map_err(|e| e.to_string())?;

        match known {
            None => {
                let request_id = Uuid::new_v4().to_string();
                let (tx, rx) = oneshot::channel();

                self.pending
                    .write()
                    .unwrap()
                    .insert(request_id.clone(), tx);

                events::emit_host_key_required(
                    app,
                    &request_id,
                    hostname,
                    port,
                    fingerprint,
                    algorithm,
                );

                match rx.await {
                    Ok(HostKeyAction::Accept) => {
                        known_host_repo::upsert_known_host(
                            pool, hostname, port, "ssh", fingerprint, algorithm,
                        )
                        .await
                        .map_err(|e| e.to_string())?;
                        Ok(true)
                    }
                    Ok(HostKeyAction::AcceptOnce) => Ok(true),
                    Ok(HostKeyAction::Reject) => {
                        Err("Host key rejected by user".to_string())
                    }
                    Err(_) => Err("Host key verification timed out".to_string()),
                }
            }
            Some(known) if known.fingerprint == fingerprint => Ok(true),
            Some(known) => {
                let request_id = Uuid::new_v4().to_string();
                let (tx, rx) = oneshot::channel();

                self.pending
                    .write()
                    .unwrap()
                    .insert(request_id.clone(), tx);

                events::emit_host_key_changed(
                    app,
                    &request_id,
                    hostname,
                    port,
                    &known.fingerprint,
                    fingerprint,
                    algorithm,
                );

                match rx.await {
                    Ok(HostKeyAction::Accept) => {
                        known_host_repo::upsert_known_host(
                            pool, hostname, port, "ssh", fingerprint, algorithm,
                        )
                        .await
                        .map_err(|e| e.to_string())?;
                        Ok(true)
                    }
                    Ok(HostKeyAction::AcceptOnce) => Ok(true),
                    Ok(HostKeyAction::Reject) => {
                        Err("Host key change rejected by user".to_string())
                    }
                    Err(_) => Err("Host key verification timed out".to_string()),
                }
            }
        }
    }
}
