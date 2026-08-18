import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from '@/components/ui/empty';
import {
    PlusIcon,
    ServerIcon,
    FolderIcon,
    FolderPlusIcon,
    SearchIcon,
    UploadIcon,
} from 'lucide-react';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';
import { AddConnectionDialog } from '@/components/connections/AddConnectionDialog';
import { ConnectAsDialog } from '@/components/connections/ConnectAsDialog';
import { DeleteConfirmDialog } from '@/components/connections/DeleteConfirmDialog';
import { FolderDialog } from '@/components/connections/FolderDialog';
import { FolderDeleteDialog } from '@/components/connections/FolderDeleteDialog';
import { MemoizedFolderTreeItem } from '@/components/connections/FolderTreeItem';
import { MemoizedConnectionTreeItem } from '@/components/connections/ConnectionTreeItem';
import { dropIndicatorStore } from '@/contexts/drop-indicator';
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuTrigger,
} from '@/components/ui/context-menu';
import {
    DndContext,
    DragOverlay,
    PointerSensor,
    KeyboardSensor,
    useSensor,
    useSensors,
    closestCorners,
} from '@dnd-kit/core';
import type {
    DragEndEvent,
    DragStartEvent,
    DragMoveEvent,
} from '@dnd-kit/core';
import {
    getServerProfiles,
    getFolders,
    deleteServerProfile,
    duplicateServerProfile,
    deleteFolder,
    reorderFolder,
    reorderProfile,
    importProfiles,
} from '@/lib/ipc';
import { useConnectionStore } from '@/stores/connectionStore';
import { useTabStore } from '@/stores/tabStore';
import { useRefreshStore } from '@/stores/refreshStore';
import { useExpandedFolders } from '@/hooks/useExpandedFolders';
import { useTreeKeyboardNav } from '@/hooks/useTreeKeyboardNav';
import {
    buildTree,
    flattenVisibleTree,
    filterTree,
    getItems,
    reassignProfileSortOrders,
    reassignFolderSortOrders,
} from '@/lib/tree';
import type { DropPosition } from '@/lib/tree';
import type { ServerProfile, Folder } from '@/types/domain';
import { extractErrorMessage } from '@/lib/errors';

interface FolderDialogState {
    mode: 'create' | 'rename';
    folder: Folder | null;
    parentId: string | null;
}

function RootDropZone({ children }: { children: React.ReactNode }) {
    return <div className='flex-1'>{children}</div>;
}

