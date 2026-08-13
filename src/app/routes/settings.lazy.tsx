import { createLazyFileRoute, Link } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { ArrowLeftIcon } from 'lucide-react';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';
import { KeyBrowser } from '@/components/settings/KeyBrowser';
import { ProfileManagement } from '@/components/settings/ProfileManagement';
import { ShortcutsSettings } from '@/components/settings/ShortcutsSettings';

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
                        <SettingsCard
                            title='Terminal'
                            description='Configure terminal font, cursor, and rendering preferences.'
                        >
                            <div className='text-muted-foreground text-sm'>
                                Terminal settings will be available in Phase 2.
                            </div>
                        </SettingsCard>
                    </TabsContent>
                    <TabsContent value='ssh'>
                        <div className='space-y-4'>
                            <SettingsCard
                                title='SSH'
                                description='Configure SSH connection defaults, keepalive, and key management.'
                            >
                                <div className='text-muted-foreground text-sm'>
                                    SSH settings will be available in Phase 4.
                                </div>
                            </SettingsCard>
                            <KeyBrowser />
                        </div>
                    </TabsContent>
                    <TabsContent value='sftp'>
                        <SettingsCard
                            title='SFTP'
                            description='Configure file transfer defaults and SFTP browser preferences.'
                        >
                            <div className='text-muted-foreground text-sm'>
                                SFTP settings will be available in Phase 6.
                            </div>
                        </SettingsCard>
                    </TabsContent>
                    <TabsContent value='appearance'>
                        <SettingsCard
                            title='Appearance'
                            description='Configure theme, terminal colors, and UI density.'
                        >
                            <div className='text-muted-foreground text-sm'>
                                Appearance settings will be available in Phase
                                3.
                            </div>
                        </SettingsCard>
                    </TabsContent>
                    <TabsContent value='profiles'>
                        <ProfileManagement />
                    </TabsContent>
                    <TabsContent value='shortcuts'>
                        <ShortcutsSettings />
                    </TabsContent>
                    <TabsContent value='security'>
                        <SettingsCard
                            title='Security'
                            description='Manage cached credentials, host keys, and security preferences.'
                        >
                            <div className='text-muted-foreground text-sm'>
                                Security settings will be available in Phase 4.
                            </div>
                        </SettingsCard>
                    </TabsContent>
                </Tabs>
            </div>
        </div>
    );
}

function SettingsCard({
    title,
    description,
    children,
}: {
    title: string;
    description: string;
    children: React.ReactNode;
}) {
    return (
        <Card className='max-w-2xl'>
            <CardHeader>
                <CardTitle>{title}</CardTitle>
                <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent>
                <Separator className='mb-4' />
                {children}
            </CardContent>
        </Card>
    );
}
