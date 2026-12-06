import { invoke, Channel } from '@tauri-apps/api/core';
import type {
    ServerProfile,
    Folder,
    FileEntry,
    LocalFileEntry,
    KeyMetadata,
    ExportResult,
    ImportResult,
    WslDistribution,
    ActiveSessionInfo,
    TransferMeta,
} from '@/types/domain';
import type {
    CreateServerProfileInput,
    CreateFolderInput,
    AppSettings,
    EditResult,
    EditSessionInfo,
    McpStatus,
    DbInfo,
    ErrorLogInfo,
    SyncConfig,
    SyncFileConfig,
    ArchiveResult,
} from '@/types/ipc';
export type { McpConsentRequest, McpActivityEvent } from '@/types/ipc';
import type { TerminalSearchResult } from '@/types/terminal';

// --- Connection commands ---

export const connectSsh = (
    profileId: string,
    password?: string,
    username?: string,
): Promise<string> =>
    invoke<string>('connect_ssh', { profileId, password, username });

export const connectSshInline = (params: {
    hostname: string;
    port: number;
    username: string;
    authType: string;
    privateKeyPath: string | null;
    password?: string;
    profileId?: string;
}): Promise<string> =>
    invoke<string>('connect_ssh_inline', {
        hostname: params.hostname,
        port: params.port,
        username: params.username,
        authType: params.authType,
        privateKeyPath: params.privateKeyPath,
        password: params.password,
        profileId: params.profileId,
    });

export const disconnectSession = (sessionId: string): Promise<void> =>
    invoke<void>('disconnect_session', { sessionId });

export const reconnectSession = (
    sessionId: string,
    profileId: string,
    password?: string,
): Promise<void> =>
    invoke<void>('reconnect_session', { sessionId, profileId, password });

export const listActiveSessions = (): Promise<ActiveSessionInfo[]> =>
    invoke<ActiveSessionInfo[]>('list_active_sessions');

export const getSessionBuffer = (sessionId: string): Promise<string> =>
    invoke<string>('get_session_buffer', { sessionId });

export const createLocalTerminal = (shell: string | null): Promise<string> =>
    invoke<string>('create_local_terminal', { shell });

export const createWslTerminal = (
    distribution: string | null,
): Promise<string> => invoke<string>('create_wsl_terminal', { distribution });

// --- Terminal commands ---

export const writeTerminal = (sessionId: string, data: string): Promise<void> =>
    invoke<void>('write_terminal', { sessionId, data });

export const resizeTerminal = (
    sessionId: string,
    cols: number,
    rows: number,
): Promise<void> => invoke<void>('resize_terminal', { sessionId, cols, rows });

export const closeTerminal = (sessionId: string): Promise<void> =>
    invoke<void>('close_terminal', { sessionId });

export const searchTerminal = (
    sessionId: string,
    query: string,
    options?: { caseSensitive?: boolean; regex?: boolean },
): Promise<TerminalSearchResult> =>
    invoke<TerminalSearchResult>('search_terminal', {
        sessionId,
        query,
        options,
    });

export const registerTerminalChannel = (
    sessionId: string,
    onData: Channel<string>,
): Promise<string> =>
    invoke<string>('register_terminal_channel', { sessionId, onData });

export const unregisterTerminalChannel = (sessionId: string): Promise<void> =>
    invoke<void>('unregister_terminal_channel', { sessionId });

// --- SFTP commands ---

export const listSftpDirectory = (
    sessionId: string,
    path: string,
): Promise<FileEntry[]> =>
    invoke<FileEntry[]>('list_sftp_directory', { sessionId, path });

export const getSftpHomeDirectory = (sessionId: string): Promise<string> =>
    invoke<string>('get_sftp_home_directory', { sessionId });

export const statRemoteFile = (
    sessionId: string,
    path: string,
): Promise<FileEntry> =>
    invoke<FileEntry>('stat_remote_file', { sessionId, path });

export const createRemoteDirectory = (
    sessionId: string,
    path: string,
): Promise<void> =>
    invoke<void>('create_remote_directory', { sessionId, path });

export const createRemoteFile = (
    sessionId: string,
    path: string,
): Promise<void> => invoke<void>('create_remote_file', { sessionId, path });

export const deleteRemoteFile = (
    sessionId: string,
    path: string,
): Promise<void> => invoke<void>('delete_remote_file', { sessionId, path });

