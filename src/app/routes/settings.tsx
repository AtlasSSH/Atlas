import { createFileRoute } from '@tanstack/react-router';
import {
    validSettingsSections,
    defaultSettingsSection,
    type SettingsSectionId,
} from '@/components/settings/settingsConfig';

export const Route = createFileRoute('/settings')({
    validateSearch: (search: Record<string, unknown>): { section: SettingsSectionId } => {
        const raw = search.section;
        if (typeof raw === 'string' && validSettingsSections.includes(raw as SettingsSectionId)) {
            return { section: raw as SettingsSectionId };
        }
        return { section: defaultSettingsSection };
    },
});
