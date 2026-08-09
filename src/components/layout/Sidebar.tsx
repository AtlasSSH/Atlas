import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { PlusIcon, ServerIcon, SettingsIcon } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { AddConnectionDialog } from '@/components/connections/AddConnectionDialog';
import { getServerProfiles } from '@/lib/ipc';
import type { ServerProfile } from '@/types/domain';

export function Sidebar() {
    const [profiles, setProfiles] = useState<ServerProfile[]>([]);
    const [loading, setLoading] = useState(true);
    const [dialogOpen, setDialogOpen] = useState(false);

    const refresh = useCallback(async () => {
        setLoading(true);
        try {
            const list = await getServerProfiles();
            setProfiles(list);
        } catch {
            setProfiles([]);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        refresh();
    }, [refresh]);

    return (
        <div className='bg-sidebar text-sidebar-foreground flex h-full flex-col'>
            <div className='flex items-center justify-between px-3 py-2'>
                <span className='text-muted-foreground text-xs font-semibold tracking-wider uppercase'>
                    Servers
                </span>
                <Button
                    variant='ghost'
                    size='icon'
                    className='size-6'
                    onClick={() => setDialogOpen(true)}
                >
                    <PlusIcon className='size-3.5' />
                </Button>
            </div>
            <Separator className='bg-sidebar-border' />
            <ScrollArea className='flex-1'>
                {loading ? (
                    <div className='text-muted-foreground px-4 py-8 text-center text-sm'>
                        Loading...
                    </div>
                ) : profiles.length === 0 ? (
                    <div className='flex flex-col items-center justify-center gap-2 px-4 py-12 text-center'>
                        <ServerIcon className='text-muted-foreground size-8' />
                        <p className='text-muted-foreground text-sm'>
                            No servers yet
                        </p>
                        <Button
                            variant='outline'
                            size='sm'
                            className='mt-2'
                            onClick={() => setDialogOpen(true)}
                        >
                            <PlusIcon
                                data-icon='inline-start'
                                className='size-3.5'
                            />
                            Add Connection
                        </Button>
                    </div>
                ) : (
                    <div className='flex flex-col gap-1 p-2'>
                        {profiles.map((profile) => (
                            <div
                                key={profile.id}
                                className='hover:bg-sidebar-accent flex cursor-default items-center gap-2 rounded-md px-2 py-2 transition-colors'
                            >
                                <ServerIcon className='text-muted-foreground size-4 shrink-0' />
                                <div className='min-w-0 flex-1'>
                                    <div className='flex items-center gap-2'>
                                        <span className='truncate text-sm font-medium'>
                                            {profile.name}
                                        </span>
                                        <Badge
                                            variant='secondary'
                                            className='shrink-0 text-[10px]'
                                        >
                                            {profile.authType}
                                        </Badge>
                                    </div>
                                    <div className='text-muted-foreground truncate text-xs'>
                                        {profile.username}@
                                        {profile.hostname}:{profile.port}
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </ScrollArea>
            <Separator className='bg-sidebar-border' />
            <div className='flex items-center px-3 py-2'>
                <Button
                    variant='ghost'
                    size='sm'
                    className='w-full justify-start'
                    asChild
                >
                    <Link to='/settings'>
                        <SettingsIcon
                            data-icon='inline-start'
                            className='size-4'
                        />
                        Settings
                    </Link>
                </Button>
            </div>
            <AddConnectionDialog
                open={dialogOpen}
                onOpenChange={setDialogOpen}
                onCreated={refresh}
            />
        </div>
    );
}
