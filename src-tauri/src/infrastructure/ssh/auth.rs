use std::collections::HashMap;
use std::sync::{Arc, RwLock};
use tauri::AppHandle;
use tokio::sync::oneshot;
use uuid::Uuid;

use crate::domain::credentials::cache::SessionCredentialCache;
use crate::domain::credentials::models::KeyIdentity;
use crate::events;

#[derive(Debug, Clone)]
pub enum PassphraseResponse {
    Passphrase { passphrase: String, remember: bool },
    Cancelled,
}

pub struct PassphraseResolver {
    pending: Arc<RwLock<HashMap<String, oneshot::Sender<PassphraseResponse>>>>,
}

impl PassphraseResolver {
    pub fn new() -> Self {
        Self {
            pending: Arc::new(RwLock::new(HashMap::new())),
        }
    }

    pub fn clone_handle(&self) -> PassphraseResolverHandle {
        PassphraseResolverHandle {
            pending: Arc::clone(&self.pending),
        }
    }

    pub fn resolve(&self, request_id: &str, response: PassphraseResponse) -> bool {
        let mut pending = self.pending.write().unwrap();
        if let Some(sender) = pending.remove(request_id) {
            let _ = sender.send(response);
            true
        } else {
            false
        }
    }
}

pub struct PassphraseResolverHandle {
    pending: Arc<RwLock<HashMap<String, oneshot::Sender<PassphraseResponse>>>>,
}

impl PassphraseResolverHandle {
    pub fn resolve(&self, request_id: &str, response: PassphraseResponse) -> bool {
        let mut pending = self.pending.write().unwrap();
        if let Some(sender) = pending.remove(request_id) {
            let _ = sender.send(response);
            true
        } else {
            false
        }
    }

    pub async fn request_passphrase(
        &self,
        app: &AppHandle,
        key_path: &str,
        fingerprint: Option<String>,
        cache: &SessionCredentialCache,
    ) -> Result<String, String> {
        let identity = KeyIdentity {
            key_path: key_path.to_string(),
            fingerprint: fingerprint.clone(),
        };

        if let Some(cached) = cache.get(&identity) {
            return Ok(cached);
        }

        let request_id = Uuid::new_v4().to_string();
        let (tx, rx) = oneshot::channel();

        self.pending
            .write()
            .unwrap()
            .insert(request_id.clone(), tx);

        events::emit_passphrase_required(app, &request_id, key_path, fingerprint);

        match rx.await {
            Ok(PassphraseResponse::Passphrase { passphrase, remember }) => {
                if remember {
                    cache.set(&identity, passphrase.clone());
                }
                Ok(passphrase)
            }
            Ok(PassphraseResponse::Cancelled) => {
                Err("Passphrase entry cancelled".to_string())
            }
            Err(_) => Err("Passphrase request timed out".to_string()),
        }
    }
}

pub enum AuthConfig {
    Password(String),
    PrivateKey {
        key_path: String,
        passphrase: Option<String>,
    },
    SshAgent,
}
