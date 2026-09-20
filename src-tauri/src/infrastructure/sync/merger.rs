use sqlx::SqlitePool;
use crate::domain::connection::models::{ServerProfile, Folder};
use crate::error::sync::SyncError;
use crate::infrastructure::sync::serializer::{SyncPayload, set_sync_metadata};
use crate::infrastructure::database::settings_repo;
use crate::application::credential_service::CredentialService;
use crate::application::pinned_tab_service::PinnedTabService;
use crate::application::environment_service::{Environment, EnvironmentService};

#[derive(Debug)]
pub struct MergeResult {
    pub profiles_upserted: usize,
    pub folders_upserted: usize,
    pub settings_upserted: usize,
    pub pinned_tabs_upserted: usize,
    pub environments_upserted: usize,
}

pub async fn merge(pool: &SqlitePool, remote: &SyncPayload) -> Result<MergeResult, SyncError> {
    let local_profiles = crate::application::profile_service::ProfileService::get_all_profiles(pool).await?;
    let local_folders = crate::application::folder_service::FolderService::get_all_folders(pool).await?;

    let mut profiles_upserted = 0;
    let mut folders_upserted = 0;

    // Upsert folders before profiles so server_profiles.folder_id FK is satisfied.
    // Within folders, upsert root folders (parent_id = NULL) first, then children,
    // to satisfy the folders.parent_id self-referencing FK.
    let (root_folders, child_folders): (Vec<_>, Vec<_>) =
        remote.folders.iter().partition(|f| f.parent_id.is_none());

    for remote_folder in &root_folders {
        let local_folder = local_folders.iter().find(|f| f.id == remote_folder.id);

        let should_upsert = match local_folder {
            None => true,
            Some(local) => remote_folder.updated_at > local.updated_at,
        };

        if should_upsert {
            upsert_folder(pool, remote_folder).await?;
            folders_upserted += 1;
        }
    }

    for remote_folder in &child_folders {
        let local_folder = local_folders.iter().find(|f| f.id == remote_folder.id);

        let should_upsert = match local_folder {
            None => true,
            Some(local) => remote_folder.updated_at > local.updated_at,
        };

        if should_upsert {
            upsert_folder(pool, remote_folder).await?;
            folders_upserted += 1;
        }
    }

    let cred_svc = CredentialService::new();
    let keys_dir = cred_svc.get_keys_dir(Some(pool)).await;

    for remote_profile in &remote.profiles {
        let local_profile = local_profiles.iter().find(|p| p.id == remote_profile.id);

        let should_upsert = match local_profile {
            None => true,
            Some(local) => remote_profile.updated_at > local.updated_at,
        };

        if should_upsert {
            let mut profile = remote_profile.clone();
            if let Some(path) = &profile.private_key_path {
                let p = std::path::Path::new(path);
                if !p.is_absolute() {
                    profile.private_key_path = Some(
                        keys_dir.join(p).to_string_lossy().to_string(),
                    );
                }
            }
            upsert_profile(pool, &profile).await?;
            profiles_upserted += 1;
        }
    }

    let mut settings_upserted = 0;
    for setting in &remote.settings {
        let local_value = settings_repo::get_setting(pool, &setting.key).await?;

        let should_upsert = match local_value {
            None => true,
            Some(_local_val) => {
                if setting.key == "settings_updated_at" {
                    false
                } else {
                    let remote_updated = remote.settings_updated_at.as_deref().unwrap_or("");
                    let local_updated = crate::infrastructure::sync::serializer::get_sync_metadata(pool, "settings_updated_at").await?.unwrap_or_default();
                    remote_updated > local_updated.as_str()
                }
            }
        };

        if should_upsert {
            settings_repo::set_setting(pool, &setting.key, &setting.value).await?;
            settings_upserted += 1;
        }
    }

    if let Some(updated_at) = &remote.settings_updated_at {
        set_sync_metadata(pool, "settings_updated_at", updated_at).await?;
    }

    let mut environments_upserted = 0;
    let local_environments = EnvironmentService::get_all(pool).await?;
    for remote_env in &remote.environments {
        let local_env = local_environments.iter().find(|e| e.id == remote_env.id);
        let should_upsert = match local_env {
            None => true,
            Some(local) => remote_env.updated_at > local.updated_at,
        };
        if should_upsert {
            upsert_environment(pool, remote_env).await?;
            environments_upserted += 1;
        }
    }

    let mut pinned_tabs_upserted = 0;
    let local_pinned_tabs = PinnedTabService::get_all(pool).await?;
    for remote_tab in &remote.pinned_tabs {
        let local_tab = local_pinned_tabs.iter().find(|t| t.id == remote_tab.id);
        let should_upsert = match local_tab {
            None => true,
            Some(local) => remote_tab.updated_at > local.updated_at,
        };
        if should_upsert {
            PinnedTabService::upsert(pool, remote_tab).await?;
            pinned_tabs_upserted += 1;
        }
    }

    Ok(MergeResult {
        profiles_upserted,
        folders_upserted,
        settings_upserted,
        pinned_tabs_upserted,
        environments_upserted,
    })
}

async fn upsert_environment(pool: &SqlitePool, env: &Environment) -> Result<(), SyncError> {
    sqlx::query(
        "INSERT INTO environments (id, name, created_at, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, updated_at = excluded.updated_at"
    )
    .bind(&env.id)
    .bind(&env.name)
    .bind(&env.created_at)
    .bind(&env.updated_at)
    .execute(pool)
    .await?;

    Ok(())
}

async fn upsert_profile(pool: &SqlitePool, profile: &ServerProfile) -> Result<(), SyncError> {
    let auth_type_str = match profile.auth_type {
        crate::domain::connection::models::AuthType::Password => "password",
        crate::domain::connection::models::AuthType::PrivateKey => "private_key",
        crate::domain::connection::models::AuthType::SshAgent => "ssh_agent",
    };

    sqlx::query(
        "INSERT INTO server_profiles (id, name, hostname, port, username, auth_type, credential_id, private_key_path, folder_id, sort_order, startup_command, icon_color, terminal_prefs, sftp_prefs, connection_prefs, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, hostname = excluded.hostname, port = excluded.port, username = excluded.username, auth_type = excluded.auth_type, credential_id = excluded.credential_id, private_key_path = excluded.private_key_path, folder_id = excluded.folder_id, sort_order = excluded.sort_order, startup_command = excluded.startup_command, icon_color = excluded.icon_color, terminal_prefs = excluded.terminal_prefs, sftp_prefs = excluded.sftp_prefs, connection_prefs = excluded.connection_prefs, updated_at = excluded.updated_at"
    )
    .bind(profile.id)
    .bind(&profile.name)
    .bind(&profile.hostname)
    .bind(profile.port)
    .bind(&profile.username)
    .bind(auth_type_str)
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

    Ok(())
}

async fn upsert_folder(pool: &SqlitePool, folder: &Folder) -> Result<(), SyncError> {
    sqlx::query(
        "INSERT INTO folders (id, name, parent_id, sort_order, icon_color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, parent_id = excluded.parent_id, sort_order = excluded.sort_order, icon_color = excluded.icon_color, updated_at = excluded.updated_at"
    )
    .bind(folder.id)
    .bind(&folder.name)
    .bind(folder.parent_id)
    .bind(folder.sort_order)
    .bind(&folder.icon_color)
    .bind(folder.created_at)
    .bind(folder.updated_at)
    .execute(pool)
    .await?;

    Ok(())
}
