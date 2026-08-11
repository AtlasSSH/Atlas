import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Empty,
    EmptyContent,
    EmptyDescription,
    EmptyHeader,
    EmptyMedia,
    EmptyTitle,
} from '@/components/ui/empty';
import {
    ArrowUpIcon,
    FolderTreeIcon,
    RefreshCwIcon,
} from 'lucide-react';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';

export function SftpPanel() {
    return (
        <div className='bg-sidebar text-sidebar-foreground flex h-full flex-col'>
            <div className='flex items-center gap-1 px-2 py-1.5'>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant='ghost'
                            size='icon'
                            className='size-7'
                            disabled
                        >
                            <RefreshCwIcon data-icon />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side='bottom'>Refresh</TooltipContent>
                </Tooltip>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button
                            variant='ghost'
                            size='icon'
                            className='size-7'
                            disabled
                        >
                            <ArrowUpIcon data-icon />
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side='bottom'>Go Up</TooltipContent>
                </Tooltip>
                <Input
                    readOnly
                    value='/'
                    className='h-7 text-xs'
                />
            </div>
            <div className='flex-1 overflow-y-auto p-2'>
                <Empty>
                    <EmptyHeader>
                        <EmptyMedia variant='icon'>
                            <FolderTreeIcon />
                        </EmptyMedia>
                        <EmptyTitle>No active session</EmptyTitle>
                        <EmptyDescription>
                            Connect to a server to browse remote files.
                        </EmptyDescription>
                    </EmptyHeader>
                    <EmptyContent />
                </Empty>
            </div>
        </div>
    );
}
