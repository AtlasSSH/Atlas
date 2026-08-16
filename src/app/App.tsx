import { RouterProvider } from '@tanstack/react-router';
import { router } from './router';
import { ThemeProvider } from '@/components/theme-provider';
import { ConsentDialog } from '@/components/mcp/ConsentDialog';

export function App() {
    return (
        <ThemeProvider defaultTheme='system' storageKey='atlas-theme'>
            <RouterProvider router={router} />
            <ConsentDialog />
        </ThemeProvider>
    );
}
