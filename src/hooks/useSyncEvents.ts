import { useTauriEvent } from '@/hooks/useTauriEvent';
import { useRefreshStore } from '@/stores/refreshStore';
import { useSyncStore } from '@/stores/syncStore';
import { useTabStore } from '@/stores/tabStore';
import { useConnectionStore } from '@/stores/connectionStore';
import { getPinnedTabs, setSessionMcpAccess } from '@/lib/ipc';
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
                void reloadPinnedTabs();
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

async function reloadPinnedTabs() {
    try {
        const pinnedTabs = await getPinnedTabs();
        // `existing` must be checked against the pre-sync snapshot — after
        // syncPinnedTab inserts, every pinned tab is present.
        const existingIds = new Set(
            useTabStore.getState().tabs.map((t) => t.id),
        );
        const { syncPinnedTab, setPaneLayout } = useTabStore.getState();
        const { connect, setMcpExcluded, disconnect, removeSession } =
            useConnectionStore.getState();

        for (const pinnedTab of pinnedTabs) {
            syncPinnedTab(pinnedTab);
        }

        await Promise.allSettled(
            pinnedTabs.map(async (pinnedTab) => {
                if (!pinnedTab.profileId || existingIds.has(pinnedTab.id))
                    return;
                const placeholderId = crypto.randomUUID();
                setPaneLayout(pinnedTab.id, {
                    type: 'leaf',
                    id: `pane-${placeholderId}`,
                    sessionId: placeholderId,
                    contentType: 'terminal',
                });
                try {
                    const sessionId = await connect(
                        pinnedTab.profileId,
                        pinnedTab.name,
                        undefined,
                        pinnedTab.username ?? undefined,
                        placeholderId,
                    );
                    const tabExists = useTabStore
                        .getState()
                        .tabs.some((t) => t.id === pinnedTab.id);
                    if (!tabExists) {
                        void disconnect(sessionId).catch(() => {});
                        removeSession(sessionId);
                        return;
                    }
                    setPaneLayout(pinnedTab.id, {
                        type: 'leaf',
                        id: `pane-${sessionId}`,
                        sessionId,
                        contentType: 'terminal',
                    });
                    if (pinnedTab.mcpExcluded) {
                        setMcpExcluded(sessionId, true);
                        void setSessionMcpAccess(sessionId, false);
                    }
                } catch (e) {
                    if (
                        !useTabStore
                            .getState()
                            .tabs.some((t) => t.id === pinnedTab.id)
                    ) {
                        removeSession(placeholderId);
                    }
                    console.error(
                        '[sync] Auto-reconnect failed for synced pinned tab:',
                        pinnedTab.name,
                        e,
                    );
                }
            }),
        );
    } catch (e) {
        console.error('[sync] Failed to reload pinned tabs:', e);
    }
}
