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
        const { syncPinnedTab, setPaneLayout, tabs } = useTabStore.getState();
        const { connect, setMcpExcluded } = useConnectionStore.getState();

        for (const pinnedTab of pinnedTabs) {
            const existing = tabs.find((t) => t.id === pinnedTab.id);
            syncPinnedTab(pinnedTab);

            if (pinnedTab.profileId && !existing) {
                try {
                    const sessionId = await connect(
                        pinnedTab.profileId,
                        pinnedTab.name,
                    );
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
                    console.error(
                        '[sync] Auto-reconnect failed for synced pinned tab:',
                        pinnedTab.name,
                        e,
                    );
                }
            }
        }
    } catch (e) {
        console.error('[sync] Failed to reload pinned tabs:', e);
    }
}
