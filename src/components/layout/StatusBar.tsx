import { Badge } from '@/components/ui/badge';

export function StatusBar() {
    return (
        <div className='border-border bg-background text-muted-foreground flex items-center gap-3 border-t px-3 py-1 text-xs'>
            <Badge variant='secondary' className='text-xs'>
                No connection
            </Badge>
            <span className='text-muted-foreground'>
                Klyra — Phase 1 Foundation
            </span>
        </div>
    );
}
