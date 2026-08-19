export interface PlatformEntry {
    signature: string;
    url: string;
}

export interface LatestManifest {
    version: string;
    notes: string;
    pub_date: string;
    platforms: Record<string, PlatformEntry>;
}

export const CORS_HEADERS: Record<string, string> = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
};

const CONTENT_TYPES: Record<string, string> = {
    '.exe': 'application/vnd.microsoft.portable-executable',
    '.dmg': 'application/x-apple-diskimage',
    '.tar.gz': 'application/gzip',
    '.deb': 'application/vnd.debian.binary-package',
    '.sig': 'text/plain',
    '.json': 'application/json',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.icns': 'image/icns',
};

export function getContentType(filename: string): string {
    for (const [ext, type] of Object.entries(CONTENT_TYPES)) {
        if (filename.endsWith(ext)) return type;
    }
    return 'application/octet-stream';
}

export const ICON_MAP: Record<string, string> = {
    '32': 'icons/32x32.png',
    '64': 'icons/64x64.png',
    '128': 'icons/128x128.png',
    '256': 'icons/128x128@2x.png',
    '310': 'icons/310x310.png',
    ico: 'icons/icon.ico',
};

export const BASE_URL = 'https://atlas.snakestudios.net';

export const PLATFORM_NAMES: Record<string, string> = {
    'windows-x86_64': 'Windows',
    'darwin-aarch64': 'macOS (Apple Silicon)',
    'darwin-x86_64': 'macOS (Intel)',
};