export function ProfilesPanel() {
    const [profiles, setProfiles] = useState<ServerProfile[]>([]);
    const [folders, setFolders] = useState<Folder[]>([]);
    const [loading, setLoading] = useState(true);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingProfile, setEditingProfile] = useState<ServerProfile | null>(
        null,
    );
    const [connectAsProfile, setConnectAsProfile] =
        useState<ServerProfile | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<ServerProfile | null>(
        null,
    );
    const [folderDialog, setFolderDialog] = useState<FolderDialogState | null>(
        null,
    );
    const [deleteFolderTarget, setDeleteFolderTarget] = useState<Folder | null>(
        null,
    );
    const [error, setError] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [activeDrag, setActiveDrag] = useState<
        | { type: 'profile'; profile: ServerProfile }
        | { type: 'folder'; folder: Folder }
        | null
    >(null);
    const rafRef = useRef<number | null>(null);
    const profilesRef = useRef(profiles);
    const foldersRef = useRef(folders);

    useEffect(() => {
        profilesRef.current = profiles;
    }, [profiles]);

    useEffect(() => {
        foldersRef.current = folders;
    }, [folders]);

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: { distance: 5 },
        }),
        useSensor(KeyboardSensor),
    );

    const connect = useConnectionStore((s) => s.connect);
    const addSession = useConnectionStore((s) => s.addSession);
    const updateSessionState = useConnectionStore((s) => s.updateSessionState);
    const removeSession = useConnectionStore((s) => s.removeSession);
    const setSessionError = useConnectionStore((s) => s.setSessionError);
    const disconnect = useConnectionStore((s) => s.disconnect);
    const createTab = useTabStore((s) => s.createTab);
    const setPaneLayout = useTabStore((s) => s.setPaneLayout);

    const folderIds = useMemo(() => folders.map((f) => f.id), [folders]);
    const { isExpanded, toggle } = useExpandedFolders(folderIds);

    const tree = useMemo(
        () => buildTree(folders, profiles),
        [folders, profiles],
    );

    const refresh = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const [profileList, folderList] = await Promise.all([
                getServerProfiles(),
                getFolders(),
            ]);
            setProfiles(profileList);
            setFolders(folderList);
        } catch (e) {
            setProfiles([]);
            setFolders([]);
            setError(extractErrorMessage(e));
        } finally {
            setLoading(false);
        }
    }, []);

    const handleConnect = useCallback(
        (profile: ServerProfile) => {
            setError(null);

            const tempId = crypto.randomUUID();
            addSession(tempId, 'ssh', profile.id, profile.name);

            const tabId = createTab(profile.name, profile.iconColor);
            setPaneLayout(tabId, {
                type: 'leaf',
                id: crypto.randomUUID(),
                sessionId: tempId,
                contentType: 'terminal',
            });
            window.dispatchEvent(
                new CustomEvent('sidebar-switch-tab', { detail: 'sftp' }),
            );

            connect(profile.id, profile.name)
                .then((sessionId) => {
                    const tabExists = useTabStore
                        .getState()
                        .tabs.some((t) => t.id === tabId);
                    if (!tabExists) {
                        void disconnect(sessionId).catch(() => {});
                        removeSession(sessionId);
                        removeSession(tempId);
                        return;
                    }
                    setPaneLayout(tabId, {
                        type: 'leaf',
                        id: crypto.randomUUID(),
                        sessionId,
                        contentType: 'terminal',
                    });
                    removeSession(tempId);
                })
                .catch((e) => {
                    setSessionError(tempId, extractErrorMessage(e));
                });
        },
        [
            addSession,
            connect,
            createTab,
            disconnect,
            removeSession,
            setPaneLayout,
            setSessionError,
        ],
    );

    const handleDuplicate = useCallback(
        async (profile: ServerProfile) => {
            setError(null);
            try {
                await duplicateServerProfile(profile.id);
                await refresh();
            } catch (e) {
                setError(extractErrorMessage(e));
            }
        },
        [refresh],
    );

    const sessions = useConnectionStore((s) => s.sessions);

    const handleBrowseFiles = useCallback(
        async (profile: ServerProfile) => {
            setError(null);
            try {
                const existingSession = Object.values(sessions).find(
                    (s) =>
                        s.profileId === profile.id &&
                        s.state !== 'failed' &&
                        s.state !== 'disconnected',
                );

                let sessionId = existingSession?.sessionId;
                if (!sessionId) {
                    sessionId = await connect(profile.id, profile.name);
                }

                const existingTab = useTabStore
                    .getState()
                    .findTabBySessionId(sessionId);
                if (existingTab) {
                    useTabStore.getState().switchTab(existingTab.id);
                } else {
                    const tabId = createTab(profile.name, profile.iconColor);
                    setPaneLayout(tabId, {
                        type: 'leaf',
                        id: crypto.randomUUID(),
                        sessionId,
                        contentType: 'terminal',
                    });
                }

                window.dispatchEvent(
                    new CustomEvent('sidebar-switch-tab', { detail: 'sftp' }),
                );
            } catch (e) {
                setError(extractErrorMessage(e));
            }
        },
        [connect, createTab, setPaneLayout, sessions],
    );

    const handleNewSubfolder = useCallback((parentId: string) => {
        setFolderDialog({ mode: 'create', folder: null, parentId });
    }, []);

    const handleRenameFolder = useCallback((folder: Folder) => {
        setFolderDialog({ mode: 'rename', folder, parentId: null });
    }, []);

    const handleDeleteFolderRequest = useCallback((folder: Folder) => {
        setDeleteFolderTarget(folder);
    }, []);

    const isSearching = debouncedSearch.trim().length > 0;
    const searchIsExpanded = useCallback(() => true, []);
    const effectiveIsExpanded = isSearching ? searchIsExpanded : isExpanded;

    const visibleTree = useMemo(
        () => (isSearching ? filterTree(tree, debouncedSearch) : tree),
        [tree, debouncedSearch, isSearching],
    );

    const visibleItems = useMemo(
        () => flattenVisibleTree(visibleTree, effectiveIsExpanded),
        [visibleTree, effectiveIsExpanded],
    );

    const { focusedId, handleKeyDown } = useTreeKeyboardNav(visibleItems, {
        onConnect: (profileId) => {
            const profile = profiles.find((p) => p.id === profileId);
            if (profile) handleConnect(profile);
        },
        onToggle: toggle,
    });

    useEffect(() => {
        const timer = setTimeout(() => setDebouncedSearch(searchQuery), 150);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    const handleMoveProfile = useCallback(
        (profileId: string, folderId: string | null, sortOrder: number) => {
            const snapshotProfiles = profilesRef.current;
            const snapshotFolders = foldersRef.current;
            const { profiles: newProfiles, folders: newFolders } =
                reassignProfileSortOrders({
                    profiles: snapshotProfiles,
                    folders: snapshotFolders,
                    movedProfileId: profileId,
                    newFolderId: folderId,
                    newSortOrder: sortOrder,
                });
            setProfiles(newProfiles);
            setFolders(newFolders);
            reorderProfile(profileId, folderId, sortOrder)
                .then(() => refresh())
                .catch((e) => {
                    setError(extractErrorMessage(e));
                    setProfiles(snapshotProfiles);
                    setFolders(snapshotFolders);
                });
        },
        [refresh],
    );

    const handleMoveFolder = useCallback(
        (folderId: string, parentId: string | null, sortOrder: number) => {
            const snapshotProfiles = profilesRef.current;
            const snapshotFolders = foldersRef.current;
            const { profiles: newProfiles, folders: newFolders } =
                reassignFolderSortOrders({
                    profiles: snapshotProfiles,
                    folders: snapshotFolders,
                    movedFolderId: folderId,
                    newParentId: parentId,
                    newSortOrder: sortOrder,
                });
            setProfiles(newProfiles);
            setFolders(newFolders);
            reorderFolder(folderId, parentId, sortOrder)
                .then(() => refresh())
                .catch((e) => {
                    setError(extractErrorMessage(e));
                    setProfiles(snapshotProfiles);
                    setFolders(snapshotFolders);
                });
        },
        [refresh],
    );

    const handleDragStart = (event: DragStartEvent) => {
        const data = event.active.data.current;
        if (data?.type === 'profile' && data.profile) {
            setActiveDrag({ type: 'profile', profile: data.profile });
        } else if (data?.type === 'folder' && data.folder) {
            setActiveDrag({ type: 'folder', folder: data.folder });
        }
    };

    const computeDropPosition = (
        rectTop: number,
        rectHeight: number,
        pointerY: number,
        isFolder: boolean,
    ): DropPosition => {
        const relativeY = pointerY - rectTop;
        const height = rectHeight;
        if (isFolder) {
            if (relativeY < height * 0.25) return 'before';
            if (relativeY > height * 0.75) return 'after';
            return 'inside';
        }
        return relativeY < height / 2 ? 'before' : 'after';
    };

    const computeEndSortOrder = (parentId: string | null): number => {
        if (parentId) {
            const childFolders = folders
                .filter((f) => f.parentId === parentId)
                .map((f) => f.sortOrder);
            const childProfiles = profiles
                .filter((p) => p.folderId === parentId)
                .map((p) => p.sortOrder);
            const maxSort = Math.max(...childFolders, ...childProfiles, -1);
            return maxSort + 1;
        }
        const rootFolders = folders
            .filter((f) => !f.parentId)
            .map((f) => f.sortOrder);
        const rootProfiles = profiles
            .filter((p) => !p.folderId)
            .map((p) => p.sortOrder);
        const maxSort = Math.max(...rootFolders, ...rootProfiles, -1);
        return maxSort + 1;
    };

    const handleDragMove = (event: DragMoveEvent) => {
        const { over, activatorEvent, delta } = event;
        if (!over) {
            dropIndicatorStore.clear();
            return;
        }
        const overData = over.data.current;
        const pointerY = (activatorEvent as MouseEvent).clientY + delta.y;
        const overRect = over.rect;
        const isFolder = overData?.type === 'folder';
        const position = computeDropPosition(
            overRect.top,
            overRect.height,
            pointerY,
            isFolder,
        );
        const targetId = String(over.id);
        if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
        }
        rafRef.current = requestAnimationFrame(() => {
            rafRef.current = null;
            dropIndicatorStore.set({ targetId, position });
        });
    };

    const handleDragEnd = (event: DragEndEvent) => {
        setActiveDrag(null);
        if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
        }
        dropIndicatorStore.clear();
        const { active, over, activatorEvent, delta } = event;

        const activeData = active.data.current;
        if (!activeData) return;

        const activeType = activeData.type;
        const activeId =
            activeData.type === 'profile'
                ? activeData.profile.id
                : activeData.folder.id;

        const pointerY = (activatorEvent as MouseEvent).clientY + delta.y;

        // No drop target → append to root end
        if (!over) {
            const endSort = computeEndSortOrder(null);
            if (activeType === 'profile') {
                handleMoveProfile(activeId, null, endSort);
            } else if (activeType === 'folder') {
                handleMoveFolder(activeId, null, endSort);
            }
            return;
        }

        const overData = over.data.current;
        const overRect = over.rect;
        const isFolder = overData?.type === 'folder';
        const pos = computeDropPosition(
            overRect.top,
            overRect.height,
            pointerY,
            isFolder,
        );

        // Folder target (check before root-drop since folder is more specific)
        if (overData?.type === 'folder' && overData.folder) {
            const targetFolder = overData.folder;
            if (pos === 'inside') {
                const endSort = computeEndSortOrder(targetFolder.id);
                if (activeType === 'profile') {
                    handleMoveProfile(activeId, targetFolder.id, endSort);
                } else if (
                    activeType === 'folder' &&
                    activeId !== targetFolder.id
                ) {
                    handleMoveFolder(activeId, targetFolder.id, endSort);
                }
            } else if (pos === 'before' || pos === 'after') {
                const sortOrder =
                    pos === 'before'
                        ? targetFolder.sortOrder
                        : targetFolder.sortOrder + 1;
                if (activeType === 'profile') {
                    handleMoveProfile(
                        activeId,
                        targetFolder.parentId,
                        sortOrder,
                    );
                } else if (
                    activeType === 'folder' &&
                    activeId !== targetFolder.id
                ) {
                    handleMoveFolder(
                        activeId,
                        targetFolder.parentId,
                        sortOrder,
                    );
                }
            }
            return;
        }

        // Profile target
        if (overData?.type === 'profile' && overData.profile) {
            const targetProfile = overData.profile;
            const sortOrder =
                pos === 'before'
                    ? targetProfile.sortOrder
                    : targetProfile.sortOrder + 1;
            if (activeType === 'profile' && activeId !== targetProfile.id) {
                handleMoveProfile(activeId, targetProfile.folderId, sortOrder);
            } else if (activeType === 'folder') {
                handleMoveFolder(activeId, targetProfile.folderId, sortOrder);
            }
            return;
        }
    };

    const handleDeleteFolder = async () => {
        if (!deleteFolderTarget) return;
        await deleteFolder(deleteFolderTarget.id);
        await refresh();
    };

    useEffect(() => {
        refresh();
    }, [refresh]);

    const profilesVersion = useRefreshStore((s) => s.profilesVersion);
    const foldersVersion = useRefreshStore((s) => s.foldersVersion);
    useEffect(() => {
        if (profilesVersion > 0 || foldersVersion > 0) {
            refresh();
        }
    }, [profilesVersion, foldersVersion, refresh]);

    useEffect(() => {
        return () => {
            if (rafRef.current !== null) {
                cancelAnimationFrame(rafRef.current);
            }
        };
    }, []);

    const isEmpty = !loading && profiles.length === 0 && folders.length === 0;

    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>
                <div className='flex h-full flex-col'>
                    <div className='flex items-center gap-1.5 px-3 py-2'>
                        <div className='relative flex-1'>
                            <SearchIcon className='text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2' />
                            <Input
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder='Search...'
                                className='h-9 pl-8 text-sm'
                            />
                        </div>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant='ghost'
                                    size='icon-sm'
                                    onClick={() => setDialogOpen(true)}
                                >
                                    <PlusIcon data-icon />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent side='bottom'>
                                New Connection
                            </TooltipContent>
                        </Tooltip>
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <Button
                                    variant='ghost'
                                    size='icon-sm'
                                    onClick={() =>
                                        setFolderDialog({
                                            mode: 'create',
                                            folder: null,
                                            parentId: null,
                                        })
                                    }
                                >
                                    <FolderPlusIcon data-icon />
                                </Button>
                            </TooltipTrigger>
                            <TooltipContent side='bottom'>
                                New Folder
                            </TooltipContent>
                        </Tooltip>
                    </div>
                    <div className='px-3 pt-1.5 pb-1'>
                        <span className='text-muted-foreground text-xs font-medium tracking-wider uppercase'>
                            Connections
                        </span>
                    </div>
                    <div className='flex-1 overflow-y-auto'>
                        {loading ? (
                            <div className='text-muted-foreground px-4 py-8 text-center text-sm'>
                                Loading...
                            </div>
                        ) : isEmpty ? (
                            <div className='p-2'>
                                <Empty>
                                    <EmptyHeader>
                                        <EmptyMedia variant='icon'>
                                            <ServerIcon />
                                        </EmptyMedia>
                                        <EmptyTitle>No servers yet</EmptyTitle>
                                        <EmptyDescription>
                                            Add a connection to get started.
                                        </EmptyDescription>
                                    </EmptyHeader>
                                    <EmptyContent>
                                        <Button
                                            variant='outline'
                                            size='sm'
                                            onClick={() => setDialogOpen(true)}
                                        >
                                            <PlusIcon data-icon='inline-start' />
                                            Add Connection
                                        </Button>
                                    </EmptyContent>
                                </Empty>
                            </div>
                        ) : (
                            <DndContext
                                sensors={sensors}
                                collisionDetection={closestCorners}
                                onDragStart={handleDragStart}
                                onDragMove={handleDragMove}
                                onDragEnd={handleDragEnd}
                                onDragCancel={() => {
                                    setActiveDrag(null);
                                    if (rafRef.current !== null) {
                                        cancelAnimationFrame(rafRef.current);
                                        rafRef.current = null;
                                    }
                                    dropIndicatorStore.clear();
                                }}
                            >
                                <RootDropZone>
                                    <div
                                        tabIndex={0}
                                        onKeyDown={handleKeyDown}
                                        className='flex flex-col gap-0.5 p-2 outline-none'
                                    >
                                        <div className='flex flex-col gap-0.5 rounded-md'>
                                            {getItems(visibleTree).map(
                                                (entry) =>
                                                    entry.kind === 'folder' ? (
                                                        <MemoizedFolderTreeItem
                                                            key={
                                                                entry.folder.id
                                                            }
                                                            node={entry.node}
                                                            depth={0}
                                                            isExpanded={
                                                                effectiveIsExpanded
                                                            }
                                                            toggle={toggle}
                                                            focusedId={
                                                                focusedId
                                                            }
                                                            onNewSubfolder={
                                                                handleNewSubfolder
                                                            }
                                                            onRenameFolder={
                                                                handleRenameFolder
                                                            }
                                                            onDeleteFolder={
                                                                handleDeleteFolderRequest
                                                            }
                                                            onConnect={
                                                                handleConnect
                                                            }
                                                            onConnectAs={
                                                                setConnectAsProfile
                                                            }
                                                            onBrowseFiles={
                                                                handleBrowseFiles
                                                            }
                                                            onEdit={
                                                                setEditingProfile
                                                            }
                                                            onDuplicate={
                                                                handleDuplicate
                                                            }
                                                            onDelete={
                                                                setDeleteTarget
                                                            }
                                                        />
                                                    ) : (
                                                        <MemoizedConnectionTreeItem
                                                            key={
                                                                entry.profile.id
                                                            }
                                                            profile={
                                                                entry.profile
                                                            }
                                                            depth={0}
                                                            focusedId={
                                                                focusedId
                                                            }
                                                            onConnect={
                                                                handleConnect
                                                            }
                                                            onConnectAs={
                                                                setConnectAsProfile
                                                            }
                                                            onBrowseFiles={
                                                                handleBrowseFiles
                                                            }
                                                            onEdit={
                                                                setEditingProfile
                                                            }
                                                            onDuplicate={
                                                                handleDuplicate
                                                            }
                                                            onDelete={
                                                                setDeleteTarget
                                                            }
                                                        />
                                                    ),
                                            )}
                                        </div>
                                    </div>
                                </RootDropZone>
                                <DragOverlay>
                                    {activeDrag?.type === 'profile' && (
                                        <div className='bg-background flex items-center gap-2 rounded-md px-2 py-1.5 shadow-md'>
                                            <ServerIcon className='text-muted-foreground size-4 shrink-0' />
                                            <span className='truncate text-sm'>
                                                {activeDrag.profile.name}
                                            </span>
                                        </div>
                                    )}
                                    {activeDrag?.type === 'folder' && (
                                        <div className='bg-background flex items-center gap-2 rounded-md px-2 py-1.5 shadow-md'>
                                            <FolderIcon className='text-muted-foreground size-4 shrink-0' />
                                            <span className='truncate text-sm font-medium'>
                                                {activeDrag.folder.name}
                                            </span>
                                        </div>
                                    )}
                                </DragOverlay>
                            </DndContext>
                        )}
                    </div>
                    {error && (
                        <div className='px-2 py-1'>
                            <Alert variant='destructive'>
                                <AlertDescription>{error}</AlertDescription>
                            </Alert>
                        </div>
                    )}
                    <AddConnectionDialog
                        key={editingProfile?.id ?? 'create'}
                        open={dialogOpen || editingProfile !== null}
                        onOpenChange={(open) => {
                            if (!open) setEditingProfile(null);
                            setDialogOpen(open);
                        }}
                        onCreated={refresh}
                        editProfile={editingProfile}
                        onUpdated={refresh}
                    />
                    <ConnectAsDialog
                        open={connectAsProfile !== null}
                        onOpenChange={(open) =>
                            !open && setConnectAsProfile(null)
                        }
                        profile={connectAsProfile}
                        onConnect={(sessionId, username) => {
                            addSession(
                                sessionId,
                                'ssh',
                                connectAsProfile?.id ?? null,
                                connectAsProfile?.name ?? null,
                                username,
                            );
                            updateSessionState(sessionId, 'connected');
                            const tabId = createTab(
                                connectAsProfile?.name ?? 'Terminal',
                                connectAsProfile?.iconColor ?? null,
                            );
                            setPaneLayout(tabId, {
                                type: 'leaf',
                                id: crypto.randomUUID(),
                                sessionId,
                                contentType: 'terminal',
                            });
                            window.dispatchEvent(
                                new CustomEvent('sidebar-switch-tab', {
                                    detail: 'sftp',
                                }),
                            );
                            setConnectAsProfile(null);
                        }}
                    />
                    <DeleteConfirmDialog
                        open={deleteTarget !== null}
                        onOpenChange={(open) => !open && setDeleteTarget(null)}
                        profile={deleteTarget}
                        onConfirm={async () => {
                            if (!deleteTarget) return;
                            await deleteServerProfile(deleteTarget.id);
                            await refresh();
                        }}
                    />
                    {folderDialog && (
                        <FolderDialog
                            open={folderDialog !== null}
                            onOpenChange={(open) =>
                                !open && setFolderDialog(null)
                            }
                            mode={folderDialog.mode}
                            folder={folderDialog.folder}
                            parentId={folderDialog.parentId}
                            onDone={refresh}
                        />
                    )}
                    <FolderDeleteDialog
                        open={deleteFolderTarget !== null}
                        onOpenChange={(open) =>
                            !open && setDeleteFolderTarget(null)
                        }
                        folder={deleteFolderTarget}
                        onConfirm={handleDeleteFolder}
                    />
                </div>
            </ContextMenuTrigger>
            <ContextMenuContent>
                <ContextMenuItem
                    onClick={() =>
                        setFolderDialog({
                            mode: 'create',
                            folder: null,
                            parentId: null,
                        })
                    }
                >
                    <FolderPlusIcon data-icon='inline-start' />
                    New Folder
                </ContextMenuItem>
                <ContextMenuItem onClick={() => setDialogOpen(true)}>
                    <PlusIcon data-icon='inline-start' />
                    Add Connection
                </ContextMenuItem>
                <ContextMenuItem
                    onClick={async () => {
                        try {
                            await importProfiles();
                            await refresh();
                        } catch {}
                    }}
                >
                    <UploadIcon data-icon='inline-start' />
                    Import
                </ContextMenuItem>
            </ContextMenuContent>
        </ContextMenu>
    );
}
