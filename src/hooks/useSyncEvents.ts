import { useTauriEvent } from '@/hooks/useTauriEvent';
import { useRefreshStore } from '@/stores/refreshStore';
import type { SyncPullCompleteEvent, SyncPushCompleteEvent, SyncErrorEvent } from '@/types/events';
import { EVENT_NAMES } from '@/lib/events';

export function useSyncEvents(): void {
    const bumpProfiles = useRefreshStore((s) => s.bumpProfiles);
    const bumpFolders = useRefreshStore((s) => s.bumpFolders);
    const bumpSettings = useRefreshStore((s) => s.bumpSettings);

    useTauriEvent<SyncPullCompleteEvent>(EVENT_NAMES.SYNC_PULL_COMPLETE, (payload) => {
        if (payload.hasChanges) {
            bumpProfiles();
            bumpFolders();
            bumpSettings();
        }
    });

    useTauriEvent<SyncPushCompleteEvent>(EVENT_NAMES.SYNC_PUSH_COMPLETE, () => {});

    useTauriEvent<SyncErrorEvent>(EVENT_NAMES.SYNC_ERROR, (payload) => {
        console.error('[sync] error:', payload.error);
    });
}
