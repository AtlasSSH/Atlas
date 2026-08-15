import { useCallback } from 'react';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Field,
    FieldDescription,
    FieldGroup,
    FieldLabel,
} from '@/components/ui/field';
import { useSettingsStore } from '@/stores/settingsStore';
import { useTheme } from '@/components/theme-provider';

export function AppearanceSettingsPanel() {
    const appearance = useSettingsStore((s) => s.settings.appearance);
    const updateSettings = useSettingsStore((s) => s.updateSettings);
    const { theme, setTheme } = useTheme();

    const handleThemeChange = useCallback(
        (value: 'light' | 'dark' | 'system') => {
            setTheme(value);
            void updateSettings({
                appearance: { ...appearance, theme: value },
            });
        },
        [appearance, updateSettings, setTheme],
    );

    return (
        <Card className='max-w-2xl'>
            <CardHeader>
                <CardTitle>Appearance</CardTitle>
                <CardDescription>
                    Configure theme and terminal colors.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Separator className='mb-4' />
                <FieldGroup>
                    <Field>
                        <FieldLabel>Theme</FieldLabel>
                        <Select
                            value={theme}
                            onValueChange={handleThemeChange}
                        >
                            <SelectTrigger className='w-32'>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value='light'>Light</SelectItem>
                                <SelectItem value='dark'>Dark</SelectItem>
                                <SelectItem value='system'>System</SelectItem>
                            </SelectContent>
                        </Select>
                        <FieldDescription>
                            Choose the application color scheme. System follows
                            your OS preference.
                        </FieldDescription>
                    </Field>

                    <Field>
                        <FieldLabel>Terminal theme</FieldLabel>
                        <Select value='auto' disabled>
                            <SelectTrigger className='w-48'>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value='auto'>
                                    Auto (follows app theme)
                                </SelectItem>
                            </SelectContent>
                        </Select>
                        <FieldDescription>
                            Terminal colors are automatically derived from the
                            application theme. Custom terminal themes will be
                            available in a future update.
                        </FieldDescription>
                    </Field>
                </FieldGroup>
            </CardContent>
        </Card>
    );
}
