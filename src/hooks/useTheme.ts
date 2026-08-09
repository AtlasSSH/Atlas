import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark' | 'system';

export function useTheme() {
    const [theme, setThemeState] = useState<Theme>(() => {
        if (typeof localStorage !== 'undefined') {
            return (localStorage.getItem('klyra-theme') as Theme) ?? 'system';
        }
        return 'system';
    });

    useEffect(() => {
        const root = document.documentElement;
        const applyTheme = (t: Theme) => {
            const isDark =
                t === 'dark' ||
                (t === 'system' &&
                    window.matchMedia('(prefers-color-scheme: dark)').matches);
            root.classList.toggle('dark', isDark);
        };

        applyTheme(theme);

        if (theme === 'system') {
            const media = window.matchMedia('(prefers-color-scheme: dark)');
            const handler = () => applyTheme('system');
            media.addEventListener('change', handler);
            return () => media.removeEventListener('change', handler);
        }
    }, [theme]);

    const setTheme = (t: Theme) => {
        localStorage.setItem('klyra-theme', t);
        setThemeState(t);
    };

    return { theme, setTheme };
}
