import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';
import { SettingsIcon } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { ModeToggle } from '@/components/mode-toggle';

export function StatusBar() {
    return (
        <div className='border-border bg-background text-muted-foreground flex items-center gap-3 border-t px-3 py-1 text-xs'>
            <Badge variant='secondary' className='text-xs'>
                No connection
            </Badge>
            <span className='text-muted-foreground'>
                Klyra — Phase 1 Foundation
            </span>
            <div className='ml-auto flex items-center gap-1'>
                <ModeToggle />
                <Tooltip>
                    <TooltipTrigger asChild>
                        <Button variant='ghost' size='icon-sm' asChild>
                            <Link to='/settings'>
                                <SettingsIcon />
                            </Link>
                        </Button>
                    </TooltipTrigger>
                    <TooltipContent side='top'>Settings</TooltipContent>
                </Tooltip>
            </div>
        </div>
    );
}
