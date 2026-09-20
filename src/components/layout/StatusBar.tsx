import { ModeToggle } from '@/components/mode-toggle';
import { useConnectionStore } from '@/stores/connectionStore';
import { useTabStore, resolvePaneSessionId } from '@/stores/tabStore';
import { cn } from '@/lib/utils';

const stateDotColors: Record<string, string> = {
    connected: 'bg-green-500',
    connecting: 'bg-yellow-500',
    reconnecting: 'bg-yellow-500',
    disconnected: 'bg-muted-foreground',
    disconnecting: 'bg-orange-500',
    failed: 'bg-red-500',
    authenticating: 'bg-yellow-500',
    host_key_verification: 'bg-yellow-500',
};

export function StatusBar() {
    const activeSessionId = useTabStore((s) => {
        const tab = s.tabs.find((t) => t.id === s.activeTabId);
        return resolvePaneSessionId(
            tab?.paneLayout ?? null,
            s.activePaneByTab[s.activeTabId ?? ''],
        );
    });

    const activeSession = useConnectionStore((s) =>
        activeSessionId ? (s.sessions[activeSessionId] ?? null) : null,
    );

    const displayLabel = activeSession
        ? activeSession.username && activeSession.profileName
            ? `${activeSession.username}@${activeSession.profileName}`
            : (activeSession.profileName ??
              activeSession.terminalType.toUpperCase())
        : null;
    const stateLabel = displayLabel
        ? `${displayLabel} — ${activeSession!.state}`
        : 'No connection';
    const dotColor = activeSession
        ? (stateDotColors[activeSession.state] ?? 'bg-muted-foreground')
        : 'bg-muted-foreground';

    return (
        <div className='bg-muted/30 border-border text-muted-foreground flex items-center gap-2.5 border-t px-3 py-1 text-xs transition-colors'>
            <span className={cn('size-1.5 shrink-0 rounded-full', dotColor)} />
            <span className='truncate'>{stateLabel}</span>
            {activeSession?.error && (
                <span className='max-w-xs truncate text-red-500'>
                    {activeSession.error}
                </span>
            )}
            <div className='ml-auto flex items-center gap-1'>
                <ModeToggle />
            </div>
        </div>
    );
}