export const deleteRemoteDirectory = (
    sessionId: string,
    path: string,
): Promise<void> =>
    invoke<void>('delete_remote_directory', { sessionId, path });

export const deleteRemotePaths = (
    sessionId: string,
    paths: string[],
): Promise<void> => invoke<void>('delete_remote_paths', { sessionId, paths });

export const cancelDeleteOperation = (sessionId: string): Promise<void> =>
    invoke<void>('cancel_delete_operation', { sessionId });

export const renameRemoteFile = (
    sessionId: string,
    from: string,
    to: string,
): Promise<void> => invoke<void>('rename_remote_file', { sessionId, from, to });

export const uploadFile = (
    sessionId: string,
    localPath: string,
    remotePath: string,
): Promise<string> =>
    invoke<string>('upload_file', { sessionId, localPath, remotePath });

export const downloadFile = (
    sessionId: string,
    remotePath: string,
    localPath: string,
): Promise<string> =>
    invoke<string>('download_file', { sessionId, remotePath, localPath });

export interface SftpDragItem {
    remotePath: string;
    name: string;
    isDir: boolean;
    size: number | null;
}

export const startSftpDrag = (
    sessionId: string,
    items: SftpDragItem[],
    transferIds: string[],
): Promise<void> =>
    invoke<void>('start_sftp_drag', { sessionId, items, transferIds });

// --- Archive commands ---

export const extractRemoteArchive = (
    sessionId: string,
    path: string,
): Promise<ArchiveResult> =>
    invoke<ArchiveResult>('extract_remote_archive', { sessionId, path });

export const compressRemotePath = (
    sessionId: string,
    path: string,
    format: string,
): Promise<ArchiveResult> =>
    invoke<ArchiveResult>('compress_remote_path', {
        sessionId,
        path,
        format,
    });

export const compressRemotePaths = (
    sessionId: string,
    paths: string[],
    archiveName: string,
    format: string,
): Promise<ArchiveResult> =>
    invoke<ArchiveResult>('compress_remote_paths', {
        sessionId,
        paths,
        archiveName,
        format,
    });

// --- Edit commands ---

export const editRemoteFile = (
    sessionId: string,
    remotePath: string,
): Promise<EditResult> =>
    invoke<EditResult>('edit_remote_file', { sessionId, remotePath });

export const stopEditFile = (editId: string): Promise<void> =>
    invoke<void>('stop_edit_file', { editId });

export const listEditSessions = (
    sessionId: string,
): Promise<EditSessionInfo[]> =>
    invoke<EditSessionInfo[]>('list_edit_sessions', { sessionId });

export const reopenEditFile = (editId: string): Promise<void> =>
    invoke<void>('reopen_edit_file', { editId });

// --- Transfer commands ---

export const cancelTransfer = (transferId: string): Promise<void> =>
    invoke<void>('cancel_transfer', { transferId });

export const retryTransfer = (transferId: string): Promise<void> =>
    invoke<void>('retry_transfer', { transferId });

export const clearCompletedTransfers = (): Promise<void> =>
    invoke<void>('clear_completed_transfers');

export const listTransfers = (sessionId?: string): Promise<TransferMeta[]> =>
    invoke<TransferMeta[]>('list_transfers', { sessionId: sessionId ?? null });

// --- File picker commands ---

export const pickLocalFile = (): Promise<string | null> =>
    invoke<string | null>('pick_local_file');

export const pickLocalFolder = (): Promise<string | null> =>
    invoke<string | null>('pick_local_folder');

export const walkLocalDirectory = (path: string): Promise<LocalFileEntry[]> =>
    invoke<LocalFileEntry[]>('walk_local_directory', { path });

export const getHomeDirectory = (): Promise<string> =>
    invoke<string>('get_home_directory');

// --- Server profile commands ---

export const getServerProfiles = (): Promise<ServerProfile[]> =>
    invoke<ServerProfile[]>('get_server_profiles');

export const getServerProfile = (id: string): Promise<ServerProfile> =>
    invoke<ServerProfile>('get_server_profile', { id });

export const createServerProfile = (
    profile: CreateServerProfileInput,
): Promise<ServerProfile> =>
    invoke<ServerProfile>('create_server_profile', { profile });

export const updateServerProfile = (
    id: string,
    profile: ServerProfile,
): Promise<ServerProfile> =>
    invoke<ServerProfile>('update_server_profile', { id, profile });

export const deleteServerProfile = (id: string): Promise<void> =>
    invoke<void>('delete_server_profile', { id });

