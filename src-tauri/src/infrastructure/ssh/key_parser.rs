use std::path::Path;
use russh::keys::{self, Algorithm, HashAlg, PrivateKey};
use crate::domain::credentials::models::{KeyMetadata, KeyType};

pub fn parse_key_file(path: &Path) -> Result<KeyMetadata, String> {
    let content = std::fs::read_to_string(path)
        .map_err(|e| format!("Failed to read key file: {}", e))?;

    let filename = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "unknown".to_string());

    let key = match keys::decode_secret_key(&content, None) {
        Ok(k) => k,
        Err(e) => {
            let msg = format!("{:?}", e).to_lowercase();
            if msg.contains("encrypted") || msg.contains("password") || msg.contains("passphrase") {
                return Err("Key is encrypted (passphrase required)".to_string());
            }
            return Err(format!("Not a valid SSH private key: {}", msg));
        }
    };

    Ok(key_metadata_from_private_key(&key, &filename, path))
}

pub fn parse_key_file_with_passphrase(path: &Path, passphrase: &str) -> Result<KeyMetadata, String> {
    let content = std::fs::read_to_string(path)
        .map_err(|e| format!("Failed to read key file: {}", e))?;

    let filename = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "unknown".to_string());

    let key = keys::decode_secret_key(&content, Some(passphrase))
        .map_err(|e| format!("Failed to decrypt key: {:?}", e))?;

    Ok(key_metadata_from_private_key(&key, &filename, path))
}

pub fn is_encrypted_key(path: &Path) -> Result<bool, String> {
    let content = std::fs::read_to_string(path)
        .map_err(|e| format!("Failed to read key file: {}", e))?;

    match keys::decode_secret_key(&content, None) {
        Ok(_) => Ok(false),
        Err(e) => {
            let msg = format!("{:?}", e).to_lowercase();
            if msg.contains("encrypted") || msg.contains("password") || msg.contains("passphrase") {
                Ok(true)
            } else {
                Err(format!("Not a valid SSH private key: {}", msg))
            }
        }
    }
}

pub fn parse_key_file_safe(path: &Path) -> KeyMetadata {
    let filename = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "unknown".to_string());

    match parse_key_file(path) {
        Ok(mut metadata) => {
            metadata.managed_path = path.to_string_lossy().to_string();
            metadata
        }
        Err(err) => {
            tracing::warn!("Failed to parse key file {}: {}", filename, err);
            let lower_err = err.to_lowercase();
            let has_passphrase = lower_err.contains("encrypted") || lower_err.contains("passphrase");
            let key_type = infer_key_type_from_file(path);
            KeyMetadata {
                filename,
                managed_path: path.to_string_lossy().to_string(),
                original_path: None,
                key_type,
                bit_size: None,
                fingerprint: String::new(),
                has_passphrase,
                public_key_comment: None,
                imported_at: None,
            }
        }
    }
}

fn infer_key_type_from_file(path: &Path) -> KeyType {
    let content = match std::fs::read_to_string(path) {
        Ok(c) => c,
        Err(_) => return KeyType::Unknown,
    };

    if content.contains("-----BEGIN RSA PRIVATE KEY-----") {
        KeyType::Rsa
    } else if content.contains("-----BEGIN EC PRIVATE KEY-----") {
        KeyType::Ecdsa
    } else if content.contains("-----BEGIN DSA PRIVATE KEY-----") {
        KeyType::Dsa
    } else if content.contains("-----BEGIN OPENSSH PRIVATE KEY-----") {
        infer_openssh_key_type(&content)
    } else {
        KeyType::Unknown
    }
}

fn infer_openssh_key_type(content: &str) -> KeyType {
    use base64::Engine;

    let b64: String = content
        .lines()
        .filter(|l| !l.starts_with('-') && !l.is_empty())
        .collect();

    match base64::engine::general_purpose::STANDARD.decode(&b64) {
        Ok(decoded) => {
            if let Some(pos) = find_substring(&decoded, b"ssh-rsa") {
                let _ = pos;
                return KeyType::Rsa;
            }
            if find_substring(&decoded, b"ssh-ed25519").is_some() {
                return KeyType::Ed25519;
            }
            if find_substring(&decoded, b"ecdsa-sha2-").is_some() {
                return KeyType::Ecdsa;
            }
            if find_substring(&decoded, b"ssh-dss").is_some() {
                return KeyType::Dsa;
            }
            KeyType::Unknown
        }
        Err(_) => KeyType::Unknown,
    }
}

fn find_substring(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    haystack
        .windows(needle.len())
        .position(|w| w == needle)
}

fn key_metadata_from_private_key(key: &PrivateKey, filename: &str, path: &Path) -> KeyMetadata {
    let algorithm = key.algorithm();
    let key_type = map_algorithm_to_key_type(&algorithm);
    let bit_size = extract_bit_size(key);
    let fingerprint = key.fingerprint(HashAlg::Sha256).to_string();
    let has_passphrase = key.is_encrypted();
    let public_key_comment = {
        let comment = key.comment();
        if comment.is_empty() { None } else { Some(comment.to_string()) }
    };

    KeyMetadata {
        filename: filename.to_string(),
        managed_path: path.to_string_lossy().to_string(),
        original_path: None,
        key_type,
        bit_size,
        fingerprint,
        has_passphrase,
        public_key_comment,
        imported_at: Some(chrono::Utc::now()),
    }
}

fn map_algorithm_to_key_type(algorithm: &Algorithm) -> KeyType {
    match algorithm {
        Algorithm::Ed25519 | Algorithm::SkEd25519 => KeyType::Ed25519,
        Algorithm::Rsa { .. } => KeyType::Rsa,
        Algorithm::Ecdsa { .. } | Algorithm::SkEcdsaSha2NistP256 => KeyType::Ecdsa,
        Algorithm::Dsa => KeyType::Dsa,
        _ => KeyType::Unknown,
    }
}

fn extract_bit_size(key: &PrivateKey) -> Option<u32> {
    let public = key.public_key();
    match &public.key_data() {
        russh::keys::ssh_key::public::KeyData::Rsa(rsa_key) => {
            let n_bytes = rsa_key.n().as_bytes();
            let bits = (n_bytes.len() * 8) as u32;
            let leading_zeros = n_bytes.first().map(|b| b.leading_zeros()).unwrap_or(0);
            Some(bits - leading_zeros)
        }
        russh::keys::ssh_key::public::KeyData::Ecdsa(ecdsa_key) => {
            Some(match ecdsa_key.curve() {
                russh::keys::EcdsaCurve::NistP256 => 256,
                russh::keys::EcdsaCurve::NistP384 => 384,
                russh::keys::EcdsaCurve::NistP521 => 521,
            })
        }
        russh::keys::ssh_key::public::KeyData::Ed25519(_) => Some(256),
        russh::keys::ssh_key::public::KeyData::Dsa(_) => Some(1024),
        _ => None,
    }
}
