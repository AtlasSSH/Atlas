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
} from 'lucide-react';
import { ProfileManagement } from '@/components/settings/ProfileManagement';
import { SshSettingsPanel } from '@/components/settings/SshSettingsPanel';
import { SftpSettingsPanel } from '@/components/settings/SftpSettingsPanel';
import { KeyBrowser } from '@/components/settings/KeyBrowser';
import { TerminalSettingsPanel } from '@/components/settings/TerminalSettingsPanel';
import { ShortcutsSettings } from '@/components/settings/ShortcutsSettings';
import { AppearanceSettingsPanel } from '@/components/settings/AppearanceSettingsPanel';
import { SecuritySettingsPanel } from '@/components/settings/SecuritySettingsPanel';

export type SettingsSectionId =
    | 'profiles'
    | 'ssh'
    | 'sftp'
    | 'keys'
    | 'terminal'
    | 'shortcuts'
    | 'appearance'
    | 'security';

export interface SettingsItem {
    id: SettingsSectionId;
    label: string;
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
                icon: ServerIcon,
                component: ProfileManagement,
            },
            {
                id: 'ssh',
                label: 'SSH',
                icon: TerminalIcon,
                component: SshSettingsPanel,
            },
            {
                id: 'sftp',
                label: 'SFTP',
                icon: FolderTreeIcon,
                component: SftpSettingsPanel,
            },
            {
                id: 'keys',
                label: 'Keys',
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
                icon: SquareTerminalIcon,
                component: TerminalSettingsPanel,
            },
            {
                id: 'shortcuts',
                label: 'Shortcuts',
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
                icon: PaletteIcon,
                component: AppearanceSettingsPanel,
            },
            {
                id: 'security',
                label: 'Security',
                icon: ShieldCheckIcon,
                component: SecuritySettingsPanel,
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
