use crate::domain::connection::models::{AuthType, ExportedFolder, ExportedProfile, TerminalPrefs, SftpPrefs, ConnectionPrefs};

pub fn parse(content: &str) -> (Vec<ExportedFolder>, Vec<ExportedProfile>, Vec<String>) {
    let mut folders: Vec<ExportedFolder> = Vec::new();
    let mut profiles: Vec<ExportedProfile> = Vec::new();
    let mut errors: Vec<String> = Vec::new();

    let mut current_subrep: String = String::new();
    let mut seen_folder_paths: std::collections::HashSet<String> = std::collections::HashSet::new();

    for line in content.lines() {
        let line = line.trim();

        if line.is_empty() {
            continue;
        }

        if line.starts_with('[') && line.ends_with(']') {
            current_subrep = String::new();
            continue;
        }

        if let Some(rest) = line.strip_prefix("SubRep=") {
            current_subrep = rest.trim().to_string();
            if !current_subrep.is_empty() {
                register_folder_path(&current_subrep, &mut folders, &mut seen_folder_paths);
            }
            continue;
        }

        if line.starts_with("ImgNum=") {
            continue;
        }

        if let Some(eq_pos) = line.find('=') {
            let session_name = &line[..eq_pos];
            let value = &line[eq_pos + 1..];

            if session_name.is_empty() {
                continue;
            }

            match parse_session(session_name, value, &current_subrep) {
                Ok((folder_opt, profile)) => {
                    if let Some(ref folder_path) = folder_opt {
                        register_folder_path(folder_path, &mut folders, &mut seen_folder_paths);
                    }
                    profiles.push(profile);
                }
                Err(e) => {
                    errors.push(format!("Failed to parse session '{}': {}", session_name, e));
                }
            }
        }
    }

    (folders, profiles, errors)
}

fn register_folder_path(
    folder_path: &str,
    folders: &mut Vec<ExportedFolder>,
    seen: &mut std::collections::HashSet<String>,
) {
    let segments: Vec<&str> = folder_path.split('\\').filter(|s| !s.is_empty()).collect();
    if segments.is_empty() {
        return;
    }

    let mut current_path = String::new();
    let mut parent_path: Option<String> = None;

    for segment in &segments {
        let full_path = if current_path.is_empty() {
            segment.to_string()
        } else {
            format!("{}\\{}", current_path, segment)
        };

        if !seen.contains(&full_path) {
            seen.insert(full_path.clone());
            folders.push(ExportedFolder {
                name: segment.to_string(),
                parent_name: parent_path.clone(),
                icon_color: None,
            });
        }

        parent_path = Some(full_path.clone());
        current_path = full_path;
    }
}

fn parse_session(
    name: &str,
    value: &str,
    subrep: &str,
) -> Result<(Option<String>, ExportedProfile), String> {
    let fields: Vec<&str> = value.split('%').collect();

    if fields.len() < 4 {
        return Err(format!("Not enough fields (got {})", fields.len()));
    }

    let hostname = fields.get(1).unwrap_or(&"").to_string();
    if hostname.is_empty() {
        return Err("Missing hostname".to_string());
    }

    let port: u16 = fields
        .get(2)
        .and_then(|s| s.parse::<u16>().ok())
        .unwrap_or(22);

    let username = fields.get(3).unwrap_or(&"").to_string();
    if username.is_empty() {
        return Err("Missing username".to_string());
    }

    let raw_key_path = fields.get(14).unwrap_or(&"").to_string();
    let private_key_path = if raw_key_path.is_empty() {
        None
    } else {
        let resolved = resolve_profile_dir(&raw_key_path);
        if resolved.to_lowercase().ends_with(".ppk") {
            tracing::warn!(
                "Session '{}' uses a .ppk key (PuTTY format) at '{}' — this won't work with russh directly. Convert to OpenSSH format.",
                name,
                resolved
            );
        }
        Some(resolved)
    };

    let auth_type = if private_key_path.is_some() {
        AuthType::PrivateKey
    } else {
        AuthType::Password
    };

    let folder_name = if subrep.is_empty() {
        None
    } else {
        let segments: Vec<&str> = subrep.split('\\').filter(|s| !s.is_empty()).collect();
        if segments.is_empty() {
            None
        } else {
            Some(segments.last().unwrap().to_string())
        }
    };

    let folder_path = if subrep.is_empty() {
        None
    } else {
        Some(subrep.to_string())
    };

    let profile = ExportedProfile {
        name: name.to_string(),
        hostname,
        port,
        username,
        auth_type,
        private_key_path,
        folder_name,
        startup_command: None,
        icon_color: None,
        terminal_prefs: TerminalPrefs::default(),
        sftp_prefs: SftpPrefs::default(),
        connection_prefs: ConnectionPrefs::default(),
    };

    Ok((folder_path, profile))
}

