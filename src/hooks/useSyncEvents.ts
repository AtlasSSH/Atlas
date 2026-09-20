import { useTauriEvent } from '@/hooks/useTauriEvent';
import { useRefreshStore } from '@/stores/refreshStore';
import { useSyncStore } from '@/stores/syncStore';
import { useTabStore } from '@/stores/tabStore';
import { openPinnedTabs, useEnvironmentStore } from '@/stores/environmentStore';
import { getPinnedTabs } from '@/lib/ipc';
import type {
    SyncPullCompleteEvent,
    SyncPushCompleteEvent,
    SyncErrorEvent,
    SyncStartedEvent,
} from '@/types/events';
import { EVENT_NAMES } from '@/lib/events';

export function useSyncEvents(): void {
    const bumpProfiles = useRefreshStore((s) => s.bumpProfiles);
    const bumpFolders = useRefreshStore((s) => s.bumpFolders);
    const bumpSettings = useRefreshStore((s) => s.bumpSettings);

    useTauriEvent<SyncStartedEvent>(EVENT_NAMES.SYNC_STARTED, (payload) => {
        useSyncStore.setState({
            syncStatus: 'syncing',
            syncDirection: payload.direction as 'pull' | 'push' | 'both',
            syncError: null,
        });
    });

    useTauriEvent<SyncPullCompleteEvent>(
        EVENT_NAMES.SYNC_PULL_COMPLETE,
        (payload) => {
            useSyncStore.setState({ syncStatus: 'idle' });
            if (payload.hasChanges) {
                bumpProfiles();
                bumpFolders();
                bumpSettings();
                void applyPulledState();
            }
        },
    );

    useTauriEvent<SyncPushCompleteEvent>(EVENT_NAMES.SYNC_PUSH_COMPLETE, () => {
        useSyncStore.setState({ syncStatus: 'idle' });
    });

    useTauriEvent<SyncErrorEvent>(EVENT_NAMES.SYNC_ERROR, (payload) => {
        useSyncStore.setState({
            syncStatus: 'error',
            syncError: payload.error,
        });
        console.error('[sync] error:', payload.error);
    });
}

export async function applyPulledState() {
    try {
        const envStore = useEnvironmentStore.getState();
        await envStore.loadEnvironments();

        const { environments, activeEnvironmentId } =
            useEnvironmentStore.getState();
        const active =
            activeEnvironmentId &&
            environments.some((e) => e.id === activeEnvironmentId)
                ? activeEnvironmentId
                : useEnvironmentStore.getState().resolveInitialEnvironment();

        // The active environment was deleted remotely (or envs just arrived):
        // activateEnvironment removes stale pins and opens the new env's tabs.
        if (active !== activeEnvironmentId) {
            await useEnvironmentStore.getState().activateEnvironment(active);
            return;
        }

        const pinnedTabs = await getPinnedTabs();
        const keep = new Set(
            pinnedTabs
                .filter((t) => t.environmentId === active)
                .map((t) => t.id),
        );
        useTabStore.getState().removeTabs(
            useTabStore
                .getState()
                .tabs.filter((t) => t.pinned && !keep.has(t.id))
                .map((t) => t.id),
        );
        await openPinnedTabs(
            pinnedTabs.filter((t) => t.environmentId === active),
        );
    } catch (e) {
        console.error('[sync] Failed to apply pulled changes:', e);
    }
}
