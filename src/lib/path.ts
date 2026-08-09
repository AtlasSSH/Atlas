declare global {
    interface Window {
        __klyra_user_home__?: string;
    }
}

export function toFriendlyPath(path: string): string {
    if (typeof window === 'undefined') return path;
    const home = '~';
    const userHome = window.__klyra_user_home__ ?? '';
    if (userHome && path.startsWith(userHome)) {
        return path.replace(userHome, home);
    }
    return path;
}

export function slugify(name: string): string {
    return name
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
}