fn resolve_profile_dir(path: &str) -> String {
    if path.contains("_ProfileDir_") {
        if let Some(home) = dirs::home_dir() {
            let ssh_dir = home.join(".ssh");
            let resolved = path.replace("_ProfileDir_", ssh_dir.to_string_lossy().as_ref());
            if !std::path::Path::new(&resolved).exists() {
                tracing::warn!("Resolved key path does not exist: {}", resolved);
            }
            return resolved;
        }
        tracing::warn!("Could not determine home directory for _ProfileDir_ resolution");
    }
    path.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_basic_sessions() {
        let content = r#"
[Bookmarks]
SubRep=
ImgNum=42

[Bookmarks_1]
SubRep=DaniRamos
ImgNum=41
Dani-1=#127#0%199.127.62.45%22%root%%-1%-1%%%%%0%0%0%F:\Servers\ssh\snake-ed-github-private%%-1%0%0%0%%1080%%0%0%1%%0%%%%0%-1%-1%0#MobaFont%10%0%0%-1%15%236,236,236%30,30,30%180,180,192%0%-1%0%<>%xterm%-1%0%_Std_Colors_0_%80%24%0%1%-1%<none>%%0%0%-1%0%#0# #-1

[Bookmarks_2]
SubRep=Hycraft
ImgNum=31
APIS & Proxies=#118#0%216.173.77.15%22%root%%-1%-1%%%%%0%0%0%F:\Servers\ssh\snake-ed-github-private%%-1%0%0%0%%1080%%0%0%1%%0%%%%0%-1%-1%0%%#MobaFont%10%0%0%-1%15%236,236,236%30,30,30%180,180,192%0%-1%0%<>%xterm%-1%0%_Std_Colors_0_%80%24%0%1%-1%<none>%%0%0%-1%0%#0# #-1
"#;

        let (folders, profiles, errors) = parse(content);

        assert!(errors.is_empty(), "Expected no errors, got: {:?}", errors);
        assert_eq!(folders.len(), 2);
        assert_eq!(folders[0].name, "DaniRamos");
        assert!(folders[0].parent_name.is_none());
        assert_eq!(folders[1].name, "Hycraft");
        assert!(folders[1].parent_name.is_none());

        assert_eq!(profiles.len(), 2);
        assert_eq!(profiles[0].name, "Dani-1");
        assert_eq!(profiles[0].hostname, "199.127.62.45");
        assert_eq!(profiles[0].port, 22);
        assert_eq!(profiles[0].username, "root");
        assert_eq!(profiles[0].auth_type, AuthType::PrivateKey);
        assert!(profiles[0].private_key_path.is_some());
        assert_eq!(profiles[0].folder_name.as_deref(), Some("DaniRamos"));

        assert_eq!(profiles[1].name, "APIS & Proxies");
        assert_eq!(profiles[1].hostname, "216.173.77.15");
        assert_eq!(profiles[1].folder_name.as_deref(), Some("Hycraft"));
    }

    #[test]
    fn test_parse_password_auth() {
        let content = r#"
[Bookmarks_1]
SubRep=TestFolder
ImgNum=41
myserver=#109#0%10.0.0.1%2222%admin%%-1%-1%%%%%0%0%0%%%-1%0%0%0%%1080%%0%0%1%%0%%%%0%-1%-1%0#MobaFont%10
"#;

        let (_folders, profiles, errors) = parse(content);

        assert!(errors.is_empty(), "Expected no errors, got: {:?}", errors);
        assert_eq!(profiles.len(), 1);
        assert_eq!(profiles[0].name, "myserver");
        assert_eq!(profiles[0].hostname, "10.0.0.1");
        assert_eq!(profiles[0].port, 2222);
        assert_eq!(profiles[0].username, "admin");
        assert_eq!(profiles[0].auth_type, AuthType::Password);
        assert!(profiles[0].private_key_path.is_none());
    }

    #[test]
    fn test_parse_profile_dir_variable() {
        let content = r#"
[Bookmarks_1]
SubRep=TestFolder
ImgNum=41
myserver=#109#0%10.0.0.1%22%root%%-1%-1%%%%%0%0%0%_ProfileDir_\.ssh\mykey%%-1%0%0%0%%1080%%0%0%1%%0%%%%0%-1%-1%0#MobaFont%10
"#;

        let (_folders, profiles, errors) = parse(content);

        assert!(errors.is_empty(), "Expected no errors, got: {:?}", errors);
        assert_eq!(profiles.len(), 1);
        assert!(profiles[0].private_key_path.is_some());
        let key_path = profiles[0].private_key_path.as_ref().unwrap();
        assert!(!key_path.contains("_ProfileDir_"), "_ProfileDir_ should be resolved");
        assert!(key_path.contains(".ssh"));
        assert!(key_path.contains("mykey"));
    }

    #[test]
    fn test_nested_folders() {
        let content = r#"
[Bookmarks_1]
SubRep=Parent\Child
ImgNum=41
myserver=#109#0%10.0.0.1%22%root%%-1%-1%%%%%0%0%0%%%-1%0%0%0%%1080%%0%0%1%%0%%%%0%-1%-1%0#MobaFont%10
"#;

        let (folders, profiles, _errors) = parse(content);

        assert_eq!(folders.len(), 2);
        assert_eq!(folders[0].name, "Parent");
        assert!(folders[0].parent_name.is_none());
        assert_eq!(folders[1].name, "Child");
        assert_eq!(folders[1].parent_name.as_deref(), Some("Parent"));

        assert_eq!(profiles.len(), 1);
        assert_eq!(profiles[0].folder_name.as_deref(), Some("Child"));
    }

    #[test]
    fn test_root_level_sessions() {
        let content = r#"
[Bookmarks]
SubRep=
ImgNum=42
rootserver=#109#0%10.0.0.1%22%root%%-1%-1%%%%%0%0%0%%%-1%0%0%0%%1080%%0%0%1%%0%%%%0%-1%-1%0#MobaFont%10
"#;

        let (folders, profiles, _errors) = parse(content);

        assert_eq!(folders.len(), 0);
        assert_eq!(profiles.len(), 1);
        assert!(profiles[0].folder_name.is_none());
    }
}
