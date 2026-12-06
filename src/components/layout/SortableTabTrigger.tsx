import { memo, useCallback, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Button } from '@/components/ui/button';
import { TabsTrigger } from '@/components/ui/tabs';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuCheckboxItem,
    ContextMenuSeparator,
    ContextMenuTrigger,
} from '@/components/ui/context-menu';
import {
    TerminalIcon,
    XIcon,
    CopyIcon,
    FolderTreeIcon,
    BotIcon,
    PencilIcon,
    PinIcon,
    PinOffIcon,
    HashIcon,
} from 'lucide-react';
import { writeText } from '@tauri-apps/plugin-clipboard-manager';
import { cn } from '@/lib/utils';
import type { Tab, PaneNode } from '@/stores/tabStore';
import { useTabStore, resolvePaneSessionId } from '@/stores/tabStore';
import { useConnectionStore } from '@/stores/connectionStore';
import { setSessionMcpAccess } from '@/lib/ipc';
import type { SessionMeta } from '@/types/domain';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';

interface SortableTabTriggerProps {
    tab: Tab;
    onClose: (id: string) => void;
}

function collectLeafSessionIds(pane: PaneNode | null): string[] {
    if (!pane) return [];
    if (pane.type === 'leaf') return [pane.sessionId];
    return pane.children.flatMap((child) => collectLeafSessionIds(child));
}

function findSshSession(
    tab: Tab,
    sessions: Record<string, SessionMeta>,
): SessionMeta | null {
    const ids = collectLeafSessionIds(tab.paneLayout);
    for (const sid of ids) {
        const s = sessions[sid];
        if (s?.terminalType === 'ssh') return s;
    }
    return null;
}

