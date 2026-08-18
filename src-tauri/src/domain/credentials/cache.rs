use std::collections::HashMap;
use std::sync::RwLock;
use crate::domain::credentials::models::{KeyIdentity, Secret};

pub struct SessionCredentialCache {
    entries: RwLock<HashMap<String, Secret<String>>>,
}

impl SessionCredentialCache {
    pub fn new() -> Self {
        Self { entries: RwLock::new(HashMap::new()) }
    }

    fn cache_key(identity: &KeyIdentity) -> String {
        match &identity.fingerprint {
            Some(fp) => format!("fp:{}", fp),
            None => format!("path:{}", identity.key_path),
        }
    }

    pub fn get(&self, identity: &KeyIdentity) -> Option<String> {
        let key = Self::cache_key(identity);
        self.entries.read().unwrap().get(&key).map(|s| s.0.clone())
    }

    pub fn set(&self, identity: &KeyIdentity, passphrase: String) {
        let key = Self::cache_key(identity);
        self.entries.write().unwrap().insert(key, Secret(passphrase));
    }

    pub fn remove(&self, identity: &KeyIdentity) {
        let key = Self::cache_key(identity);
        self.entries.write().unwrap().remove(&key);
    }

    pub fn clear(&self) {
        self.entries.write().unwrap().clear();
    }
}

impl Default for SessionCredentialCache {
    fn default() -> Self {
        Self::new()
    }
}

pub struct SyncCredentialCache {
    entries: RwLock<HashMap<String, Secret<String>>>,
}

impl SyncCredentialCache {
    pub fn new() -> Self {
        Self { entries: RwLock::new(HashMap::new()) }
    }

    pub fn get(&self, id: &str) -> Option<String> {
        self.entries.read().unwrap().get(id).map(|s| s.0.clone())
    }

    pub fn has(&self, id: &str) -> bool {
        self.entries.read().unwrap().contains_key(id)
    }

    pub fn set(&self, id: &str, value: String) {
        self.entries.write().unwrap().insert(id.to_string(), Secret(value));
    }

    pub fn remove(&self, id: &str) {
        self.entries.write().unwrap().remove(id);
    }

    pub fn snapshot(&self) -> HashMap<String, String> {
        self.entries
            .read()
            .unwrap()
            .iter()
            .map(|(k, v)| (k.clone(), v.0.clone()))
            .collect()
    }
}

impl Default for SyncCredentialCache {
    fn default() -> Self {
        Self::new()
    }
}
