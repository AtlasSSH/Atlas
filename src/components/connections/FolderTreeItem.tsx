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
    FolderIcon,
    FolderOpenIcon,
    FolderPlusIcon,
    PencilIcon,
    TrashIcon,
} from 'lucide-react';
import { memo, useMemo } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { ServerProfile, Folder } from '@/types/domain';
import type { TreeNode } from '@/lib/tree';
import { countDescendants, getItems } from '@/lib/tree';
import { useDropIndicatorFor } from '@/contexts/drop-indicator';
import { cn } from '@/lib/utils';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';
import { MemoizedConnectionTreeItem } from './ConnectionTreeItem';

interface FolderTreeItemProps {
    node: TreeNode;
    depth: number;
    isExpanded: (id: string) => boolean;
    toggle: (id: string) => void;
    focusedId: string | null;
    onNewSubfolder: (parentId: string) => void;
    onRenameFolder: (folder: Folder) => void;
    onDeleteFolder: (folder: Folder) => void;
    onConnect: (profile: ServerProfile) => void;
    onConnectAs: (profile: ServerProfile) => void;
    onBrowseFiles: (profile: ServerProfile) => void;
    onEdit: (profile: ServerProfile) => void;
    onDuplicate: (profile: ServerProfile) => void;
    onDelete: (profile: ServerProfile) => void;
}

function FolderTreeItem({
    node,
    depth,
    isExpanded,
    toggle,
    focusedId,
    onNewSubfolder,
    onRenameFolder,
    onDeleteFolder,
    onConnect,
    onConnectAs,
    onBrowseFiles,
    onEdit,
    onDuplicate,
    onDelete,
}: FolderTreeItemProps) {
    const folder = node.folder!;
    const expanded = isExpanded(folder.id);
    const count = useMemo(() => countDescendants(node), [node]);
    const items = useMemo(() => getItems(node), [node]);
    const isFocused = focusedId === folder.id;
    const dropPos = useDropIndicatorFor(`folder:${folder.id}`);

    const {
        setNodeRef: setDraggableRef,
        attributes,
        listeners,
        isDragging,
    } = useDraggable({
        id: `folder:${folder.id}`,
        data: { type: 'folder', folder },
    });

    const { setNodeRef: setDroppableRef } = useDroppable({
        id: `folder:${folder.id}`,
        data: { type: 'folder', folder },
    });

    const setNodeRef = (ref: HTMLDivElement | null) => {
        setDraggableRef(ref);
        setDroppableRef(ref);
    };

    const style = {
        paddingLeft: depth * 12,
    };

    return (
        <Collapsible open={expanded} onOpenChange={() => toggle(folder.id)}>
            <div
                ref={setNodeRef}
                style={style}
                {...attributes}
                {...listeners}
                className={cn('relative cursor-grab', {
                    'bg-sidebar-accent rounded-md': dropPos === 'inside',
                    'ring-ring ring-2 ring-offset-1': isFocused,
                    'opacity-50': isDragging,
                })}
            >
                {dropPos === 'before' && (
                    <div className='bg-primary absolute -top-px right-0 left-0 h-0.5 rounded-full' />
                )}
                {dropPos === 'after' && (
                    <div className='bg-primary absolute right-0 -bottom-px left-0 h-0.5 rounded-full' />
                )}
                <ContextMenu>
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <ContextMenuTrigger asChild>
                                <CollapsibleTrigger asChild>
                                    <Button
                                        variant='ghost'
                                        size='sm'
                                        className='hover:bg-accent hover:text-accent-foreground active:bg-accent/50 data-[state=open]:bg-accent data-[state=open]:text-accent-foreground h-auto w-full justify-start py-1.5 transition-colors active:translate-y-0!'
                                    >
                                        {expanded ? (
                                            <FolderOpenIcon
                                                data-icon='inline-start'
                                                style={{
                                                    color:
                                                        folder.iconColor ??
                                                        undefined,
                                                }}
                                            />
                                        ) : (
                                            <FolderIcon
                                                data-icon='inline-start'
                                                style={{
                                                    color:
                                                        folder.iconColor ??
                                                        undefined,
                                                }}
                                            />
                                        )}
                                        <span className='truncate text-sm leading-none font-medium'>
                                            {folder.name}
                                        </span>
                                        <span className='text-muted-foreground text-xs leading-none'>
                                            {count}
                                        </span>
                                    </Button>
                                </CollapsibleTrigger>
                            </ContextMenuTrigger>
                        </TooltipTrigger>
                        <TooltipContent side='right' sideOffset={8}>
                            <div className='text-xs'>
                                {folder.name} ({count} items)
                            </div>
                        </TooltipContent>
                    </Tooltip>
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
            </div>
            <CollapsibleContent className='relative ml-3'>
                <div className='flex flex-col gap-0.5 py-0.5'>
                    {items.length === 0 ? (
                        <div
                            style={{ paddingLeft: (depth + 1) * 12 + 8 }}
                            className='text-muted-foreground py-1.5 text-xs italic'
                        >
                            Empty folder
                        </div>
                    ) : (
                        items.map((entry) =>
                            entry.kind === 'folder' ? (
                                <MemoizedFolderTreeItem
                                    key={entry.folder.id}
                                    node={entry.node}
                                    depth={depth + 1}
                                    isExpanded={isExpanded}
                                    toggle={toggle}
                                    focusedId={focusedId}
                                    onNewSubfolder={onNewSubfolder}
                                    onRenameFolder={onRenameFolder}
                                    onDeleteFolder={onDeleteFolder}
                                    onConnect={onConnect}
                                    onConnectAs={onConnectAs}
                                    onBrowseFiles={onBrowseFiles}
                                    onEdit={onEdit}
                                    onDuplicate={onDuplicate}
                                    onDelete={onDelete}
                                />
                            ) : (
                                <MemoizedConnectionTreeItem
                                    key={entry.profile.id}
                                    profile={entry.profile}
                                    depth={depth + 1}
                                    focusedId={focusedId}
                                    onConnect={onConnect}
                                    onConnectAs={onConnectAs}
                                    onBrowseFiles={onBrowseFiles}
                                    onEdit={onEdit}
                                    onDuplicate={onDuplicate}
                                    onDelete={onDelete}
                                />
                            ),
                        )
                    )}
                </div>
            </CollapsibleContent>
        </Collapsible>
    );
}

export const MemoizedFolderTreeItem = memo(FolderTreeItem);
