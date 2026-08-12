use sqlx::SqlitePool;
use chrono::Utc;

#[derive(Debug, Clone)]
pub struct KnownHost {
    pub fingerprint: String,
}

pub async fn get_known_host(
    pool: &SqlitePool,
    hostname: &str,
    port: u16,
) -> Result<Option<KnownHost>, sqlx::Error> {
    let row: Option<(String,)> = sqlx::query_as(
        "SELECT fingerprint FROM known_hosts WHERE hostname = ? AND port = ?",
    )
    .bind(hostname)
    .bind(port)
    .fetch_optional(pool)
    .await?;

    Ok(row.map(|(fingerprint,)| KnownHost {
        fingerprint,
    }))
}

pub async fn upsert_known_host(
    pool: &SqlitePool,
    hostname: &str,
    port: u16,
    key_type: &str,
    fingerprint: &str,
    algorithm: &str,
) -> Result<(), sqlx::Error> {
    let now = Utc::now().to_rfc3339();
    sqlx::query(
        "INSERT INTO known_hosts (id, hostname, port, key_type, fingerprint, algorithm, first_seen, last_seen)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(hostname, port) DO UPDATE SET
            key_type = excluded.key_type,
            fingerprint = excluded.fingerprint,
            algorithm = excluded.algorithm,
            last_seen = excluded.last_seen",
    )
    .bind(uuid::Uuid::new_v4().to_string())
    .bind(hostname)
    .bind(port)
    .bind(key_type)
    .bind(fingerprint)
    .bind(algorithm)
    .bind(&now)
    .bind(&now)
    .execute(pool)
    .await?;
    Ok(())
}
