import { memo, useMemo, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
    XIcon,
    RotateCcwIcon,
    ChevronDownIcon,
    UploadIcon,
    DownloadIcon,
    FileEditIcon,
    FolderOpenIcon,
    ArchiveIcon,
} from 'lucide-react';
import { useTransferStore } from '@/stores/transferStore';
import { useEditSessionStore } from '@/stores/editSessionStore';
import { cn } from '@/lib/utils';
import type { TransferMeta } from '@/types/domain';
import type { EditSessionInfo } from '@/types/ipc';

interface TransferItemProps {
    transfer: TransferMeta;
    onCancel: (id: string) => void;
    onRetry: (id: string) => void;
}

function formatBytes(bytes: number | null): string {
    if (bytes === null || bytes === undefined) return '?';
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

function formatSpeed(bps: number | null): string {
    if (!bps || bps === 0) return '';
    return `${formatBytes(bps)}/s`;
}

function getProgressPercent(transferred: number, total: number | null): number {
    if (!total || total === 0) return 0;
    return Math.min(Math.round((transferred / total) * 100), 100);
}

const TransferItem = memo(function TransferItem({
    transfer,
    onCancel,
    onRetry,
}: TransferItemProps) {
    const percent = getProgressPercent(
        transfer.transferredBytes,
        transfer.totalBytes,
    );
    const isRunning =
        transfer.status === 'running' || transfer.status === 'queued';
    const isDone = transfer.status === 'completed';
    const isFailed =
        transfer.status === 'failed' || transfer.status === 'cancelled';
    const name =
        transfer.label ||
        transfer.remotePath.split('/').pop() ||
        transfer.remotePath;
    const isIndeterminate = transfer.totalBytes === null;
    const Icon =
        transfer.direction === 'compress'
            ? ArchiveIcon
            : transfer.direction === 'upload'
              ? UploadIcon
              : DownloadIcon;

    return (
        <div className='flex items-center gap-2 px-2 py-1.5'>
            <Icon
                className={cn('size-3.5 shrink-0', {
                    'text-muted-foreground': isDone,
                    'text-destructive': transfer.status === 'failed',
                })}
            />
            <span className='max-w-30 min-w-0 shrink truncate text-xs font-medium'>
                {name}
            </span>
            {isRunning && (
                <>
                    {isIndeterminate ? (
                        <div className='bg-muted relative h-5 flex-1 overflow-hidden rounded-md'>
                            <div className='bg-primary absolute inset-y-0 left-0 h-full w-full animate-pulse' />
                            <span className='absolute inset-0 flex items-center justify-center text-[10px] font-medium mix-blend-difference'>
                                {transfer.label || 'Working...'}
                            </span>
                        </div>
                    ) : (
                        <div className='bg-muted relative h-5 flex-1 overflow-hidden rounded-md'>
                            <div
                                className='bg-primary absolute inset-y-0 left-0 transition-[width] duration-300'
                                style={{ width: `${percent}%` }}
                            />
                            <span className='absolute inset-0 flex items-center justify-center text-[10px] font-medium mix-blend-difference'>
                                {percent}%
                            </span>
                        </div>
                    )}
                    {!isIndeterminate && (
                        <span className='text-muted-foreground shrink-0 text-[10px]'>
                            {formatBytes(transfer.transferredBytes)} /{' '}
                            {formatBytes(transfer.totalBytes)}
                            {transfer.speedBps
                                ? ` · ${formatSpeed(transfer.speedBps)}`
                                : ''}
                        </span>
                    )}
                </>
            )}
            {isDone && !isIndeterminate && (
                <span className='text-muted-foreground ml-auto shrink-0 text-[10px]'>
                    {formatBytes(transfer.totalBytes)}
                </span>
            )}
            {isFailed && (
                <span className='text-muted-foreground ml-auto shrink-0 text-[10px]'>
                    {formatBytes(transfer.transferredBytes)}
                    {transfer.error ? ` · ${transfer.error}` : ''}
                </span>
            )}
            <div className='flex shrink-0 items-center gap-1'>
                {isDone && (
                    <Badge variant='default' className='h-5 px-1 text-[10px]'>
                        Done
                    </Badge>
                )}
                {transfer.status === 'failed' && (
                    <Badge
                        variant='destructive'
                        className='h-5 px-1 text-[10px]'
                    >
                        Failed
                    </Badge>
                )}
                {transfer.status === 'cancelled' && (
                    <Badge variant='outline' className='h-5 px-1 text-[10px]'>
                        Cancelled
                    </Badge>
                )}
                {transfer.status === 'queued' && (
                    <Badge variant='secondary' className='h-5 px-1 text-[10px]'>
                        Queued
                    </Badge>
                )}
                {isRunning && (
                    <Button
                        variant='ghost'
                        size='icon'
                        className='size-5'
                        onClick={() => onCancel(transfer.id)}
                    >
                        <XIcon className='size-3' />
                    </Button>
                )}
                {isFailed && (
                    <Button
                        variant='ghost'
                        size='icon'
                        className='size-5'
                        onClick={() => onRetry(transfer.id)}
                    >
                        <RotateCcwIcon className='size-3' />
                    </Button>
                )}
            </div>
        </div>
    );
});

interface EditSessionItemProps {
    session: EditSessionInfo;
    onCancel: (editId: string) => void;
    onReopen: (editId: string) => void;
}

const EditSessionItem = memo(function EditSessionItem({
    session,
    onCancel,
    onReopen,
}: EditSessionItemProps) {
    const name = session.remotePath.split('/').pop() || session.remotePath;

    return (
        <div className='flex items-center gap-2 px-2 py-1.5'>
            <FileEditIcon
                className={cn('size-3.5 shrink-0', {
                    'text-muted-foreground': !session.editorRunning,
                })}
            />
            <span className='max-w-40 min-w-0 shrink truncate text-xs font-medium'>
                {name}
            </span>
            <Badge
                variant={session.editorRunning ? 'default' : 'outline'}
                className='h-5 px-1 text-[10px]'
            >
                {session.editorRunning ? 'Running' : 'Stopped'}
            </Badge>
            <div className='flex shrink-0 items-center gap-1'>
                <Button
                    variant='ghost'
                    size='icon'
                    className='size-5'
                    onClick={() => onReopen(session.editId)}
                >
                    <FolderOpenIcon className='size-3' />
                </Button>
                <Button
                    variant='ghost'
                    size='icon'
                    className='size-5'
                    onClick={() => onCancel(session.editId)}
                >
                    <XIcon className='size-3' />
                </Button>
            </div>
        </div>
    );
});

interface TransferPanelProps {
    sessionId: string;
}

export function TransferPanel({ sessionId }: TransferPanelProps) {
    const transfers = useTransferStore((s) => s.transfers);
    const cancelTransfer = useTransferStore((s) => s.cancelTransfer);
    const retryTransfer = useTransferStore((s) => s.retryTransfer);
    const clearCompleted = useTransferStore((s) => s.clearCompleted);
    const editSessions = useEditSessionStore((s) => s.sessions);
    const removeEditSession = useEditSessionStore((s) => s.removeSession);

    const sessionTransfers = useMemo(() => {
        return Object.values(transfers).filter(
            (t) => t.sessionId === sessionId,
        );
    }, [transfers, sessionId]);

    const sessionEditSessions = useMemo(() => {
        return Object.values(editSessions).filter(
            (s) => s.sessionId === sessionId,
        );
    }, [editSessions, sessionId]);

    const activeCount = sessionTransfers.filter(
        (t) => t.status === 'running' || t.status === 'queued',
    ).length;

    const handleCancelEdit = useCallback(
        async (editId: string) => {
            const { stopEditFile } = await import('@/lib/ipc');
            await stopEditFile(editId);
            removeEditSession(editId);
        },
        [removeEditSession],
    );

    const handleReopenEdit = useCallback(async (editId: string) => {
        const { reopenEditFile } = await import('@/lib/ipc');
        await reopenEditFile(editId);
    }, []);

    if (sessionTransfers.length === 0 && sessionEditSessions.length === 0)
        return null;

    return (
        <div className='bg-muted/30 max-h-48 overflow-y-auto'>
            {sessionTransfers.length > 0 && (
                <Collapsible defaultOpen>
                    <div className='flex items-center gap-2 px-2 py-1'>
                        <CollapsibleTrigger asChild>
                            <Button
                                variant='ghost'
                                size='icon'
                                className='size-6'
                            >
                                <ChevronDownIcon data-icon className='size-3' />
                            </Button>
                        </CollapsibleTrigger>
                        <span className='text-xs font-medium'>
                            Transfers ({activeCount} active)
                        </span>
                        <Button
                            variant='ghost'
                            size='sm'
                            className='ml-auto h-6 text-xs'
                            onClick={() => clearCompleted()}
                        >
                            Clear done
                        </Button>
                    </div>
                    <CollapsibleContent>
                        {sessionTransfers.map((transfer, i) => (
                            <div key={transfer.id}>
                                {i > 0 && <Separator />}
                                <TransferItem
                                    transfer={transfer}
                                    onCancel={cancelTransfer}
                                    onRetry={retryTransfer}
                                />
                            </div>
                        ))}
                    </CollapsibleContent>
                </Collapsible>
            )}
            {sessionEditSessions.length > 0 && (
                <Collapsible defaultOpen>
                    <div className='flex items-center gap-2 px-2 py-1'>
                        <CollapsibleTrigger asChild>
                            <Button
                                variant='ghost'
                                size='icon'
                                className='size-6'
                            >
                                <ChevronDownIcon data-icon className='size-3' />
                            </Button>
                        </CollapsibleTrigger>
                        <span className='text-xs font-medium'>
                            Edit Sessions ({sessionEditSessions.length})
                        </span>
                    </div>
                    <CollapsibleContent>
                        {sessionEditSessions.map((session, i) => (
                            <div key={session.editId}>
                                {i > 0 && <Separator />}
                                <EditSessionItem
                                    session={session}
                                    onCancel={handleCancelEdit}
                                    onReopen={handleReopenEdit}
                                />
                            </div>
                        ))}
                    </CollapsibleContent>
                </Collapsible>
            )}
        </div>
    );
}
