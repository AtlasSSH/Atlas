import { useRef, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import { PipetteIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

const PRESET_COLORS = [
    '#ef4444', // red
    '#f97316', // orange
    '#f59e0b', // amber
    '#eab308', // yellow
    '#84cc16', // lime
    '#22c55e', // green
    '#10b981', // emerald
    '#14b8a6', // teal
    '#06b6d4', // cyan
    '#3b82f6', // blue
    '#6366f1', // indigo
    '#8b5cf6', // violet
    '#a855f7', // purple
    '#d946ef', // fuchsia
    '#ec4899', // pink
    '#f43f5e', // rose
];

interface IconColorFieldProps {
    value: string | null;
    onChange: (color: string | null) => void;
}

export function IconColorField({ value, onChange }: IconColorFieldProps) {
    const inputRef = useRef<HTMLInputElement>(null);

    const handleCustomClick = useCallback(() => {
        inputRef.current?.click();
    }, []);

    const selectedClass = 'ring-2 ring-black/20 dark:ring-white/20';
    const selectedDefaultClass = 'ring-1 ring-black/20 dark:ring-white/20';

    return (
        <Field>
            <FieldLabel>Icon Color</FieldLabel>
            <div className='flex flex-wrap items-center gap-1.5'>
                <Button
                    type='button'
                    variant='ghost'
                    size='icon-xs'
                    className={cn(
                        'text-muted-foreground border-border size-6 rounded-full border',
                        value === null && selectedDefaultClass,
                    )}
                    onClick={() => onChange(null)}
                    title='Default'
                >
                    <span className='sr-only'>Default color</span>
                    <span className='text-muted-foreground flex size-full items-center justify-center text-xs leading-none font-bold'>
                        /
                    </span>
                </Button>
                {PRESET_COLORS.map((color) => (
                    <Button
                        key={color}
                        type='button'
                        variant='ghost'
                        size='icon-xs'
                        className={cn(
                            'size-6 rounded-full',
                            value === color && selectedClass,
                        )}
                        style={{ backgroundColor: color }}
                        onClick={() => onChange(color)}
                        title={color}
                    >
                        <span className='sr-only'>{color}</span>
                    </Button>
                ))}
                <Button
                    type='button'
                    variant='ghost'
                    size='icon-xs'
                    className='text-muted-foreground size-6 rounded-full'
                    onClick={handleCustomClick}
                    title='Custom color'
                >
                    <PipetteIcon className='size-3.5' />
                </Button>
                <input
                    ref={inputRef}
                    type='color'
                    className='sr-only'
                    value={value ?? '#000000'}
                    onChange={(e) => onChange(e.target.value)}
                />
            </div>
        </Field>
    );
}
