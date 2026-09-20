import { useEffect, useState } from 'react';
import {
    CheckIcon,
    LayersIcon,
    PencilIcon,
    PlusIcon,
    Trash2Icon,
} from 'lucide-react';
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { Input } from '@/components/ui/input';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { useEnvironmentStore } from '@/stores/environmentStore';
import { getPinnedTabs, type Environment } from '@/lib/ipc';
import { extractErrorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';

export function EnvironmentSwitcher() {
    const environments = useEnvironmentStore((s) => s.environments);
    const activeEnvironmentId = useEnvironmentStore(
        (s) => s.activeEnvironmentId,
    );
    const switching = useEnvironmentStore((s) => s.switching);
    const pickerOnStartup = useEnvironmentStore((s) => s.pickerOnStartup);
    const activateEnvironment = useEnvironmentStore(
        (s) => s.activateEnvironment,
    );
    const setPickerOnStartup = useEnvironmentStore((s) => s.setPickerOnStartup);

    const [nameDialog, setNameDialog] = useState<{
        open: boolean;
        mode: 'create' | 'rename';
        env: Environment | null;
    }>({ open: false, mode: 'create', env: null });
    const [deleteTarget, setDeleteTarget] = useState<Environment | null>(null);

    const activeEnvironment = environments.find(
        (e) => e.id === activeEnvironmentId,
    );

    return (
        <>
            <DropdownMenu>
                <Tooltip>
                    <TooltipTrigger asChild>
                        <DropdownMenuTrigger asChild>
                            <button
                                className={cn(
                                    'relative flex size-9 items-center justify-center rounded-lg transition-colors',
                                    'text-muted-foreground hover:bg-muted hover:text-foreground',
                                )}
                            >
                                <LayersIcon className='size-5' />
                            </button>
                        </DropdownMenuTrigger>
                    </TooltipTrigger>
                    <TooltipContent side='right'>
                        Environment: {activeEnvironment?.name ?? 'None'}
                    </TooltipContent>
                </Tooltip>
                <DropdownMenuContent side='right' align='end' sideOffset={8}>
                    <DropdownMenuLabel>Environments</DropdownMenuLabel>
                    <DropdownMenuGroup>
                        {environments.map((env) => (
                            <DropdownMenuSub key={env.id}>
                                <DropdownMenuSubTrigger
                                    disabled={switching}
                                    className='gap-2.5'
                                >
                                    <CheckIcon
                                        className={cn('size-4', {
                                            'opacity-0':
                                                env.id !== activeEnvironmentId,
                                        })}
                                    />
                                    <span className='truncate'>{env.name}</span>
                                </DropdownMenuSubTrigger>
                                <DropdownMenuSubContent>
                                    {env.id !== activeEnvironmentId && (
                                        <DropdownMenuItem
                                            onSelect={() =>
                                                void activateEnvironment(env.id)
                                            }
                                        >
                                            <CheckIcon />
                                            Switch to {env.name}
                                        </DropdownMenuItem>
                                    )}
                                    <DropdownMenuItem
                                        onSelect={() =>
                                            setNameDialog({
                                                open: true,
                                                mode: 'rename',
                                                env,
                                            })
                                        }
                                    >
                                        <PencilIcon />
                                        Rename
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                        variant='destructive'
                                        onSelect={() => setDeleteTarget(env)}
                                    >
                                        <Trash2Icon />
                                        Delete
                                    </DropdownMenuItem>
                                </DropdownMenuSubContent>
                            </DropdownMenuSub>
                        ))}
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                        onSelect={() =>
                            setNameDialog({
                                open: true,
                                mode: 'create',
                                env: null,
                            })
                        }
                    >
                        <PlusIcon />
                        New environment…
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuCheckboxItem
                        checked={pickerOnStartup}
                        onCheckedChange={(checked) =>
                            setPickerOnStartup(checked === true)
                        }
                    >
                        Ask on startup
                    </DropdownMenuCheckboxItem>
                </DropdownMenuContent>
            </DropdownMenu>
            <EnvironmentNameDialog
                state={nameDialog}
                onOpenChange={(open) => setNameDialog((s) => ({ ...s, open }))}
            />
            <EnvironmentDeleteDialog
                env={deleteTarget}
                onOpenChange={(open) => {
                    if (!open) setDeleteTarget(null);
                }}
            />
        </>
    );
}

interface EnvironmentNameDialogProps {
    state: {
        open: boolean;
        mode: 'create' | 'rename';
        env: Environment | null;
    };
    onOpenChange: (open: boolean) => void;
}

function EnvironmentNameDialog({
    state,
    onOpenChange,
}: EnvironmentNameDialogProps) {
    const createEnvironment = useEnvironmentStore((s) => s.createEnvironment);
    const renameEnvironment = useEnvironmentStore((s) => s.renameEnvironment);
    const [name, setName] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (state.open) {
            setName(state.env?.name ?? '');
            setError(null);
        }
    }, [state.open, state.env]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) {
            setError('Environment name is required.');
            return;
        }
        setSubmitting(true);
        setError(null);
        try {
            if (state.mode === 'create') {
                await createEnvironment(trimmed);
            } else if (state.env) {
                await renameEnvironment(state.env.id, trimmed);
            }
            onOpenChange(false);
        } catch (err) {
            setError(extractErrorMessage(err));
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <Dialog open={state.open} onOpenChange={onOpenChange}>
            <DialogContent className='max-w-md'>
                <DialogHeader>
                    <DialogTitle>
                        {state.mode === 'create'
                            ? 'New Environment'
                            : 'Rename Environment'}
                    </DialogTitle>
                </DialogHeader>
                <form onSubmit={handleSubmit}>
                    <FieldGroup>
                        <Field>
                            <FieldLabel htmlFor='environment-name'>
                                Name
                            </FieldLabel>
                            <Input
                                id='environment-name'
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder='e.g. Work, Home, Client X'
                                autoFocus
                                onFocus={(e) => e.target.select()}
                            />
                        </Field>
                        {error && (
                            <Alert variant='destructive'>
                                <AlertDescription>{error}</AlertDescription>
                            </Alert>
                        )}
                        <DialogFooter>
                            <Button
                                type='button'
                                variant='outline'
                                onClick={() => onOpenChange(false)}
                            >
                                Cancel
                            </Button>
                            <Button
                                type='submit'
                                disabled={submitting || !name.trim()}
                            >
                                {submitting && <Spinner />}
                                {state.mode === 'create' ? 'Create' : 'Save'}
                            </Button>
                        </DialogFooter>
                    </FieldGroup>
                </form>
            </DialogContent>
        </Dialog>
    );
}

