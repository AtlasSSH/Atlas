import {
    DndContext,
    PointerSensor,
    KeyboardSensor,
    useSensor,
    useSensors,
    closestCorners,
    type DragEndEvent,
} from '@dnd-kit/core';
import {
    SortableContext,
    horizontalListSortingStrategy,
    sortableKeyboardCoordinates,
} from '@dnd-kit/sortable';
import { restrictToHorizontalAxis } from '@dnd-kit/modifiers';
import { Tabs, TabsList } from '@/components/ui/tabs';
import { TerminalIcon } from 'lucide-react';
import { useTabStore } from '@/stores/tabStore';
import { SortableTabTrigger } from '@/components/layout/SortableTabTrigger';

export function TabBar() {
    const tabs = useTabStore((s) => s.tabs);
    const activeTabId = useTabStore((s) => s.activeTabId);
    const switchTab = useTabStore((s) => s.switchTab);
    const closeTab = useTabStore((s) => s.closeTab);
    const reorderTabs = useTabStore((s) => s.reorderTabs);

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: { distance: 5 },
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        }),
    );

    function handleDragEnd(event: DragEndEvent) {
        const { active, over } = event;
        if (!over || active.id === over.id) return;
        reorderTabs(active.id as string, over.id as string);
    }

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
                        <DndContext
                            sensors={sensors}
                            collisionDetection={closestCorners}
                            modifiers={[restrictToHorizontalAxis]}
                            onDragEnd={handleDragEnd}
                        >
                            <SortableContext
                                items={tabs.map((t) => t.id)}
                                strategy={horizontalListSortingStrategy}
                            >
                                {tabs.map((tab) => (
                                    <SortableTabTrigger
                                        key={tab.id}
                                        tab={tab}
                                        onClose={closeTab}
                                    />
                                ))}
                            </SortableContext>
                        </DndContext>
                    )}
                </TabsList>
            </div>
        </Tabs>
    );
}
