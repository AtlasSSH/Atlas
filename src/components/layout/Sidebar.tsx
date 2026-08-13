import { useCallback, useEffect, useState } from 'react';
import { ServerIcon, FolderTreeIcon } from 'lucide-react';
import { SftpPanel } from '@/components/sftp/SftpPanel';
import { ProfilesPanel } from '@/components/connections/ProfilesPanel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export function Sidebar() {
    const [activeTab, setActiveTab] = useState<'profiles' | 'sftp'>('profiles');

    useEffect(() => {
        const handler = (e: Event) => {
            const detail = (e as CustomEvent).detail;
            if (detail === 'profiles' || detail === 'sftp')
                setActiveTab(detail);
        };
        window.addEventListener('sidebar-switch-tab', handler);
        return () => window.removeEventListener('sidebar-switch-tab', handler);
    }, []);

    const handleValueChange = useCallback((v: string) => {
        setActiveTab(v as 'profiles' | 'sftp');
    }, []);

    return (
        <div className='bg-sidebar text-sidebar-foreground border-sidebar-border flex h-full flex-col border-r-2'>
            <Tabs
                value={activeTab}
                onValueChange={handleValueChange}
                className='flex flex-1 flex-col overflow-hidden'
            >
                <div className='px-2 pt-2'>
                    <TabsList className='w-full px-1.5'>
                        <TabsTrigger value='profiles'>
                            <ServerIcon data-icon='inline-start' />
                            Profiles
                        </TabsTrigger>
                        <TabsTrigger value='sftp'>
                            <FolderTreeIcon data-icon='inline-start' />
                            Files
                        </TabsTrigger>
                    </TabsList>
                </div>
                <TabsContent
                    value='profiles'
                    className='flex flex-1 flex-col overflow-hidden'
                >
                    <ProfilesPanel />
                </TabsContent>
                <TabsContent
                    value='sftp'
                    className='flex flex-1 flex-col overflow-hidden'
                >
                    <SftpPanel />
                </TabsContent>
            </Tabs>
        </div>
    );
}
