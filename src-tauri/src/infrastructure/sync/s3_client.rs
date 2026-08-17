use s3::{Auth, Client, Credentials};
use crate::error::sync::SyncError;

pub struct S3Client {
    client: Client,
    bucket: String,
    object_key: String,
}

impl S3Client {
    pub fn new(
        endpoint: &str,
        region: &str,
        bucket: &str,
        object_key: &str,
        access_key: &str,
        secret_key: &str,
    ) -> Result<Self, SyncError> {
        let credentials = Credentials::new(access_key, secret_key)
            .map_err(|e| SyncError::S3(e.to_string()))?;

        let endpoint_url = if endpoint.is_empty() {
            format!("https://s3.{}.amazonaws.com", region)
        } else {
            endpoint.to_string()
        };

        let client = Client::builder(&endpoint_url)
            .map_err(|e| SyncError::S3(e.to_string()))?
            .region(region)
            .auth(Auth::Static(credentials))
            .build()
            .map_err(|e| SyncError::S3(e.to_string()))?;

        Ok(Self {
            client,
            bucket: bucket.to_string(),
            object_key: object_key.to_string(),
        })
    }

    pub async fn put_object(&self, data: &[u8]) -> Result<(), SyncError> {
        let data = bytes::Bytes::copy_from_slice(data);
        self.client
            .objects()
            .put(&self.bucket, &self.object_key)
            .body_bytes(data)
            .send()
            .await
            .map_err(|e| SyncError::S3(e.to_string()))?;

        Ok(())
    }

    pub async fn get_object(&self) -> Result<Vec<u8>, SyncError> {
        let result = self
            .client
            .objects()
            .get(&self.bucket, &self.object_key)
            .send()
            .await;

        match result {
            Ok(output) => {
                let bytes = output
                    .bytes()
                    .await
                    .map_err(|e| SyncError::S3(e.to_string()))?;
                Ok(bytes.to_vec())
            }
            Err(e) => {
                if e.status().map(|s| s.as_u16()) == Some(404) {
                    Err(SyncError::RemoteNotFound)
                } else {
                    Err(SyncError::S3(e.to_string()))
                }
            }
        }
    }

    pub async fn test_connection(&self) -> Result<(), SyncError> {
        let result = self
            .client
            .objects()
            .head(&self.bucket, &self.object_key)
            .send()
            .await;

        match result {
            Ok(_) => Ok(()),
            Err(e) => {
                if e.status().map(|s| s.as_u16()) == Some(404) {
                    Ok(())
                } else {
                    Err(SyncError::S3(e.to_string()))
                }
            }
        }
    }

    pub async fn delete_object(&self) -> Result<(), SyncError> {
        self.client
            .objects()
            .delete(&self.bucket, &self.object_key)
            .send()
            .await
            .map_err(|e| SyncError::S3(e.to_string()))?;

        Ok(())
    }
}
