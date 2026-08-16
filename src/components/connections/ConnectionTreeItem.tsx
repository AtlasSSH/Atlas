import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuGroup,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuTrigger,
} from '@/components/ui/context-menu';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import {
    ServerIcon,
    TerminalIcon,
    FolderTreeIcon,
    UserIcon,
    PencilIcon,
    CopyIcon,
    TrashIcon,
} from 'lucide-react';
import { memo } from 'react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { ServerProfile } from '@/types/domain';
import { useDropIndicatorFor } from '@/contexts/drop-indicator';
import { cn } from '@/lib/utils';

interface ConnectionTreeItemProps {
    profile: ServerProfile;
    depth: number;
    focusedId: string | null;
    onConnect: (profile: ServerProfile) => void;
    onConnectAs: (profile: ServerProfile) => void;
    onBrowseFiles: (profile: ServerProfile) => void;
    onEdit: (profile: ServerProfile) => void;
    onDuplicate: (profile: ServerProfile) => void;
    onDelete: (profile: ServerProfile) => void;
}

function ConnectionTreeItem({
    profile,
    depth,
    focusedId,
    onConnect,
    onConnectAs,
    onBrowseFiles,
    onEdit,
    onDuplicate,
    onDelete,
}: ConnectionTreeItemProps) {
    const isFocused = focusedId === profile.id;
    const dropPos = useDropIndicatorFor(`profile:${profile.id}`);
    const {
        setNodeRef: setDraggableRef,
        attributes,
        listeners,
        isDragging,
    } = useDraggable({
        id: `profile:${profile.id}`,
        data: { type: 'profile', profile },
    });

    const { setNodeRef: setDroppableRef } = useDroppable({
        id: `profile:${profile.id}`,
        data: { type: 'profile', profile },
    });

    const setNodeRef = (ref: HTMLDivElement | null) => {
        setDraggableRef(ref);
        setDroppableRef(ref);
    };

    const style = {
        paddingLeft: depth * 12,
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            {...attributes}
            {...listeners}
            onDoubleClick={() => onConnect(profile)}
            className={cn('relative cursor-grab', {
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
                            <div className='hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent flex cursor-default items-center gap-1 rounded-md py-1.5 pr-3 pl-2 transition-colors'>
                                <ServerIcon
                                    className='size-3.5 shrink-0'
                                    style={{
                                        color: profile.iconColor ?? undefined,
                                    }}
                                />
                                <span className='truncate text-sm leading-none font-medium'>
                                    {profile.name}
                                </span>
                            </div>
                        </ContextMenuTrigger>
                    </TooltipTrigger>
                    <TooltipContent side='right' sideOffset={8}>
                        <div className='font-mono text-xs'>
                            {profile.username}@{profile.hostname}:{profile.port}
                        </div>
                    </TooltipContent>
                </Tooltip>
                <ContextMenuContent>
                    <ContextMenuGroup>
                        <ContextMenuItem onClick={() => onConnect(profile)}>
                            <TerminalIcon data-icon='inline-start' />
                            Connect
                        </ContextMenuItem>
                        <ContextMenuItem onClick={() => onConnectAs(profile)}>
                            <UserIcon data-icon='inline-start' />
                            Connect as...
                        </ContextMenuItem>
                        <ContextMenuItem onClick={() => onBrowseFiles(profile)}>
                            <FolderTreeIcon data-icon='inline-start' />
                            Browse Files
                        </ContextMenuItem>
                    </ContextMenuGroup>
                    <ContextMenuSeparator />
                    <ContextMenuGroup>
                        <ContextMenuItem onClick={() => onEdit(profile)}>
                            <PencilIcon data-icon='inline-start' />
                            Edit...
                        </ContextMenuItem>
                        <ContextMenuItem onClick={() => onDuplicate(profile)}>
                            <CopyIcon data-icon='inline-start' />
                            Duplicate
                        </ContextMenuItem>
                    </ContextMenuGroup>
                    <ContextMenuSeparator />
                    <ContextMenuGroup>
                        <ContextMenuItem
                            variant='destructive'
                            onClick={() => onDelete(profile)}
                        >
                            <TrashIcon data-icon='inline-start' />
                            Delete
                        </ContextMenuItem>
                    </ContextMenuGroup>
                </ContextMenuContent>
            </ContextMenu>
        </div>
    );
}

export const MemoizedConnectionTreeItem = memo(ConnectionTreeItem);
