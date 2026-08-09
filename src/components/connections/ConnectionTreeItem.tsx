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
import type { ServerProfile } from '@/types/domain';
import { cn } from '@/lib/utils';

interface ConnectionTreeItemProps {
    profile: ServerProfile;
    depth: number;
    onConnect: (profile: ServerProfile) => void;
    onConnectAs: (profile: ServerProfile) => void;
    onEdit: (profile: ServerProfile) => void;
    onDuplicate: (profile: ServerProfile) => void;
    onDelete: (profile: ServerProfile) => void;
}

export function ConnectionTreeItem({
    profile,
    depth,
    onConnect,
    onConnectAs,
    onEdit,
    onDuplicate,
    onDelete,
}: ConnectionTreeItemProps) {
    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <div
                            draggable
                            onDragStart={(e) => {
                                e.dataTransfer.setData(
                                    'text/profile-id',
                                    profile.id,
                                );
                                e.dataTransfer.effectAllowed = 'move';
                            }}
                            onDoubleClick={() => onConnect(profile)}
                            style={{ paddingLeft: depth * 16 + 8 }}
                            className={cn(
                                'hover:bg-sidebar-accent flex cursor-default items-center gap-2 rounded-md py-1.5 pr-2 transition-colors',
                            )}
                        >
                            <ServerIcon className='text-muted-foreground size-4 shrink-0' />
                            <span className='truncate text-sm'>
                                {profile.name}
                            </span>
                        </div>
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
            </ContextMenuTrigger>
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
    );
}
