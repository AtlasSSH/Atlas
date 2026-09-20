import { useEffect, useRef } from 'react';
import { listActiveSessions, disconnectSession } from '@/lib/ipc';
import { useConnectionStore } from '@/stores/connectionStore';
import { useEnvironmentStore } from '@/stores/environmentStore';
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
                const [sessions] = await Promise.all([
                    listActiveSessions(),
                    useEnvironmentStore.getState().loadEnvironments(),
                ]);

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

                const envStore = useEnvironmentStore.getState();
                if (
                    envStore.pickerOnStartup &&
                    envStore.environments.length > 0
                ) {
                    envStore.setPickerOpen(true);
                } else {
                    await envStore.activateEnvironment(
                        envStore.resolveInitialEnvironment(),
                    );
                }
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
