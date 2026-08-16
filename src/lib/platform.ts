export function isMacOS(): boolean {
    const platform =
        (navigator as Navigator & { userAgentData?: { platform?: string } })
            .userAgentData?.platform ?? navigator.platform;
    return /mac|iphone|ipad|ipod/i.test(platform);
}

export const modKey = isMacOS() ? '⌘' : 'Ctrl';
