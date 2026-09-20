import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { useEnvironmentStore } from './environmentStore';
import { useTabStore } from './tabStore';
import { useConnectionStore } from './connectionStore';

vi.mock('@tauri-apps/api/core', () => ({
    invoke: vi.fn(),
}));

const mockInvoke = vi.mocked(invoke);

const pinnedTab = (id: string, environmentId: string | null) => ({
    id,
    name: id,
    iconColor: null,
    profileId: `profile-${id}`,
    mcpExcluded: false,
    environmentId,
    sortOrder: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    username: null,
});

const openTab = (
    id: string,
    pinned: boolean,
    sessionId: string,
    environmentId: string | null = null,
) => ({
    id,
    name: id,
    paneLayout: {
        type: 'leaf' as const,
        id: `pane-${sessionId}`,
        sessionId,
        contentType: 'terminal' as const,
    },
    iconColor: null,
    pinned,
    profileId: null,
    mcpExcluded: false,
    environmentId,
    username: null,
});

const liveSession = (sessionId: string) => ({
    sessionId,
    profileId: 'p',
    profileName: 'p',
    username: null,
    state: 'connected' as const,
    terminalType: 'ssh' as const,
    error: null,
    mcpExcluded: false,
});

describe('environmentStore.activateEnvironment', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockInvoke.mockImplementation(async (cmd: string) => {
            switch (cmd) {
                case 'connect_ssh':
                    return 'session-new';
                case 'get_server_profile':
                    return { terminalPrefs: null, username: 'user' };
                default:
                    return undefined;
            }
        });
        useTabStore.setState({
            tabs: [],
            activeTabId: null,
            activePaneByTab: {},
        });
        useConnectionStore.setState({ sessions: {} });
        useEnvironmentStore.setState({
            environments: [
                { id: 'env-a', name: 'A', createdAt: '', updatedAt: '' },
                { id: 'env-b', name: 'B', createdAt: '', updatedAt: '' },
            ],
            activeEnvironmentId: 'env-a',
            switching: false,
            loaded: true,
        });
    });

    it('disconnects old-env pinned sessions, keeps unpinned tabs, opens target env pins', async () => {
        mockInvoke.mockImplementation(async (cmd: string) => {
            switch (cmd) {
                case 'get_pinned_tabs':
                    return [
                        pinnedTab('tab-pin-1', 'env-a'),
                        pinnedTab('tab-pin-2', 'env-b'),
                    ];
                case 'connect_ssh':
                    return 'session-new';
                case 'get_server_profile':
                    return { terminalPrefs: null, username: 'user' };
                default:
                    return undefined;
            }
        });
        useTabStore.setState({
            tabs: [
                openTab('tab-pin-1', true, 'sess-1', 'env-a'),
                openTab('tab-adhoc', false, 'sess-2'),
            ],
            activeTabId: 'tab-pin-1',
            activePaneByTab: {},
        });
        useConnectionStore.setState({
            sessions: {
                'sess-1': liveSession('sess-1'),
                'sess-2': liveSession('sess-2'),
            },
        });

        await useEnvironmentStore.getState().activateEnvironment('env-b');

        await vi.waitFor(() => {
            expect(mockInvoke).toHaveBeenCalledWith(
                'connect_ssh',
                expect.objectContaining({ profileId: 'profile-tab-pin-2' }),
            );
        });
        expect(mockInvoke).toHaveBeenCalledWith('disconnect_session', {
            sessionId: 'sess-1',
        });
        expect(mockInvoke).not.toHaveBeenCalledWith('disconnect_session', {
            sessionId: 'sess-2',
        });

        const tabs = useTabStore.getState().tabs;
        expect(tabs.some((t) => t.id === 'tab-pin-1')).toBe(false);
        expect(tabs.some((t) => t.id === 'tab-adhoc')).toBe(true);
        expect(tabs.some((t) => t.id === 'tab-pin-2')).toBe(true);
        expect(useEnvironmentStore.getState().activeEnvironmentId).toBe(
            'env-b',
        );
        expect(useConnectionStore.getState().sessions['sess-2']).toBeDefined();
    });

    it('repairs pinned tabs with missing environment to the activated env', async () => {
        mockInvoke.mockImplementation(async (cmd: string) => {
            switch (cmd) {
                case 'get_pinned_tabs':
                    return [pinnedTab('tab-orphan', null)];
                case 'connect_ssh':
                    return 'session-new';
                case 'get_server_profile':
                    return { terminalPrefs: null, username: 'user' };
                default:
                    return undefined;
            }
        });

        await useEnvironmentStore.getState().activateEnvironment('env-b');

        expect(mockInvoke).toHaveBeenCalledWith('upsert_pinned_tab', {
            tab: expect.objectContaining({
                id: 'tab-orphan',
                environmentId: 'env-b',
            }),
        });
    });
});
