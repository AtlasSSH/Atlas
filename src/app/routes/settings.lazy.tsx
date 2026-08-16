import { createLazyFileRoute, Link, useSearch } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ArrowLeftIcon } from 'lucide-react';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';
import { SettingsSidebar } from '@/components/settings/SettingsSidebar';
import { allSettingsItems } from '@/components/settings/settingsConfig';

export const Route = createLazyFileRoute('/settings')({
    component: SettingsPage,
});

function SettingsPage() {
    const { section } = useSearch({ from: '/settings' });
    const activeItem = allSettingsItems.find((item) => item.id === section);
    const ActiveComponent = activeItem?.component;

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
            <div className='flex flex-1 overflow-hidden'>
                <SettingsSidebar />
                <ScrollArea className='flex-1'>
                    <div className='p-6'>
                        {ActiveComponent && <ActiveComponent />}
                    </div>
                </ScrollArea>
            </div>
        </div>
    );
}
