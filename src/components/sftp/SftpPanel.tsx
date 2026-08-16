import { useMemo } from 'react';
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from '@/components/ui/empty';
import { FolderTreeIcon, TerminalIcon } from 'lucide-react';
import { useTabStore, type PaneNode } from '@/stores/tabStore';
import { useConnectionStore } from '@/stores/connectionStore';
import { SftpBrowser } from '@/components/sftp/SftpBrowser';

function collectLeafSessionIds(pane: PaneNode | null): string[] {
    if (!pane) return [];
    if (pane.type === 'leaf') return [pane.sessionId];
    return pane.children.flatMap((child) => collectLeafSessionIds(child));
}

export function SftpPanel() {
    const activeTabId = useTabStore((s) => s.activeTabId);
    const tabs = useTabStore((s) => s.tabs);
    const sessions = useConnectionStore((s) => s.sessions);

    const sshSessionId = useMemo(() => {
        const activeTab = tabs.find((t) => t.id === activeTabId);
        if (!activeTab?.paneLayout) return null;
        const sessionIds = collectLeafSessionIds(activeTab.paneLayout);
        for (const sid of sessionIds) {
            const session = sessions[sid];
            if (
                session?.terminalType === 'ssh' &&
                session.state === 'connected'
            ) {
                return sid;
            }
        }
        return null;
    }, [activeTabId, tabs, sessions]);

    const hasNonSshSession = useMemo(() => {
        if (sshSessionId) return false;
        const activeTab = tabs.find((t) => t.id === activeTabId);
        if (!activeTab?.paneLayout) return false;
        const sessionIds = collectLeafSessionIds(activeTab.paneLayout);
        return sessionIds.some((sid) => {
            const session = sessions[sid];
            return session && session.state === 'connected';
        });
    }, [sshSessionId, activeTabId, tabs, sessions]);

    if (sshSessionId) {
        const session = sessions[sshSessionId];
        return (
            <SftpBrowser
                key={sshSessionId}
                sessionId={sshSessionId}
                profileId={session?.profileId ?? null}
                compact
            />
        );
    }

    return (
        <div className='bg-background text-sidebar-foreground flex min-h-0 flex-1 flex-col'>
            <div className='px-3 pt-2 pb-1'>
                <span className='text-muted-foreground text-xs font-medium tracking-wider uppercase'>
                    Files
                </span>
            </div>
            <div className='flex-1 overflow-y-auto p-2'>
                <Empty>
                    <EmptyHeader>
                        <EmptyMedia variant='icon'>
                            {hasNonSshSession ? (
                                <TerminalIcon />
                            ) : (
                                <FolderTreeIcon />
                            )}
                        </EmptyMedia>
                        <EmptyTitle>
                            {hasNonSshSession
                                ? 'SSH sessions only'
                                : 'No active session'}
                        </EmptyTitle>
                        <EmptyDescription>
                            {hasNonSshSession
                                ? 'SFTP is only available for SSH sessions. Switch to an SSH terminal tab.'
                                : 'Connect to a server to browse remote files.'}
                        </EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent />
                </Empty>
            </div>
        </div>
    );
}
