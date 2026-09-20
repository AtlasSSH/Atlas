import { useEffect, useRef } from 'react';
import {
    listActiveSessions,
    disconnectSession,
    getPinnedTabs,
    setSessionMcpAccess,
} from '@/lib/ipc';
import { useConnectionStore } from '@/stores/connectionStore';
import { useTabStore } from '@/stores/tabStore';
import { useTerminalStore } from '@/stores/terminalStore';
import type { PaneNode } from '@/stores/tabStore';

function collectSessionIdsFromPanes(pane: PaneNode | null): Set<string> {
    const ids = new Set<string>();
    if (!pane) return ids;
    if (pane.type === 'leaf') {
        ids.add(pane.sessionId);
        return ids;
    }
    for (const child of pane.children) {
        for (const id of collectSessionIdsFromPanes(child)) {
            ids.add(id);
        }
    }
    return ids;
}

export function useSessionRestore() {
    const addSession = useConnectionStore((s) => s.addSession);
    const updateSessionState = useConnectionStore((s) => s.updateSessionState);
    const restoreFromStorage = useTabStore((s) => s.restoreFromStorage);
    const clearStored = useTabStore((s) => s.clearStored);
    const restoredRef = useRef(false);

    useEffect(() => {
        if (restoredRef.current) return;
        restoredRef.current = true;

        (async () => {
            try {
                const sessions = await listActiveSessions();

                if (sessions.length === 0) {
                    clearStored();
                } else {
                    const validSessionIds = new Set<string>();

                    for (const session of sessions) {
                        validSessionIds.add(session.sessionId);
                        addSession(
                            session.sessionId,
                            session.terminalType,
                            session.profileId,
                            session.profileName,
                            session.username ?? null,
                        );
                        if (session.exited) {
                            updateSessionState(
                                session.sessionId,
                                'disconnected',
                            );
                            useTerminalStore
                                .getState()
                                .setExited(
                                    session.sessionId,
                                    -1,
                                    'disconnected',
                                );
                        } else {
                            updateSessionState(session.sessionId, 'connected');
                        }
                    }

                    restoreFromStorage(validSessionIds);

                    const tabState = useTabStore.getState();
                    const referencedSessionIds = new Set<string>();
                    for (const tab of tabState.tabs) {
                        for (const id of collectSessionIdsFromPanes(
                            tab.paneLayout,
                        )) {
                            referencedSessionIds.add(id);
                        }
                    }

                    for (const session of sessions) {
                        if (!referencedSessionIds.has(session.sessionId)) {
                            void disconnectSession(session.sessionId).catch(
                                () => {},
                            );
                            useConnectionStore
                                .getState()
                                .removeSession(session.sessionId);
                        }
                    }
                }

                const pinnedTabs = await getPinnedTabs();
                const { syncPinnedTab, setPaneLayout, switchTab } =
                    useTabStore.getState();
                const { connect, setMcpExcluded, disconnect, removeSession } =
                    useConnectionStore.getState();

                for (const pinnedTab of pinnedTabs) {
                    syncPinnedTab(pinnedTab);
                }

                if (pinnedTabs.length > 0) {
                    const firstPinned = useTabStore
                        .getState()
                        .tabs.find((t) => t.pinned);
                    if (firstPinned) {
                        switchTab(firstPinned.id);
                    }
                }

                await Promise.allSettled(
                    pinnedTabs.map(async (pinnedTab) => {
                        if (!pinnedTab.profileId) return;
                        const placeholderId = crypto.randomUUID();
                        setPaneLayout(pinnedTab.id, {
                            type: 'leaf',
                            id: `pane-${placeholderId}`,
                            sessionId: placeholderId,
                            contentType: 'terminal',
                        });
                        try {
                            const sessionId = await connect(
                                pinnedTab.profileId,
                                pinnedTab.name,
                                undefined,
                                pinnedTab.username ?? undefined,
                                placeholderId,
                            );
                            const tabExists = useTabStore
                                .getState()
                                .tabs.some((t) => t.id === pinnedTab.id);
                            if (!tabExists) {
                                void disconnect(sessionId).catch(() => {});
                                removeSession(sessionId);
                                return;
                            }
                            setPaneLayout(pinnedTab.id, {
                                type: 'leaf',
                                id: `pane-${sessionId}`,
                                sessionId,
                                contentType: 'terminal',
                            });
                            if (pinnedTab.mcpExcluded) {
                                setMcpExcluded(sessionId, true);
                                void setSessionMcpAccess(sessionId, false);
                            }
                        } catch (e) {
                            if (
                                !useTabStore
                                    .getState()
                                    .tabs.some((t) => t.id === pinnedTab.id)
                            ) {
                                removeSession(placeholderId);
                            }
                            console.error(
                                '[useSessionRestore] Auto-reconnect failed for pinned tab:',
                                pinnedTab.name,
                                e,
                            );
                        }
                    }),
                );
            } catch (e) {
                console.error(
                    '[useSessionRestore] Failed to restore sessions:',
                    e,
                );
                clearStored();
            }
        })();
    }, [addSession, updateSessionState, restoreFromStorage, clearStored]);
}
