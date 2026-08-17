use aes_gcm::{
    aead::{Aead, KeyInit, Payload},
    Aes256Gcm, Nonce,
};
use argon2::{Algorithm, Argon2, Params, Version};
use crate::error::sync::SyncError;

const SALT_SIZE: usize = 32;
const NONCE_SIZE: usize = 12;
const KEY_SIZE: usize = 32;
const ARGON2_MEMORY: u32 = 64 * 1024;
const ARGON2_ITERATIONS: u32 = 3;
const ARGON2_PARALLELISM: u32 = 1;

pub struct EncryptedData {
    pub salt: Vec<u8>,
    pub nonce: Vec<u8>,
    pub ciphertext: Vec<u8>,
}

pub fn encrypt(plaintext: &[u8], passphrase: &str) -> Result<EncryptedData, SyncError> {
    let salt = generate_random_bytes(SALT_SIZE);
    let key = derive_key(passphrase, &salt)?;
    let nonce_bytes = generate_random_bytes(NONCE_SIZE);
    let nonce = Nonce::try_from(nonce_bytes.as_slice())
        .map_err(|e| SyncError::Encryption(e.to_string()))?;
    let cipher = Aes256Gcm::new_from_slice(&key)
        .map_err(|e| SyncError::Encryption(e.to_string()))?;

    let ciphertext = cipher
        .encrypt(&nonce, Payload { msg: plaintext, aad: &[] })
        .map_err(|e| SyncError::Encryption(e.to_string()))?;

    Ok(EncryptedData {
        salt,
        nonce: nonce_bytes,
        ciphertext,
    })
}

pub fn decrypt(data: &EncryptedData, passphrase: &str) -> Result<Vec<u8>, SyncError> {
    let key = derive_key(passphrase, &data.salt)?;
    let nonce = Nonce::try_from(data.nonce.as_slice())
        .map_err(|e| SyncError::Decryption(e.to_string()))?;
    let cipher = Aes256Gcm::new_from_slice(&key)
        .map_err(|e| SyncError::Decryption(e.to_string()))?;

    cipher
        .decrypt(&nonce, Payload { msg: &data.ciphertext, aad: &[] })
        .map_err(|e| SyncError::Decryption(e.to_string()))
}

fn derive_key(passphrase: &str, salt: &[u8]) -> Result<[u8; KEY_SIZE], SyncError> {
    let params = Params::new(ARGON2_MEMORY, ARGON2_ITERATIONS, ARGON2_PARALLELISM, Some(KEY_SIZE))
        .map_err(|e| SyncError::Encryption(e.to_string()))?;
    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);

    let mut key = [0u8; KEY_SIZE];
    argon2
        .hash_password_into(passphrase.as_bytes(), salt, &mut key)
        .map_err(|e| SyncError::Encryption(e.to_string()))?;

    Ok(key)
}

fn generate_random_bytes(size: usize) -> Vec<u8> {
    use rand::TryRng;
    let mut buf = vec![0u8; size];
    rand::rngs::SysRng
        .try_fill_bytes(&mut buf)
        .expect("failed to generate random bytes");
    buf
}

pub fn serialize_encrypted(data: &EncryptedData) -> Vec<u8> {
    let mut result = Vec::with_capacity(data.salt.len() + data.nonce.len() + data.ciphertext.len() + 24);
    result.extend_from_slice(&(data.salt.len() as u64).to_le_bytes());
    result.extend_from_slice(&data.salt);
    result.extend_from_slice(&(data.nonce.len() as u64).to_le_bytes());
    result.extend_from_slice(&data.nonce);
    result.extend_from_slice(&(data.ciphertext.len() as u64).to_le_bytes());
    result.extend_from_slice(&data.ciphertext);
    result
}

pub fn deserialize_encrypted(data: &[u8]) -> Result<EncryptedData, SyncError> {
    if data.len() < 24 {
        return Err(SyncError::Decryption("Data too short".to_string()));
    }

    let mut offset = 0;
    let salt_len = u64::from_le_bytes(data[offset..offset + 8].try_into().unwrap()) as usize;
    offset += 8;
    if offset + salt_len > data.len() {
        return Err(SyncError::Decryption("Invalid salt length".to_string()));
    }
    let salt = data[offset..offset + salt_len].to_vec();
    offset += salt_len;

    let nonce_len = u64::from_le_bytes(data[offset..offset + 8].try_into().unwrap()) as usize;
    offset += 8;
    if offset + nonce_len > data.len() {
        return Err(SyncError::Decryption("Invalid nonce length".to_string()));
    }
    let nonce = data[offset..offset + nonce_len].to_vec();
    offset += nonce_len;

    let ciphertext_len = u64::from_le_bytes(data[offset..offset + 8].try_into().unwrap()) as usize;
    offset += 8;
    if offset + ciphertext_len > data.len() {
        return Err(SyncError::Decryption("Invalid ciphertext length".to_string()));
    }
    let ciphertext = data[offset..offset + ciphertext_len].to_vec();

    Ok(EncryptedData { salt, nonce, ciphertext })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_encrypt_decrypt_roundtrip() {
        let plaintext = b"hello, sync world!";
        let passphrase = "test-passphrase-123";
        let encrypted = encrypt(plaintext, passphrase).unwrap();
        let decrypted = decrypt(&encrypted, passphrase).unwrap();
        assert_eq!(decrypted, plaintext);
    }

    #[test]
    fn test_encrypt_decrypt_wrong_passphrase() {
        let plaintext = b"hello, sync world!";
        let encrypted = encrypt(plaintext, "correct-passphrase").unwrap();
        let result = decrypt(&encrypted, "wrong-passphrase");
        assert!(result.is_err());
    }

    #[test]
    fn test_serialize_deserialize_encrypted() {
        let plaintext = b"test data for serialization";
        let encrypted = encrypt(plaintext, "pass").unwrap();
        let serialized = serialize_encrypted(&encrypted);
        let deserialized = deserialize_encrypted(&serialized).unwrap();
        let decrypted = decrypt(&deserialized, "pass").unwrap();
        assert_eq!(decrypted, plaintext);
    }
}
