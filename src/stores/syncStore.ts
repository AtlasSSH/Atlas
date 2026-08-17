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
import { extractErrorMessage } from '@/lib/errors';

type SyncStatus = 'idle' | 'syncing' | 'error';
type SyncDirection = 'pull' | 'push' | 'both';

interface SyncState {
    config: SyncConfig | null;
    loading: boolean;
    error: string | null;
    actionLoading: boolean;
    lastSyncResult: string | null;
    syncStatus: SyncStatus;
    syncDirection: SyncDirection | null;
    syncError: string | null;

    loadConfig: () => Promise<void>;
    saveConfig: (config: SyncFileConfig) => Promise<void>;
    saveCredentials: (
        accessKey: string,
        secretKey: string,
        passphrase: string,
    ) => Promise<void>;
    removeCredentials: () => Promise<void>;
    testConnection: () => Promise<void>;
    doSyncNow: () => Promise<void>;
    doSyncPull: () => Promise<void>;
    doSyncPush: () => Promise<void>;
    clearError: () => void;
    clearSyncError: () => void;
}

export const useSyncStore = create<SyncState>((set) => ({
    config: null,
    loading: false,
    error: null,
    actionLoading: false,
    lastSyncResult: null,
    syncStatus: 'idle',
    syncDirection: null,
    syncError: null,

    loadConfig: async () => {
        set({ loading: true, error: null });
        try {
            const config = await getSyncConfig();
            set({ config, loading: false });
        } catch (e) {
            set({ error: extractErrorMessage(e), loading: false });
        }
    },

    saveConfig: async (config: SyncFileConfig) => {
        set({ actionLoading: true, error: null });
        try {
            await setSyncConfig(config);
            await useSyncStore.getState().loadConfig();
            set({ actionLoading: false });
        } catch (e) {
            set({ error: extractErrorMessage(e), actionLoading: false });
        }
    },

    saveCredentials: async (accessKey, secretKey, passphrase) => {
        set({ actionLoading: true, error: null });
        try {
            await setSyncCredentials(accessKey, secretKey, passphrase);
            await useSyncStore.getState().loadConfig();
            set({ actionLoading: false });
        } catch (e) {
            set({ error: extractErrorMessage(e), actionLoading: false });
        }
    },

    removeCredentials: async () => {
        set({ actionLoading: true, error: null });
        try {
            await clearSyncCredentials();
            await useSyncStore.getState().loadConfig();
            set({ actionLoading: false });
        } catch (e) {
            set({ error: extractErrorMessage(e), actionLoading: false });
        }
    },

    testConnection: async () => {
        set({ actionLoading: true, error: null, lastSyncResult: null });
        try {
            await testSyncConnection();
            set({
                actionLoading: false,
                lastSyncResult: 'Connection test successful',
            });
        } catch (e) {
            set({ error: extractErrorMessage(e), actionLoading: false });
        }
    },

    doSyncNow: async () => {
        set({
            actionLoading: true,
            error: null,
            lastSyncResult: null,
            syncStatus: 'syncing',
            syncDirection: 'both',
            syncError: null,
        });
        try {
            const hasChanges = await syncNow();
            set({
                actionLoading: false,
                syncStatus: 'idle',
                lastSyncResult: hasChanges
                    ? 'Sync complete (changes found)'
                    : 'Sync complete (no changes)',
            });
        } catch (e) {
            set({
                error: extractErrorMessage(e),
                actionLoading: false,
                syncStatus: 'error',
                syncError: extractErrorMessage(e),
            });
        }
    },

    doSyncPull: async () => {
        set({
            actionLoading: true,
            error: null,
            lastSyncResult: null,
            syncStatus: 'syncing',
            syncDirection: 'pull',
            syncError: null,
        });
        try {
            const hasChanges = await syncPull();
            set({
                actionLoading: false,
                syncStatus: 'idle',
                lastSyncResult: hasChanges
                    ? 'Pull complete (changes found)'
                    : 'Pull complete (no changes)',
            });
        } catch (e) {
            set({
                error: extractErrorMessage(e),
                actionLoading: false,
                syncStatus: 'error',
                syncError: extractErrorMessage(e),
            });
        }
    },

    doSyncPush: async () => {
        set({
            actionLoading: true,
            error: null,
            lastSyncResult: null,
            syncStatus: 'syncing',
            syncDirection: 'push',
            syncError: null,
        });
        try {
            await syncPush();
            set({
                actionLoading: false,
                syncStatus: 'idle',
                lastSyncResult: 'Push complete',
            });
        } catch (e) {
            set({
                error: extractErrorMessage(e),
                actionLoading: false,
                syncStatus: 'error',
                syncError: extractErrorMessage(e),
            });
        }
    },

    clearError: () => set({ error: null }),
    clearSyncError: () => set({ syncStatus: 'idle', syncError: null }),
}));
