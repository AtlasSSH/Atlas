import { useState, useEffect, useCallback, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from '@/components/ui/empty';
import { PlusIcon, ServerIcon } from 'lucide-react';
import { AddConnectionDialog } from '@/components/connections/AddConnectionDialog';
import { ConnectAsDialog } from '@/components/connections/ConnectAsDialog';
import { DeleteConfirmDialog } from '@/components/connections/DeleteConfirmDialog';
import { FolderDialog } from '@/components/connections/FolderDialog';
import { FolderDeleteDialog } from '@/components/connections/FolderDeleteDialog';
import { FolderTreeItem } from '@/components/connections/FolderTreeItem';
import { ConnectionTreeItem } from '@/components/connections/ConnectionTreeItem';
import {
    getServerProfiles,
    getFolders,
    deleteServerProfile,
    duplicateServerProfile,
    deleteFolder,
    moveProfileToFolder,
} from '@/lib/ipc';
import { useConnectionStore } from '@/stores/connectionStore';
import { useTabStore } from '@/stores/tabStore';
import { useExpandedFolders } from '@/hooks/useExpandedFolders';
import { buildTree } from '@/lib/tree';
import type { ServerProfile, Folder } from '@/types/domain';
import { extractErrorMessage } from '@/lib/utils';

interface FolderDialogState {
    mode: 'create' | 'rename';
    folder: Folder | null;
    parentId: string | null;
}

export function Sidebar() {
    const [profiles, setProfiles] = useState<ServerProfile[]>([]);
    const [folders, setFolders] = useState<Folder[]>([]);
    const [loading, setLoading] = useState(true);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingProfile, setEditingProfile] = useState<ServerProfile | null>(
        null,
    );
    const [connectAsProfile, setConnectAsProfile] = useState<ServerProfile | null>(
        null,
    );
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

    const connect = useConnectionStore((s) => s.connect);
    const createTab = useTabStore((s) => s.createTab);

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

    const handleConnect = async (profile: ServerProfile) => {
        setError(null);
        try {
            await connect(profile.id);
            createTab(profile.name);
        } catch (e) {
            setError(extractErrorMessage(e));
        }
    };

    const handleDuplicate = async (profile: ServerProfile) => {
        setError(null);
        try {
            await duplicateServerProfile(profile.id);
            await refresh();
        } catch (e) {
            setError(extractErrorMessage(e));
        }
    };

    const handleMoveProfile = async (
        profileId: string,
        folderId: string | null,
    ) => {
        setError(null);
        try {
            await moveProfileToFolder(profileId, folderId);
            await refresh();
        } catch (e) {
            setError(extractErrorMessage(e));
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

    const isEmpty =
        !loading &&
        profiles.length === 0 &&
        folders.length === 0;

    return (
        <div className='bg-sidebar text-sidebar-foreground flex h-full flex-col'>
            <ScrollArea className='flex-1'>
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
                    <div className='flex flex-col gap-0.5 p-2'>
                        {tree.children.map((child) => (
                            <FolderTreeItem
                                key={child.folder!.id}
                                node={child}
                                depth={0}
                                isExpanded={isExpanded}
                                toggle={toggle}
                                onMoveProfile={handleMoveProfile}
                                onNewSubfolder={(parentId) =>
                                    setFolderDialog({
                                        mode: 'create',
                                        folder: null,
                                        parentId,
                                    })
                                }
                                onRenameFolder={(folder) =>
                                    setFolderDialog({
                                        mode: 'rename',
                                        folder,
                                        parentId: null,
                                    })
                                }
                                onDeleteFolder={(folder) =>
                                    setDeleteFolderTarget(folder)
                                }
                                onConnect={handleConnect}
                                onConnectAs={setConnectAsProfile}
                                onEdit={setEditingProfile}
                                onDuplicate={handleDuplicate}
                                onDelete={setDeleteTarget}
                            />
                        ))}
                        {tree.profiles.map((profile) => (
                            <ConnectionTreeItem
                                key={profile.id}
                                profile={profile}
                                depth={0}
                                onConnect={handleConnect}
                                onConnectAs={setConnectAsProfile}
                                onEdit={setEditingProfile}
                                onDuplicate={handleDuplicate}
                                onDelete={setDeleteTarget}
                            />
                        ))}
                    </div>
                )}
            </ScrollArea>
            {error && (
                <div className='px-2 py-1'>
                    <Alert variant='destructive'>
                        <AlertDescription>{error}</AlertDescription>
                    </Alert>
                </div>
            )}
            <div className='p-2'>
                <Button
                    variant='outline'
                    size='sm'
                    className='w-full'
                    onClick={() => setDialogOpen(true)}
                >
                    <PlusIcon data-icon='inline-start' />
                    Add Connection
                </Button>
            </div>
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
                onConnect={() => {
                    createTab(connectAsProfile?.name ?? 'Terminal');
                    setConnectAsProfile(null);
                }}
            />
            <DeleteConfirmDialog
                open={deleteTarget !== null}
                onOpenChange={(open) =>
                    !open && setDeleteTarget(null)
                }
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
    );
}
