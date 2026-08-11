import { RouterProvider } from '@tanstack/react-router';
import { router } from './router';
import { ThemeProvider } from '@/components/theme-provider';

export function App() {
    return (
        <ThemeProvider defaultTheme='system' storageKey='klyra-theme'>
            <RouterProvider router={router} />
        </ThemeProvider>
    );
}
