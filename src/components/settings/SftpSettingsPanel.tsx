import { useCallback, useEffect, useRef, useState } from 'react';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
import { FolderOpenIcon } from 'lucide-react';
import {
    Field,
    FieldContent,
    FieldDescription,
    FieldGroup,
    FieldLabel,
    FieldTitle,
} from '@/components/ui/field';
import { useSettingsStore } from '@/stores/settingsStore';
import { pickLocalFile, pickLocalFolder } from '@/lib/ipc';
import { extractErrorMessage } from '@/lib/errors';

export function SftpSettingsPanel() {
    const sftp = useSettingsStore((s) => s.settings.sftp);
    const updateSettings = useSettingsStore((s) => s.updateSettings);
    const [editorPath, setEditorPath] = useState(sftp.externalEditorPath);
    const [downloadDir, setDownloadDir] = useState(sftp.defaultDownloadDir);
    const [concurrency, setConcurrency] = useState(
        String(sftp.transferConcurrency),
    );
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        setEditorPath(sftp.externalEditorPath);
    }, [sftp.externalEditorPath]);
    useEffect(() => {
        setDownloadDir(sftp.defaultDownloadDir);
    }, [sftp.defaultDownloadDir]);
    useEffect(() => {
        setConcurrency(String(sftp.transferConcurrency));
    }, [sftp.transferConcurrency]);

    const debouncedUpdate = useCallback(
        (partial: Partial<typeof sftp>) => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
            debounceRef.current = setTimeout(() => {
                void updateSettings({
                    sftp: { ...sftp, ...partial },
                });
            }, 500);
        },
        [sftp, updateSettings],
    );

    const handleEditorPathChange = useCallback(
        (value: string) => {
            setEditorPath(value);
            debouncedUpdate({ externalEditorPath: value });
        },
        [debouncedUpdate],
    );

    const handleDownloadDirChange = useCallback(
        (value: string) => {
            setDownloadDir(value);
            debouncedUpdate({ defaultDownloadDir: value });
        },
        [debouncedUpdate],
    );

    const handleConcurrencyChange = useCallback(
        (value: string) => {
            setConcurrency(value);
            const parsed = parseInt(value, 10);
            if (!isNaN(parsed) && parsed >= 1 && parsed <= 16) {
                debouncedUpdate({ transferConcurrency: parsed });
            }
        },
        [debouncedUpdate],
    );

    const handleBrowseEditor = useCallback(async () => {
        try {
            const path = await pickLocalFile();
            if (path) {
                handleEditorPathChange(path);
            }
        } catch (e) {
            console.error(
                'Failed to pick editor file:',
                extractErrorMessage(e),
            );
        }
    }, [handleEditorPathChange]);

    const handleBrowseDownloadDir = useCallback(async () => {
        try {
            const path = await pickLocalFolder();
            if (path) {
                handleDownloadDirChange(path);
            }
        } catch (e) {
            console.error(
                'Failed to pick download folder:',
                extractErrorMessage(e),
            );
        }
    }, [handleDownloadDirChange]);

    const handleShowHiddenChange = useCallback(
        (checked: boolean) => {
            void updateSettings({
                sftp: { ...sftp, showHiddenFiles: checked },
            });
        },
        [sftp, updateSettings],
    );

    const handleConfirmDeleteChange = useCallback(
        (checked: boolean) => {
            void updateSettings({
                sftp: { ...sftp, confirmBeforeDelete: checked },
            });
        },
        [sftp, updateSettings],
    );

    const handleConfirmOverwriteChange = useCallback(
        (checked: boolean) => {
            void updateSettings({
                sftp: { ...sftp, confirmBeforeOverwrite: checked },
            });
        },
        [sftp, updateSettings],
    );

    return (
        <Card className='max-w-2xl'>
            <CardHeader>
                <CardTitle>SFTP</CardTitle>
                <CardDescription>
                    Configure file transfer defaults and SFTP browser
                    preferences.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Separator className='mb-4' />
                <FieldGroup>
                    <Field orientation='horizontal'>
                        <FieldContent>
                            <FieldTitle>Show hidden files</FieldTitle>
                            <FieldDescription>
                                Display dotfiles and hidden entries in the
                                remote file browser.
                            </FieldDescription>
                        </FieldContent>
                        <Switch
                            checked={sftp.showHiddenFiles}
                            onCheckedChange={handleShowHiddenChange}
                        />
                    </Field>

                    <Field>
                        <FieldLabel htmlFor='sftp-download-dir'>
                            Default download directory
                        </FieldLabel>
                        <FieldDescription>
                            Default local folder for file downloads. Leave empty
                            to prompt each time.
                        </FieldDescription>
                        <div className='flex items-center gap-2'>
                            <Input
                                id='sftp-download-dir'
                                className='font-mono text-xs'
                                placeholder='Prompt each time'
                                value={downloadDir}
                                onChange={(e) =>
                                    handleDownloadDirChange(e.target.value)
                                }
                            />
                            <Button
                                variant='outline'
                                size='sm'
                                onClick={handleBrowseDownloadDir}
                            >
                                <FolderOpenIcon className='size-4' />
                                Browse
                            </Button>
                        </div>
                    </Field>

                    <Field>
                        <FieldLabel htmlFor='sftp-concurrency'>
                            Transfer concurrency
                        </FieldLabel>
                        <Input
                            id='sftp-concurrency'
                            type='number'
                            min={1}
                            max={16}
                            className='w-20'
                            value={concurrency}
                            onChange={(e) =>
                                handleConcurrencyChange(e.target.value)
                            }
                        />
                        <FieldDescription>
                            Maximum number of concurrent file transfers (1–16).
                        </FieldDescription>
                    </Field>

                    <Field orientation='horizontal'>
                        <FieldContent>
                            <FieldTitle>Confirm before delete</FieldTitle>
                            <FieldDescription>
                                Show a confirmation dialog before deleting
                                remote files or directories.
                            </FieldDescription>
                        </FieldContent>
                        <Switch
                            checked={sftp.confirmBeforeDelete}
                            onCheckedChange={handleConfirmDeleteChange}
                        />
                    </Field>

                    <Field orientation='horizontal'>
                        <FieldContent>
                            <FieldTitle>Confirm before overwrite</FieldTitle>
                            <FieldDescription>
                                Show a confirmation dialog before overwriting
                                existing files during upload or download.
                            </FieldDescription>
                        </FieldContent>
                        <Switch
                            checked={sftp.confirmBeforeOverwrite}
                            onCheckedChange={handleConfirmOverwriteChange}
                        />
                    </Field>

                    <Field>
                        <FieldLabel htmlFor='external-editor-path'>
                            External editor
                        </FieldLabel>
                        <FieldDescription>
                            Path to your preferred editor executable. Leave
                            empty to use the system default.
                        </FieldDescription>
                        <div className='flex items-center gap-2'>
                            <Input
                                id='external-editor-path'
                                className='font-mono text-xs'
                                placeholder='System default'
                                value={editorPath}
                                onChange={(e) =>
                                    handleEditorPathChange(e.target.value)
                                }
                            />
                            <Button
                                variant='outline'
                                size='sm'
                                onClick={handleBrowseEditor}
                            >
                                <FolderOpenIcon className='size-4' />
                                Browse
                            </Button>
                        </div>
                    </Field>
                </FieldGroup>
            </CardContent>
        </Card>
    );
}
