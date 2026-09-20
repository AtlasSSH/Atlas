use std::collections::HashMap;
use std::sync::{Arc, RwLock};
use tauri::AppHandle;
use tokio::sync::oneshot;
use uuid::Uuid;

use crate::events;

#[derive(Debug, Clone)]
pub enum PassphraseResponse {
    Passphrase { passphrase: String, remember: bool },
    Cancelled,
}

struct PendingPassphrase {
    key_path: String,
    senders: Vec<oneshot::Sender<PassphraseResponse>>,
}

pub struct PassphraseResolver {
    pending: Arc<RwLock<HashMap<String, PendingPassphrase>>>,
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

}

pub struct PassphraseResolverHandle {
    pending: Arc<RwLock<HashMap<String, PendingPassphrase>>>,
}

impl PassphraseResolverHandle {
    pub fn resolve(&self, request_id: &str, response: PassphraseResponse) -> bool {
        let mut pending = self.pending.write().unwrap();
        if let Some(entry) = pending.remove(request_id) {
            for sender in entry.senders {
                let _ = sender.send(response.clone());
            }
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
        error: Option<&str>,
    ) -> Result<(String, bool), String> {
        let request_id = Uuid::new_v4().to_string();
        let (tx, rx) = oneshot::channel();

        // Join an in-flight request for the same key instead of prompting
        // again — parallel connects share one dialog and one answer.
        let mut emit_id = None;
        {
            let mut pending = self.pending.write().unwrap();
            if let Some(entry) = pending.values_mut().find(|p| p.key_path == key_path) {
                entry.senders.push(tx);
            } else {
                pending.insert(
                    request_id.clone(),
                    PendingPassphrase {
                        key_path: key_path.to_string(),
                        senders: vec![tx],
                    },
                );
                emit_id = Some(request_id);
            }
        }
        if let Some(id) = emit_id {
            events::emit_passphrase_required(app, &id, key_path, fingerprint, error);
        }

        match rx.await {
            Ok(PassphraseResponse::Passphrase { passphrase, remember }) => {
                Ok((passphrase, remember))
            }
            Ok(PassphraseResponse::Cancelled) => {
                Err("Passphrase entry cancelled".to_string())
            }
            Err(_) => Err("Passphrase request timed out".to_string()),
        }
    }
}
