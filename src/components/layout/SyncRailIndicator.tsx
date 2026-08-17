import { useEffect } from 'react';
import { RefreshCwIcon } from 'lucide-react';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';
import { useSyncStore } from '@/stores/syncStore';
import { cn } from '@/lib/utils';

export function SyncRailIndicator() {
    const syncStatus = useSyncStore((s) => s.syncStatus);
    const syncDirection = useSyncStore((s) => s.syncDirection);
    const syncError = useSyncStore((s) => s.syncError);
    const clearSyncError = useSyncStore((s) => s.clearSyncError);

    const isSyncing = syncStatus === 'syncing';
    const isError = syncStatus === 'error';

    useEffect(() => {
        if (!isError) return;
        const timer = setTimeout(() => clearSyncError(), 5000);
        return () => clearTimeout(timer);
    }, [isError, clearSyncError]);

    if (!isSyncing && !isError) return null;

    const tooltipText = isSyncing
        ? `Syncing (${syncDirection})…`
        : `Sync error: ${syncError}`;

    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <div className='relative flex size-9 items-center justify-center'>
                    <RefreshCwIcon
                        className={cn(
                            'size-5 transition-colors',
                            { 'text-primary animate-spin': isSyncing },
                            { 'text-red-500': isError },
                        )}
                    />
                    {isError && (
                        <span className='absolute top-1 right-1 size-2 rounded-full bg-red-500' />
                    )}
                </div>
            </TooltipTrigger>
            <TooltipContent side='right'>{tooltipText}</TooltipContent>
        </Tooltip>
    );
}
