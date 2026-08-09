import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuGroup,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuTrigger,
} from '@/components/ui/context-menu';
import {
    ChevronRightIcon,
    FolderIcon,
    FolderPlusIcon,
    PencilIcon,
    TrashIcon,
} from 'lucide-react';
import type { ServerProfile } from '@/types/domain';
import type { TreeNode } from '@/lib/tree';
import { countDescendants } from '@/lib/tree';
import { cn } from '@/lib/utils';
import { ConnectionTreeItem } from './ConnectionTreeItem';

interface FolderTreeItemProps {
    node: TreeNode;
    depth: number;
    isExpanded: (id: string) => boolean;
    toggle: (id: string) => void;
    onMoveProfile: (profileId: string, folderId: string | null) => void;
    onNewSubfolder: (parentId: string) => void;
    onRenameFolder: (folder: TreeNode['folder']) => void;
    onDeleteFolder: (folder: TreeNode['folder']) => void;
    onConnect: (profile: ServerProfile) => void;
    onConnectAs: (profile: ServerProfile) => void;
    onEdit: (profile: ServerProfile) => void;
    onDuplicate: (profile: ServerProfile) => void;
    onDelete: (profile: ServerProfile) => void;
}

export function FolderTreeItem({
    node,
    depth,
    isExpanded,
    toggle,
    onMoveProfile,
    onNewSubfolder,
    onRenameFolder,
    onDeleteFolder,
    onConnect,
    onConnectAs,
    onEdit,
    onDuplicate,
    onDelete,
}: FolderTreeItemProps) {
    const [isDragOver, setIsDragOver] = useState(false);
    const folder = node.folder!;
    const expanded = isExpanded(folder.id);
    const count = countDescendants(node);

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        setIsDragOver(false);
        const profileId = e.dataTransfer.getData('text/profile-id');
        if (profileId) {
            onMoveProfile(profileId, folder.id);
        }
    };

    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>
                <Collapsible
                    open={expanded}
                    onOpenChange={() => toggle(folder.id)}
                >
                    <CollapsibleTrigger asChild>
                        <Button
                            variant='ghost'
                            size='sm'
                            className={cn(
                                'group w-full justify-start transition-none hover:bg-accent hover:text-accent-foreground',
                                { 'bg-sidebar-accent': isDragOver },
                            )}
                            style={{ paddingLeft: depth * 16 + 4 }}
                            onDragOver={(e) => {
                                e.preventDefault();
                                e.dataTransfer.dropEffect = 'move';
                                setIsDragOver(true);
                            }}
                            onDragLeave={() => setIsDragOver(false)}
                            onDrop={handleDrop}
                        >
                            <ChevronRightIcon
                                data-icon='inline-start'
                                className='transition-transform group-data-[state=open]:rotate-90'
                            />
                            <FolderIcon data-icon='inline-start' />
                            <span className='truncate text-sm font-medium'>
                                {folder.name}
                            </span>
                            <span className='text-muted-foreground text-xs'>
                                {count}
                            </span>
                        </Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent className='ml-5'>
                        <div className='flex flex-col gap-0.5'>
                            {node.children.map((child) => (
                                <FolderTreeItem
                                    key={child.folder!.id}
                                    node={child}
                                    depth={depth + 1}
                                    isExpanded={isExpanded}
                                    toggle={toggle}
                                    onMoveProfile={onMoveProfile}
                                    onNewSubfolder={onNewSubfolder}
                                    onRenameFolder={onRenameFolder}
                                    onDeleteFolder={onDeleteFolder}
                                    onConnect={onConnect}
                                    onConnectAs={onConnectAs}
                                    onEdit={onEdit}
                                    onDuplicate={onDuplicate}
                                    onDelete={onDelete}
                                />
                            ))}
                            {node.profiles.map((profile) => (
                                <ConnectionTreeItem
                                    key={profile.id}
                                    profile={profile}
                                    depth={depth + 1}
                                    onConnect={onConnect}
                                    onConnectAs={onConnectAs}
                                    onEdit={onEdit}
                                    onDuplicate={onDuplicate}
                                    onDelete={onDelete}
                                />
                            ))}
                        </div>
                    </CollapsibleContent>
                </Collapsible>
            </ContextMenuTrigger>
            <ContextMenuContent>
                <ContextMenuGroup>
                    <ContextMenuItem
                        onClick={() => onNewSubfolder(folder.id)}
                    >
                        <FolderPlusIcon data-icon='inline-start' />
                        New Subfolder
                    </ContextMenuItem>
                    <ContextMenuItem
                        onClick={() => onRenameFolder(folder)}
                    >
                        <PencilIcon data-icon='inline-start' />
                        Rename...
                    </ContextMenuItem>
                </ContextMenuGroup>
                <ContextMenuSeparator />
                <ContextMenuGroup>
                    <ContextMenuItem
                        variant='destructive'
                        onClick={() => onDeleteFolder(folder)}
                    >
                        <TrashIcon data-icon='inline-start' />
                        Delete
                    </ContextMenuItem>
                </ContextMenuGroup>
            </ContextMenuContent>
        </ContextMenu>
    );
}
