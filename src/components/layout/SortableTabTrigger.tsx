import { memo } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Button } from '@/components/ui/button';
import { TabsTrigger } from '@/components/ui/tabs';
import {
    Tooltip,
    TooltipTrigger,
    TooltipContent,
} from '@/components/ui/tooltip';
import { TerminalIcon, XIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Tab } from '@/stores/tabStore';

interface SortableTabTriggerProps {
    tab: Tab;
    onClose: (id: string) => void;
}

function SortableTabTriggerImpl({
    tab,
    onClose,
}: SortableTabTriggerProps) {
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({ id: tab.id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition: isDragging ? undefined : transition,
    };

    return (
        <TabsTrigger
            ref={setNodeRef}
            style={style}
            value={tab.id}
            className={cn(
                'group text-muted-foreground data-active:bg-background data-active:border-b-background data-active:text-foreground dark:data-active:bg-background dark:data-active:border-b-background dark:data-active:text-foreground -mb-px h-full flex-none gap-2 rounded-t-xl rounded-b-none border-0 border-b-transparent bg-transparent pr-1 after:hidden',
                { 'opacity-30': isDragging },
            )}
            {...attributes}
            {...listeners}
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
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                                e.stopPropagation();
                                onClose(tab.id);
                            }}
                        >
                            <XIcon className='size-3' />
                        </span>
                    </Button>
                </TooltipTrigger>
                <TooltipContent side='bottom'>Close Tab</TooltipContent>
            </Tooltip>
        </TabsTrigger>
    );
}

export const SortableTabTrigger = memo(SortableTabTriggerImpl);

interface TabTriggerContentProps {
    tab: Tab;
    onClose: (id: string) => void;
}

export function TabTriggerContent({ tab, onClose }: TabTriggerContentProps) {
    return (
        <TabsTrigger
            value={tab.id}
            className={cn(
                'group text-muted-foreground data-active:bg-background data-active:border-b-background data-active:text-foreground dark:data-active:bg-background dark:data-active:border-b-background dark:data-active:text-foreground -mb-px h-full flex-none gap-2 rounded-t-xl rounded-b-none border-0 border-b-transparent bg-transparent pr-1 after:hidden',
            )}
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
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                                e.stopPropagation();
                                onClose(tab.id);
                            }}
                        >
                            <XIcon className='size-3' />
                        </span>
                    </Button>
                </TooltipTrigger>
                <TooltipContent side='bottom'>Close Tab</TooltipContent>
            </Tooltip>
        </TabsTrigger>
    );
}