export const duplicateServerProfile = (id: string): Promise<ServerProfile> =>
    invoke<ServerProfile>('duplicate_server_profile', { id });

// --- Folder commands ---

export const getFolders = (): Promise<Folder[]> =>
    invoke<Folder[]>('get_folders');

export const createFolder = (input: CreateFolderInput): Promise<Folder> =>
    invoke<Folder>('create_folder', { ...input });

export const updateFolder = (
    id: string,
    name: string,
    iconColor: string | null,
): Promise<Folder> => invoke<Folder>('update_folder', { id, name, iconColor });

export const deleteFolder = (id: string): Promise<void> =>
    invoke<void>('delete_folder', { id });

export const moveProfileToFolder = (
    profileId: string,
    folderId: string | null,
): Promise<void> =>
    invoke<void>('move_profile_to_folder', { profileId, folderId });

export const moveFolder = (
    id: string,
    parentId: string | null,
): Promise<void> => invoke<void>('move_folder', { id, parentId });

export const reorderFolder = (
    id: string,
    parentId: string | null,
    sortOrder: number,
): Promise<void> => invoke<void>('reorder_folder', { id, parentId, sortOrder });

export const reorderProfile = (
    id: string,
    folderId: string | null,
    sortOrder: number,
): Promise<void> =>
    invoke<void>('reorder_profile', { id, folderId, sortOrder });

// --- Credential commands ---

export const storeCredential = (
    credentialId: string,
    secret: string,
): Promise<void> => invoke<void>('store_credential', { credentialId, secret });

export const deleteCredential = (credentialId: string): Promise<void> =>
    invoke<void>('delete_credential', { credentialId });

export const hasCredential = (credentialId: string): Promise<boolean> =>
    invoke<boolean>('has_credential', { credentialId });

export const clearSessionCredentials = (): Promise<void> =>
    invoke<void>('clear_session_credentials');

export const forgetCachedPassphrase = (keyPath: string): Promise<void> =>
    invoke<void>('forget_cached_passphrase', { keyPath });

// --- Host key commands ---

export const confirmHostKey = (
    requestId: string,
    action: string,
): Promise<void> => invoke<void>('confirm_host_key', { requestId, action });

export const acceptNewHostKey = (
    requestId: string,
    action: string,
): Promise<void> => invoke<void>('accept_new_host_key', { requestId, action });

// --- Passphrase commands ---

export const confirmPassphrase = (
    requestId: string,
    passphrase: string | null,
    remember: boolean,
): Promise<void> =>
    invoke<void>('confirm_passphrase', { requestId, passphrase, remember });

// --- Settings commands ---

export const getSettings = (): Promise<AppSettings> =>
    invoke<AppSettings>('get_settings');

export const updateSettings = (
    settings: Partial<AppSettings>,
): Promise<AppSettings> => invoke<AppSettings>('update_settings', { settings });

// --- WSL commands ---

export const listWslDistributions = (): Promise<WslDistribution[]> =>
    invoke<WslDistribution[]>('list_wsl_distributions');

// --- Profile export/import commands ---

export const exportProfiles = (profileIds: string[]): Promise<ExportResult> =>
    invoke<ExportResult>('export_profiles', { profileIds });

export const exportAllProfiles = (): Promise<ExportResult> =>
    invoke<ExportResult>('export_all_profiles');

export const importProfiles = (): Promise<ImportResult> =>
    invoke<ImportResult>('import_profiles');

// --- Key management commands ---

export const importKey = (): Promise<KeyMetadata> =>
    invoke<KeyMetadata>('import_key');

export const importKeyFromPath = (filePath: string): Promise<KeyMetadata> =>
    invoke<KeyMetadata>('import_key_from_path', { filePath });

export const listManagedKeys = (): Promise<KeyMetadata[]> =>
    invoke<KeyMetadata[]>('list_managed_keys');

export const getKeyMetadata = (keyPath: string): Promise<KeyMetadata> =>
    invoke<KeyMetadata>('get_key_metadata', { keyPath });

export const deleteManagedKey = (keyPath: string): Promise<void> =>
    invoke<void>('delete_managed_key', { keyPath });

export const confirmKeyPassphrase = (
    keyPath: string,
    passphrase: string,
): Promise<KeyMetadata> =>
    invoke<KeyMetadata>('confirm_key_passphrase', { keyPath, passphrase });

export const getKeyDirectory = (): Promise<string> =>
    invoke<string>('get_key_directory');

