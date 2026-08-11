import { memo } from 'react';
import { RotateCw, X, AlertCircle } from 'lucide-react';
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
                'bg-black/60 backdrop-blur-sm',
            )}
        >
            <div
                className={cn(
                    'flex flex-col items-center gap-4 rounded-lg border border-border',
                    'bg-card px-8 py-6 text-center shadow-xl',
                )}
            >
                {isReconnecting ? (
                    <>
                        <Spinner className="size-6" />
                        <p className="text-sm text-muted-foreground">
                            Reconnecting...
                        </p>
                    </>
                ) : isFailed ? (
                    <>
                        <AlertCircle className="size-6 text-destructive" />
                        <p className="text-sm font-medium text-foreground">
                            Reconnect failed
                        </p>
                        {session?.error && (
                            <p className="max-w-xs text-xs text-muted-foreground">
                                {session.error}
                            </p>
                        )}
                        <div className="flex gap-2">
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
                        <p className="text-sm font-medium text-foreground">
                            {title}
                        </p>
                        <div className="flex flex-col gap-2">
                            {canReconnect && (
                                <Button
                                    size="sm"
                                    variant="default"
                                    onClick={onReconnect}
                                >
                                    <RotateCw className="size-3.5" />
                                    Reconnect
                                    <kbd className="ml-1 rounded bg-muted px-1.5 py-0.5 text-xs font-mono">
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
                                <kbd className="ml-1 rounded bg-muted px-1.5 py-0.5 text-xs font-mono">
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
