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
                    'bg-popover p-6 text-sm text-popover-foreground shadow-xl',
                    'ring-1 ring-foreground/5 outline-none sm:max-w-md',
                    'dark:ring-foreground/10',
                )}
            >
                {isReconnecting ? (
                    <div className="flex flex-col items-center gap-3">
                        <Spinner className="size-5" />
                        <p className="text-sm text-muted-foreground">
                            Reconnecting...
                        </p>
                    </div>
                ) : isFailed ? (
                    <>
                        <div className="flex flex-col gap-1.5">
                            <div className="flex items-center gap-2.5">
                                <AlertCircle className="size-4 text-destructive" />
                                <p className="font-heading text-base font-medium leading-none">
                                    Reconnect failed
                                </p>
                            </div>
                            {session?.error && (
                                <p className="text-sm text-muted-foreground">
                                    {session.error}
                                </p>
                            )}
                        </div>
                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            <Button
                                size="sm"
                                variant="default"
                                onClick={onReconnect}
                            >
                                <RotateCw className="size-3.5" />
                                Retry
                            </Button>
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={onCloseTab}
                            >
                                <X className="size-3.5" />
                                Close Tab
                            </Button>
                        </div>
                    </>
                ) : (
                    <>
                        <div className="flex flex-col gap-1.5">
                            <div className="flex items-center gap-2.5">
                                <WifiOff className="size-4 text-muted-foreground" />
                                <p className="font-heading text-base font-medium leading-none">
                                    {title}
                                </p>
                            </div>
                            <p className="text-sm text-muted-foreground">
                                {canReconnect
                                    ? 'Reconnect to this server or close the tab.'
                                    : 'Close this tab to start a new session.'}
                            </p>
                        </div>
                        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                            {canReconnect && (
                                <Button
                                    size="sm"
                                    variant="default"
                                    onClick={onReconnect}
                                >
                                    <RotateCw className="size-3.5" />
                                    Reconnect
                                    <kbd
                                        data-slot="kbd"
                                        className="relative isolate z-50 rounded-lg bg-secondary px-1.5 py-0.5 text-xs font-mono"
                                    >
                                        {reconnectKey.toUpperCase()}
                                    </kbd>
                                </Button>
                            )}
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={onCloseTab}
                            >
                                <X className="size-3.5" />
                                Close Tab
                                <kbd
                                    data-slot="kbd"
                                    className="relative isolate z-50 rounded-lg bg-secondary px-1.5 py-0.5 text-xs font-mono"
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
