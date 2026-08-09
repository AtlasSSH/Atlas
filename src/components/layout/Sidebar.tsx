import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { PlusIcon, ServerIcon, SettingsIcon } from 'lucide-react';
import { Link } from '@tanstack/react-router';

export function Sidebar() {
    return (
        <div className='bg-sidebar text-sidebar-foreground flex h-full flex-col'>
            <div className='flex items-center justify-between px-3 py-2'>
                <span className='text-muted-foreground text-xs font-semibold tracking-wider uppercase'>
                    Servers
                </span>
                <Button variant='ghost' size='icon' className='size-6'>
                    <PlusIcon className='size-3.5' />
                </Button>
            </div>
            <Separator className='bg-sidebar-border' />
            <ScrollArea className='flex-1'>
                <div className='flex flex-col items-center justify-center gap-2 px-4 py-12 text-center'>
                    <ServerIcon className='text-muted-foreground size-8' />
                    <p className='text-muted-foreground text-sm'>
                        No servers yet
                    </p>
                    <Button variant='outline' size='sm' className='mt-2'>
                        <PlusIcon
                            data-icon='inline-start'
                            className='size-3.5'
                        />
                        Add Connection
                    </Button>
                </div>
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
        </div>
    );
}
