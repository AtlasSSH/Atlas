import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SettingsIcon } from 'lucide-react';
import { Link } from '@tanstack/react-router';

export function StatusBar() {
    return (
        <div className='border-border bg-background text-muted-foreground flex items-center gap-3 border-t px-3 py-1 text-xs'>
            <Badge variant='secondary' className='text-xs'>
                No connection
            </Badge>
            <span className='text-muted-foreground'>
                Klyra — Phase 1 Foundation
            </span>
            <Button
                variant='ghost'
                size='sm'
                className='ml-auto'
                asChild
            >
                <Link to='/settings'>
                    <SettingsIcon data-icon='inline-start' />
                    Settings
                </Link>
            </Button>
        </div>
    );
}
