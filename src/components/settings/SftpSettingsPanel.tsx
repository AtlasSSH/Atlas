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
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { FolderOpenIcon } from 'lucide-react';
import { useSettingsStore } from '@/stores/settingsStore';
import { pickLocalFile } from '@/lib/ipc';
import { extractErrorMessage } from '@/lib/errors';

export function SftpSettingsPanel() {
    const sftp = useSettingsStore((s) => s.settings.sftp);
    const updateSettings = useSettingsStore((s) => s.updateSettings);
    const [localPath, setLocalPath] = useState(sftp.externalEditorPath);
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        setLocalPath(sftp.externalEditorPath);
    }, [sftp.externalEditorPath]);

    const handleEditorPathChange = useCallback(
        (value: string) => {
            setLocalPath(value);
            if (debounceRef.current) clearTimeout(debounceRef.current);
            debounceRef.current = setTimeout(() => {
                void updateSettings({
                    sftp: { ...sftp, externalEditorPath: value },
                });
            }, 500);
        },
        [sftp, updateSettings],
    );

    const handleBrowse = useCallback(async () => {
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
                <div className='space-y-4'>
                    <div className='flex flex-col gap-2'>
                        <Label htmlFor='external-editor-path'>
                            External Editor
                        </Label>
                        <p className='text-muted-foreground text-xs'>
                            Path to your preferred editor executable. Leave
                            empty to use the system default.
                        </p>
                        <div className='flex items-center gap-2'>
                            <Input
                                id='external-editor-path'
                                className='font-mono text-xs'
                                placeholder='System default'
                                value={localPath}
                                onChange={(e) =>
                                    handleEditorPathChange(e.target.value)
                                }
                            />
                            <Button
                                variant='outline'
                                size='sm'
                                onClick={handleBrowse}
                            >
                                <FolderOpenIcon className='size-4' />
                                Browse
                            </Button>
                        </div>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}
