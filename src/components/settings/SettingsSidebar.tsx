import { useMemo, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { SearchIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
    settingsGroups,
    allSettingsItems,
    type SettingsSectionId,
} from '@/components/settings/settingsConfig';

export function SettingsSidebar() {
    const navigate = useNavigate({ from: '/settings' });
    const { section } = useSearch({ from: '/settings' });
    const [query, setQuery] = useState('');

    const filteredItems = useMemo(() => {
        if (!query.trim()) return null;
        const lower = query.toLowerCase();
        return allSettingsItems.filter((item) =>
            item.label.toLowerCase().includes(lower),
        );
    }, [query]);

    const handleSelect = (id: SettingsSectionId) => {
        void navigate({
            to: '/settings',
            search: { section: id },
        });
    };

    return (
        <div className='bg-background text-sidebar-foreground flex h-full w-60 flex-col border-r'>
            <div className='p-3'>
                <div className='relative'>
                    <SearchIcon className='text-muted-foreground absolute top-1/2 left-2.5 size-4 -translate-y-1/2' />
                    <Input
                        placeholder='Search settings'
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        className='h-9 pl-9'
                    />
                </div>
            </div>

            <ScrollArea className='flex-1'>
                <nav className='flex flex-col gap-1 px-2 pb-2'>
                    {filteredItems
                        ? filteredItems.map((item) => (
                              <SidebarItem
                                  key={item.id}
                                  item={item}
                                  active={section === item.id}
                                  onSelect={handleSelect}
                              />
                          ))
                        : settingsGroups.map((group) => (
                              <div
                                  key={group.label}
                                  className='flex flex-col gap-1'
                              >
                                  <div className='text-muted-foreground px-2 pt-3 pb-1 text-xs font-medium tracking-wide uppercase'>
                                      {group.label}
                                  </div>
                                  {group.items.map((item) => (
                                      <SidebarItem
                                          key={item.id}
                                          item={item}
                                          active={section === item.id}
                                          onSelect={handleSelect}
                                      />
                                  ))}
                              </div>
                          ))}
                </nav>
            </ScrollArea>
        </div>
    );
}

interface SidebarItemProps {
    item: {
        id: SettingsSectionId;
        label: string;
        icon: React.ComponentType<{ className?: string }>;
    };
    active: boolean;
    onSelect: (id: SettingsSectionId) => void;
}

function SidebarItem({ item, active, onSelect }: SidebarItemProps) {
    const Icon = item.icon;
    return (
        <button
            type='button'
            onClick={() => onSelect(item.id)}
            className={cn(
                'flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors',
                'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                {
                    'bg-sidebar-accent text-sidebar-accent-foreground': active,
                    'text-sidebar-foreground': !active,
                },
            )}
        >
            <Icon className='size-4 shrink-0' />
            {item.label}
        </button>
    );
}
