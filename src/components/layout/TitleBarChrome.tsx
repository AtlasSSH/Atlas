import { isMacOS } from '@/lib/platform';

export function TitleBarChrome() {
    if (!isMacOS()) return null;
    return (
        <div
            data-tauri-drag-region
            className='bg-background border-border relative z-100 flex h-9 shrink-0 items-center border-b'
        >
            <div className='w-19.5 shrink-0' />
            <span className='text-muted-foreground absolute left-1/2 -translate-x-1/2 text-xs font-medium select-none'>
                Atlas
            </span>
        </div>
    );
}
