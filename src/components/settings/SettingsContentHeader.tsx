import type { ComponentType } from 'react';

interface SettingsContentHeaderProps {
    icon: ComponentType<{ className?: string }>;
    label: string;
    description: string;
}

export function SettingsContentHeader({
    icon: Icon,
    label,
    description,
}: SettingsContentHeaderProps) {
    return (
        <div className='flex items-center gap-3.5 pb-6'>
            <div className='bg-muted/50 flex size-11 shrink-0 items-center justify-center rounded-lg'>
                <Icon className='text-foreground size-6' />
            </div>
            <div className='flex flex-col gap-0'>
                <h2 className='text-xl leading-tight font-semibold tracking-tight'>
                    {label}
                </h2>
                <p className='text-muted-foreground text-sm leading-tight'>
                    {description}
                </p>
            </div>
        </div>
    );
}
