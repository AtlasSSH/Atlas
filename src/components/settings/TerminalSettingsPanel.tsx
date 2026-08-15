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
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import {
    Field,
    FieldContent,
    FieldDescription,
    FieldGroup,
    FieldLabel,
    FieldTitle,
} from '@/components/ui/field';
import { useSettingsStore } from '@/stores/settingsStore';

export function TerminalSettingsPanel() {
    const terminal = useSettingsStore((s) => s.settings.terminal);
    const updateSettings = useSettingsStore((s) => s.updateSettings);

    const [fontFamily, setFontFamily] = useState(terminal.fontFamily);
    const [fontSize, setFontSize] = useState(String(terminal.fontSize));
    const [scrollback, setScrollback] = useState(String(terminal.scrollback));
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        setFontFamily(terminal.fontFamily);
    }, [terminal.fontFamily]);
    useEffect(() => {
        setFontSize(String(terminal.fontSize));
    }, [terminal.fontSize]);
    useEffect(() => {
        setScrollback(String(terminal.scrollback));
    }, [terminal.scrollback]);

    const debouncedUpdate = useCallback(
        (partial: Partial<typeof terminal>) => {
            if (debounceRef.current) clearTimeout(debounceRef.current);
            debounceRef.current = setTimeout(() => {
                void updateSettings({
                    terminal: { ...terminal, ...partial },
                });
            }, 500);
        },
        [terminal, updateSettings],
    );

    const handleFontFamilyChange = useCallback(
        (value: string) => {
            setFontFamily(value);
            debouncedUpdate({ fontFamily: value });
        },
        [debouncedUpdate],
    );

    const handleFontSizeChange = useCallback(
        (value: string) => {
            setFontSize(value);
            const parsed = parseInt(value, 10);
            if (!isNaN(parsed) && parsed >= 8 && parsed <= 32) {
                debouncedUpdate({ fontSize: parsed });
            }
        },
        [debouncedUpdate],
    );

    const handleScrollbackChange = useCallback(
        (value: string) => {
            setScrollback(value);
            const parsed = parseInt(value, 10);
            if (!isNaN(parsed) && parsed >= 0 && parsed <= 100000) {
                debouncedUpdate({ scrollback: parsed });
            }
        },
        [debouncedUpdate],
    );

    const handleCursorStyleChange = useCallback(
        (value: string) => {
            void updateSettings({
                terminal: { ...terminal, cursorStyle: value },
            });
        },
        [terminal, updateSettings],
    );

    const handleBellStyleChange = useCallback(
        (value: string) => {
            void updateSettings({
                terminal: { ...terminal, bellStyle: value },
            });
        },
        [terminal, updateSettings],
    );

    const handleCursorBlinkChange = useCallback(
        (checked: boolean) => {
            void updateSettings({
                terminal: { ...terminal, cursorBlink: checked },
            });
        },
        [terminal, updateSettings],
    );

    const handleCopyOnSelectChange = useCallback(
        (checked: boolean) => {
            void updateSettings({
                terminal: { ...terminal, copyOnSelect: checked },
            });
        },
        [terminal, updateSettings],
    );

    const handleWebglChange = useCallback(
        (checked: boolean) => {
            void updateSettings({
                terminal: { ...terminal, webglRendering: checked },
            });
        },
        [terminal, updateSettings],
    );

    return (
        <Card className='max-w-2xl'>
            <CardHeader>
                <CardTitle>Terminal</CardTitle>
                <CardDescription>
                    Configure terminal font, cursor, and rendering preferences.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <Separator className='mb-4' />
                <FieldGroup>
                    <Field>
                        <FieldLabel htmlFor='terminal-font-family'>
                            Font family
                        </FieldLabel>
                        <Input
                            id='terminal-font-family'
                            className='font-mono text-xs'
                            value={fontFamily}
                            onChange={(e) =>
                                handleFontFamilyChange(e.target.value)
                            }
                        />
                        <FieldDescription>
                            Comma-separated list of fonts. The first available
                            font will be used.
                        </FieldDescription>
                    </Field>

                    <Field>
                        <FieldLabel htmlFor='terminal-font-size'>
                            Font size
                        </FieldLabel>
                        <Input
                            id='terminal-font-size'
                            type='number'
                            min={8}
                            max={32}
                            className='w-20'
                            value={fontSize}
                            onChange={(e) =>
                                handleFontSizeChange(e.target.value)
                            }
                        />
                        <FieldDescription>
                            Terminal font size in pixels (8–32).
                        </FieldDescription>
                    </Field>

                    <Field>
                        <FieldLabel>Cursor style</FieldLabel>
                        <Select
                            value={terminal.cursorStyle}
                            onValueChange={handleCursorStyleChange}
                        >
                            <SelectTrigger className='w-32'>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value='bar'>Bar</SelectItem>
                                <SelectItem value='block'>Block</SelectItem>
                                <SelectItem value='underline'>
                                    Underline
                                </SelectItem>
                            </SelectContent>
                        </Select>
                        <FieldDescription>
                            The shape of the terminal cursor.
                        </FieldDescription>
                    </Field>

                    <Field orientation='horizontal'>
                        <FieldContent>
                            <FieldTitle>Cursor blink</FieldTitle>
                            <FieldDescription>
                                Whether the cursor blinks.
                            </FieldDescription>
                        </FieldContent>
                        <Switch
                            checked={terminal.cursorBlink}
                            onCheckedChange={handleCursorBlinkChange}
                        />
                    </Field>

                    <Field>
                        <FieldLabel htmlFor='terminal-scrollback'>
                            Scrollback
                        </FieldLabel>
                        <Input
                            id='terminal-scrollback'
                            type='number'
                            min={0}
                            max={100000}
                            className='w-24'
                            value={scrollback}
                            onChange={(e) =>
                                handleScrollbackChange(e.target.value)
                            }
                        />
                        <FieldDescription>
                            Number of lines to keep in the scrollback buffer
                            (0–100000).
                        </FieldDescription>
                    </Field>

                    <Field orientation='horizontal'>
                        <FieldContent>
                            <FieldTitle>Copy on select</FieldTitle>
                            <FieldDescription>
                                Automatically copy selected text to the
                                clipboard.
                            </FieldDescription>
                        </FieldContent>
                        <Switch
                            checked={terminal.copyOnSelect}
                            onCheckedChange={handleCopyOnSelectChange}
                        />
                    </Field>

                    <Field>
                        <FieldLabel>Bell style</FieldLabel>
                        <Select
                            value={terminal.bellStyle}
                            onValueChange={handleBellStyleChange}
                        >
                            <SelectTrigger className='w-32'>
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value='none'>None</SelectItem>
                                <SelectItem value='sound'>Sound</SelectItem>
                                <SelectItem value='visual'>Visual</SelectItem>
                            </SelectContent>
                        </Select>
                        <FieldDescription>
                            How the terminal bell is triggered.
                        </FieldDescription>
                    </Field>

                    <Field orientation='horizontal'>
                        <FieldContent>
                            <FieldTitle>WebGL rendering</FieldTitle>
                            <FieldDescription>
                                Use WebGL for faster terminal rendering. Disable
                                if experiencing rendering issues.
                            </FieldDescription>
                        </FieldContent>
                        <Switch
                            checked={terminal.webglRendering}
                            onCheckedChange={handleWebglChange}
                        />
                    </Field>
                </FieldGroup>
            </CardContent>
        </Card>
    );
}
