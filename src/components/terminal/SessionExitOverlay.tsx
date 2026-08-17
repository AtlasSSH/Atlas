import { memo } from 'react';
import { RotateCw, X, AlertCircle, WifiOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useConnectionStore } from '@/stores/connectionStore';

interface SessionExitOverlayProps {
    sessionId: string;
    exitCode: number;
    exitReason: string;
    reconnectKey: string;
    closeTabKey: string;
    onReconnect: () => void;
    onCloseTab: () => void;
}

function SessionExitOverlayImpl({
    sessionId,
    exitCode,
    exitReason,
    reconnectKey,
    closeTabKey,
    onReconnect,
    onCloseTab,
}: SessionExitOverlayProps) {
    const session = useConnectionStore((s) => s.sessions[sessionId]);
    const isReconnecting = session?.state === 'reconnecting';
    const isFailed = session?.state === 'failed';
    const canReconnect =
        session?.terminalType === 'ssh' && session?.profileId !== null;

    const title =
        exitReason === 'disconnected'
            ? 'Connection closed by server'
            : exitReason === 'reconnect_failed'
              ? 'Reconnect failed'
              : `Session ended (exit code ${exitCode})`;

    return (
        <div
            className={cn(
                'absolute inset-0 z-10 flex items-center justify-center',
                'bg-black/30 supports-backdrop-filter:backdrop-blur-sm',
            )}
            onMouseDown={(e) => e.preventDefault()}
        >
            <div
                className={cn(
                    'flex w-full max-w-[calc(100%-2rem)] flex-col gap-6 rounded-4xl',
                    'bg-popover text-popover-foreground p-6 text-sm shadow-xl',
                    'ring-foreground/5 ring-1 outline-none sm:max-w-md',
                    'dark:ring-foreground/10',
                )}
            >
                {isReconnecting ? (
                    <div className='flex flex-col items-center gap-3'>
                        <Spinner className='size-5' />
                        <p className='text-muted-foreground text-sm'>
                            Reconnecting...
                        </p>
                    </div>
                ) : isFailed ? (
                    <>
                        <div className='flex flex-col gap-1.5'>
                            <div className='flex items-center gap-2.5'>
                                <AlertCircle className='text-destructive size-4' />
                                <p className='font-heading text-base leading-none font-medium'>
                                    Reconnect failed
                                </p>
                            </div>
                            {session?.error && (
                                <p className='text-muted-foreground text-sm'>
                                    {session.error}
                                </p>
                            )}
                        </div>
                        <div className='flex flex-col-reverse gap-2 sm:flex-row sm:justify-end'>
                            <Button
                                size='sm'
                                variant='default'
                                onClick={onReconnect}
                            >
                                <RotateCw
                                    data-icon='inline-start'
                                    className='size-3.5'
                                />
                                Retry
                            </Button>
                            <Button
                                size='sm'
                                variant='outline'
                                onClick={onCloseTab}
                            >
                                <X
                                    data-icon='inline-start'
                                    className='size-3.5'
                                />
                                Close Tab
                            </Button>
                        </div>
                    </>
                ) : (
                    <>
                        <div className='flex flex-col gap-1.5'>
                            <div className='flex items-center gap-2.5'>
                                <WifiOff className='text-muted-foreground size-4' />
                                <p className='font-heading text-base leading-none font-medium'>
                                    {title}
                                </p>
                            </div>
                            <p className='text-muted-foreground text-sm'>
                                {canReconnect
                                    ? 'Reconnect to this server or close the tab.'
                                    : 'Close this tab to start a new session.'}
                            </p>
                        </div>
                        <div className='flex flex-col-reverse gap-2 sm:flex-row sm:justify-end'>
                            {canReconnect && (
                                <Button
                                    size='sm'
                                    variant='default'
                                    onClick={onReconnect}
                                >
                                    <RotateCw
                                        data-icon='inline-start'
                                        className='size-3.5'
                                    />
                                    Reconnect
                                    <kbd
                                        data-slot='kbd'
                                        className='bg-secondary relative isolate z-50 rounded-lg px-1.5 py-0.5 font-mono text-xs'
                                    >
                                        {reconnectKey.toUpperCase()}
                                    </kbd>
                                </Button>
                            )}
                            <Button
                                size='sm'
                                variant='outline'
                                onClick={onCloseTab}
                            >
                                <X
                                    data-icon='inline-start'
                                    className='size-3.5'
                                />
                                Close Tab
                                <kbd
                                    data-slot='kbd'
                                    className='bg-secondary relative isolate z-50 rounded-lg px-1.5 py-0.5 font-mono text-xs'
                                >
                                    {closeTabKey.toUpperCase()}
                                </kbd>
                            </Button>
                        </div>
                    </>
                )}
            </div>
        </div>
    );
}

export const SessionExitOverlay = memo(SessionExitOverlayImpl);
