import { useTauriEvent } from '@/hooks/useTauriEvent';
import { useRefreshStore } from '@/stores/refreshStore';
import { useSyncStore } from '@/stores/syncStore';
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
