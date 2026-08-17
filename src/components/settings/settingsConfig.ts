import type { ComponentType } from 'react';
import {
    ServerIcon,
    TerminalIcon,
    FolderTreeIcon,
    KeyRoundIcon,
    SquareTerminalIcon,
    KeyboardIcon,
    PaletteIcon,
    ShieldCheckIcon,
    BotIcon,
    DatabaseIcon,
    CloudIcon,
} from 'lucide-react';
import { ProfileManagement } from '@/components/settings/ProfileManagement';
import { SshSettingsPanel } from '@/components/settings/SshSettingsPanel';
import { SftpSettingsPanel } from '@/components/settings/SftpSettingsPanel';
import { KeyBrowser } from '@/components/settings/KeyBrowser';
import { TerminalSettingsPanel } from '@/components/settings/TerminalSettingsPanel';
import { ShortcutsSettings } from '@/components/settings/ShortcutsSettings';
import { AppearanceSettingsPanel } from '@/components/settings/AppearanceSettingsPanel';
import { SecuritySettingsPanel } from '@/components/settings/SecuritySettingsPanel';
import { McpSettingsPanel } from '@/components/settings/McpSettingsPanel';
import { StorageSettingsPanel } from '@/components/settings/StorageSettingsPanel';
import { SyncSettingsPanel } from '@/components/settings/SyncSettingsPanel';

export type SettingsSectionId =
    | 'profiles'
    | 'ssh'
    | 'sftp'
    | 'keys'
    | 'terminal'
    | 'shortcuts'
    | 'appearance'
    | 'security'
    | 'mcp'
    | 'storage'
    | 'sync';

export interface SettingsItem {
    id: SettingsSectionId;
    label: string;
    description: string;
    icon: ComponentType<{ className?: string }>;
    component: ComponentType;
}

export interface SettingsGroup {
    label: string;
    items: SettingsItem[];
}

export const settingsGroups: SettingsGroup[] = [
    {
        label: 'Connection',
        items: [
            {
                id: 'profiles',
                label: 'Profiles',
                description:
                    'Create, import, and manage server connection profiles.',
                icon: ServerIcon,
                component: ProfileManagement,
            },
            {
                id: 'ssh',
                label: 'SSH',
                description:
                    'Connection timeouts, keepalive, reconnection, and authentication defaults.',
                icon: TerminalIcon,
                component: SshSettingsPanel,
            },
            {
                id: 'sftp',
                label: 'SFTP',
                description:
                    'File transfer defaults, browser preferences, and external editor.',
                icon: FolderTreeIcon,
                component: SftpSettingsPanel,
            },
            {
                id: 'keys',
                label: 'Keys',
                description: 'Import, browse, and delete managed SSH keys.',
                icon: KeyRoundIcon,
                component: KeyBrowser,
            },
        ],
    },
    {
        label: 'Terminal',
        items: [
            {
                id: 'terminal',
                label: 'Terminal',
                description:
                    'Font, cursor, scrollback, and rendering preferences.',
                icon: SquareTerminalIcon,
                component: TerminalSettingsPanel,
            },
            {
                id: 'shortcuts',
                label: 'Shortcuts',
                description: 'Keyboard shortcuts for terminal session actions.',
                icon: KeyboardIcon,
                component: ShortcutsSettings,
            },
        ],
    },
    {
        label: 'Application',
        items: [
            {
                id: 'appearance',
                label: 'Appearance',
                description: 'Theme and terminal color preferences.',
                icon: PaletteIcon,
                component: AppearanceSettingsPanel,
            },
            {
                id: 'security',
                label: 'Security',
                description:
                    'Cached credentials, host keys, and passphrase management.',
                icon: ShieldCheckIcon,
                component: SecuritySettingsPanel,
            },
            {
                id: 'mcp',
                label: 'MCP Server',
                description:
                    'AI integration via Model Context Protocol. Control access and approval settings.',
                icon: BotIcon,
                component: McpSettingsPanel,
            },
            {
                id: 'storage',
                label: 'Storage',
                description:
                    'Database location and migration for cloud sync support.',
                icon: DatabaseIcon,
                component: StorageSettingsPanel,
            },
            {
                id: 'sync',
                label: 'Cloud Sync',
                description:
                    'S3-compatible cloud synchronization for profiles, folders, and settings.',
                icon: CloudIcon,
                component: SyncSettingsPanel,
            },
        ],
    },
];

export const allSettingsItems: SettingsItem[] = settingsGroups.flatMap(
    (g) => g.items,
);

export const defaultSettingsSection: SettingsSectionId = 'profiles';

export const validSettingsSections: SettingsSectionId[] = allSettingsItems.map(
    (i) => i.id,
);
