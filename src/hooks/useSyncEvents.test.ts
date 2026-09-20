import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invoke } from '@tauri-apps/api/core';
import { applyPulledState } from './useSyncEvents';
import { useEnvironmentStore } from '@/stores/environmentStore';
import { useTabStore } from '@/stores/tabStore';
import { useConnectionStore } from '@/stores/connectionStore';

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

describe('applyPulledState', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockInvoke.mockImplementation(async (cmd: string) => {
            switch (cmd) {
                case 'list_environments':
                    return [
                        {
                            id: 'env-a',
                            name: 'A',
                            createdAt: '',
                            updatedAt: '',
                        },
                        {
                            id: 'env-b',
                            name: 'B',
                            createdAt: '',
                            updatedAt: '',
                        },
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

    it('reloads environments, drops stale/other-env pins, opens new active-env pins', async () => {
        mockInvoke.mockImplementation(async (cmd: string) => {
            switch (cmd) {
                case 'list_environments':
                    return [
                        {
                            id: 'env-a',
                            name: 'A',
                            createdAt: '',
                            updatedAt: '',
                        },
                        {
                            id: 'env-b',
                            name: 'B',
                            createdAt: '',
                            updatedAt: '',
                        },
                    ];
                case 'get_pinned_tabs':
                    return [
                        pinnedTab('tab-a', 'env-a'),
                        pinnedTab('tab-b', 'env-b'),
                        pinnedTab('tab-new', 'env-a'),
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
                openTab('tab-a', true, 'sess-1', 'env-a'),
                openTab('tab-b', true, 'sess-2', 'env-b'),
                openTab('tab-dead', true, 'sess-3', 'env-a'),
            ],
            activeTabId: 'tab-a',
            activePaneByTab: {},
        });
        useConnectionStore.setState({
            sessions: {
                'sess-1': liveSession('sess-1'),
                'sess-2': liveSession('sess-2'),
                'sess-3': liveSession('sess-3'),
            },
        });

        await applyPulledState();

        expect(mockInvoke).toHaveBeenCalledWith('list_environments');

        const tabs = useTabStore.getState().tabs;
        expect(tabs.some((t) => t.id === 'tab-a')).toBe(true);
        expect(tabs.some((t) => t.id === 'tab-new')).toBe(true);
        // other-environment tab closed and disconnected
        expect(tabs.some((t) => t.id === 'tab-b')).toBe(false);
        expect(mockInvoke).toHaveBeenCalledWith('disconnect_session', {
            sessionId: 'sess-2',
        });
        // remotely-deleted pinned tab closed and disconnected
        expect(tabs.some((t) => t.id === 'tab-dead')).toBe(false);
        expect(mockInvoke).toHaveBeenCalledWith('disconnect_session', {
            sessionId: 'sess-3',
        });

        // new env-a pin auto-connects; env-b pin does not
        await vi.waitFor(() => {
            expect(mockInvoke).toHaveBeenCalledWith(
                'connect_ssh',
                expect.objectContaining({ profileId: 'profile-tab-new' }),
            );
        });
        expect(mockInvoke).not.toHaveBeenCalledWith(
            'connect_ssh',
            expect.objectContaining({ profileId: 'profile-tab-b' }),
        );
        // active environment untouched
        expect(useEnvironmentStore.getState().activeEnvironmentId).toBe(
            'env-a',
        );
    });

    it('re-activates a resolved environment when the active one was deleted remotely', async () => {
        mockInvoke.mockImplementation(async (cmd: string) => {
            switch (cmd) {
                case 'list_environments':
                    return [
                        {
                            id: 'env-b',
                            name: 'B',
                            createdAt: '',
                            updatedAt: '',
                        },
                    ];
                case 'get_pinned_tabs':
                    return [pinnedTab('tab-b', 'env-b')];
                case 'connect_ssh':
                    return 'session-new';
                case 'get_server_profile':
                    return { terminalPrefs: null, username: 'user' };
                default:
                    return undefined;
            }
        });
        useEnvironmentStore.setState({
            environments: [
                { id: 'env-a', name: 'A', createdAt: '', updatedAt: '' },
            ],
            activeEnvironmentId: 'env-a',
            switching: false,
            loaded: true,
        });
        useTabStore.setState({
            tabs: [openTab('tab-old', true, 'sess-1', 'env-a')],
            activeTabId: 'tab-old',
            activePaneByTab: {},
        });
        useConnectionStore.setState({
            sessions: { 'sess-1': liveSession('sess-1') },
        });

        await applyPulledState();

        expect(useEnvironmentStore.getState().activeEnvironmentId).toBe(
            'env-b',
        );
        const tabs = useTabStore.getState().tabs;
        expect(tabs.some((t) => t.id === 'tab-old')).toBe(false);
        expect(tabs.some((t) => t.id === 'tab-b')).toBe(true);
    });
});
