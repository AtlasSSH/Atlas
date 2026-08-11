import { ServerIcon, FolderTreeIcon } from 'lucide-react';
import { SftpPanel } from '@/components/sftp/SftpPanel';
import { ProfilesPanel } from '@/components/connections/ProfilesPanel';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useSidebarStore } from '@/stores/sidebarStore';

export function Sidebar() {
    const activeTab = useSidebarStore((s) => s.activeTab);
    const setActiveTab = useSidebarStore((s) => s.setActiveTab);

    return (
        <div className='bg-sidebar text-sidebar-foreground border-sidebar-border flex h-full border-r-2 flex-col'>
            <Tabs
                value={activeTab}
                onValueChange={(v) => setActiveTab(v as 'profiles' | 'sftp')}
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
