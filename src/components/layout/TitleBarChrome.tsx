import { isMacOS } from '@/lib/platform';

export function TitleBarChrome() {
    if (!isMacOS()) return null;
    return (
        <div
            data-tauri-drag-region
            className='bg-background border-border relative flex h-7 shrink-0 items-center border-b'
        >
            <div className='w-[78px] shrink-0' />
            <span className='text-muted-foreground absolute left-1/2 -translate-x-1/2 select-none text-xs font-medium'>
                Atlas
            </span>
        </div>
    );
}
