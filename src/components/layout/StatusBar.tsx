import { Button } from '@/components/ui/button';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';
import { SettingsIcon } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { ModeToggle } from '@/components/mode-toggle';
import { useConnectionStore } from '@/stores/connectionStore';
import {
    useTabStore,
    findFirstLeafPaneId,
    type PaneNode,
    type PaneLeaf,
} from '@/stores/tabStore';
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

function findLeafById(
    pane: PaneNode,
    paneId: string | undefined,
): PaneLeaf | null {
    if (!paneId) return null;
    if (pane.type === 'leaf') {
        return pane.id === paneId ? pane : null;
    }
    for (const child of pane.children) {
        const leaf = findLeafById(child, paneId);
        if (leaf) return leaf;
    }
    return null;
}

export function StatusBar() {
    const activeSessionId = useTabStore((s) => {
        const tab = s.tabs.find((t) => t.id === s.activeTabId);
        if (!tab?.paneLayout) return null;
        const focusedPaneId = s.activePaneByTab[s.activeTabId ?? ''];
        const focusedLeaf = findLeafById(tab.paneLayout, focusedPaneId);
        if (focusedLeaf) return focusedLeaf.sessionId;
        const firstLeafId = findFirstLeafPaneId(tab.paneLayout);
        if (firstLeafId) {
            const firstLeaf = findLeafById(tab.paneLayout, firstLeafId);
            if (firstLeaf) return firstLeaf.sessionId;
        }
        return null;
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
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button variant='ghost' size='icon-sm' asChild>
                            <Link
                                to='/settings'
                                search={{ section: 'profiles' }}
                            >
                                <SettingsIcon />
                            </Link>
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side='top'>Settings</TooltipContent>
                </Tooltip>
            </div>
        </div>
    );
}
