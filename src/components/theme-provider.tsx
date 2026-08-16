import {
    createContext,
    useContext,
    useEffect,
    useState,
    useCallback,
    useMemo,
} from 'react';

type Theme = 'dark' | 'light' | 'system';

type ThemeProviderProps = {
    children: React.ReactNode;
    defaultTheme?: Theme;
    storageKey?: string;
};

type ThemeProviderState = {
    theme: Theme;
    setTheme: (theme: Theme) => void;
};

const initialState: ThemeProviderState = {
    theme: 'system',
    setTheme: () => null,
};

const ThemeProviderContext = createContext<ThemeProviderState>(initialState);

export function ThemeProvider({
    children,
    defaultTheme = 'system',
    storageKey = 'vite-ui-theme',
    ...props
}: ThemeProviderProps) {
    const [theme, setTheme] = useState<Theme>(
        () => (localStorage.getItem(storageKey) as Theme) || defaultTheme,
    );

    useEffect(() => {
        const root = window.document.documentElement;
        const media = window.matchMedia('(prefers-color-scheme: dark)');

        const applyTheme = (t: Theme) => {
            root.classList.remove('light', 'dark');
            if (t === 'system') {
                root.classList.add(media.matches ? 'dark' : 'light');
            } else {
                root.classList.add(t);
            }
        };

        applyTheme(theme);

        if (theme === 'system') {
            const handler = () => applyTheme('system');
            media.addEventListener('change', handler);
            return () => media.removeEventListener('change', handler);
        }
    }, [theme]);

    const handleSetTheme = useCallback(
        (t: Theme) => {
            localStorage.setItem(storageKey, t);
            setTheme(t);
        },
        [storageKey],
    );

    const value = useMemo(
        () => ({ theme, setTheme: handleSetTheme }),
        [theme, handleSetTheme],
    );

    return (
        <ThemeProviderContext.Provider {...props} value={value}>
            {children}
        </ThemeProviderContext.Provider>
    );
}

export const useTheme = () => {
    const context = useContext(ThemeProviderContext);
    if (context === undefined) {
        throw new Error('useTheme must be used within a ThemeProvider');
    }
    return context;
};
