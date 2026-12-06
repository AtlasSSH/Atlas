import { create } from 'zustand';
import type { AppSettings } from '@/types/ipc';

const DEFAULT_SETTINGS: AppSettings = {
    terminal: {
        fontFamily: 'Cascadia Code, Fira Code, monospace',
        fontSize: 14,
        cursorStyle: 'bar',
        cursorBlink: true,
        scrollback: 10000,
        copyOnSelect: false,
        bellStyle: 'none',
        webglRendering: true,
    },
    ssh: {
        connectionTimeoutSecs: 30,
        keepaliveEnabled: true,
        keepaliveIntervalSecs: 30,
        keepaliveTimeoutSecs: 10,
        autoReconnect: true,
        maxReconnectAttempts: 3,
        reconnectBackoffInitialMs: 1000,
        reconnectBackoffMaxMs: 30000,
        defaultAuthMethod: 'private_key',
        defaultUsername: '',
        keysDirectory: '',
        rememberPassphrase: false,
    },
    sftp: {
        showHiddenFiles: false,
        defaultDownloadDir: '',
        transferConcurrency: 4,
        confirmBeforeDelete: true,
        confirmBeforeOverwrite: true,
        externalEditorPath: '',
    },
    appearance: {
        theme: 'system',
        terminalTheme: 'atlas-dark',
    },
    shortcuts: {
        reconnectKey: 'r',
        closeTabKey: 'x',
        searchKey: 'f',
    },
    mcp: {
        enabled: false,
        port: 23751,
        yoloMode: false,
        commandAllowlist: [],
    },
};

interface SettingsStore {
    settings: AppSettings;
    loaded: boolean;
    loadSettings: () => Promise<void>;
    updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
    settings: DEFAULT_SETTINGS,
    loaded: false,

    loadSettings: async () => {
        try {
            const { getSettings } = await import('@/lib/ipc');
            const settings = await getSettings();
            set({ settings, loaded: true });
        } catch {
            set({ settings: DEFAULT_SETTINGS, loaded: true });
        }
    },

    updateSettings: async (partial) => {
        const merged = { ...get().settings, ...partial };
        set({ settings: merged });
        try {
            const { updateSettings: update } = await import('@/lib/ipc');
            await update(merged);
        } catch (e) {
            console.error('Failed to persist settings:', e);
        }
    },
}));
