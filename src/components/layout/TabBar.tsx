import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PlusIcon, TerminalIcon, XIcon } from 'lucide-react';
import { useTabStore } from '@/stores/tabStore';

export function TabBar() {
    const tabs = useTabStore((s) => s.tabs);
    const activeTabId = useTabStore((s) => s.activeTabId);
    const switchTab = useTabStore((s) => s.switchTab);
    const createTab = useTabStore((s) => s.createTab);
    const closeTab = useTabStore((s) => s.closeTab);

    return (
        <Tabs value={activeTabId ?? undefined} onValueChange={switchTab}>
            <div className='border-border flex items-center gap-1 border-b px-2 py-2'>
                <TabsList variant='line' className='bg-transparent'>
                    {tabs.length === 0 ? (
                        <div className='flex items-center gap-2 px-3'>
                            <TerminalIcon className='text-muted-foreground size-4' />
                            <span className='text-muted-foreground text-sm'>
                                No tabs open
                            </span>
                        </div>
                    ) : (
                        tabs.map((tab) => (
                            <TabsTrigger
                                key={tab.id}
                                value={tab.id}
                                className='group flex-none gap-2'
                            >
                                <TerminalIcon className='size-3.5' />
                                <span>{tab.name}</span>
                                <Button
                                    asChild
                                    variant='ghost'
                                    size='icon-xs'
                                    className='ml-1 opacity-0 transition-opacity group-hover:opacity-100'
                                >
                                    <span
                                        role='button'
                                        tabIndex={0}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            closeTab(tab.id);
                                        }}
                                    >
                                        <XIcon className='size-3' />
                                    </span>
                                </Button>
                            </TabsTrigger>
                        ))
                    )}
                </TabsList>
                <Button
                    variant='ghost'
                    size='sm'
                    className='h-8 px-2'
                    onClick={() => createTab('Terminal')}
                >
                    <PlusIcon className='size-3.5' />
                </Button>
            </div>
        </Tabs>
    );
}
