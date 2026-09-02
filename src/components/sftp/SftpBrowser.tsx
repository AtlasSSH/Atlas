import {
    useState,
    useEffect,
    useCallback,
    useMemo,
    memo,
    useRef,
    Fragment,
} from 'react';
import { gsap } from 'gsap';
import { useColumnResize } from '@/hooks/useColumnResize';
import { useRubberBandSelect } from '@/hooks/useRubberBandSelect';
import { useEditSessionEvents } from '@/hooks/useEditSessionEvents';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
    Empty,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from '@/components/ui/empty';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuGroup,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuSub,
    ContextMenuSubContent,
    ContextMenuSubTrigger,
    ContextMenuTrigger,
} from '@/components/ui/context-menu';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
    DropdownMenu,
    DropdownMenuTrigger,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuGroup,
} from '@/components/ui/dropdown-menu';
import {
    Breadcrumb,
    BreadcrumbList,
    BreadcrumbItem,
    BreadcrumbLink,
    BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import {
    FolderIcon,
    FileIcon,
    FolderTreeIcon,
    RefreshCwIcon,
    ArrowUpIcon,
    FolderPlusIcon,
    FilePlusIcon,
    UploadIcon,
    DownloadIcon,
    PencilIcon,
    SquarePenIcon,
    TrashIcon,
    EyeIcon,
    PinIcon,
    PlusIcon,
    XIcon,
    FileArchiveIcon,
    ArchiveIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import {
    listSftpDirectory,
    getSftpHomeDirectory,
    createRemoteDirectory,
    createRemoteFile,
    deleteRemotePaths,
    cancelDeleteOperation,
    renameRemoteFile,
    uploadFile,
    downloadFile,
    editRemoteFile,
    statRemoteFile,
    pickLocalFile,
    pickLocalFolder,
    walkLocalDirectory,
    extractRemoteArchive,
    compressRemotePath,
    compressRemotePaths,
} from '@/lib/ipc';
import { useSettingsStore } from '@/stores/settingsStore';
import { useSftpStore } from '@/stores/sftpStore';
import { extractErrorMessage } from '@/lib/errors';
import type {
    FileEntry,
    ColumnWidths,
    ServerProfile,
    LocalFileEntry,
    PinnedPath,
} from '@/types/domain';
import { getServerProfile, updateServerProfile } from '@/lib/ipc';
import { TransferPanel } from '@/components/sftp/TransferPanel';
import { ResizeHandle } from '@/components/sftp/ResizeHandle';
import { useDragDropUpload } from '@/hooks/useDragDropUpload';
import { useDragOutDownload } from '@/hooks/useDragOutDownload';
import { useDragInternalMove } from '@/hooks/useDragInternalMove';
import { useTransferStore } from '@/stores/transferStore';
import { listen } from '@tauri-apps/api/event';
import { EVENT_NAMES } from '@/lib/events';
import type {
    EditErrorEvent,
    EditStoppedEvent,
    EditTransferStartedEvent,
    TransferCompleteEvent,
    SftpDragEndedItem,
} from '@/types/events';

const EMPTY_PATHS: string[] = [];

interface UploadItem {
    localPath: string;
    remotePath: string;
    name: string;
    isDir: boolean;
}

interface PendingUpload {
    items: UploadItem[];
    conflicts: UploadItem[];
}

interface PendingMove {
    items: SftpDragEndedItem[];
    targetFolder: string;
    conflicts: SftpDragEndedItem[];
}

function formatBytes(bytes: number | null): string {
    if (bytes === null || bytes === undefined) return '-';
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    const val = bytes / Math.pow(k, i);
    return `${val.toFixed(i === 0 ? 0 : 1)} ${sizes[i]}`;
}

function formatDate(iso: string | null): string {
    if (!iso) return '-';
    const d = new Date(iso);
    return d.toLocaleString();
}

function shortenPath(path: string): string {
    const segments = path.split('/').filter(Boolean);
    if (segments.length <= 3) return path;
    return `/${segments[0]}/.../${segments.slice(-2).join('/')}`;
}

const ARCHIVE_EXTENSIONS = [
    '.zip',
    '.tar',
    '.tar.gz',
    '.tgz',
    '.tar.bz2',
    '.tbz2',
    '.tar.xz',
    '.txz',
];

function isArchiveFile(name: string): boolean {
    const lower = name.toLowerCase();
    return ARCHIVE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

interface FileRowProps {
    entry: FileEntry;
    index: number;
    isSelected: boolean;
    isDropTarget: boolean;
    selectedCount: number;
    onOpen: (entry: FileEntry) => void;
    onDownload: (entry: FileEntry) => void;
    onEdit: (entry: FileEntry) => void;
    onExtract: (entry: FileEntry) => void;
    onCompress: (entry: FileEntry, format: string) => void;
    onBatchCompress: (format: string) => void;
    onBatchDownload: () => void;
    onRename: (entry: FileEntry) => void;
    onDelete: (entry: FileEntry) => void;
    onBatchDelete: () => void;
    onSelect: (entry: FileEntry, index: number, e: React.MouseEvent) => void;
    onDragStart: (e: React.DragEvent, entryPath: string) => void;
    onNewFolder: () => void;
    onNewFile: () => void;
    onUpload: () => void;
    onRefresh: () => void;
}

const FileRow = memo(function FileRow({
    entry,
    index,
    isSelected,
    isDropTarget,
    selectedCount,
    onOpen,
    onDownload,
    onEdit,
    onExtract,
    onCompress,
    onBatchCompress,
    onBatchDownload,
    onRename,
    onDelete,
    onBatchDelete,
    onSelect,
    onDragStart,
    onNewFolder,
    onNewFile,
    onUpload,
    onRefresh,
}: FileRowProps) {
    const Icon = entry.isDir
        ? FolderIcon
        : entry.isSymlink
          ? FileIcon
          : FileIcon;

    const showBatchActions = isSelected && selectedCount > 1;

    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>
                <TableRow
                    data-row-index={index}
                    data-row-path={entry.path}
                    data-folder-path={entry.isDir ? entry.path : undefined}
                    draggable
                    onDragStart={(e) => onDragStart(e, entry.path)}
                    className={cn('cursor-pointer select-none', {
                        'bg-primary/10': isSelected,
                        'bg-primary/20': isDropTarget,
                    })}
                    onClick={(e) => onSelect(entry, index, e)}
                    onDoubleClick={() =>
                        entry.isDir ? onOpen(entry) : onEdit(entry)
                    }
                >
                    <TableCell className='px-2 py-1'>
                        <div className='flex items-center gap-2'>
                            <Icon
                                className={cn('size-3.5 shrink-0', {
                                    'text-sky-500': entry.isDir,
                                    'text-muted-foreground': !entry.isDir,
                                })}
                            />
                            <span
                                className='truncate text-xs'
                                role='button'
                                tabIndex={0}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (entry.isDir) onOpen(entry);
                                    else onEdit(entry);
                                }}
                                onKeyDown={(e) => {
                                    if (e.key !== 'Enter') return;
                                    if (entry.isDir) onOpen(entry);
                                    else onEdit(entry);
                                }}
                            >
                                {entry.name}
                            </span>
                        </div>
                    </TableCell>
                    <TableCell className='text-muted-foreground truncate px-2 py-1 text-xs'>
                        {formatBytes(entry.size)}
                    </TableCell>
                    <TableCell className='text-muted-foreground truncate px-2 py-1 text-xs'>
                        {formatDate(entry.modified)}
                    </TableCell>
                    <TableCell className='text-muted-foreground truncate px-2 py-1 text-xs'>
                        {entry.permissions ?? '-'}
                    </TableCell>
                </TableRow>
            </ContextMenuTrigger>
            <ContextMenuContent>
                {showBatchActions ? (
                    <>
                        <ContextMenuGroup>
                            <ContextMenuItem onClick={onBatchDownload}>
                                <DownloadIcon data-icon='inline-start' />
                                Download {selectedCount} selected
                            </ContextMenuItem>
                            <ContextMenuSub>
                                <ContextMenuSubTrigger>
                                    <ArchiveIcon data-icon='inline-start' />
                                    Compress {selectedCount} selected
                                </ContextMenuSubTrigger>
                                <ContextMenuSubContent>
                                    <ContextMenuItem
                                        onClick={() => onBatchCompress('zip')}
                                    >
                                        ZIP (.zip)
                                    </ContextMenuItem>
                                    <ContextMenuItem
                                        onClick={() =>
                                            onBatchCompress('tar.gz')
                                        }
                                    >
                                        Tar.gz (.tar.gz)
                                    </ContextMenuItem>
                                    <ContextMenuItem
                                        onClick={() => onBatchCompress('tar')}
                                    >
                                        Tar (.tar)
                                    </ContextMenuItem>
                                </ContextMenuSubContent>
                            </ContextMenuSub>
                        </ContextMenuGroup>
                        <ContextMenuSeparator />
                        <ContextMenuGroup>
                            <ContextMenuItem
                                variant='destructive'
                                onClick={onBatchDelete}
                            >
                                <TrashIcon data-icon='inline-start' />
                                Delete {selectedCount} selected
                            </ContextMenuItem>
                        </ContextMenuGroup>
                        <ContextMenuSeparator />
                        <ContextMenuGroup>
                            <ContextMenuItem onClick={onNewFolder}>
                                <FolderPlusIcon data-icon='inline-start' />
                                New Folder
                            </ContextMenuItem>
                            <ContextMenuItem onClick={onNewFile}>
                                <FilePlusIcon data-icon='inline-start' />
                                New File
                            </ContextMenuItem>
                            <ContextMenuItem onClick={onUpload}>
                                <UploadIcon data-icon='inline-start' />
                                Upload
                            </ContextMenuItem>
                        </ContextMenuGroup>
                        <ContextMenuSeparator />
                        <ContextMenuGroup>
                            <ContextMenuItem onClick={onRefresh}>
                                <RefreshCwIcon data-icon='inline-start' />
                                Refresh
                            </ContextMenuItem>
                        </ContextMenuGroup>
                    </>
                ) : (
                    <>
                        <ContextMenuGroup>
                            {entry.isDir && (
                                <ContextMenuItem onClick={() => onOpen(entry)}>
                                    <EyeIcon data-icon='inline-start' />
                                    Open
                                </ContextMenuItem>
                            )}
                            <ContextMenuItem onClick={() => onDownload(entry)}>
                                <DownloadIcon data-icon='inline-start' />
                                Download
                            </ContextMenuItem>
                            {!entry.isDir && (
                                <ContextMenuItem onClick={() => onEdit(entry)}>
                                    <SquarePenIcon data-icon='inline-start' />
                                    Edit
                                </ContextMenuItem>
                            )}
                            {!entry.isDir && isArchiveFile(entry.name) && (
                                <ContextMenuItem
                                    onClick={() => onExtract(entry)}
                                >
                                    <FileArchiveIcon data-icon='inline-start' />
                                    Extract Here
                                </ContextMenuItem>
                            )}
                            <ContextMenuSub>
                                <ContextMenuSubTrigger>
                                    <ArchiveIcon data-icon='inline-start' />
                                    Compress
                                </ContextMenuSubTrigger>
                                <ContextMenuSubContent>
                                    <ContextMenuItem
                                        onClick={() => onCompress(entry, 'zip')}
                                    >
                                        ZIP (.zip)
                                    </ContextMenuItem>
                                    <ContextMenuItem
                                        onClick={() =>
                                            onCompress(entry, 'tar.gz')
                                        }
                                    >
                                        Tar.gz (.tar.gz)
                                    </ContextMenuItem>
                                    <ContextMenuItem
                                        onClick={() => onCompress(entry, 'tar')}
                                    >
                                        Tar (.tar)
                                    </ContextMenuItem>
                                </ContextMenuSubContent>
                            </ContextMenuSub>
                            <ContextMenuItem onClick={() => onRename(entry)}>
                                <PencilIcon data-icon='inline-start' />
                                Rename
                            </ContextMenuItem>
                        </ContextMenuGroup>
                        <ContextMenuSeparator />
                        <ContextMenuGroup>
                            <ContextMenuItem
                                variant='destructive'
                                onClick={() => onDelete(entry)}
                            >
                                <TrashIcon data-icon='inline-start' />
                                Delete
                            </ContextMenuItem>
                        </ContextMenuGroup>
                        <ContextMenuSeparator />
                        <ContextMenuGroup>
                            <ContextMenuItem onClick={onNewFolder}>
                                <FolderPlusIcon data-icon='inline-start' />
                                New Folder
                            </ContextMenuItem>
                            <ContextMenuItem onClick={onNewFile}>
                                <FilePlusIcon data-icon='inline-start' />
                                New File
                            </ContextMenuItem>
                            <ContextMenuItem onClick={onUpload}>
                                <UploadIcon data-icon='inline-start' />
                                Upload
                            </ContextMenuItem>
                        </ContextMenuGroup>
                        <ContextMenuSeparator />
                        <ContextMenuGroup>
                            <ContextMenuItem onClick={onRefresh}>
                                <RefreshCwIcon data-icon='inline-start' />
                                Refresh
                            </ContextMenuItem>
                        </ContextMenuGroup>
                    </>
                )}
            </ContextMenuContent>
        </ContextMenu>
    );
});

