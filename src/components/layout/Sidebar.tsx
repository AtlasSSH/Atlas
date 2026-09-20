import { useEffect, useState } from 'react';
import { ServerIcon, FolderTreeIcon, SettingsIcon } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { SftpPanel } from '@/components/sftp/SftpPanel';
import { ProfilesPanel } from '@/components/connections/ProfilesPanel';
import { SyncRailIndicator } from '@/components/layout/SyncRailIndicator';
import { EnvironmentSwitcher } from '@/components/layout/EnvironmentSwitcher';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

type SidebarTab = 'profiles' | 'sftp';

interface RailButtonProps {
    icon: React.ReactNode;
    label: string;
    active: boolean;
    onClick: () => void;
}

function RailButton({ icon, label, active, onClick }: RailButtonProps) {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <button
                    onClick={onClick}
                    className={cn(
                        'relative flex size-9 items-center justify-center rounded-lg transition-colors',
                        active
                            ? 'bg-primary/10 text-primary shadow-sm'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )}
                >
                    {active && (
                        <span className='bg-primary absolute top-1/2 left-0 h-5 w-0.5 -translate-y-1/2 rounded-full' />
                    )}
                    {icon}
                </button>
            </TooltipTrigger>
            <TooltipContent side='right'>{label}</TooltipContent>
        </Tooltip>
    );
}

export function Sidebar() {
    const [activeTab, setActiveTab] = useState<SidebarTab>('profiles');

    useEffect(() => {
        const handler = (e: Event) => {
            const detail = (e as CustomEvent).detail;
            if (detail === 'profiles' || detail === 'sftp')
                setActiveTab(detail);
        };
        window.addEventListener('sidebar-switch-tab', handler);
        return () => window.removeEventListener('sidebar-switch-tab', handler);
    }, []);

    return (
        <div className='bg-background text-sidebar-foreground border-sidebar-border flex h-full flex-row border-r transition-colors'>
            <div className='bg-muted/30 flex w-12 flex-col items-center gap-1 border-r py-2'>
                <RailButton
                    icon={<ServerIcon className='size-5' />}
                    label='Profiles'
                    active={activeTab === 'profiles'}
                    onClick={() => setActiveTab('profiles')}
                />
                <RailButton
                    icon={<FolderTreeIcon className='size-5' />}
                    label='Files'
                    active={activeTab === 'sftp'}
                    onClick={() => setActiveTab('sftp')}
                />
                <SyncRailIndicator />
                <div className='flex-1' />
                <EnvironmentSwitcher />
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Link
                            to='/settings'
                            search={{ section: 'profiles' }}
                            className='text-muted-foreground hover:bg-muted hover:text-foreground relative flex size-9 items-center justify-center rounded-lg transition-colors'
                        >
                            <SettingsIcon className='size-5' />
                        </Link>
                    </TooltipTrigger>
                    <TooltipContent side='right'>Settings</TooltipContent>
                </Tooltip>
            </div>
            <div className='flex flex-1 flex-col overflow-hidden'>
                {activeTab === 'profiles' && <ProfilesPanel />}
                {activeTab === 'sftp' && <SftpPanel />}
            </div>
        </div>
    );
}
