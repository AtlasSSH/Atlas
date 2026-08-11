import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TerminalIcon, XIcon } from 'lucide-react';
import { useTabStore } from '@/stores/tabStore';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';

export function TabBar() {
    const tabs = useTabStore((s) => s.tabs);
    const activeTabId = useTabStore((s) => s.activeTabId);
    const switchTab = useTabStore((s) => s.switchTab);
    const closeTab = useTabStore((s) => s.closeTab);

    return (
        <Tabs value={activeTabId ?? undefined} onValueChange={switchTab}>
            <div className='bg-muted flex items-end gap-1 pt-0'>
                <TabsList className='h-9 bg-transparent p-0'>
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
                                className='group text-muted-foreground data-active:bg-background data-active:border-b-background data-active:text-foreground dark:data-active:bg-background dark:data-active:border-b-background dark:data-active:text-foreground -mb-px h-full flex-none gap-2 rounded-t-xl rounded-b-none border-0 border-b-transparent bg-transparent pr-1 after:hidden'
                            >
                                <TerminalIcon
                                    className='size-3.5'
                                    style={{
                                        color: tab.iconColor ?? undefined,
                                    }}
                                />
                                <span>{tab.name}</span>
                                <Tooltip>
                                    <TooltipTrigger asChild>
                                        <Button
                                            asChild
                                            variant='ghost'
                                            size='icon-xs'
                                            className='ml-1'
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
                                    </TooltipTrigger>
                                    <TooltipContent side='bottom'>
                                        Close Tab
                                    </TooltipContent>
                                </Tooltip>
                            </TabsTrigger>
                        ))
                    )}
                </TabsList>
            </div>
        </Tabs>
    );
}
