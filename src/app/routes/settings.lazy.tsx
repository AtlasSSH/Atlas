import { createLazyFileRoute, Link } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ArrowLeftIcon } from 'lucide-react';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';
import { KeyBrowser } from '@/components/settings/KeyBrowser';
import { ProfileManagement } from '@/components/settings/ProfileManagement';
import { ShortcutsSettings } from '@/components/settings/ShortcutsSettings';
import { SftpSettingsPanel } from '@/components/settings/SftpSettingsPanel';
import { TerminalSettingsPanel } from '@/components/settings/TerminalSettingsPanel';
import { SshSettingsPanel } from '@/components/settings/SshSettingsPanel';
import { AppearanceSettingsPanel } from '@/components/settings/AppearanceSettingsPanel';
import { SecuritySettingsPanel } from '@/components/settings/SecuritySettingsPanel';

export const Route = createLazyFileRoute('/settings')({
    component: SettingsPage,
});

function SettingsPage() {
    return (
        <div className='flex h-full flex-col'>
            <div className='border-border flex items-center gap-3 border-b px-4 py-3'>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button variant='ghost' size='icon' asChild>
                            <Link to='/'>
                                <ArrowLeftIcon className='size-4' />
                            </Link>
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side='bottom'>Back</TooltipContent>
                </Tooltip>
                <h1 className='text-lg font-semibold'>Settings</h1>
            </div>
            <div className='flex-1 overflow-auto p-4'>
                <Tabs defaultValue='profiles' className='w-full'>
                    <TabsList>
                        <TabsTrigger value='terminal'>Terminal</TabsTrigger>
                        <TabsTrigger value='ssh'>SSH</TabsTrigger>
                        <TabsTrigger value='sftp'>SFTP</TabsTrigger>
                        <TabsTrigger value='appearance'>Appearance</TabsTrigger>
                        <TabsTrigger value='profiles'>Profiles</TabsTrigger>
                        <TabsTrigger value='shortcuts'>Shortcuts</TabsTrigger>
                        <TabsTrigger value='security'>Security</TabsTrigger>
                    </TabsList>
                    <TabsContent value='terminal'>
                        <TerminalSettingsPanel />
                    </TabsContent>
                    <TabsContent value='ssh'>
                        <div className='flex flex-col gap-4'>
                            <SshSettingsPanel />
                            <KeyBrowser />
                        </div>
                    </TabsContent>
                    <TabsContent value='sftp'>
                        <SftpSettingsPanel />
                    </TabsContent>
                    <TabsContent value='appearance'>
                        <AppearanceSettingsPanel />
                    </TabsContent>
                    <TabsContent value='profiles'>
                        <ProfileManagement />
                    </TabsContent>
                    <TabsContent value='shortcuts'>
                        <ShortcutsSettings />
                    </TabsContent>
                    <TabsContent value='security'>
                        <SecuritySettingsPanel />
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    );
}
