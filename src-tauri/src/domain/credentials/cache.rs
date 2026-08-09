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

    pub fn contains(&self, identity: &KeyIdentity) -> bool {
        let key = Self::cache_key(identity);
        self.entries.read().unwrap().contains_key(&key)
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
