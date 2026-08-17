import { create } from 'zustand';
import type { SyncConfig, SyncFileConfig } from '@/types/ipc';
import {
    getSyncConfig,
    setSyncConfig,
    setSyncCredentials,
    clearSyncCredentials,
    testSyncConnection,
    syncNow,
    syncPull,
    syncPush,
} from '@/lib/ipc';

interface SyncState {
    config: SyncConfig | null;
    loading: boolean;
    error: string | null;
    actionLoading: boolean;
    lastSyncResult: string | null;

    loadConfig: () => Promise<void>;
    saveConfig: (config: SyncFileConfig) => Promise<void>;
    saveCredentials: (accessKey: string, secretKey: string, passphrase: string) => Promise<void>;
    removeCredentials: () => Promise<void>;
    testConnection: () => Promise<void>;
    doSyncNow: () => Promise<void>;
    doSyncPull: () => Promise<void>;
    doSyncPush: () => Promise<void>;
    clearError: () => void;
}

export const useSyncStore = create<SyncState>((set) => ({
    config: null,
    loading: false,
    error: null,
    actionLoading: false,
    lastSyncResult: null,

    loadConfig: async () => {
        set({ loading: true, error: null });
        try {
            const config = await getSyncConfig();
            set({ config, loading: false });
        } catch (e) {
            set({ error: String(e), loading: false });
        }
    },

    saveConfig: async (config: SyncFileConfig) => {
        set({ actionLoading: true, error: null });
        try {
            await setSyncConfig(config);
            await useSyncStore.getState().loadConfig();
            set({ actionLoading: false });
        } catch (e) {
            set({ error: String(e), actionLoading: false });
        }
    },

    saveCredentials: async (accessKey, secretKey, passphrase) => {
        set({ actionLoading: true, error: null });
        try {
            await setSyncCredentials(accessKey, secretKey, passphrase);
            await useSyncStore.getState().loadConfig();
            set({ actionLoading: false });
        } catch (e) {
            set({ error: String(e), actionLoading: false });
        }
    },

    removeCredentials: async () => {
        set({ actionLoading: true, error: null });
        try {
            await clearSyncCredentials();
            await useSyncStore.getState().loadConfig();
            set({ actionLoading: false });
        } catch (e) {
            set({ error: String(e), actionLoading: false });
        }
    },

    testConnection: async () => {
        set({ actionLoading: true, error: null, lastSyncResult: null });
        try {
            await testSyncConnection();
            set({ actionLoading: false, lastSyncResult: 'Connection test successful' });
        } catch (e) {
            set({ error: String(e), actionLoading: false });
        }
    },

    doSyncNow: async () => {
        set({ actionLoading: true, error: null, lastSyncResult: null });
        try {
            const hasChanges = await syncNow();
            set({
                actionLoading: false,
                lastSyncResult: hasChanges ? 'Sync complete (changes found)' : 'Sync complete (no changes)',
            });
        } catch (e) {
            set({ error: String(e), actionLoading: false });
        }
    },

    doSyncPull: async () => {
        set({ actionLoading: true, error: null, lastSyncResult: null });
        try {
            const hasChanges = await syncPull();
            set({
                actionLoading: false,
                lastSyncResult: hasChanges ? 'Pull complete (changes found)' : 'Pull complete (no changes)',
            });
        } catch (e) {
            set({ error: String(e), actionLoading: false });
        }
    },

    doSyncPush: async () => {
        set({ actionLoading: true, error: null, lastSyncResult: null });
        try {
            await syncPush();
            set({ actionLoading: false, lastSyncResult: 'Push complete' });
        } catch (e) {
            set({ error: String(e), actionLoading: false });
        }
    },

    clearError: () => set({ error: null }),
}));
