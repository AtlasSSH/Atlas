import { memo, useMemo, useCallback, useEffect, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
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
    Trash2Icon,
    CheckCircle2Icon,
    XCircleIcon,
    BanIcon,
} from 'lucide-react';
import { useTransferStore } from '@/stores/transferStore';
import { useEditSessionStore } from '@/stores/editSessionStore';
import { cn } from '@/lib/utils';
import { Spinner } from '@/components/ui/spinner';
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

function formatEta(secs: number | null): string {
    if (!secs || secs <= 0) return '';
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function AnimatedNumber({
    value,
    format,
}: {
    value: number;
    format: (v: number) => string;
}) {
    const [display, setDisplay] = useState(value);
    const displayRef = useRef(value);

    useEffect(() => {
        const obj = { val: displayRef.current };
        const tween = gsap.to(obj, {
            val: value,
            duration: 0.4,
            ease: 'power2.out',
            overwrite: true,
            onUpdate: () => {
                displayRef.current = obj.val;
                setDisplay(obj.val);
            },
        });
        return () => {
            tween.kill();
        };
    }, [value]);

    return <>{format(display)}</>;
}

const RADIUS = 8;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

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

    const ringRef = useRef<SVGCircleElement>(null);

    useEffect(() => {
        if (!ringRef.current || isIndeterminate) return;
        const ctx = gsap.context(() => {
            gsap.to(ringRef.current, {
                strokeDashoffset: CIRCUMFERENCE * (1 - percent / 100),
                duration: 0.4,
                ease: 'power2.out',
            });
        });
        return () => ctx.revert();
    }, [percent, isIndeterminate]);

    useEffect(() => {
        if (!isIndeterminate || !ringRef.current) return;
        const ctx = gsap.context(() => {
            const tl = gsap.timeline({ repeat: -1, yoyo: true });
            tl.fromTo(
                ringRef.current,
                { strokeDashoffset: CIRCUMFERENCE * 0.75 },
                {
                    strokeDashoffset: CIRCUMFERENCE * 0.25,
                    duration: 1,
                    ease: 'power1.inOut',
                },
            );
        });
        return () => ctx.revert();
    }, [isIndeterminate]);

    const tooltipContent = (
        <TooltipContent
            side='top'
            className='flex flex-col items-start gap-1.5 text-left'
        >
            <span className='font-medium'>{name}</span>
            <div className='text-muted-foreground flex flex-col gap-0.5 whitespace-nowrap tabular-nums'>
                {!isIndeterminate && (
                    <span className='tabular-nums'>
                        <AnimatedNumber
                            value={percent}
                            format={(v) => `${Math.round(v)}%`}
                        />
                        {' · '}
                        <AnimatedNumber
                            value={transfer.transferredBytes}
                            format={formatBytes}
                        />{' '}
                        / {formatBytes(transfer.totalBytes)}
                    </span>
                )}
                {isIndeterminate && (
                    <span>{transfer.label || 'Working...'}</span>
                )}
                {transfer.speedBps ? (
                    <span>
                        <AnimatedNumber
                            value={transfer.speedBps}
                            format={formatSpeed}
                        />
                    </span>
                ) : null}
                {transfer.etaSecs ? (
                    <span>
                        ETA{' '}
                        <AnimatedNumber
                            value={transfer.etaSecs}
                            format={formatEta}
                        />
                    </span>
                ) : null}
            </div>
            {transfer.error ? (
                <span className='text-destructive'>{transfer.error}</span>
            ) : null}
        </TooltipContent>
    );

    return (
        <div
            className={cn(
                'group animate-in fade-in slide-in-from-bottom-1 flex items-center gap-2 px-2 py-1.5 transition-colors duration-200',
                'hover:bg-muted/40',
            )}
        >
            <Icon
                className={cn(
                    'size-3.5 shrink-0 transition-colors duration-200',
                    {
                        'text-muted-foreground': isDone,
                        'text-destructive': transfer.status === 'failed',
                        'text-primary': isRunning,
                    },
                )}
            />
            <span className='min-w-0 shrink truncate text-xs font-medium'>
                {name}
            </span>

            <div className='ml-auto flex shrink-0 items-center gap-2'>
                {isRunning && transfer.direction === 'compress' && (
                    <div className='flex size-5 shrink-0 items-center justify-center'>
                        <Spinner className='text-primary size-3.5' />
                    </div>
                )}

                {isRunning && transfer.direction !== 'compress' && (
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <div className='relative size-5 shrink-0 cursor-default'>
                                <svg
                                    className='size-5 -rotate-90'
                                    viewBox='0 0 20 20'
                                >
                                    <circle
                                        cx='10'
                                        cy='10'
                                        r={RADIUS}
                                        fill='none'
                                        strokeWidth='2'
                                        className='text-muted stroke-current'
                                    />
                                    <circle
                                        ref={ringRef}
                                        cx='10'
                                        cy='10'
                                        r={RADIUS}
                                        fill='none'
                                        strokeWidth='2'
                                        strokeLinecap='round'
                                        className='text-primary stroke-current'
                                        strokeDasharray={CIRCUMFERENCE}
                                        strokeDashoffset={
                                            isIndeterminate
                                                ? CIRCUMFERENCE * 0.75
                                                : CIRCUMFERENCE *
                                                  (1 - percent / 100)
                                        }
                                    />
                                </svg>
                                {!isIndeterminate && (
                                    <span className='absolute inset-0 flex items-center justify-center text-[8px] font-medium tabular-nums'>
                                        <AnimatedNumber
                                            value={percent}
                                            format={(v) => `${Math.round(v)}`}
                                        />
                                    </span>
                                )}
                            </div>
                        </TooltipTrigger>
                        {tooltipContent}
                    </Tooltip>
                )}

                {isDone && (
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <CheckCircle2Icon
                                data-icon
                                className={cn(
                                    'animate-in fade-in zoom-in-95 size-3.5 shrink-0 text-emerald-500 duration-200',
                                )}
                            />
                        </TooltipTrigger>
                        <TooltipContent
                            side='top'
                            className='flex flex-col items-start gap-0.5 text-left'
                        >
                            <span className='font-medium'>{name}</span>
                            <span>{formatBytes(transfer.totalBytes)}</span>
                        </TooltipContent>
                    </Tooltip>
                )}

                {transfer.status === 'failed' && (
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <XCircleIcon
                                data-icon
                                className={cn(
                                    'animate-in fade-in slide-in-from-right-1 text-destructive size-3.5 shrink-0 duration-200',
                                )}
                            />
                        </TooltipTrigger>
                        <TooltipContent
                            side='top'
                            className='flex flex-col gap-0.5'
                        >
                            <span className='font-medium'>{name}</span>
                            <span>
                                {formatBytes(transfer.transferredBytes)}
                            </span>
                            {transfer.error ? (
                                <span className='text-destructive'>
                                    {transfer.error}
                                </span>
                            ) : null}
                        </TooltipContent>
                    </Tooltip>
                )}

                {transfer.status === 'cancelled' && (
                    <BanIcon
                        data-icon
                        className={cn(
                            'animate-in fade-in text-muted-foreground size-3.5 shrink-0 duration-150',
                        )}
                    />
                )}

                <div className='flex shrink-0 items-center gap-1'>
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
                            className='size-5 opacity-0 transition-opacity duration-150 group-hover:opacity-100'
                            onClick={() => onRetry(transfer.id)}
                        >
                            <RotateCcwIcon className='size-3' />
                        </Button>
                    )}
                </div>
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
        <div
            className={cn(
                'group animate-in fade-in slide-in-from-bottom-1 flex items-center gap-2 px-2 py-1.5 transition-colors duration-200',
                'hover:bg-muted/40',
            )}
        >
            <FileEditIcon
                className={cn(
                    'size-3.5 shrink-0 transition-colors duration-200',
                    {
                        'text-muted-foreground': !session.editorRunning,
                        'text-primary': session.editorRunning,
                    },
                )}
            />
            <span className='min-w-0 flex-1 shrink truncate text-xs font-medium'>
                {name}
            </span>
            <Badge
                variant={session.editorRunning ? 'default' : 'outline'}
                className={cn(
                    'h-5 px-1 text-[10px]',
                    session.editorRunning
                        ? 'animate-in fade-in zoom-in-95 duration-200'
                        : 'animate-in fade-in duration-150',
                )}
            >
                {session.editorRunning ? 'Running' : 'Stopped'}
            </Badge>
            <div className='flex shrink-0 items-center gap-1'>
                <Button
                    variant='ghost'
                    size='icon'
                    className='size-5 opacity-0 transition-opacity duration-150 group-hover:opacity-100'
                    onClick={() => onReopen(session.editId)}
                >
                    <FolderOpenIcon className='size-3' />
                </Button>
                <Button
                    variant='ghost'
                    size='icon'
                    className='size-5 opacity-0 transition-opacity duration-150 group-hover:opacity-100'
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

    const activeTransfers = useMemo(
        () =>
            sessionTransfers.filter(
                (t) => t.status === 'running' || t.status === 'queued',
            ),
        [sessionTransfers],
    );

    const finishedTransfers = useMemo(
        () =>
            sessionTransfers.filter(
                (t) =>
                    t.status === 'completed' ||
                    t.status === 'failed' ||
                    t.status === 'cancelled',
            ),
        [sessionTransfers],
    );

    const hasCompleted = finishedTransfers.length > 0;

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
        <div className='bg-muted/30 max-h-48 overflow-y-auto border-t'>
            {sessionTransfers.length > 0 && (
                <Collapsible defaultOpen>
                    <div className='flex items-center gap-2 px-2 py-1'>
                        <CollapsibleTrigger asChild>
                            <Button
                                variant='ghost'
                                size='icon'
                                className='size-6'
                            >
                                <ChevronDownIcon
                                    data-icon
                                    className='size-3 transition-transform duration-200 data-[state=closed]:-rotate-90'
                                />
                            </Button>
                        </CollapsibleTrigger>
                        <span className='text-xs font-medium'>
                            Transfers ({activeCount} active)
                        </span>
                        {hasCompleted && (
                            <Button
                                variant='ghost'
                                size='sm'
                                className='ml-auto h-6 text-xs'
                                onClick={() => clearCompleted()}
                            >
                                <Trash2Icon data-icon='inline-start' />
                                Clear done
                            </Button>
                        )}
                    </div>
                    <CollapsibleContent className='data-[state=open]:animate-in data-[state=open]:fade-in data-[state=open]:slide-in-from-top-2 data-[state=closed]:animate-out data-[state=closed]:fade-out data-[state=closed]:slide-out-to-top-2 duration-200'>
                        {activeTransfers.map((transfer, i) => (
                            <div key={transfer.id}>
                                {i > 0 && <Separator />}
                                <TransferItem
                                    transfer={transfer}
                                    onCancel={cancelTransfer}
                                    onRetry={retryTransfer}
                                />
                            </div>
                        ))}
                        {activeTransfers.length > 0 &&
                            finishedTransfers.length > 0 && (
                                <Separator className='bg-border/50 my-0.5' />
                            )}
                        {finishedTransfers.map((transfer, i) => (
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
                                <ChevronDownIcon
                                    data-icon
                                    className='size-3 transition-transform duration-200 data-[state=closed]:-rotate-90'
                                />
                            </Button>
                        </CollapsibleTrigger>
                        <span className='text-xs font-medium'>
                            Edit Sessions ({sessionEditSessions.length})
                        </span>
                    </div>
                    <CollapsibleContent className='data-[state=open]:animate-in data-[state=open]:fade-in data-[state=open]:slide-in-from-top-2 data-[state=closed]:animate-out data-[state=closed]:fade-out data-[state=closed]:slide-out-to-top-2 duration-200'>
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
