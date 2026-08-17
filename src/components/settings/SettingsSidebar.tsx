import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { SearchIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Kbd } from '@/components/ui/kbd';
import { isMacOS } from '@/lib/platform';
import {
    settingsGroups,
    allSettingsItems,
    type SettingsItem,
    type SettingsSectionId,
} from '@/components/settings/settingsConfig';

const APP_VERSION = __APP_VERSION__;

export function SettingsSidebar() {
    const navigate = useNavigate({ from: '/settings' });
    const { section } = useSearch({ from: '/settings' });
    const [query, setQuery] = useState('');
    const [focusedIndex, setFocusedIndex] = useState(-1);
    const searchRef = useRef<HTMLInputElement>(null);

    const filteredItems = useMemo(() => {
        if (!query.trim()) return null;
        const lower = query.toLowerCase();
        return allSettingsItems.filter((item) =>
            item.label.toLowerCase().includes(lower),
        );
    }, [query]);

    const flatItems = filteredItems ?? allSettingsItems;

    useEffect(() => {
        setFocusedIndex(-1);
    }, [query]);

    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
                e.preventDefault();
                searchRef.current?.focus();
                searchRef.current?.select();
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, []);

    const handleSelect = useCallback(
        (id: SettingsSectionId) => {
            void navigate({
                to: '/settings',
                search: { section: id },
            });
        },
        [navigate],
    );

    const handleSearchKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Escape') {
            setQuery('');
            searchRef.current?.blur();
            return;
        }
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setFocusedIndex((prev) =>
                prev < flatItems.length - 1 ? prev + 1 : 0,
            );
            return;
        }
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            setFocusedIndex((prev) =>
                prev > 0 ? prev - 1 : flatItems.length - 1,
            );
            return;
        }
        if (e.key === 'Enter' && focusedIndex >= 0) {
            e.preventDefault();
            const item = flatItems[focusedIndex];
            if (item) handleSelect(item.id);
        }
    };

    return (
        <div className='bg-background text-sidebar-foreground flex h-full w-60 flex-col border-r'>
            <div className='p-3'>
                <div className='relative'>
                    <SearchIcon className='text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2' />
                    <Input
                        ref={searchRef}
                        placeholder='Search settings'
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        onKeyDown={handleSearchKeyDown}
                        className='h-9 pl-9'
                    />
                    {!query && (
                        <Kbd className='pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2'>
                            {isMacOS() ? '⌘ K' : 'Ctrl K'}
                        </Kbd>
                    )}
                </div>
            </div>

            <ScrollArea className='flex-1'>
                <nav className='flex flex-col gap-1 px-2 pb-2'>
                    {filteredItems && filteredItems.length === 0 ? (
                        <div className='text-muted-foreground/70 px-2 py-8 text-center text-sm'>
                            No results found
                        </div>
                    ) : filteredItems ? (
                        filteredItems.map((item, i) => (
                            <SidebarItem
                                key={item.id}
                                item={item}
                                active={section === item.id}
                                focused={focusedIndex === i}
                                onSelect={handleSelect}
                            />
                        ))
                    ) : (
                        settingsGroups.map((group) => (
                            <div
                                key={group.label}
                                className='flex flex-col gap-1'
                            >
                                <div className='text-muted-foreground/70 px-2.5 pt-3 pb-1 text-[11px] font-semibold tracking-wider uppercase'>
                                    {group.label}
                                </div>
                                {group.items.map((item) => {
                                    const flatIdx = allSettingsItems.findIndex(
                                        (i) => i.id === item.id,
                                    );
                                    return (
                                        <SidebarItem
                                            key={item.id}
                                            item={item}
                                            active={section === item.id}
                                            focused={focusedIndex === flatIdx}
                                            onSelect={handleSelect}
                                        />
                                    );
                                })}
                            </div>
                        ))
                    )}
                </nav>
            </ScrollArea>

            <div className='text-muted-foreground/60 border-t px-3 py-2 text-[11px]'>
                Atlas v{APP_VERSION}
            </div>
        </div>
    );
}

interface SidebarItemProps {
    item: Pick<SettingsItem, 'id' | 'label' | 'icon'>;
    active: boolean;
    focused: boolean;
    onSelect: (id: SettingsSectionId) => void;
}

function SidebarItem({ item, active, focused, onSelect }: SidebarItemProps) {
    const Icon = item.icon;
    return (
        <button
            type='button'
            onClick={() => onSelect(item.id)}
            className={cn(
                'relative flex items-center gap-3 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors',
                {
                    'bg-muted/60 text-foreground': active,
                    'bg-muted/40 text-foreground': !active && focused,
                    'hover:bg-muted/40': !active,
                },
            )}
        >
            {active && (
                <span className='bg-primary absolute top-1/2 left-0 h-5 w-0.75 -translate-y-1/2 rounded-full' />
            )}
            <Icon
                className={cn('size-4 shrink-0', {
                    'text-primary': active,
                    'text-muted-foreground': !active,
                })}
            />
            {item.label}
        </button>
    );
}
