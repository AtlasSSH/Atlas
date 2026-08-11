import { memo, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import { Spinner } from '@/components/ui/spinner';
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { XIcon, RotateCcwIcon, ChevronDownIcon } from 'lucide-react';
import { useTransferStore } from '@/stores/transferStore';
import type { TransferMeta } from '@/types/domain';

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
    const name = transfer.remotePath.split('/').pop() || transfer.remotePath;

    return (
        <div className='flex flex-col gap-1.5 px-2 py-2'>
            <div className='flex items-center gap-2'>
                <span className='truncate text-xs font-medium'>
                    {transfer.direction === 'upload' ? 'Upload:' : 'Download:'}{' '}
                    {name}
                </span>
                <div className='ml-auto flex shrink-0 items-center gap-1'>
                    {transfer.status === 'completed' && (
                        <Badge
                            variant='default'
                            className='h-5 px-1 text-[10px]'
                        >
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
                        <Badge
                            variant='outline'
                            className='h-5 px-1 text-[10px]'
                        >
                            Cancelled
                        </Badge>
                    )}
                    {transfer.status === 'queued' && (
                        <Badge
                            variant='secondary'
                            className='h-5 px-1 text-[10px]'
                        >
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
                    {(transfer.status === 'failed' ||
                        transfer.status === 'cancelled') && (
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
            {isRunning && (
                <div className='flex items-center gap-2'>
                    {transfer.totalBytes === null && (
                        <Spinner className='size-3' />
                    )}
                    <Progress value={percent} className='h-1.5 flex-1' />
                    <span className='text-muted-foreground shrink-0 text-[10px]'>
                        {formatBytes(transfer.transferredBytes)}
                        {transfer.totalBytes
                            ? ` / ${formatBytes(transfer.totalBytes)}`
                            : ''}
                        {transfer.speedBps
                            ? ` — ${formatSpeed(transfer.speedBps)}`
                            : ''}
                    </span>
                </div>
            )}
            {(transfer.status === 'completed' ||
                transfer.status === 'failed') && (
                <div className='text-muted-foreground text-[10px]'>
                    {formatBytes(transfer.transferredBytes)}
                    {transfer.totalBytes
                        ? ` / ${formatBytes(transfer.totalBytes)}`
                        : ''}
                    {transfer.error ? ` — ${transfer.error}` : ''}
                </div>
            )}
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

    const sessionTransfers = useMemo(() => {
        return Object.values(transfers).filter(
            (t) => t.sessionId === sessionId,
        );
    }, [transfers, sessionId]);

    const activeCount = sessionTransfers.filter(
        (t) => t.status === 'running' || t.status === 'queued',
    ).length;

    if (sessionTransfers.length === 0) return null;

    return (
        <Collapsible
            defaultOpen
            className='bg-muted/30 max-h-48 overflow-y-auto'
        >
            <div className='flex items-center gap-2 px-2 py-1'>
                <CollapsibleTrigger asChild>
                    <Button variant='ghost' size='icon' className='size-6'>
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
    );
}