function SortableTabTriggerImpl({ tab, onClose }: SortableTabTriggerProps) {
    const sessions = useConnectionStore((s) => s.sessions);
    const connect = useConnectionStore((s) => s.connect);
    const setMcpExcluded = useConnectionStore((s) => s.setMcpExcluded);
    const createTab = useTabStore((s) => s.createTab);
    const setPaneLayout = useTabStore((s) => s.setPaneLayout);
    const switchTab = useTabStore((s) => s.switchTab);
    const activeTabId = useTabStore((s) => s.activeTabId);
    const renameTab = useTabStore((s) => s.renameTab);
    const togglePin = useTabStore((s) => s.togglePin);

    const [renameOpen, setRenameOpen] = useState(false);
    const [renameValue, setRenameValue] = useState('');

    const sshSession = findSshSession(tab, sessions);
    const isActive = tab.id === activeTabId;
    const canDuplicate = sshSession?.profileId != null;

    const handleDuplicate = useCallback(async () => {
        if (!sshSession?.profileId) return;
        const placeholderId = crypto.randomUUID();
        const tabId = createTab(tab.name, tab.iconColor);
        setPaneLayout(tabId, {
            type: 'leaf',
            id: crypto.randomUUID(),
            sessionId: placeholderId,
            contentType: 'terminal',
        });
        try {
            const sid = await connect(
                sshSession.profileId,
                sshSession.profileName,
                undefined,
                sshSession.username ?? undefined,
                placeholderId,
            );
            setPaneLayout(tabId, {
                type: 'leaf',
                id: crypto.randomUUID(),
                sessionId: sid,
                contentType: 'terminal',
            });
        } catch (e) {
            // placeholder session entry is already 'failed' — the tab shows
            // the error overlay
            console.error('Duplicate failed:', e);
        }
    }, [
        sshSession,
        connect,
        createTab,
        setPaneLayout,
        tab.name,
        tab.iconColor,
    ]);

    const handleSftp = useCallback(() => {
        switchTab(tab.id);
        window.dispatchEvent(
            new CustomEvent('sidebar-switch-tab', { detail: 'sftp' }),
        );
    }, [switchTab, tab.id]);

    const handleCopySessionId = useCallback(() => {
        const activePaneId = useTabStore.getState().activePaneByTab[tab.id];
        const sid = resolvePaneSessionId(tab.paneLayout, activePaneId);
        if (sid) void writeText(sid);
    }, [tab.id, tab.paneLayout]);
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: tab.id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition: isDragging ? undefined : transition,
    };

    const handleRename = useCallback(
        (e: React.FormEvent) => {
            e.preventDefault();
            const trimmed = renameValue.trim();
            if (!trimmed) return;
            renameTab(tab.id, trimmed);
            setRenameOpen(false);
        },
        [renameValue, renameTab, tab.id],
    );

    return (
        <>
            <ContextMenu>
                <ContextMenuTrigger asChild>
                    <TabsTrigger
                        ref={setNodeRef}
                        style={style}
                        value={tab.id}
                        className={cn(
                            'group text-muted-foreground relative h-full flex-none gap-2 rounded-t-xl rounded-b-none border border-b-2 border-transparent pr-1 pl-3 transition-all duration-150',
                            {
                                'opacity-30': isDragging,
                                'hover:bg-muted/50 hover:text-foreground':
                                    !isActive,
                                'bg-background border-t-border border-l-border border-r-border text-foreground border-b-transparent shadow-sm':
                                    isActive,
                            },
                        )}
                        {...attributes}
                        {...listeners}
                        onAuxClick={(e) => {
                            if (e.button !== 1) return;
                            e.preventDefault();
                            e.stopPropagation();
                            onClose(tab.id);
                        }}
                        onMouseDownCapture={(e) => {
                            if (e.button === 1) e.preventDefault();
                        }}
                    >
                        <TerminalIcon
                            className='size-3.5'
                            style={{
                                color: tab.iconColor ?? undefined,
                            }}
                        />
                        <span>{tab.name}</span>
                        {tab.pinned ? (
                            <Button
                                asChild
                                variant='ghost'
                                size='icon-xs'
                                className='pointer-events-none ml-1'
                            >
                                <span>
                                    <PinIcon className='size-3' />
                                </span>
                            </Button>
                        ) : (
                            <Tooltip>
                                <TooltipTrigger asChild>
                                    <Button
                                        asChild
                                        variant='ghost'
                                        size='icon-xs'
                                        className='ml-1'
                                    >
                                        <span
                                            role='button'
                                            tabIndex={0}
                                            onPointerDown={(e) =>
                                                e.stopPropagation()
                                            }
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onClose(tab.id);
                                            }}
                                        >
                                            <XIcon className='size-3' />
                                        </span>
                                    </Button>
                                </TooltipTrigger>
                                <TooltipContent side='bottom'>
                                    Close Tab
                                </TooltipContent>
                            </Tooltip>
                        )}
                    </TabsTrigger>
                </ContextMenuTrigger>
                <ContextMenuContent>
                    <ContextMenuItem onSelect={() => togglePin(tab.id)}>
                        {tab.pinned ? (
                            <>
                                <PinOffIcon /> Unpin Tab
                            </>
                        ) : (
                            <>
                                <PinIcon /> Pin Tab
                            </>
                        )}
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    {canDuplicate && (
                        <ContextMenuItem onSelect={handleDuplicate}>
                            <CopyIcon /> Duplicate
                        </ContextMenuItem>
                    )}
                    {sshSession && (
                        <ContextMenuItem onSelect={handleSftp}>
                            <FolderTreeIcon /> SFTP
                        </ContextMenuItem>
                    )}
                    {sshSession && (
                        <ContextMenuCheckboxItem
                            checked={!sshSession.mcpExcluded}
                            onCheckedChange={(checked) => {
                                if (!sshSession) return;
                                setMcpExcluded(sshSession.sessionId, !checked);
                                void setSessionMcpAccess(
                                    sshSession.sessionId,
                                    checked,
                                );
                            }}
                        >
                            <BotIcon /> MCP Access
                        </ContextMenuCheckboxItem>
                    )}
                    {tab.paneLayout && (
                        <ContextMenuItem onSelect={handleCopySessionId}>
                            <HashIcon /> Copy Session ID
                        </ContextMenuItem>
                    )}
                    <ContextMenuSeparator />
                    <ContextMenuItem
                        onSelect={() => {
                            setRenameValue(tab.name);
                            setRenameOpen(true);
                        }}
                    >
                        <PencilIcon /> Rename
                    </ContextMenuItem>
                    <ContextMenuSeparator />
                    {!tab.pinned && (
                        <ContextMenuItem
                            variant='destructive'
                            onSelect={() => onClose(tab.id)}
                        >
                            <XIcon /> Close
                        </ContextMenuItem>
                    )}
                </ContextMenuContent>
            </ContextMenu>
            <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
                <DialogContent className='max-w-md'>
                    <DialogHeader>
                        <DialogTitle>Rename Tab</DialogTitle>
                    </DialogHeader>
                    <form onSubmit={handleRename}>
                        <FieldGroup>
                            <Field>
                                <FieldLabel htmlFor='tab-name'>
                                    Tab name
                                </FieldLabel>
                                <Input
                                    id='tab-name'
                                    value={renameValue}
                                    onChange={(e) =>
                                        setRenameValue(e.target.value)
                                    }
                                    placeholder='Tab name'
                                    autoFocus
                                    onFocus={(e) => e.target.select()}
                                />
                            </Field>
                            <DialogFooter>
                                <Button
                                    type='button'
                                    variant='outline'
                                    onClick={() => setRenameOpen(false)}
                                >
                                    Cancel
                                </Button>
                                <Button
                                    type='submit'
                                    disabled={!renameValue.trim()}
                                >
                                    Save
                                </Button>
                            </DialogFooter>
                        </FieldGroup>
                    </form>
                </DialogContent>
            </Dialog>
        </>
    );
}

export const SortableTabTrigger = memo(SortableTabTriggerImpl);

interface TabTriggerContentProps {
    tab: Tab;
    onClose: (id: string) => void;
}

export function TabTriggerContent({ tab, onClose }: TabTriggerContentProps) {
    return (
        <TabsTrigger
            value={tab.id}
            className={cn(
                'group text-muted-foreground hover:bg-muted/50 hover:text-foreground data-active:bg-background data-active:border-t-border data-active:border-l-border data-active:border-r-border data-active:text-foreground relative h-full flex-none gap-2 rounded-t-xl rounded-b-none border border-b-2 border-transparent pr-1 pl-3 transition-all duration-150 data-active:shadow-sm',
            )}
        >
            <TerminalIcon
                className='size-3.5'
                style={{
                    color: tab.iconColor ?? undefined,
                }}
            />
            <span>{tab.name}</span>
            {tab.pinned ? (
                <Button
                    asChild
                    variant='ghost'
                    size='icon-xs'
                    className='pointer-events-none ml-1'
                >
                    <span>
                        <PinIcon className='size-3' />
                    </span>
                </Button>
            ) : (
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            asChild
                            variant='ghost'
                            size='icon-xs'
                            className='ml-1'
                        >
                            <span
                                role='button'
                                tabIndex={0}
                                onPointerDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onClose(tab.id);
                                }}
                            >
                                <XIcon className='size-3' />
                            </span>
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side='bottom'>Close Tab</TooltipContent>
                </Tooltip>
            )}
        </TabsTrigger>
    );
}
