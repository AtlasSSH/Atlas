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
    UserIcon,
    PencilIcon,
    CopyIcon,
    TrashIcon,
} from 'lucide-react';
import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { ServerProfile } from '@/types/domain';
import type { DropIndicator } from '@/lib/tree';
import { cn } from '@/lib/utils';

interface ConnectionTreeItemProps {
    profile: ServerProfile;
    depth: number;
    focusedId: string | null;
    dropIndicator: DropIndicator | null;
    onConnect: (profile: ServerProfile) => void;
    onConnectAs: (profile: ServerProfile) => void;
    onEdit: (profile: ServerProfile) => void;
    onDuplicate: (profile: ServerProfile) => void;
    onDelete: (profile: ServerProfile) => void;
}

export function ConnectionTreeItem({
    profile,
    depth,
    focusedId,
    dropIndicator,
    onConnect,
    onConnectAs,
    onEdit,
    onDuplicate,
    onDelete,
}: ConnectionTreeItemProps) {
    const isFocused = focusedId === profile.id;
    const dropPos = dropIndicator?.targetId === `profile:${profile.id}`
        ? dropIndicator.position
        : null;
    const {
        setNodeRef: setDraggableRef,
        attributes,
        listeners,
        isDragging,
    } = useDraggable({
        id: `profile:${profile.id}`,
        data: { type: 'profile', profile },
    });

    const {
        setNodeRef: setDroppableRef,
    } = useDroppable({
        id: `profile:${profile.id}`,
        data: { type: 'profile', profile },
    });

    const setNodeRef = (ref: HTMLDivElement | null) => {
        setDraggableRef(ref);
        setDroppableRef(ref);
    };

    const style = {
        paddingLeft: depth * 16 + 4,
    };

    return (
        <div
            ref={setNodeRef}
            style={style}
            {...attributes}
            {...listeners}
            onDoubleClick={() => onConnect(profile)}
            className={cn('relative cursor-grab', {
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
                <Tooltip>
                    <TooltipTrigger asChild>
                        <ContextMenuTrigger asChild>
                            <div className='hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent flex cursor-default items-center gap-1 rounded-md py-1.5 pl-2 pr-3 transition-colors'>
                                <ServerIcon className='size-4 shrink-0' />
                                <span className='truncate text-sm leading-none font-medium'>
                                    {profile.name}
                                </span>
                            </div>
                        </ContextMenuTrigger>
                    </TooltipTrigger>
                <TooltipContent side='right' sideOffset={8}>
                    <div className='font-mono text-xs'>
                        {profile.username}@{profile.hostname}:
                        {profile.port}
                    </div>
                    <div className='text-muted-foreground text-xs'>
                        Auth: {profile.authType}
                    </div>
                </TooltipContent>
            </Tooltip>
            <ContextMenuContent>
                <ContextMenuGroup>
                    <ContextMenuItem
                        onClick={() => onConnect(profile)}
                    >
                        <TerminalIcon data-icon='inline-start' />
                        Connect
                    </ContextMenuItem>
                    <ContextMenuItem
                        onClick={() => onConnectAs(profile)}
                    >
                        <UserIcon data-icon='inline-start' />
                        Connect as...
                    </ContextMenuItem>
                </ContextMenuGroup>
                <ContextMenuSeparator />
                <ContextMenuGroup>
                    <ContextMenuItem onClick={() => onEdit(profile)}>
                        <PencilIcon data-icon='inline-start' />
                        Edit...
                    </ContextMenuItem>
                    <ContextMenuItem
                        onClick={() => onDuplicate(profile)}
                    >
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
