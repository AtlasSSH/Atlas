use sqlx::SqlitePool;
use uuid::Uuid;
use chrono::Utc;
use crate::domain::connection::models::*;
use crate::infrastructure::database::settings_repo;

pub struct ProfileService;

impl ProfileService {
    pub async fn get_all_profiles(pool: &SqlitePool) -> Result<Vec<ServerProfile>, sqlx::Error> {
        let rows = sqlx::query_as::<_, ProfileRow>(
            "SELECT id, name, hostname, port, username, auth_type, credential_id, private_key_path, folder_id, sort_order, startup_command, icon_color, terminal_prefs, sftp_prefs, connection_prefs, created_at, updated_at FROM server_profiles ORDER BY sort_order, name"
        )
        .fetch_all(pool)
        .await?;
        Ok(rows.into_iter().map(|r| r.into_profile()).collect())
    }

    pub async fn get_profile(pool: &SqlitePool, id: &str) -> Result<ServerProfile, sqlx::Error> {
        let uuid = Uuid::parse_str(id).map_err(|_| sqlx::Error::RowNotFound)?;
        let row = sqlx::query_as::<_, ProfileRow>(
            "SELECT id, name, hostname, port, username, auth_type, credential_id, private_key_path, folder_id, sort_order, startup_command, icon_color, terminal_prefs, sftp_prefs, connection_prefs, created_at, updated_at FROM server_profiles WHERE id = ?"
        )
        .bind(uuid)
        .fetch_one(pool)
        .await?;
        Ok(row.into_profile())
    }

