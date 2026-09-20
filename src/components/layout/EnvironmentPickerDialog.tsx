import { useEffect, useState } from 'react';
import { LayersIcon } from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldLabel } from '@/components/ui/field';
import { useEnvironmentStore } from '@/stores/environmentStore';
import { getPinnedTabs } from '@/lib/ipc';
import { cn } from '@/lib/utils';

export function EnvironmentPickerDialog() {
    const pickerOpen = useEnvironmentStore((s) => s.pickerOpen);
    const setPickerOpen = useEnvironmentStore((s) => s.setPickerOpen);
    const environments = useEnvironmentStore((s) => s.environments);
    const activateEnvironment = useEnvironmentStore(
        (s) => s.activateEnvironment,
    );
    const resolveInitialEnvironment = useEnvironmentStore(
        (s) => s.resolveInitialEnvironment,
    );
    const setPickerOnStartup = useEnvironmentStore((s) => s.setPickerOnStartup);

    const [tabCounts, setTabCounts] = useState<Record<string, number>>({});

    useEffect(() => {
        if (!pickerOpen) return;
        let cancelled = false;
        void getPinnedTabs()
            .then((tabs) => {
                if (cancelled) return;
                const counts: Record<string, number> = {};
                for (const t of tabs) {
                    const key = t.environmentId ?? '';
                    counts[key] = (counts[key] ?? 0) + 1;
                }
                setTabCounts(counts);
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [pickerOpen]);

    const pick = (id: string | null) => {
        setPickerOpen(false);
        void activateEnvironment(id);
    };

    return (
        <Dialog
            open={pickerOpen}
            onOpenChange={(open) => {
                if (!open) pick(resolveInitialEnvironment());
            }}
        >
            <DialogContent className='max-w-sm'>
                <DialogHeader>
                    <DialogTitle>Choose an Environment</DialogTitle>
                    <DialogDescription>
                        Pinned tabs for the selected environment will open.
                    </DialogDescription>
                </DialogHeader>
                <div className='flex flex-col gap-1'>
                    {environments.map((env) => (
                        <button
                            key={env.id}
                            onClick={() => pick(env.id)}
                            className={cn(
                                'hover:bg-muted flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors',
                            )}
                        >
                            <LayersIcon className='text-muted-foreground size-4 shrink-0' />
                            <span className='flex-1 truncate'>{env.name}</span>
                            <span className='text-muted-foreground text-xs'>
                                {tabCounts[env.id] ?? 0} tabs
                            </span>
                        </button>
                    ))}
                </div>
                <Field orientation='horizontal'>
                    <Checkbox
                        id='env-picker-remember'
                        onCheckedChange={(checked) => {
                            if (checked === true) setPickerOnStartup(false);
                        }}
                    />
                    <FieldLabel htmlFor='env-picker-remember'>
                        Don't ask on startup
                    </FieldLabel>
                </Field>
            </DialogContent>
        </Dialog>
    );
}
