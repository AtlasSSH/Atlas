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
import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { ServerProfile } from '@/types/domain';
import type { TreeNode, DropIndicator } from '@/lib/tree';
import { countDescendants, getItems } from '@/lib/tree';
import { cn } from '@/lib/utils';
import { ConnectionTreeItem } from './ConnectionTreeItem';

interface FolderTreeItemProps {
    node: TreeNode;
    depth: number;
    isExpanded: (id: string) => boolean;
    toggle: (id: string) => void;
    focusedId: string | null;
    dropIndicator: DropIndicator | null;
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
    focusedId,
    dropIndicator,
    onNewSubfolder,
    onRenameFolder,
    onDeleteFolder,
    onConnect,
    onConnectAs,
    onEdit,
    onDuplicate,
    onDelete,
}: FolderTreeItemProps) {
    const folder = node.folder!;
    const expanded = isExpanded(folder.id);
    const count = countDescendants(node);
    const isFocused = focusedId === folder.id;
    const dropPos = dropIndicator?.targetId === `folder:${folder.id}`
        ? dropIndicator.position
        : null;

    const {
        setNodeRef: setDraggableRef,
        attributes,
        listeners,
        isDragging,
    } = useDraggable({
        id: `folder:${folder.id}`,
        data: { type: 'folder', folder },
    });

    const {
        setNodeRef: setDroppableRef,
    } = useDroppable({
        id: `folder:${folder.id}`,
        data: { type: 'folder', folder },
    });

    const setNodeRef = (ref: HTMLDivElement | null) => {
        setDraggableRef(ref);
        setDroppableRef(ref);
    };

    const style = {
        paddingLeft: depth * 16 + 4,
    };

    return (
        <Collapsible
            open={expanded}
            onOpenChange={() => toggle(folder.id)}
        >
            <div
                ref={setNodeRef}
                style={style}
                {...attributes}
                {...listeners}
                className={cn('relative cursor-grab', {
                    'bg-sidebar-accent rounded-md': dropPos === 'inside',
                    'ring-2 ring-ring ring-offset-1': isFocused,
                    'opacity-50': isDragging,
                })}
            >
                {dropPos === 'before' && (
                    <div className='bg-primary absolute -top-px left-0 right-0 h-0.5 rounded-full' />
                )}
                {dropPos === 'after' && (
                    <div className='bg-primary absolute -bottom-px left-0 right-0 h-0.5 rounded-full' />
                )}
                <ContextMenu>
                    <ContextMenuTrigger asChild>
                        <CollapsibleTrigger asChild>
                            <Button
                                variant='ghost'
                                size='sm'
                                className='h-auto w-full justify-start py-1.5 transition-colors hover:bg-accent hover:text-accent-foreground data-[state=open]:bg-accent data-[state=open]:text-accent-foreground'
                            >
                                {expanded ? (
                                    <FolderOpenIcon data-icon='inline-start' />
                                ) : (
                                    <FolderIcon data-icon='inline-start' />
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
            <CollapsibleContent className='relative ml-4 border-l border-sidebar-border'>
                <div className='flex flex-col gap-0.5 py-0.5'>
                    {getItems(node).length === 0 ? (
                        <div
                            style={{ paddingLeft: (depth + 1) * 16 + 4 }}
                            className='text-muted-foreground py-1.5 text-xs italic'
                        >
                            Empty folder
                        </div>
                    ) : (
                        getItems(node).map((entry) =>
                            entry.kind === 'folder' ? (
                                <FolderTreeItem
                                    key={entry.folder.id}
                                    node={entry.node}
                                    depth={depth + 1}
                                    isExpanded={isExpanded}
                                    toggle={toggle}
                                    focusedId={focusedId}
                                    dropIndicator={dropIndicator}
                                    onNewSubfolder={onNewSubfolder}
                                    onRenameFolder={onRenameFolder}
                                    onDeleteFolder={onDeleteFolder}
                                    onConnect={onConnect}
                                    onConnectAs={onConnectAs}
                                    onEdit={onEdit}
                                    onDuplicate={onDuplicate}
                                    onDelete={onDelete}
                                />
                            ) : (
                                <ConnectionTreeItem
                                    key={entry.profile.id}
                                    profile={entry.profile}
                                    depth={depth + 1}
                                    focusedId={focusedId}
                                    dropIndicator={dropIndicator}
                                    onConnect={onConnect}
                                    onConnectAs={onConnectAs}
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