    pub async fn create_profile(pool: &SqlitePool, profile: &ServerProfile) -> Result<ServerProfile, sqlx::Error> {
        let now = Utc::now();
        let mut profile = profile.clone();
        profile.id = Uuid::new_v4();
        profile.created_at = now;
        profile.updated_at = now;

        sqlx::query(
            "INSERT INTO server_profiles (id, name, hostname, port, username, auth_type, credential_id, private_key_path, folder_id, sort_order, startup_command, icon_color, terminal_prefs, sftp_prefs, connection_prefs, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .bind(profile.id)
        .bind(&profile.name)
        .bind(&profile.hostname)
        .bind(profile.port)
        .bind(&profile.username)
        .bind(auth_type_to_string(&profile.auth_type))
        .bind(&profile.credential_id)
        .bind(&profile.private_key_path)
        .bind(profile.folder_id)
        .bind(profile.sort_order)
        .bind(&profile.startup_command)
        .bind(&profile.icon_color)
        .bind(serde_json::to_string(&profile.terminal_prefs).unwrap_or_default())
        .bind(serde_json::to_string(&profile.sftp_prefs).unwrap_or_default())
        .bind(serde_json::to_string(&profile.connection_prefs).unwrap_or_default())
        .bind(profile.created_at)
        .bind(profile.updated_at)
        .execute(pool)
        .await?;

        Ok(profile)
    }

    pub async fn update_profile(pool: &SqlitePool, id: &str, profile: &ServerProfile) -> Result<ServerProfile, sqlx::Error> {
        let uuid = Uuid::parse_str(id).map_err(|_| sqlx::Error::RowNotFound)?;
        let now = Utc::now();
        let mut profile = profile.clone();
        profile.id = uuid;
        profile.updated_at = now;

        sqlx::query(
            "UPDATE server_profiles SET name = ?, hostname = ?, port = ?, username = ?, auth_type = ?, credential_id = ?, private_key_path = ?, folder_id = ?, sort_order = ?, startup_command = ?, icon_color = ?, terminal_prefs = ?, sftp_prefs = ?, connection_prefs = ?, updated_at = ? WHERE id = ?"
        )
        .bind(&profile.name)
        .bind(&profile.hostname)
        .bind(profile.port)
        .bind(&profile.username)
        .bind(auth_type_to_string(&profile.auth_type))
        .bind(&profile.credential_id)
        .bind(&profile.private_key_path)
        .bind(profile.folder_id)
        .bind(profile.sort_order)
        .bind(&profile.startup_command)
        .bind(&profile.icon_color)
        .bind(serde_json::to_string(&profile.terminal_prefs).unwrap_or_default())
        .bind(serde_json::to_string(&profile.sftp_prefs).unwrap_or_default())
        .bind(serde_json::to_string(&profile.connection_prefs).unwrap_or_default())
        .bind(profile.updated_at)
        .bind(uuid)
        .execute(pool)
        .await?;

        Ok(profile)
    }

    pub async fn delete_profile(pool: &SqlitePool, id: &str) -> Result<(), sqlx::Error> {
        let uuid = Uuid::parse_str(id).map_err(|_| sqlx::Error::RowNotFound)?;
        sqlx::query("DELETE FROM server_profiles WHERE id = ?")
            .bind(uuid)
            .execute(pool)
            .await?;
        Ok(())
    }

    pub async fn duplicate_profile(pool: &SqlitePool, id: &str) -> Result<ServerProfile, sqlx::Error> {
        let mut original = Self::get_profile(pool, id).await?;
        original.name = format!("{} (copy)", original.name);
        let new_profile = ServerProfile {
            id: Uuid::new_v4(),
            name: original.name.clone(),
            hostname: original.hostname.clone(),
            port: original.port,
            username: original.username.clone(),
            auth_type: original.auth_type.clone(),
            credential_id: None,
            private_key_path: original.private_key_path.clone(),
            folder_id: original.folder_id,
            sort_order: original.sort_order,
            startup_command: original.startup_command.clone(),
            icon_color: original.icon_color.clone(),
            terminal_prefs: original.terminal_prefs.clone(),
            sftp_prefs: original.sftp_prefs.clone(),
            connection_prefs: original.connection_prefs.clone(),
            created_at: Utc::now(),
            updated_at: Utc::now(),
        };
        Self::create_profile(pool, &new_profile).await
    }

    pub async fn get_last_export_folder(pool: &SqlitePool) -> Option<String> {
        settings_repo::get_setting(pool, "last_export_folder").await.ok().flatten()
    }

    pub async fn set_last_export_folder(pool: &SqlitePool, path: &str) -> Result<(), sqlx::Error> {
        settings_repo::set_setting(pool, "last_export_folder", path).await
    }

    pub async fn get_last_import_folder(pool: &SqlitePool) -> Option<String> {
        settings_repo::get_setting(pool, "last_import_folder").await.ok().flatten()
    }

    pub async fn set_last_import_folder(pool: &SqlitePool, path: &str) -> Result<(), sqlx::Error> {
        settings_repo::set_setting(pool, "last_import_folder", path).await
    }
}

#[derive(sqlx::FromRow)]
struct ProfileRow {
    id: Uuid,
    name: String,
    hostname: String,
    port: u16,
    username: String,
    auth_type: String,
    credential_id: Option<String>,
    private_key_path: Option<String>,
    folder_id: Option<Uuid>,
    sort_order: i32,
    startup_command: Option<String>,
    icon_color: Option<String>,
    terminal_prefs: String,
    sftp_prefs: String,
    connection_prefs: String,
    created_at: chrono::DateTime<Utc>,
    updated_at: chrono::DateTime<Utc>,
}

impl ProfileRow {
    fn into_profile(self) -> ServerProfile {
        let auth_type = match self.auth_type.as_str() {
            "password" => AuthType::Password,
            "private_key" => AuthType::PrivateKey,
            "ssh_agent" => AuthType::SshAgent,
            _ => AuthType::Password,
        };
        ServerProfile {
            id: self.id,
            name: self.name,
            hostname: self.hostname,
            port: self.port,
            username: self.username,
            auth_type,
            credential_id: self.credential_id,
            private_key_path: self.private_key_path,
            folder_id: self.folder_id,
            sort_order: self.sort_order,
            startup_command: self.startup_command,
            icon_color: self.icon_color,
            terminal_prefs: serde_json::from_str(&self.terminal_prefs).unwrap_or_default(),
            sftp_prefs: serde_json::from_str(&self.sftp_prefs).unwrap_or_default(),
            connection_prefs: serde_json::from_str(&self.connection_prefs).unwrap_or_default(),
            created_at: self.created_at,
            updated_at: self.updated_at,
        }
    }
}

fn auth_type_to_string(auth_type: &AuthType) -> &'static str {
    match auth_type {
        AuthType::Password => "password",
        AuthType::PrivateKey => "private_key",
        AuthType::SshAgent => "ssh_agent",
    }
}