export const setKeyDirectory = (path: string): Promise<void> =>
    invoke<void>('set_key_directory', { path });

// --- Updater commands ---

export interface UpdateInfo {
    version: string;
    notes: string | null;
    pubDate: string | null;
}

export const checkForUpdates = (): Promise<UpdateInfo | null> =>
    invoke<UpdateInfo | null>('check_for_updates');

export const downloadAndInstallUpdate = (): Promise<void> =>
    invoke<void>('download_and_install_update');

// --- MCP commands ---

export const getMcpStatus = (): Promise<McpStatus> =>
    invoke<McpStatus>('get_mcp_status');

export const startMcpServer = (): Promise<void> =>
    invoke<void>('start_mcp_server');

export const stopMcpServer = (): Promise<void> =>
    invoke<void>('stop_mcp_server');

export const respondToConsent = (
    requestId: string,
    approved: boolean,
): Promise<void> => invoke<void>('respond_to_consent', { requestId, approved });

export const setMcpYoloMode = (enabled: boolean): Promise<void> =>
    invoke<void>('set_mcp_yolo_mode', { enabled });

export const setMcpCommandAllowlist = (patterns: string[]): Promise<void> =>
    invoke<void>('set_mcp_command_allowlist', { patterns });

export const setSessionMcpAccess = (
    sessionId: string,
    enabled: boolean,
): Promise<void> =>
    invoke<void>('set_session_mcp_access', { sessionId, enabled });

export const setSessionDisplayName = (
    sessionId: string,
    displayName: string,
): Promise<void> =>
    invoke<void>('set_session_display_name', { sessionId, displayName });

// --- Storage commands ---

export const getDbInfo = (): Promise<DbInfo> => invoke<DbInfo>('get_db_info');

export const openDbFolder = (): Promise<void> => invoke<void>('open_db_folder');

export const getErrorLogInfo = (): Promise<ErrorLogInfo> =>
    invoke<ErrorLogInfo>('get_error_log_info');

export const openErrorLogFolder = (): Promise<void> =>
    invoke<void>('open_error_log_folder');

// --- Sync commands ---

export const getSyncConfig = (): Promise<SyncConfig> =>
    invoke<SyncConfig>('get_sync_config');

export const setSyncConfig = (config: SyncFileConfig): Promise<void> =>
    invoke<void>('set_sync_config', { config });

export const setSyncCredentials = (
    accessKey: string,
    secretKey: string,
    passphrase: string,
): Promise<void> =>
    invoke<void>('set_sync_credentials', { accessKey, secretKey, passphrase });

export const clearSyncCredentials = (): Promise<void> =>
    invoke<void>('clear_sync_credentials');

export const testSyncConnection = (): Promise<void> =>
    invoke<void>('test_sync_connection');

export const syncNow = (): Promise<boolean> => invoke<boolean>('sync_now');

export const syncPull = (): Promise<boolean> => invoke<boolean>('sync_pull');

export const syncPush = (): Promise<void> => invoke<void>('sync_push');

// --- Pinned Tabs commands ---

export interface PinnedTab {
    id: string;
    name: string;
    iconColor: string | null;
    profileId: string | null;
    mcpExcluded: boolean;
    environmentId: string | null;
    sortOrder: number;
    createdAt: string;
    updatedAt: string;
    username: string | null;
}

export const getPinnedTabs = (): Promise<PinnedTab[]> =>
    invoke<PinnedTab[]>('get_pinned_tabs');

export const upsertPinnedTab = (tab: PinnedTab): Promise<void> =>
    invoke<void>('upsert_pinned_tab', { tab });

export const deletePinnedTab = (id: string): Promise<void> =>
    invoke<void>('delete_pinned_tab', { id });

// --- Environment commands ---

export interface Environment {
    id: string;
    name: string;
    createdAt: string;
    updatedAt: string;
}

export const ACTIVE_ENVIRONMENT_KEY = 'atlas-active-environment';
export const ENVIRONMENT_PICKER_KEY = 'atlas-env-picker';

export const listEnvironments = (): Promise<Environment[]> =>
    invoke<Environment[]>('list_environments');

export const createEnvironment = (name: string): Promise<Environment> =>
    invoke<Environment>('create_environment', { name });

export const renameEnvironment = (
    id: string,
    name: string,
): Promise<Environment> =>
    invoke<Environment>('rename_environment', { id, name });

export const deleteEnvironment = (id: string): Promise<void> =>
    invoke<void>('delete_environment', { id });
