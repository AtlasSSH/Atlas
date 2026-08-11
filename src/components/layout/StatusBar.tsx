import { Badge } from '@/components/ui/badge';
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
import { cn } from '@/lib/utils';

const stateColors: Record<string, string> = {
    connected: 'text-green-500',
    connecting: 'text-yellow-500',
    reconnecting: 'text-yellow-500',
    disconnected: 'text-muted-foreground',
    disconnecting: 'text-orange-500',
    failed: 'text-red-500',
    authenticating: 'text-yellow-500',
    host_key_verification: 'text-yellow-500',
};

export function StatusBar() {
    const sessions = useConnectionStore((s) => s.sessions);
    const sessionList = Object.values(sessions);
    const activeSession = sessionList[0];

    const stateLabel = activeSession
        ? `${activeSession.terminalType.toUpperCase()} — ${activeSession.state}`
        : 'No connection';
    const stateColor = activeSession
        ? (stateColors[activeSession.state] ?? 'text-muted-foreground')
        : 'text-muted-foreground';

    return (
        <div className='border-border bg-background text-muted-foreground flex items-center gap-3 border-t px-3 py-1 text-xs'>
            <Badge variant='secondary' className={cn('text-xs', stateColor)}>
                {stateLabel}
            </Badge>
            {activeSession?.error && (
                <span className='text-red-500 truncate max-w-xs'>
                    {activeSession.error}
                </span>
            )}
            <span className='text-muted-foreground'>
                Klyra — Phase 5 SSH
            </span>
            <div className='ml-auto flex items-center gap-1'>
                <ModeToggle />
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button variant='ghost' size='icon-sm' asChild>
                            <Link to='/settings'>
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