interface SftpBrowserProps {
    sessionId: string;
    profileId: string | null;
    compact?: boolean;
}

export function SftpBrowser({
    sessionId,
    profileId,
    compact = false,
}: SftpBrowserProps) {
    const profileRef = useRef<ServerProfile | null>(null);
    const [columnWidths, setColumnWidths] = useState<ColumnWidths | null>(null);
    const [pinnedPaths, setPinnedPaths] = useState<PinnedPath[]>([]);
    const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEditSessionEvents(sessionId);

    useEffect(() => {
        if (!profileId) {
            profileRef.current = null;
            setColumnWidths(null);
            setPinnedPaths([]);
            return;
        }
        let cancelled = false;
        getServerProfile(profileId)
            .then((profile) => {
                if (cancelled) return;
                profileRef.current = profile;
                setColumnWidths(profile.sftpPrefs.columnWidths ?? null);
                setPinnedPaths(profile.sftpPrefs.pinnedPaths ?? []);
            })
            .catch(() => {
                if (cancelled) return;
                profileRef.current = null;
                setColumnWidths(null);
                setPinnedPaths([]);
            });
        return () => {
            cancelled = true;
        };
    }, [profileId]);

    const saveWidths = useCallback(
        (widths: ColumnWidths) => {
            if (!profileId || !profileRef.current) return;
            if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
            saveTimerRef.current = setTimeout(async () => {
                const profile = profileRef.current;
                if (!profile) return;
                try {
                    const updated = await updateServerProfile(profileId, {
                        ...profile,
                        sftpPrefs: {
                            ...profile.sftpPrefs,
                            columnWidths: widths,
                        },
                    });
                    profileRef.current = updated;
                } catch {
                    // Save failed — keep in-memory widths
                }
            }, 300);
        },
        [profileId],
    );

    const { widths, handleMouseDown, handleDoubleClick } = useColumnResize(
        columnWidths,
        saveWidths,
    );
    const hasWidths =
        (widths.name ??
            widths.size ??
            widths.modified ??
            widths.permissions) !== null;
    const [currentPath, setCurrentPath] = useState(
        () => useSftpStore.getState().getPaths(sessionId)[0] ?? '',
    );
    const [inputPath, setInputPath] = useState(
        () => useSftpStore.getState().getPaths(sessionId)[0] ?? '',
    );
    const [entries, setEntries] = useState<FileEntry[]>(() => {
        const cachedPath = useSftpStore.getState().getPaths(sessionId)[0] ?? '';
        return cachedPath
            ? (useSftpStore.getState().getCachedDir(sessionId, cachedPath) ??
                  [])
            : [];
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [renameTarget, setRenameTarget] = useState<FileEntry | null>(null);
    const [renameValue, setRenameValue] = useState('');

    const [compressFormat, setCompressFormat] = useState<string | null>(null);
    const [compressArchiveName, setCompressArchiveName] = useState('');

    const [deleteTargets, setDeleteTargets] = useState<FileEntry[]>([]);
    const [deleteLoading, setDeleteLoading] = useState(false);

    const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
    const lastClickedIndex = useRef<number | null>(null);
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const dropZoneRef = useRef<HTMLDivElement>(null);

    const [mkdirDialogOpen, setMkdirDialogOpen] = useState(false);
    const [mkdirValue, setMkdirValue] = useState('');

    const [newFileDialogOpen, setNewFileDialogOpen] = useState(false);
    const [newFileValue, setNewFileValue] = useState('');
    const [newFileError, setNewFileError] = useState<string | null>(null);

    const [pendingUpload, setPendingUpload] = useState<PendingUpload | null>(
        null,
    );
    const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
    const internalDragInProgress = useRef(false);

    const sftpSettings = useSettingsStore((s) => s.settings.sftp);
    const inputRef = useRef<HTMLInputElement>(null);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const conflictListRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!pendingUpload || !conflictListRef.current) return;
        const ctx = gsap.context(() => {
            gsap.from('.conflict-row', {
                opacity: 0,
                x: -12,
                stagger: 0.05,
                duration: 0.2,
                ease: 'power2.out',
            });
        }, conflictListRef);
        return () => ctx.revert();
    }, [pendingUpload]);

    const fetchDir = useCallback(
        async (path: string) => {
            const cached = useSftpStore
                .getState()
                .getCachedDir(sessionId, path);
            if (cached) {
                setEntries(
                    sftpSettings.showHiddenFiles
                        ? cached
                        : cached.filter((e) => !e.isHidden),
                );
                setCurrentPath(path);
                useSftpStore.getState().addPath(sessionId, path);
                setSelectedPaths(new Set());
                lastClickedIndex.current = null;
                return;
            }
            setLoading(true);
            setError(null);
            try {
                const result = await listSftpDirectory(sessionId, path);
                const filtered = sftpSettings.showHiddenFiles
                    ? result
                    : result.filter((e) => !e.isHidden);
                setEntries(filtered);
                useSftpStore.getState().setCachedDir(sessionId, path, filtered);
                setCurrentPath(path);
                useSftpStore.getState().addPath(sessionId, path);
            } catch (e) {
                setError(extractErrorMessage(e));
                setEntries([]);
            } finally {
                setLoading(false);
                setSelectedPaths(new Set());
                lastClickedIndex.current = null;
            }
        },
        [sessionId, sftpSettings.showHiddenFiles],
    );

    const fetchDirRef = useRef(fetchDir);
    fetchDirRef.current = fetchDir;

    useEffect(() => {
        const cachedPath = useSftpStore.getState().getPaths(sessionId)[0];
        if (cachedPath) {
            fetchDirRef.current(cachedPath);
            return;
        }

        let cancelled = false;
        setLoading(true);
        getSftpHomeDirectory(sessionId)
            .then((path) => {
                if (cancelled) return;
                setCurrentPath(path);
                setInputPath(path);
                fetchDirRef.current(path);
            })
            .catch(() => {
                if (cancelled) return;
                setCurrentPath('/');
                setInputPath('/');
                fetchDirRef.current('/');
            });
        return () => {
            cancelled = true;
        };
    }, [sessionId]);

    useEffect(() => {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        if (!inputPath) return;
        if (inputPath === currentPath) return;
        debounceRef.current = setTimeout(() => {
            fetchDir(inputPath);
        }, 300);
        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
        };
    }, [inputPath, currentPath, fetchDir]);

    useEffect(() => {
        setInputPath(currentPath);
    }, [currentPath]);

    const handleOpen = useCallback(
        (entry: FileEntry) => {
            if (entry.isDir) {
                fetchDir(entry.path);
            }
        },
        [fetchDir],
    );

    const parentPath = useMemo(() => {
        if (currentPath === '/') return null;
        const parts = currentPath.replace(/\/$/, '').split('/');
        parts.pop();
        return parts.join('/') || '/';
    }, [currentPath]);

    const handleGoUp = useCallback(() => {
        if (currentPath === '/') return;
        fetchDir(parentPath ?? '/');
    }, [currentPath, parentPath, fetchDir]);

    const handleRefresh = useCallback(() => {
        useSftpStore.getState().clearCachedDir(sessionId, currentPath);
        fetchDir(currentPath);
    }, [fetchDir, currentPath, sessionId]);

    const handlePathSubmit = useCallback(() => {
        if (debounceRef.current) clearTimeout(debounceRef.current);
        fetchDir(inputPath);
    }, [fetchDir, inputPath]);

    const handleBreadcrumbNav = useCallback(
        (path: string) => {
            fetchDir(path);
        },
        [fetchDir],
    );

    const recentPaths = useSftpStore(
        (s) => s.pathHistory[sessionId] ?? EMPTY_PATHS,
    );

    const dropdownPaths = useMemo(
        () => recentPaths.filter((p) => p !== currentPath),
        [recentPaths, currentPath],
    );

    const handleRecentPathSelect = useCallback(
        (path: string) => {
            fetchDir(path);
        },
        [fetchDir],
    );

    const [pinDialogOpen, setPinDialogOpen] = useState(false);
    const [pinLabel, setPinLabel] = useState('');

    const handlePinPath = useCallback(
        async (label: string) => {
            if (!profileId || !profileRef.current || !label.trim()) return;
            const profile = profileRef.current;
            const newPin: PinnedPath = {
                path: currentPath,
                label: label.trim(),
            };
            const existing = profile.sftpPrefs?.pinnedPaths ?? [];
            const updated = existing.some((p) => p.path === currentPath)
                ? existing.map((p) => (p.path === currentPath ? newPin : p))
                : [...existing, newPin];
            const updatedProfile = {
                ...profile,
                sftpPrefs: { ...profile.sftpPrefs, pinnedPaths: updated },
            };
            try {
                const result = await updateServerProfile(
                    profileId,
                    updatedProfile,
                );
                profileRef.current = result;
                setPinnedPaths(result.sftpPrefs?.pinnedPaths ?? []);
                setPinDialogOpen(false);
            } catch (e) {
                setError(extractErrorMessage(e));
            }
        },
        [profileId, currentPath],
    );

    const handleUnpinPath = useCallback(
        async (path: string) => {
            if (!profileId || !profileRef.current) return;
            const profile = profileRef.current;
            const existing = profile.sftpPrefs?.pinnedPaths ?? [];
            const updated = existing.filter((p) => p.path !== path);
            const updatedProfile = {
                ...profile,
                sftpPrefs: { ...profile.sftpPrefs, pinnedPaths: updated },
            };
            try {
                const result = await updateServerProfile(
                    profileId,
                    updatedProfile,
                );
                profileRef.current = result;
                setPinnedPaths(result.sftpPrefs?.pinnedPaths ?? []);
            } catch (e) {
                setError(extractErrorMessage(e));
            }
        },
        [profileId],
    );

    const handleDownload = useCallback(
        async (entry: FileEntry) => {
            if (entry.isDir) return;
            const folder = await pickLocalFolder();
            if (!folder) return;
            const localPath = `${folder}/${entry.name}`;
            try {
                const transferId = await downloadFile(
                    sessionId,
                    entry.path,
                    localPath,
                );
                useTransferStore.getState().addTransfer({
                    id: transferId,
                    sessionId,
                    direction: 'download',
                    localPath,
                    remotePath: entry.path,
                    totalBytes: null,
                    transferredBytes: 0,
                    speedBps: null,
                    etaSecs: null,
                    status: 'queued',
                    error: null,
                    label: null,
                });
            } catch (e) {
                setError(extractErrorMessage(e));
            }
        },
        [sessionId],
    );

    const handleEdit = useCallback(
        async (entry: FileEntry) => {
            if (entry.isDir) return;
            try {
                const result = await editRemoteFile(sessionId, entry.path);
                // Add the download transfer to the transfer panel
                if (result.downloadTransferId) {
                    const filename = entry.path.split('/').pop() || entry.path;
                    useTransferStore.getState().addTransfer({
                        id: result.downloadTransferId,
                        sessionId,
                        direction: 'download',
                        localPath: '',
                        remotePath: entry.path,
                        totalBytes: null,
                        transferredBytes: 0,
                        speedBps: null,
                        etaSecs: null,
                        status: 'queued',
                        error: null,
                        label: `Edit: ${filename}`,
                    });
                }
            } catch (e) {
                setError(extractErrorMessage(e));
            }
        },
        [sessionId],
    );

    const handleExtract = useCallback(
        async (entry: FileEntry) => {
            try {
                const result = await extractRemoteArchive(
                    sessionId,
                    entry.path,
                );
                if (!result.success) {
                    setError(
                        result.stderr ||
                            `Extraction failed with exit code ${result.exitCode}`,
                    );
                } else {
                    handleRefresh();
                }
            } catch (e) {
                setError(extractErrorMessage(e));
            }
        },
        [sessionId, handleRefresh],
    );

    const handleCompress = useCallback(
        async (entry: FileEntry, format: string) => {
            const transferId = crypto.randomUUID();
            useTransferStore.getState().addTransfer({
                id: transferId,
                sessionId,
                direction: 'compress',
                localPath: '',
                remotePath: entry.path,
                totalBytes: null,
                transferredBytes: 0,
                speedBps: null,
                etaSecs: null,
                status: 'running',
                error: null,
                label: `Compressing ${entry.name}`,
            });
            try {
                const result = await compressRemotePath(
                    sessionId,
                    entry.path,
                    format,
                );
                if (!result.success) {
                    setError(
                        result.stderr ||
                            `Compression failed with exit code ${result.exitCode}`,
                    );
                    useTransferStore.getState().updateProgress(transferId, {
                        status: 'failed',
                        error: result.stderr || `Exit code ${result.exitCode}`,
                    });
                } else {
                    useTransferStore.getState().updateProgress(transferId, {
                        status: 'completed',
                    });
                    handleRefresh();
                }
            } catch (e) {
                setError(extractErrorMessage(e));
                useTransferStore.getState().updateProgress(transferId, {
                    status: 'failed',
                    error: extractErrorMessage(e),
                });
            }
        },
        [sessionId, handleRefresh],
    );

    const handleBatchCompress = useCallback(
        (format: string) => {
            const dirName = currentPath.split('/').pop() || 'archive';
            setCompressArchiveName(dirName);
            setCompressFormat(format);
        },
        [currentPath],
    );

    const handleBatchCompressSubmit = useCallback(async () => {
        if (!compressFormat || !compressArchiveName.trim()) return;
        const paths = entries
            .filter((e) => selectedPaths.has(e.path))
            .map((e) => e.path);
        if (paths.length === 0) return;
        const transferId = crypto.randomUUID();
        const archiveName = compressArchiveName.trim();
        useTransferStore.getState().addTransfer({
            id: transferId,
            sessionId,
            direction: 'compress',
            localPath: '',
            remotePath: `${currentPath}/${archiveName}`,
            totalBytes: null,
            transferredBytes: 0,
            speedBps: null,
            etaSecs: null,
            status: 'running',
            error: null,
            label: `Compressing ${archiveName}`,
        });
        setCompressFormat(null);
        setSelectedPaths(new Set());
        try {
            const result = await compressRemotePaths(
                sessionId,
                paths,
                archiveName,
                compressFormat,
            );
            if (!result.success) {
                setError(
                    result.stderr ||
                        `Compression failed with exit code ${result.exitCode}`,
                );
                useTransferStore.getState().updateProgress(transferId, {
                    status: 'failed',
                    error: result.stderr || `Exit code ${result.exitCode}`,
                });
            } else {
                useTransferStore.getState().updateProgress(transferId, {
                    status: 'completed',
                });
                useSftpStore.getState().clearCachedDir(sessionId, currentPath);
                fetchDir(currentPath);
            }
        } catch (e) {
            setError(extractErrorMessage(e));
            useTransferStore.getState().updateProgress(transferId, {
                status: 'failed',
                error: extractErrorMessage(e),
            });
        }
    }, [
        compressFormat,
        compressArchiveName,
        entries,
        selectedPaths,
        sessionId,
        currentPath,
        fetchDir,
    ]);

    const executeUpload = useCallback(
        async (items: UploadItem[]) => {
            if (items.length === 0) return;
            const dirs = items.filter((i) => i.isDir);
            const files = items.filter((i) => !i.isDir);
            const seenDirs = new Set<string>();
            for (const dir of dirs) {
                if (seenDirs.has(dir.remotePath)) continue;
                seenDirs.add(dir.remotePath);
                try {
                    await createRemoteDirectory(
                        sessionId,
                        dir.remotePath,
                    ).catch(() => {});
                } catch {
                    // Directory may already exist — ignore
                }
            }
            for (const file of files) {
                try {
                    const transferId = await uploadFile(
                        sessionId,
                        file.localPath,
                        file.remotePath,
                    );
                    useTransferStore.getState().addTransfer({
                        id: transferId,
                        sessionId,
                        direction: 'upload',
                        localPath: file.localPath,
                        remotePath: file.remotePath,
                        totalBytes: null,
                        transferredBytes: 0,
                        speedBps: null,
                        etaSecs: null,
                        status: 'queued',
                        error: null,
                        label: null,
                    });
                } catch (e) {
                    setError(extractErrorMessage(e));
                }
            }
        },
        [sessionId, currentPath, fetchDir],
    );

    const handleDropUpload = useCallback(
        async (paths: string[]) => {
            if (internalDragInProgress.current) return;
            if (paths.length === 0) return;
            try {
                const allEntries = await Promise.all(
                    paths.map((p) => walkLocalDirectory(p)),
                );
                const entries: LocalFileEntry[] = allEntries.flat();

                const items: UploadItem[] = entries.map((entry) => {
                    const fileName =
                        entry.path.replace(/\\/g, '/').split('/').pop() ||
                        'uploaded';
                    const relativePath = entry.relativePath || fileName;
                    const remotePath =
                        currentPath === '/'
                            ? `/${relativePath}`
                            : `${currentPath}/${relativePath}`;
                    return {
                        localPath: entry.path,
                        remotePath,
                        name: relativePath.split('/').pop() || fileName,
                        isDir: entry.isDir,
                    };
                });

                if (sftpSettings.confirmBeforeOverwrite) {
                    const fileItems = items.filter((i) => !i.isDir);
                    const conflictResults = await Promise.all(
                        fileItems.map(async (item) => {
                            const existing = await statRemoteFile(
                                sessionId,
                                item.remotePath,
                            ).catch(() => null);
                            return existing ? item : null;
                        }),
                    );
                    const conflicts = conflictResults.filter(
                        (c): c is UploadItem => c !== null,
                    );
                    if (conflicts.length > 0) {
                        setPendingUpload({ items, conflicts });
                        return;
                    }
                }

                await executeUpload(items);
            } catch (e) {
                setError(extractErrorMessage(e));
            }
        },
        [
            sessionId,
            currentPath,
            sftpSettings.confirmBeforeOverwrite,
            executeUpload,
        ],
    );

    const handleUpload = useCallback(async () => {
        const filePath = await pickLocalFile();
        if (!filePath) return;
        const name =
            filePath.replace(/\\/g, '/').split('/').pop() || 'uploaded';
        const remotePath =
            currentPath === '/' ? `/${name}` : `${currentPath}/${name}`;

        const item: UploadItem = {
            localPath: filePath,
            remotePath,
            name,
            isDir: false,
        };

        try {
            if (sftpSettings.confirmBeforeOverwrite) {
                const existing = await statRemoteFile(
                    sessionId,
                    remotePath,
                ).catch(() => null);
                if (existing) {
                    setPendingUpload({ items: [item], conflicts: [item] });
                    return;
                }
            }
            await executeUpload([item]);
        } catch (e) {
            setError(extractErrorMessage(e));
        }
    }, [
        sessionId,
        currentPath,
        sftpSettings.confirmBeforeOverwrite,
        executeUpload,
    ]);

    const { isDragOver } = useDragDropUpload({
        dropZoneRef,
        onDrop: handleDropUpload,
        enabled: !!sessionId,
    });

    const { handleDragStart: dragOutDragStart } = useDragOutDownload({
        sessionId,
        selectedPaths,
        entries,
        onError: setError,
    });

    const handleDragStart = useCallback(
        (e: React.DragEvent, entryPath: string) => {
            internalDragInProgress.current = true;
            dragOutDragStart(e, entryPath);
        },
        [dragOutDragStart],
    );

    const executeRemoteMove = useCallback(
        async (
            items: SftpDragEndedItem[],
            targetFolder: string,
            overwriteConflicts: boolean,
            conflictItems?: SftpDragEndedItem[],
        ) => {
            const conflictSet = new Set(
                (conflictItems ?? []).map((c) => c.remotePath),
            );
            for (const item of items) {
                try {
                    const destPath =
                        targetFolder === '/'
                            ? `/${item.name}`
                            : `${targetFolder}/${item.name}`;

                    if (
                        overwriteConflicts &&
                        conflictSet.has(item.remotePath)
                    ) {
                        await deleteRemotePaths(sessionId, [destPath]).catch(
                            () => {},
                        );
                    }

                    await renameRemoteFile(
                        sessionId,
                        item.remotePath,
                        destPath,
                    );
                } catch (e) {
                    setError(extractErrorMessage(e));
                }
            }

            useSftpStore.getState().clearCachedDir(sessionId, currentPath);
            useSftpStore.getState().clearCachedDir(sessionId, targetFolder);
            await fetchDirRef.current(currentPath);
        },
        [sessionId, currentPath],
    );

    const handleInternalDrop = useCallback(
        async (items: SftpDragEndedItem[], targetFolder: string) => {
            const valid = items.filter((item) => {
                const parentDir = item.remotePath.replace(/\/[^/]*$/, '');
                if (parentDir === targetFolder) return false;
                if (
                    item.isDir &&
                    (targetFolder === item.remotePath ||
                        targetFolder.startsWith(`${item.remotePath}/`))
                ) {
                    return false;
                }
                return true;
            });

            if (valid.length === 0) return;

            if (sftpSettings.confirmBeforeOverwrite) {
                const conflictResults = await Promise.all(
                    valid.map(async (item) => {
                        const destPath =
                            targetFolder === '/'
                                ? `/${item.name}`
                                : `${targetFolder}/${item.name}`;
                        const existing = await statRemoteFile(
                            sessionId,
                            destPath,
                        ).catch(() => null);
                        return existing ? item : null;
                    }),
                );
                const conflicts = conflictResults.filter(
                    (c): c is SftpDragEndedItem => c !== null,
                );
                if (conflicts.length > 0) {
                    setPendingMove({ items: valid, targetFolder, conflicts });
                    return;
                }
            }

            await executeRemoteMove(items, targetFolder, false);
        },
        [sessionId, sftpSettings.confirmBeforeOverwrite, executeRemoteMove],
    );

    const { dropTargetPath } = useDragInternalMove({
        sessionId,
        onInternalDrop: handleInternalDrop,
        onDragEnd: () => {
            internalDragInProgress.current = false;
        },
        enabled: !!sessionId,
    });

    useEffect(() => {
        const unlisteners: Promise<() => void>[] = [];

        unlisteners.push(
            listen<EditErrorEvent>(EVENT_NAMES.EDIT_ERROR, (e) => {
                if (e.payload.sessionId !== sessionId) return;
                setError(`Edit failed: ${e.payload.error}`);
            }),
        );

        unlisteners.push(
            listen<EditStoppedEvent>(EVENT_NAMES.EDIT_STOPPED, (e) => {
                if (e.payload.sessionId !== sessionId) return;
            }),
        );

        unlisteners.push(
            listen<EditTransferStartedEvent>(
                EVENT_NAMES.EDIT_TRANSFER_STARTED,
                (e) => {
                    if (e.payload.sessionId !== sessionId) return;
                    useTransferStore.getState().addTransfer({
                        id: e.payload.transferId,
                        sessionId,
                        direction: e.payload.direction as 'upload' | 'download',
                        localPath: '',
                        remotePath: e.payload.remotePath,
                        totalBytes: null,
                        transferredBytes: 0,
                        speedBps: null,
                        etaSecs: null,
                        status: 'queued',
                        error: null,
                        label: e.payload.label,
                    });
                },
            ),
        );

        return () => {
            unlisteners.forEach((p) => p.then((un) => un()));
        };
    }, [sessionId]);

    const uploadRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
        null,
    );

    useEffect(() => {
        let cancelled = false;
        const unlisten = listen<TransferCompleteEvent>(
            EVENT_NAMES.TRANSFER_COMPLETE,
            (e) => {
                if (e.payload.sessionId !== sessionId) return;
                const transfer =
                    useTransferStore.getState().transfers[e.payload.transferId];
                if (!transfer || transfer.direction !== 'upload') return;
                if (uploadRefreshTimerRef.current)
                    clearTimeout(uploadRefreshTimerRef.current);
                uploadRefreshTimerRef.current = setTimeout(() => {
                    if (cancelled) return;
                    useSftpStore
                        .getState()
                        .clearCachedDir(sessionId, currentPath);
                    fetchDir(currentPath);
                }, 300);
            },
        );
        return () => {
            cancelled = true;
            if (uploadRefreshTimerRef.current)
                clearTimeout(uploadRefreshTimerRef.current);
            unlisten.then((un) => un());
        };
    }, [sessionId, currentPath, fetchDir]);

    const handleMkdir = useCallback(
        async (e?: React.SyntheticEvent) => {
            if (!mkdirValue.trim()) return;
            e?.preventDefault();
            const path = currentPath.endsWith('/')
                ? `${currentPath}${mkdirValue.trim()}`
                : `${currentPath}/${mkdirValue.trim()}`;
            try {
                await createRemoteDirectory(sessionId, path);
                setMkdirValue('');
                setMkdirDialogOpen(false);
                useSftpStore.getState().clearCachedDir(sessionId, currentPath);
                fetchDir(currentPath);
            } catch (e) {
                setError(extractErrorMessage(e));
            }
        },
        [sessionId, currentPath, mkdirValue, fetchDir],
    );

    const openNewFileDialog = useCallback(() => {
        setNewFileValue('');
        setNewFileError(null);
        setNewFileDialogOpen(true);
    }, []);

    const handleNewFile = useCallback(
        async (e?: React.SyntheticEvent) => {
            if (!newFileValue.trim()) return;
            e?.preventDefault();
            const path = currentPath.endsWith('/')
                ? `${currentPath}${newFileValue.trim()}`
                : `${currentPath}/${newFileValue.trim()}`;
            const existing = await statRemoteFile(sessionId, path).catch(
                () => null,
            );
            if (existing) {
                e?.preventDefault();
                setNewFileError('A file with this name already exists');
                return;
            }
            try {
                await createRemoteFile(sessionId, path);
                setNewFileValue('');
                setNewFileError(null);
                setNewFileDialogOpen(false);
                useSftpStore.getState().clearCachedDir(sessionId, currentPath);
                fetchDir(currentPath);
            } catch (err) {
                e?.preventDefault();
                setNewFileError(extractErrorMessage(err));
            }
        },
        [sessionId, currentPath, newFileValue, fetchDir],
    );

    const handleDelete = useCallback((entry: FileEntry) => {
        setDeleteTargets([entry]);
    }, []);

    const handleBatchDelete = useCallback(() => {
        const selected = entries.filter((e) => selectedPaths.has(e.path));
        if (selected.length === 0) return;
        setDeleteTargets(selected);
    }, [entries, selectedPaths]);

    const handleDeleteConfirm = useCallback(
        async (e?: React.SyntheticEvent) => {
            if (deleteTargets.length === 0) return;
            e?.preventDefault();
            setDeleteLoading(true);
            try {
                const paths = deleteTargets.map((t) => t.path);
                await deleteRemotePaths(sessionId, paths);
                setDeleteTargets([]);
                setSelectedPaths(new Set());
                useSftpStore.getState().clearCachedDir(sessionId, currentPath);
                fetchDir(currentPath);
            } catch (e) {
                setError(extractErrorMessage(e));
                setDeleteTargets([]);
                useSftpStore.getState().clearCachedDir(sessionId, currentPath);
                fetchDir(currentPath);
            } finally {
                setDeleteLoading(false);
            }
        },
        [sessionId, deleteTargets, currentPath, fetchDir],
    );

    const handleCancelDelete = useCallback(async () => {
        try {
            await cancelDeleteOperation(sessionId);
        } catch {
            // ignore — the delete loop will still finish
        }
    }, [sessionId]);

    const handleRowClick = useCallback(
        (entry: FileEntry, index: number, e: React.MouseEvent) => {
            if (e.button !== 0) return;
            if (e.ctrlKey || e.metaKey) {
                setSelectedPaths((prev) => {
                    const next = new Set(prev);
                    if (next.has(entry.path)) {
                        next.delete(entry.path);
                    } else {
                        next.add(entry.path);
                    }
                    return next;
                });
                lastClickedIndex.current = index;
            } else if (e.shiftKey && lastClickedIndex.current !== null) {
                const start = Math.min(lastClickedIndex.current, index);
                const end = Math.max(lastClickedIndex.current, index);
                const range = new Set<string>();
                for (let i = start; i <= end; i++) {
                    if (entries[i]) range.add(entries[i].path);
                }
                setSelectedPaths(range);
            } else {
                setSelectedPaths(new Set([entry.path]));
                lastClickedIndex.current = index;
            }
        },
        [entries],
    );

    const handleSelectAll = useCallback(() => {
        setSelectedPaths(new Set(entries.map((e) => e.path)));
    }, [entries]);

    const handleClearSelection = useCallback(() => {
        setSelectedPaths(new Set());
        lastClickedIndex.current = null;
    }, []);

    const handleRubberBandSelect = useCallback(
        (paths: Set<string>, additive: boolean) => {
            setSelectedPaths((prev) => {
                if (!additive) return paths;
                const next = new Set(prev);
                for (const p of paths) next.add(p);
                return next;
            });
        },
        [],
    );

    const { rect: rubberBandRect, onMouseDown: onRubberBandMouseDown } =
        useRubberBandSelect(scrollContainerRef, handleRubberBandSelect);

    const handleBatchDownload = useCallback(async () => {
        const selected = entries.filter(
            (e) => selectedPaths.has(e.path) && !e.isDir,
        );
        if (selected.length === 0) return;
        const folder = await pickLocalFolder();
        if (!folder) return;
        for (const entry of selected) {
            const localPath = `${folder}/${entry.name}`;
            try {
                const transferId = await downloadFile(
                    sessionId,
                    entry.path,
                    localPath,
                );
                useTransferStore.getState().addTransfer({
                    id: transferId,
                    sessionId,
                    direction: 'download',
                    localPath,
                    remotePath: entry.path,
                    totalBytes: null,
                    transferredBytes: 0,
                    speedBps: null,
                    etaSecs: null,
                    status: 'queued',
                    error: null,
                    label: null,
                });
            } catch (e) {
                setError(extractErrorMessage(e));
            }
        }
    }, [entries, selectedPaths, sessionId]);

    const handleKeyDown = useCallback(
        (e: React.KeyboardEvent) => {
            const target = e.target as HTMLElement;
            if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
                return;
            }
            if (e.key === 'Delete' || e.key === 'Backspace') {
                if (selectedPaths.size > 0) {
                    e.preventDefault();
                    handleBatchDelete();
                }
            } else if (e.key === 'Escape') {
                if (selectedPaths.size > 0) {
                    e.preventDefault();
                    handleClearSelection();
                }
            } else if ((e.ctrlKey || e.metaKey) && e.key === 'a') {
                e.preventDefault();
                handleSelectAll();
            }
        },
        [
            selectedPaths,
            handleBatchDelete,
            handleClearSelection,
            handleSelectAll,
        ],
    );

    const handleRename = useCallback((entry: FileEntry) => {
        setRenameTarget(entry);
        setRenameValue(entry.name);
    }, []);

    const handleRenameSubmit = useCallback(async () => {
        if (!renameTarget || !renameValue.trim()) return;
        const parentPath = renameTarget.path.substring(
            0,
            renameTarget.path.lastIndexOf('/') + 1,
        );
        const newPath = parentPath + renameValue.trim();
        try {
            await renameRemoteFile(sessionId, renameTarget.path, newPath);
            setRenameTarget(null);
            useSftpStore.getState().clearCachedDir(sessionId, currentPath);
            fetchDir(currentPath);
        } catch (e) {
            setError(extractErrorMessage(e));
        }
    }, [sessionId, renameTarget, renameValue, currentPath, fetchDir]);

    if (!sessionId) {
        return (
            <div className='flex min-h-0 flex-1 flex-col'>
                <Empty>
                    <EmptyHeader>
                        <EmptyMedia variant='icon'>
                            <FolderTreeIcon />
                        </EmptyMedia>
                        <EmptyTitle>No active session</EmptyTitle>
                        <EmptyDescription>
                            Connect to a server to browse remote files.
                        </EmptyDescription>
                    </EmptyHeader>
                </Empty>
            </div>
        );
    }

    return (
        <div className='flex min-h-0 flex-1 flex-col overflow-hidden'>
            {/* Toolbar */}
            <div className='px-3 pt-2 pb-1'>
                <span className='text-muted-foreground text-xs font-medium tracking-wider uppercase'>
                    Files
                </span>
            </div>
            <div className='flex items-center gap-1.5 border-b px-3 py-2'>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant='ghost'
                            size='icon-sm'
                            onClick={handleGoUp}
                        >
                            <ArrowUpIcon data-icon />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side='bottom'>Go Up</TooltipContent>
                </Tooltip>
                <div className='relative flex-1'>
                    <Input
                        ref={inputRef}
                        value={inputPath}
                        onChange={(e) => setInputPath(e.target.value)}
                        onKeyDown={(e) =>
                            e.key === 'Enter' && handlePathSubmit()
                        }
                        className='h-9 pr-9 text-sm'
                    />
                    <DropdownMenu>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <DropdownMenuTrigger asChild>
                                    <Button
                                        variant='ghost'
                                        size='icon-sm'
                                        className='absolute top-1/2 right-1 -translate-y-1/2'
                                    >
                                        <PinIcon data-icon />
                                    </Button>
                                </DropdownMenuTrigger>
                            </TooltipTrigger>
                            <TooltipContent side='bottom'>
                                Pinned Locations
                            </TooltipContent>
                        </Tooltip>
                        <DropdownMenuContent align='end' className='min-w-56'>
                            {pinnedPaths.length > 0 && (
                                <DropdownMenuLabel>Pinned</DropdownMenuLabel>
                            )}
                            <DropdownMenuGroup>
                                {pinnedPaths.map((pin) => (
                                    <DropdownMenuItem
                                        key={pin.path}
                                        onClick={() =>
                                            handleRecentPathSelect(pin.path)
                                        }
                                    >
                                        <PinIcon data-icon='inline-start' />
                                        <div className='flex flex-1 items-center justify-between gap-2'>
                                            <span className='truncate text-xs font-medium'>
                                                {pin.label}
                                            </span>
                                            <span className='text-muted-foreground truncate text-xs'>
                                                {pin.path}
                                            </span>
                                        </div>
                                        <button
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                handleUnpinPath(pin.path);
                                            }}
                                            className='text-muted-foreground hover:text-foreground shrink-0'
                                        >
                                            <XIcon className='size-3' />
                                        </button>
                                    </DropdownMenuItem>
                                ))}
                            </DropdownMenuGroup>
                            <DropdownMenuItem
                                onClick={() => {
                                    setPinLabel(
                                        currentPath.split('/').pop() ||
                                            currentPath,
                                    );
                                    setPinDialogOpen(true);
                                }}
                            >
                                <PlusIcon data-icon='inline-start' />
                                Pin current location
                            </DropdownMenuItem>
                            {dropdownPaths.length > 0 && (
                                <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuLabel>
                                        Recent
                                    </DropdownMenuLabel>
                                    <DropdownMenuGroup>
                                        {dropdownPaths.map((path) => (
                                            <DropdownMenuItem
                                                key={path}
                                                title={path}
                                                onClick={() =>
                                                    handleRecentPathSelect(path)
                                                }
                                            >
                                                <span className='truncate text-xs'>
                                                    {shortenPath(path)}
                                                </span>
                                            </DropdownMenuItem>
                                        ))}
                                    </DropdownMenuGroup>
                                </>
                            )}
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>

            {/* Breadcrumbs */}
            <div className='border-b px-3 py-1.5'>
                <Breadcrumb>
                    <BreadcrumbList className='gap-0 text-xs sm:gap-0'>
                        <BreadcrumbItem className='gap-0'>
                            <BreadcrumbLink
                                onClick={() =>
                                    currentPath !== '/' &&
                                    handleBreadcrumbNav('/')
                                }
                                className={cn({
                                    'cursor-pointer hover:underline':
                                        currentPath !== '/',
                                    'text-muted-foreground':
                                        currentPath === '/',
                                })}
                            >
                                /
                            </BreadcrumbLink>
                        </BreadcrumbItem>
                        {currentPath
                            .split('/')
                            .filter(Boolean)
                            .map((segment, index, arr) => {
                                const segments = currentPath
                                    .split('/')
                                    .filter(Boolean)
                                    .slice(0, index + 1);
                                const path = '/' + segments.join('/');
                                const isLast = index === arr.length - 1;
                                return (
                                    <Fragment key={path}>
                                        <BreadcrumbSeparator />
                                        <BreadcrumbItem className='gap-0'>
                                            <BreadcrumbLink
                                                onClick={() =>
                                                    !isLast &&
                                                    handleBreadcrumbNav(path)
                                                }
                                                className={cn(
                                                    'max-w-24 truncate',
                                                    {
                                                        'cursor-pointer hover:underline':
                                                            !isLast,
                                                        'text-muted-foreground':
                                                            isLast,
                                                    },
                                                )}
                                            >
                                                {segment}
                                            </BreadcrumbLink>
                                        </BreadcrumbItem>
                                    </Fragment>
                                );
                            })}
                    </BreadcrumbList>
                </Breadcrumb>
            </div>

            {/* Error */}
            {error && (
                <div className='px-2 pt-1'>
                    <Alert variant='destructive'>
                        <AlertDescription>{error}</AlertDescription>
                    </Alert>
                </div>
            )}

            {/* File Table */}
            <ContextMenu>
                <ContextMenuTrigger asChild>
                    <div
                        ref={(el) => {
                            scrollContainerRef.current = el;
                            dropZoneRef.current = el;
                        }}
                        className='relative min-h-0 flex-1 overflow-auto outline-none'
                        tabIndex={0}
                        onKeyDown={handleKeyDown}
                        onMouseDown={onRubberBandMouseDown}
                    >
                        {loading && entries.length === 0 ? (
                            <div className='flex flex-col gap-2 p-2'>
                                {Array.from({ length: 8 }).map((_, i) => (
                                    <Skeleton key={i} className='h-6 w-full' />
                                ))}
                            </div>
                        ) : entries.length === 0 ? (
                            <div className='flex min-h-full items-center justify-center'>
                                <Empty>
                                    <EmptyHeader>
                                        <EmptyMedia variant='icon'>
                                            <FolderTreeIcon />
                                        </EmptyMedia>
                                        <EmptyTitle>Empty directory</EmptyTitle>
                                        <EmptyDescription>
                                            This folder contains no files.
                                        </EmptyDescription>
                                    </EmptyHeader>
                                </Empty>
                            </div>
                        ) : (
                            <Table
                                style={
                                    hasWidths
                                        ? { tableLayout: 'fixed' }
                                        : undefined
                                }
                            >
                                <colgroup>
                                    <col
                                        style={{
                                            width: widths.name ?? undefined,
                                        }}
                                    />
                                    <col
                                        style={{
                                            width: widths.size ?? undefined,
                                        }}
                                    />
                                    <col
                                        style={{
                                            width: widths.modified ?? undefined,
                                        }}
                                    />
                                    <col
                                        style={{
                                            width:
                                                widths.permissions ?? undefined,
                                        }}
                                    />
                                </colgroup>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className='relative h-7 px-2 py-1'>
                                            Name
                                            <ResizeHandle
                                                columnKey='name'
                                                onMouseDown={handleMouseDown}
                                                onDoubleClick={
                                                    handleDoubleClick
                                                }
                                            />
                                        </TableHead>
                                        <TableHead className='relative h-7 px-2 py-1'>
                                            Size
                                            <ResizeHandle
                                                columnKey='size'
                                                onMouseDown={handleMouseDown}
                                                onDoubleClick={
                                                    handleDoubleClick
                                                }
                                            />
                                        </TableHead>
                                        <TableHead className='relative h-7 px-2 py-1'>
                                            Modified
                                            <ResizeHandle
                                                columnKey='modified'
                                                onMouseDown={handleMouseDown}
                                                onDoubleClick={
                                                    handleDoubleClick
                                                }
                                            />
                                        </TableHead>
                                        <TableHead className='h-7 px-2 py-1'>
                                            Permissions
                                        </TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {parentPath && (
                                        <TableRow
                                            data-folder-path={parentPath}
                                            onDoubleClick={handleGoUp}
                                            className={cn(
                                                'cursor-pointer select-none',
                                                {
                                                    'bg-primary/20':
                                                        dropTargetPath ===
                                                        parentPath,
                                                },
                                            )}
                                        >
                                            <TableCell className='px-2 py-1'>
                                                <div className='flex items-center gap-2'>
                                                    <FolderIcon className='size-3.5 shrink-0 text-sky-500' />
                                                    <span className='truncate text-xs'>
                                                        ..
                                                    </span>
                                                </div>
                                            </TableCell>
                                            <TableCell className='px-2 py-1' />
                                            <TableCell className='px-2 py-1' />
                                            <TableCell className='px-2 py-1' />
                                        </TableRow>
                                    )}
                                    {entries.map((entry, index) => (
                                        <FileRow
                                            key={entry.path}
                                            entry={entry}
                                            index={index}
                                            isSelected={selectedPaths.has(
                                                entry.path,
                                            )}
                                            isDropTarget={
                                                dropTargetPath === entry.path
                                            }
                                            selectedCount={selectedPaths.size}
                                            onOpen={handleOpen}
                                            onDownload={handleDownload}
                                            onEdit={handleEdit}
                                            onExtract={handleExtract}
                                            onCompress={handleCompress}
                                            onBatchCompress={
                                                handleBatchCompress
                                            }
                                            onBatchDownload={
                                                handleBatchDownload
                                            }
                                            onRename={handleRename}
                                            onDelete={handleDelete}
                                            onBatchDelete={handleBatchDelete}
                                            onSelect={handleRowClick}
                                            onDragStart={handleDragStart}
                                            onNewFolder={() =>
                                                setMkdirDialogOpen(true)
                                            }
                                            onNewFile={openNewFileDialog}
                                            onUpload={handleUpload}
                                            onRefresh={handleRefresh}
                                        />
                                    ))}
                                </TableBody>
                            </Table>
                        )}
                        {isDragOver && (
                            <div className='bg-primary/5 pointer-events-none absolute inset-0 z-50 flex flex-col items-center justify-center gap-3 px-8'>
                                <svg
                                    className='absolute inset-0 size-full'
                                    preserveAspectRatio='none'
                                >
                                    <rect
                                        x='1'
                                        y='1'
                                        width='calc(100% - 2px)'
                                        height='calc(100% - 2px)'
                                        rx='8'
                                        fill='none'
                                        strokeWidth='2'
                                        strokeDasharray='8 4'
                                        vectorEffect='non-scaling-stroke'
                                        className='text-primary dash-flow-border stroke-current'
                                    />
                                </svg>
                                <div className='bg-primary/10 text-primary animate-in fade-in scale-in-105 flex size-12 items-center justify-center rounded-xl duration-300'>
                                    <UploadIcon className='size-6' />
                                </div>
                                <span className='font-heading text-center text-lg font-medium tracking-tight'>
                                    Drop to upload
                                </span>
                                <span className='text-muted-foreground text-center text-sm'>
                                    Files will be uploaded to {currentPath}
                                </span>
                            </div>
                        )}
                        {rubberBandRect && (
                            <div
                                className={cn(
                                    'bg-primary/20 pointer-events-none absolute z-10 border',
                                    'border-primary/50',
                                )}
                                style={{
                                    left: rubberBandRect.left,
                                    top: rubberBandRect.top,
                                    width: rubberBandRect.width,
                                    height: rubberBandRect.height,
                                }}
                            />
                        )}
                    </div>
                </ContextMenuTrigger>
                <ContextMenuContent>
                    <ContextMenuGroup>
                        <ContextMenuItem
                            onClick={() => setMkdirDialogOpen(true)}
                        >
                            <FolderPlusIcon data-icon='inline-start' />
                            New Folder
                        </ContextMenuItem>
                        <ContextMenuItem onClick={openNewFileDialog}>
                            <FilePlusIcon data-icon='inline-start' />
                            New File
                        </ContextMenuItem>
                        <ContextMenuItem onClick={handleUpload}>
                            <UploadIcon data-icon='inline-start' />
                            Upload
                        </ContextMenuItem>
                    </ContextMenuGroup>
                    <ContextMenuSeparator />
                    <ContextMenuGroup>
                        <ContextMenuItem onClick={handleRefresh}>
                            <RefreshCwIcon data-icon='inline-start' />
                            Refresh
                        </ContextMenuItem>
                    </ContextMenuGroup>
                </ContextMenuContent>
            </ContextMenu>

            {!compact && <Separator />}

            {/* Transfer Panel */}
            <TransferPanel sessionId={sessionId} />

            {/* New File Dialog */}
            <AlertDialog
                open={newFileDialogOpen}
                onOpenChange={setNewFileDialogOpen}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>New File</AlertDialogTitle>
                        <AlertDialogDescription>
                            Enter a name for the new file in {currentPath}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <Input
                        value={newFileValue}
                        onChange={(e) => {
                            setNewFileValue(e.target.value);
                            setNewFileError(null);
                        }}
                        placeholder='File name'
                        onKeyDown={(e) => e.key === 'Enter' && handleNewFile(e)}
                        autoFocus
                    />
                    {newFileError && (
                        <p className='text-destructive text-xs'>
                            {newFileError}
                        </p>
                    )}
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={(e) => handleNewFile(e)}>
                            Create
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Mkdir Dialog */}
            <AlertDialog
                open={mkdirDialogOpen}
                onOpenChange={setMkdirDialogOpen}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>New Folder</AlertDialogTitle>
                        <AlertDialogDescription>
                            Enter a name for the new folder in {currentPath}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <Input
                        value={mkdirValue}
                        onChange={(e) => setMkdirValue(e.target.value)}
                        placeholder='Folder name'
                        onKeyDown={(e) => e.key === 'Enter' && handleMkdir()}
                        autoFocus
                    />
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={(e) => handleMkdir(e)}>
                            Create
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Rename Dialog */}
            <AlertDialog
                open={renameTarget !== null}
                onOpenChange={(open) => !open && setRenameTarget(null)}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Rename</AlertDialogTitle>
                        <AlertDialogDescription>
                            Enter a new name for{' '}
                            <span className='font-medium'>
                                {renameTarget?.name}
                            </span>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <Input
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) =>
                            e.key === 'Enter' && handleRenameSubmit()
                        }
                        autoFocus
                    />
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleRenameSubmit}>
                            Rename
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Batch Compress Dialog */}
            <AlertDialog
                open={compressFormat !== null}
                onOpenChange={(open) => !open && setCompressFormat(null)}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            Compress {selectedPaths.size} selected
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            Enter archive name
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <Input
                        value={compressArchiveName}
                        onChange={(e) => setCompressArchiveName(e.target.value)}
                        onKeyDown={(e) =>
                            e.key === 'Enter' && handleBatchCompressSubmit()
                        }
                        autoFocus
                    />
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleBatchCompressSubmit}>
                            Compress
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Pin Location Dialog */}
            <AlertDialog open={pinDialogOpen} onOpenChange={setPinDialogOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Pin Location</AlertDialogTitle>
                        <AlertDialogDescription>
                            Add a label for{' '}
                            <span className='font-medium'>{currentPath}</span>
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <Input
                        value={pinLabel}
                        onChange={(e) => setPinLabel(e.target.value)}
                        placeholder='Label (e.g. Web Root)'
                        onKeyDown={(e) =>
                            e.key === 'Enter' && handlePinPath(pinLabel)
                        }
                        autoFocus
                    />
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={() => handlePinPath(pinLabel)}
                        >
                            Pin
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Delete Confirmation */}
            <AlertDialog
                open={deleteTargets.length > 0}
                onOpenChange={(open) => !open && setDeleteTargets([])}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>
                            Delete {deleteTargets.length} selected{' '}
                            {deleteTargets.length !== 1 ? 'items' : 'item'}?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            This action cannot be undone.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <ScrollArea className='max-h-48'>
                        <div className='flex flex-col gap-1 py-1'>
                            {deleteTargets.map((target) => {
                                const Icon = target.isDir
                                    ? FolderIcon
                                    : FileIcon;
                                return (
                                    <div
                                        key={target.path}
                                        className='flex items-center gap-2 text-xs'
                                    >
                                        <Icon
                                            className={cn('size-3.5 shrink-0', {
                                                'text-sky-500': target.isDir,
                                                'text-muted-foreground':
                                                    !target.isDir,
                                            })}
                                        />
                                        <span className='truncate'>
                                            {target.name}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </ScrollArea>
                    <AlertDialogFooter>
                        <AlertDialogCancel disabled={deleteLoading}>
                            Cancel
                        </AlertDialogCancel>
                        {deleteLoading ? (
                            <Button
                                variant='destructive'
                                onClick={handleCancelDelete}
                            >
                                Cancel Delete
                            </Button>
                        ) : (
                            <AlertDialogAction
                                variant='destructive'
                                onClick={(e) => handleDeleteConfirm(e)}
                            >
                                Delete
                            </AlertDialogAction>
                        )}
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Batch Overwrite Confirmation */}
            <AlertDialog
                open={pendingUpload !== null}
                onOpenChange={(open) => !open && setPendingUpload(null)}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Overwrite Files?</AlertDialogTitle>
                        <AlertDialogDescription>
                            {pendingUpload?.conflicts.length} file(s) already
                            exist at this location.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <ScrollArea className='max-h-48'>
                        <div
                            ref={conflictListRef}
                            className='flex flex-col gap-1 py-1'
                        >
                            {pendingUpload?.conflicts.map((item) => (
                                <div
                                    key={item.remotePath}
                                    className='conflict-row flex items-center gap-2 text-xs'
                                >
                                    <FileIcon className='text-muted-foreground size-3.5 shrink-0' />
                                    <span className='truncate'>
                                        {item.name}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </ScrollArea>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            variant='outline'
                            onClick={() => {
                                if (!pendingUpload) return;
                                const nonConflicts = pendingUpload.items.filter(
                                    (item) =>
                                        !pendingUpload.conflicts.includes(item),
                                );
                                setPendingUpload(null);
                                executeUpload(nonConflicts);
                            }}
                        >
                            Skip All
                        </AlertDialogAction>
                        <AlertDialogAction
                            onClick={() => {
                                if (!pendingUpload) return;
                                const items = pendingUpload.items;
                                setPendingUpload(null);
                                executeUpload(items);
                            }}
                        >
                            Overwrite All
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Move Conflict Confirmation */}
            <AlertDialog
                open={pendingMove !== null}
                onOpenChange={(open) => !open && setPendingMove(null)}
            >
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Overwrite Files?</AlertDialogTitle>
                        <AlertDialogDescription>
                            {pendingMove?.conflicts.length} file(s) already
                            exist in {pendingMove?.targetFolder}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <ScrollArea className='max-h-48'>
                        <div className='flex flex-col gap-1 py-1'>
                            {pendingMove?.conflicts.map((item) => (
                                <div
                                    key={item.remotePath}
                                    className='flex items-center gap-2 text-xs'
                                >
                                    <FileIcon className='text-muted-foreground size-3.5 shrink-0' />
                                    <span className='truncate'>
                                        {item.name}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </ScrollArea>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            variant='outline'
                            onClick={() => {
                                if (!pendingMove) return;
                                const { items, targetFolder, conflicts } =
                                    pendingMove;
                                const nonConflicts = items.filter(
                                    (item) =>
                                        !conflicts.some(
                                            (c) =>
                                                c.remotePath ===
                                                item.remotePath,
                                        ),
                                );
                                setPendingMove(null);
                                executeRemoteMove(
                                    nonConflicts,
                                    targetFolder,
                                    false,
                                );
                            }}
                        >
                            Skip All
                        </AlertDialogAction>
                        <AlertDialogAction
                            onClick={() => {
                                if (!pendingMove) return;
                                const { items, targetFolder, conflicts } =
                                    pendingMove;
                                setPendingMove(null);
                                executeRemoteMove(
                                    items,
                                    targetFolder,
                                    true,
                                    conflicts,
                                );
                            }}
                        >
                            Overwrite All
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