interface EnvironmentDeleteDialogProps {
    env: Environment | null;
    onOpenChange: (open: boolean) => void;
}

function EnvironmentDeleteDialog({
    env,
    onOpenChange,
}: EnvironmentDeleteDialogProps) {
    const deleteEnvironment = useEnvironmentStore((s) => s.deleteEnvironment);
    const [deleting, setDeleting] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [tabCount, setTabCount] = useState<number | null>(null);

    useEffect(() => {
        if (!env) {
            setTabCount(null);
            setError(null);
            return;
        }
        let cancelled = false;
        void getPinnedTabs()
            .then((tabs) => {
                if (!cancelled) {
                    setTabCount(
                        tabs.filter((t) => t.environmentId === env.id).length,
                    );
                }
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [env]);

    const handleConfirm = async () => {
        if (!env) return;
        setDeleting(true);
        setError(null);
        try {
            await deleteEnvironment(env.id);
            onOpenChange(false);
        } catch (e) {
            setError(extractErrorMessage(e));
        } finally {
            setDeleting(false);
        }
    };

    return (
        <AlertDialog open={env !== null} onOpenChange={onOpenChange}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>Delete {env?.name}?</AlertDialogTitle>
                    <AlertDialogDescription>
                        This will permanently delete the environment
                        {tabCount
                            ? ` and its ${tabCount} pinned tab${tabCount === 1 ? '' : 's'}`
                            : ''}
                        . This action cannot be undone.
                    </AlertDialogDescription>
                </AlertDialogHeader>
                {error && (
                    <Alert variant='destructive'>
                        <AlertDescription>{error}</AlertDescription>
                    </Alert>
                )}
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={deleting}>
                        Cancel
                    </AlertDialogCancel>
                    <AlertDialogAction
                        variant='destructive'
                        onClick={handleConfirm}
                        disabled={deleting}
                    >
                        {deleting && <Spinner />}
                        Delete
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
