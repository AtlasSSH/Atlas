import { TerminalIcon } from 'lucide-react';
import { useTabStore } from '@/stores/tabStore';

export function PaneLayout() {
    const activeTabId = useTabStore((s) => s.activeTabId);
    const tabs = useTabStore((s) => s.tabs);
    const activeTab = tabs.find((t) => t.id === activeTabId);

    if (!activeTab || !activeTab.paneLayout) {
        return (
            <div className='bg-background flex flex-1 items-center justify-center'>
                <div className='flex flex-col items-center gap-3 text-center'>
                    <TerminalIcon className='text-muted-foreground size-12' />
                    <div>
                        <p className='text-muted-foreground text-sm font-medium'>
                            No terminal open
                        </p>
                        <p className='text-muted-foreground text-xs'>
                            Connect to a server or open a local terminal to get
                            started.
                        </p>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className='bg-background flex-1'>
            {/* Pane tree rendering will be implemented in Phase 2 */}
            <div className='text-muted-foreground flex h-full items-center justify-center text-sm'>
                Terminal rendering will be available in Phase 2.
            </div>
        </div>
    );
}
