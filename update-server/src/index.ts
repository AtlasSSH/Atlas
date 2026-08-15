interface PlatformEntry {
    signature: string;
    url: string;
}

interface LatestManifest {
    version: string;
    notes: string;
    pub_date: string;
    platforms: Record<string, PlatformEntry>;
}

const CORS_HEADERS: Record<string, string> = {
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

function getContentType(filename: string): string {
    for (const [ext, type] of Object.entries(CONTENT_TYPES)) {
        if (filename.endsWith(ext)) return type;
    }
    return 'application/octet-stream';
}

export default {
    async fetch(
        request: Request,
        env: Env,
        ctx: ExecutionContext,
    ): Promise<Response> {
        const url = new URL(request.url);
        const path = url.pathname;

        console.log(
            JSON.stringify({
                message: 'incoming request',
                method: request.method,
                path,
            }),
        );

        try {
            if (request.method === 'OPTIONS') {
                return new Response(null, {
                    status: 204,
                    headers: CORS_HEADERS,
                });
            }

            if (request.method !== 'GET') {
                return new Response('Method not allowed', {
                    status: 405,
                    headers: CORS_HEADERS,
                });
            }

            // GET /update/:target/:current_version
            const updateMatch = path.match(/^\/update\/([^/]+)\/([^/]+)$/);
            if (updateMatch) {
                return handleUpdateCheck(env, updateMatch[1], updateMatch[2]);
            }

            // GET /releases/:filename
            const releasesMatch = path.match(/^\/releases\/(.+)$/);
            if (releasesMatch) {
                return handleReleaseDownload(env, releasesMatch[1]);
            }

            // GET /icon/:size
            const iconMatch = path.match(/^\/icon\/([^/]+)$/);
            if (iconMatch) {
                return handleIconRequest(env, iconMatch[1]);
            }

            // GET /robots.txt
            if (path === '/robots.txt') {
                return handleRobotsTxt();
            }

            // GET /sitemap.xml
            if (path === '/sitemap.xml') {
                return handleSitemapXml();
            }

            // GET / (landing page)
            if (path === '/') {
                return handleLandingPage(env);
            }

            return new Response('Not found', {
                status: 404,
                headers: CORS_HEADERS,
            });
        } catch (error) {
            const message =
                error instanceof Error ? error.message : 'Unknown error';
            console.error(
                JSON.stringify({
                    message: 'unhandled error',
                    error: message,
                    path,
                }),
            );
            return new Response(
                JSON.stringify({ error: 'Internal server error' }),
                {
                    status: 500,
                    headers: {
                        ...CORS_HEADERS,
                        'Content-Type': 'application/json',
                    },
                },
            );
        }
    },
} satisfies ExportedHandler<Env>;

async function handleUpdateCheck(
    env: Env,
    target: string,
    currentVersion: string,
): Promise<Response> {
    const manifestObj = await env.R2.get('releases/latest.json');
    if (!manifestObj) {
        return new Response('Manifest not found', {
            status: 404,
            headers: CORS_HEADERS,
        });
    }

    const manifest = (await manifestObj.json()) as LatestManifest;

    // No update if same or older version
    if (manifest.version === currentVersion) {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const platformEntry = manifest.platforms[target];
    if (!platformEntry) {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const response = {
        version: manifest.version,
        notes: manifest.notes,
        pub_date: manifest.pub_date,
        url: platformEntry.url,
        signature: platformEntry.signature,
    };

    return new Response(JSON.stringify(response), {
        status: 200,
        headers: {
            ...CORS_HEADERS,
            'Content-Type': 'application/json',
        },
    });
}

async function handleReleaseDownload(
    env: Env,
    filename: string,
): Promise<Response> {
    const object = await env.R2.get(`releases/${filename}`);
    if (!object) {
        return new Response('File not found', {
            status: 404,
            headers: CORS_HEADERS,
        });
    }

    const headers = new Headers(CORS_HEADERS);

    if (filename === 'latest.json' || filename === 'releases.json') {
        headers.set('Content-Type', 'application/json');
        headers.set('Cache-Control', 'no-cache');
    } else {
        headers.set('Content-Type', getContentType(filename));
        headers.set(
            'Content-Disposition',
            `attachment; filename="${filename}"`,
        );
        headers.set('Cache-Control', 'public, max-age=3600');
    }

    return new Response(object.body, { headers });
}

const ICON_MAP: Record<string, string> = {
    '32': 'icons/32x32.png',
    '64': 'icons/64x64.png',
    '128': 'icons/128x128.png',
    '256': 'icons/128x128@2x.png',
    '310': 'icons/310x310.png',
    ico: 'icons/icon.ico',
};

async function handleIconRequest(env: Env, size: string): Promise<Response> {
    const key = ICON_MAP[size];
    if (!key) {
        return new Response(
            'Icon size not found. Available: 32, 64, 128, 256, 310, ico',
            {
                status: 404,
                headers: CORS_HEADERS,
            },
        );
    }

    const object = await env.R2.get(key);
    if (!object) {
        return new Response('Icon not found', {
            status: 404,
            headers: CORS_HEADERS,
        });
    }

    const headers = new Headers(CORS_HEADERS);
    headers.set('Content-Type', getContentType(key));
    headers.set('Cache-Control', 'public, max-age=86400');

    return new Response(object.body, { headers });
}

const BASE_URL = 'https://atlas.snakestudios.net';

function handleRobotsTxt(): Response {
    const body =
        'User-agent: *\nAllow: /\nSitemap: https://atlas.snakestudios.net/sitemap.xml\n';
    return new Response(body, {
        headers: {
            'Content-Type': 'text/plain; charset=utf-8',
            'Cache-Control': 'public, max-age=86400',
        },
    });
}

function handleSitemapXml(): Response {
    const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://atlas.snakestudios.net/</loc>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>
</urlset>`;
    return new Response(body, {
        headers: {
            'Content-Type': 'application/xml; charset=utf-8',
            'Cache-Control': 'public, max-age=86400',
        },
    });
}

async function handleLandingPage(env: Env): Promise<Response> {
    let manifestJson = 'null';
    let manifest: LatestManifest | null = null;
    const manifestObj = await env.R2.get('releases/latest.json');
    if (manifestObj) {
        manifest = (await manifestObj.json()) as LatestManifest;
        manifestJson = JSON.stringify(manifest);
    }

    const version = manifest?.version ?? '';
    const pubDate = manifest?.pub_date ?? '';
    const notes = manifest?.notes ?? '';
    const platforms = manifest?.platforms ?? {};

    const platformNames: Record<string, string> = {
        'windows-x86_64': 'Windows',
        'darwin-aarch64': 'macOS (Apple Silicon)',
        'darwin-x86_64': 'macOS (Intel)',
    };

    const downloadUrls = Object.values(platforms).map((p) => p.url);
    const firstDownloadUrl = downloadUrls[0] ?? `${BASE_URL}/`;
    const operatingSystems =
        Object.keys(platforms).length > 0
            ? Object.keys(platforms)
                  .map((k) => platformNames[k] ?? k)
                  .join(', ')
            : 'Windows, macOS';

    const jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: 'Server Atlas',
        applicationCategory: 'DeveloperApplication',
        operatingSystem: operatingSystems,
        description:
            'A modern SSH client with built-in terminal, SFTP, and multi-server management.',
        url: `${BASE_URL}/`,
        downloadUrl: firstDownloadUrl,
        ...(version ? { softwareVersion: version } : {}),
        offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
        },
        publisher: {
            '@type': 'Organization',
            name: 'Snake Studios',
            url: 'https://snakestudios.net',
        },
    };

    const noscriptDownloadLinks = Object.entries(platforms)
        .map(
            ([key, entry]) =>
                `<a href="${entry.url}">${platformNames[key] ?? key}</a>`,
        )
        .join('<br>\n      ');

    const noscriptVersion = version
        ? `<p><strong>Version:</strong> v${version}${pubDate ? ` (released ${pubDate})` : ''}</p>`
        : '';
    const noscriptNotes = notes
        ? `<div style="margin-top:16px;padding:16px;border:1px solid #333;border-radius:8px;background:#111"><strong>Release Notes:</strong><br>${notes}</div>`
        : '';

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="description" content="Server Atlas is a modern SSH client with built-in terminal, SFTP, and multi-server management. Connect to Linux and Unix servers from Windows or macOS.">
<meta name="keywords" content="ssh client, sftp, terminal emulator, remote server management, connect to linux, windows ssh client, macOS ssh client, multi-server management, Server Atlas, portable ssh, remote desktop, vnc, rdp, linux, unix, remote, sftp client, ssh terminal, devops tool">
<meta name="author" content="Snake Studios">
<meta name="robots" content="index, follow">
<meta name="theme-color" content="#070710">
<meta name="color-scheme" content="dark">
<meta name="application-name" content="Server Atlas">
<link rel="canonical" href="${BASE_URL}/">
<link rel="icon" type="image/x-icon" href="/icon/ico">
<link rel="icon" type="image/png" sizes="32x32" href="/icon/32">
<link rel="icon" type="image/png" sizes="128x128" href="/icon/128">
<link rel="apple-touch-icon" sizes="128x128" href="/icon/128">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Server Atlas">
<meta property="og:title" content="Server Atlas: SSH Client with Terminal & SFTP">
<meta property="og:description" content="A modern SSH client with built-in terminal, SFTP, and multi-server management. Connect to Linux and Unix servers from Windows or macOS.">
<meta property="og:url" content="${BASE_URL}/">
<meta property="og:image" content="${BASE_URL}/icon/310">
<meta property="og:image:alt" content="Server Atlas app icon">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="310">
<meta property="og:image:height" content="310">
<meta property="og:locale" content="en_US">
<meta name="twitter:card" content="summary">
<meta name="twitter:title" content="Server Atlas: SSH Client with Terminal & SFTP">
<meta name="twitter:description" content="A modern SSH client with built-in terminal, SFTP, and multi-server management.">
<meta name="twitter:image" content="${BASE_URL}/icon/310">
<meta name="twitter:image:alt" content="Server Atlas app icon">
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
<script>const MANIFEST = ${manifestJson};</script>
<title>Server Atlas: SSH Client with Terminal & SFTP | Download</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
:root{
  --bg:#070710;
  --surface:rgba(255,255,255,.035);
  --surface-hover:rgba(255,255,255,.06);
  --border:rgba(255,255,255,.07);
  --border-hover:rgba(255,255,255,.12);
  --text:#ececf4;
  --muted:#7e7e96;
  --muted-light:#a0a0b8;
  --accent:#6366f1;
  --accent-2:#8b5cf6;
  --accent-3:#a855f7;
  --accent-glow:rgba(99,102,241,.35);
  --radius:16px;
  --radius-sm:10px;
}
html{scroll-behavior:smooth}
body{
  font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
  background:var(--bg);color:var(--text);min-height:100vh;
  overflow-x:hidden;position:relative;
  -webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;
}
.grid-bg{position:fixed;inset:0;background-image:linear-gradient(rgba(255,255,255,.018) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.018) 1px,transparent 1px);background-size:48px 48px;pointer-events:none;z-index:0}
.glow-1{position:fixed;top:-30%;left:-15%;width:70%;height:70%;background:radial-gradient(circle,rgba(99,102,241,.13) 0%,transparent 55%);pointer-events:none;animation:float1 18s ease-in-out infinite;z-index:0}
.glow-2{position:fixed;bottom:-30%;right:-15%;width:70%;height:70%;background:radial-gradient(circle,rgba(168,85,247,.10) 0%,transparent 55%);pointer-events:none;animation:float2 22s ease-in-out infinite;z-index:0}
.glow-3{position:fixed;top:40%;left:50%;width:50%;height:50%;background:radial-gradient(circle,rgba(139,92,246,.06) 0%,transparent 50%);pointer-events:none;animation:float3 16s ease-in-out infinite;z-index:0}
@keyframes float1{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(40px,30px) scale(1.05)}}
@keyframes float2{0%,100%{transform:translate(0,0) scale(1)}50%{transform:translate(-40px,-30px) scale(1.05)}}
@keyframes float3{0%,100%{transform:translate(-50%,0) scale(1)}50%{transform:translate(-50%,-30px) scale(1.1)}}
.container{max-width:1200px;margin:0 auto;padding:0 32px;display:flex;flex-direction:column;align-items:center;min-height:100vh;position:relative;z-index:1}
.hero{flex:1;display:flex;flex-direction:row;gap:64px;align-items:center;justify-content:center;padding:100px 0 56px;width:100%}
.hero-left{flex:0 0 40%;display:flex;flex-direction:column;align-items:flex-start;text-align:left}
.hero-right{flex:1;display:flex;align-items:center;justify-content:center;min-width:0}
.logo-wrap{position:relative;margin-bottom:28px}
.logo{width:72px;height:72px;border-radius:20px;display:block;box-shadow:0 0 0 1px rgba(255,255,255,.06),0 8px 32px var(--accent-glow);transition:transform .35s cubic-bezier(.34,1.56,.64,1)}
.logo-wrap::before{content:'';position:absolute;inset:-12px;border-radius:26px;background:radial-gradient(circle,var(--accent-glow) 0%,transparent 70%);opacity:.6;animation:pulse 4s ease-in-out infinite;z-index:-1}
@keyframes pulse{0%,100%{opacity:.4;transform:scale(1)}50%{opacity:.7;transform:scale(1.08)}}
.logo:hover{transform:scale(1.06) rotate(-2deg)}
.hero h1{font-size:2.75rem;font-weight:800;letter-spacing:-.03em;margin-bottom:14px;background:linear-gradient(135deg,#fff 0%,#b0b0d0 60%,#9090b8 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;background-clip:text;line-height:1.1}
.hero .subtitle{font-size:1.1rem;color:var(--muted-light);margin-bottom:32px;font-weight:400;letter-spacing:.01em;max-width:380px;line-height:1.55}
/* App showcase mockup */
.showcase{width:100%;margin:0;border-radius:14px;overflow:hidden;box-shadow:0 8px 48px rgba(0,0,0,.4),0 0 0 1px var(--border);background:#0d0d18}
.mock-window{display:flex;flex-direction:column;height:440px}
.mock-titlebar{display:flex;align-items:center;gap:8px;padding:10px 16px;background:#13131f;border-bottom:1px solid rgba(255,255,255,.06);flex-shrink:0}
.mock-titlebar .dot{width:12px;height:12px;border-radius:50%}
.mock-titlebar .dot-r{background:#ff5f57}
.mock-titlebar .dot-y{background:#febc2e}
.mock-titlebar .dot-g{background:#28c840}
.mock-titlebar .title{margin-left:8px;font-size:.8rem;color:var(--muted);font-weight:500}
.mock-body{display:flex;flex:1;overflow:hidden}
.mock-sidebar{width:200px;background:#0f0f1a;border-right:1px solid rgba(255,255,255,.06);display:flex;flex-direction:column;flex-shrink:0}
.mock-sidebar-tabs{display:flex;padding:8px;gap:4px;border-bottom:1px solid rgba(255,255,255,.04)}
.mock-sidebar-tab{flex:1;padding:6px 10px;font-size:.75rem;text-align:center;border-radius:6px;color:var(--muted);font-weight:500;white-space:nowrap}
.mock-sidebar-tab.active{background:rgba(99,102,241,.15);color:var(--accent)}
.mock-server-list{flex:1;padding:8px;overflow:hidden}
.mock-server{display:flex;align-items:center;gap:10px;padding:7px 10px;border-radius:6px;margin-bottom:2px;cursor:default}
.mock-server:hover{background:rgba(255,255,255,.03)}
.mock-server.active{background:rgba(99,102,241,.1)}
.mock-server-icon{width:15px;height:15px;border-radius:3px;flex-shrink:0;opacity:.6}
.mock-server-name{font-size:.78rem;color:var(--muted-light);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mock-server.active .mock-server-name{color:var(--text)}
.mock-server-status{width:7px;height:7px;border-radius:50%;flex-shrink:0;margin-left:auto}
.mock-server-status.online{background:#4ade80;box-shadow:0 0 6px rgba(74,222,128,.4)}
.mock-server-status.offline{background:#6b7280}
.mock-main{flex:1;display:flex;flex-direction:column;overflow:hidden}
.mock-tabs{display:flex;align-items:center;gap:2px;padding:0 8px;background:#13131f;border-bottom:1px solid rgba(255,255,255,.06);height:36px;flex-shrink:0}
.mock-tab{display:flex;align-items:center;gap:6px;padding:6px 14px;font-size:.76rem;color:var(--muted);border-radius:6px 6px 0 0;cursor:default;white-space:nowrap}
.mock-tab.active{background:#0d0d18;color:var(--text)}
.mock-terminal{flex:1;background:#0a0a12;padding:14px 16px;overflow:hidden;font-family:'SF Mono','Fira Code','Cascadia Code',Consolas,monospace;font-size:.82rem;line-height:1.55}
.mock-terminal .line{white-space:pre-wrap;word-break:break-all}
.mock-terminal .prompt{color:var(--accent)}
.mock-terminal .cmd{color:#e8e8f0}
.mock-terminal .output{color:var(--muted-light)}
.mock-terminal .success{color:#4ade80}
.mock-terminal .warn{color:#fbbf24}
.mock-terminal .err{color:#f87171}
.mock-terminal .info{color:#60a5fa}
.mock-terminal .dim{color:var(--muted)}
.mock-cursor{display:inline-block;width:8px;height:14px;background:var(--accent);vertical-align:text-bottom;animation:blink 1s step-end infinite}
@keyframes blink{0%,50%{opacity:1}51%,100%{opacity:0}}
.mock-statusbar{display:flex;align-items:center;gap:10px;padding:5px 14px;background:#13131f;border-top:1px solid rgba(255,255,255,.06);font-size:.72rem;color:var(--muted);flex-shrink:0}
.mock-statusbar .badge{padding:2px 8px;border-radius:4px;background:rgba(74,222,128,.1);color:#4ade80;font-weight:500}
.mock-statusbar .spacer{margin-left:auto}
.mock-statusbar .icon-btn{width:18px;height:18px;opacity:.4}
@media(min-width:1400px){
  .container{max-width:1320px;padding:0 48px}
  .hero{gap:80px}
  .hero h1{font-size:3.25rem}
  .hero .subtitle{font-size:1.2rem;max-width:420px}
  .logo{width:80px;height:80px}
  .mock-window{height:480px}
  .mock-sidebar{width:220px}
  .mock-terminal{font-size:.88rem;padding:16px 18px}
}
@media(max-width:1024px){
  .container{max-width:900px;padding:0 24px}
  .hero{gap:40px}
  .hero h1{font-size:2.25rem}
  .hero .subtitle{font-size:1rem;max-width:320px}
  .logo{width:64px;height:64px}
  .mock-window{height:380px}
  .mock-sidebar{width:170px}
  .mock-terminal{font-size:.76rem;padding:12px 14px}
}
@media(max-width:768px){
  .container{max-width:600px;padding:0 20px}
  .hero{flex-direction:column;gap:36px;padding:60px 0 40px}
  .hero-left{align-items:center;text-align:center}
  .hero h1{font-size:2.1rem}
  .hero .subtitle{text-align:center;max-width:480px}
  .logo{width:80px;height:80px}
  .hero-right{width:100%;max-width:560px}
  .mock-window{height:360px}
  .mock-sidebar{width:150px}
  .mock-terminal{font-size:.72rem}
}
@media(max-width:520px){
  .container{padding:0 16px}
  .mock-sidebar{width:120px}
  .mock-terminal{font-size:.65rem;padding:10px 12px}
  .mock-window{height:320px}
}
.download-group{display:inline-flex;align-items:stretch;gap:0;border-radius:var(--radius-sm);overflow:hidden;box-shadow:0 4px 20px var(--accent-glow)}
.download-btn{
  display:inline-flex;align-items:center;gap:10px;
  padding:15px 36px;font-size:1.05rem;font-weight:600;
  color:#fff;background:linear-gradient(135deg,var(--accent) 0%,var(--accent-2) 50%,var(--accent-3) 100%);
  border:none;border-radius:var(--radius-sm) 0 0 var(--radius-sm);
  cursor:pointer;text-decoration:none;transition:all .3s ease;
}
.download-btn:hover{filter:brightness(1.08)}
.download-btn:active{filter:brightness(1)}
.download-btn svg{width:20px;height:20px;flex-shrink:0;vertical-align:middle}
.download-dropdown-btn{
  display:inline-flex;align-items:center;justify-content:center;
  padding:15px 14px;font-size:1.05rem;font-weight:600;
  color:#fff;background:linear-gradient(135deg,var(--accent-3) 0%,var(--accent-2) 100%);
  border:none;border-left:1px solid rgba(255,255,255,.15);border-radius:0 var(--radius-sm) var(--radius-sm) 0;
  cursor:pointer;transition:all .3s ease;
}
.download-dropdown-btn:hover{filter:brightness(1.12)}
.download-dropdown-btn svg{width:18px;height:18px;flex-shrink:0;transition:transform .2s ease}
.download-dropdown-btn.open svg{transform:rotate(180deg)}
.download-menu{
  position:absolute;right:0;margin-top:8px;min-width:220px;
  background:rgba(13,13,24,.95);border:1px solid var(--border);border-radius:var(--radius-sm);
  padding:6px;backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);
  box-shadow:0 12px 40px rgba(0,0,0,.5);z-index:100;
  opacity:0;transform:translateY(-8px);pointer-events:none;transition:opacity .2s ease,transform .2s ease;
}
.download-menu.open{opacity:1;transform:translateY(0);pointer-events:auto}
.download-menu a{display:flex;align-items:center;gap:10px;padding:10px 14px;font-size:.9rem;font-weight:500;color:var(--text);text-decoration:none;border-radius:8px;transition:background .15s ease}
.download-menu a:hover{background:var(--surface-hover)}
.download-menu a svg{width:16px;height:16px;flex-shrink:0;opacity:.6}
.download-menu a:hover svg{opacity:.9}
.download-wrap{position:relative;display:inline-flex;flex-direction:column}
.version-badge{margin-top:18px;display:inline-flex;align-items:center;gap:8px;padding:5px 14px;background:var(--surface);border:1px solid var(--border);border-radius:20px;font-size:.82rem;color:var(--muted-light)}
.version-badge .dot{width:6px;height:6px;border-radius:50%;background:#4ade80;box-shadow:0 0 8px rgba(74,222,128,.5)}
.version-badge .version{color:var(--text);font-weight:600}
.section{width:100%;max-width:680px;padding:28px 0}
.section h2{font-size:.95rem;font-weight:600;color:var(--muted-light);margin-bottom:14px;text-align:center;letter-spacing:.02em;text-transform:uppercase;font-size:.78rem}
.notes-card{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius);padding:22px 24px;width:100%;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);transition:border-color .2s ease}
.notes-card:hover{border-color:var(--border-hover)}
.notes-card .notes{color:var(--muted-light);font-size:.92rem;line-height:1.65;white-space:pre-wrap}
.notes-card .pub-date{color:var(--muted);font-size:.78rem;margin-top:14px;padding-top:14px;border-top:1px solid var(--border);display:flex;align-items:center;gap:6px}
.notes-card .pub-date svg{width:13px;height:13px;opacity:.5}
.history-list{display:flex;flex-direction:column;gap:12px}
.history-item{background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-sm);padding:16px 20px;transition:border-color .2s ease}
.history-item:hover{border-color:var(--border-hover)}
.history-item .hist-header{display:flex;align-items:center;gap:10px;margin-bottom:8px}
.history-item .hist-version{font-weight:600;color:var(--text);font-size:.95rem}
.history-item .hist-date{color:var(--muted);font-size:.8rem}
.history-item .hist-notes{color:var(--muted-light);font-size:.88rem;line-height:1.55;white-space:pre-wrap}
.history-item .hist-downloads{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.alt-btn{display:inline-flex;align-items:center;gap:8px;padding:11px 22px;font-size:.88rem;font-weight:500;color:var(--text);background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-sm);cursor:pointer;text-decoration:none;transition:all .2s ease;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.alt-btn:hover{background:var(--surface-hover);border-color:var(--accent)}
.alt-btn svg{width:16px;height:16px;flex-shrink:0;opacity:.6;transition:opacity .2s;vertical-align:middle}
.alt-btn:hover svg{opacity:.9}
.error-msg{color:var(--muted);font-size:.95rem;padding:24px;text-align:center;max-width:400px}
.hidden{display:none!important}
footer{padding:28px 0 36px;font-size:.78rem;color:var(--muted);text-align:center;width:100%}
footer a{color:var(--muted-light);text-decoration:none;transition:color .2s}
footer a:hover{color:var(--text)}
.spinner{width:22px;height:22px;border:2.5px solid var(--border);border-top-color:var(--accent);border-radius:50%;animation:spin .8s linear infinite;margin-bottom:12px}
@keyframes spin{to{transform:rotate(360deg)}}
.loading-wrap{display:flex;flex-direction:column;align-items:center;padding:8px 0}
.loading-wrap .loading-text{color:var(--muted);font-size:.9rem}
</style>
</head>
<body>
<div class="grid-bg"></div>
<div class="glow-1"></div>
<div class="glow-2"></div>
<div class="glow-3"></div>
<main class="container">
<div class="hero">
<div class="hero-left">
<div class="logo-wrap"><img src="/icon/128" alt="Server Atlas" class="logo" width="72" height="72" loading="eager"></div>
<h1>Server Atlas</h1>
<p class="subtitle">A modern SSH client with built-in terminal, SFTP, and multi-server management. Connect, manage, and monitor your servers from one app.</p>
<div class="download-wrap hidden" id="download-wrap">
<div class="download-group">
<a id="primary-download" class="download-btn" href="#">
<span id="primary-icon"></span>
<span id="primary-label">Download</span>
</a>
<button id="dropdown-toggle" class="download-dropdown-btn" aria-label="Other downloads">
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="6 9 12 15 18 9"/></svg>
</button>
</div>
<div id="download-menu" class="download-menu"></div>
</div>
<div id="loading" class="loading-wrap">
<div class="spinner"></div>
<span class="loading-text">Loading latest release…</span>
</div>
<div id="version-badge" class="version-badge hidden">
<span class="dot"></span>
<span><span class="version" id="version-text"></span> · <span id="version-date"></span></span>
</div>
</div>
<div class="hero-right">
<div class="showcase">
<div class="mock-window">
<div class="mock-titlebar"><span class="dot dot-r"></span><span class="dot dot-y"></span><span class="dot dot-g"></span><span class="title">Server Atlas</span></div>
<div class="mock-body">
<div class="mock-sidebar">
<div class="mock-sidebar-tabs">
<div class="mock-sidebar-tab active">Profiles</div>
<div class="mock-sidebar-tab">Files</div>
</div>
<div class="mock-server-list">
<div class="mock-server active"><svg class="mock-server-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="6" rx="2"/><rect x="2" y="15" width="20" height="6" rx="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg><span class="mock-server-name">prod-web-01</span><span class="mock-server-status online"></span></div>
<div class="mock-server"><svg class="mock-server-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="6" rx="2"/><rect x="2" y="15" width="20" height="6" rx="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg><span class="mock-server-name">prod-db-02</span><span class="mock-server-status online"></span></div>
<div class="mock-server"><svg class="mock-server-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="6" rx="2"/><rect x="2" y="15" width="20" height="6" rx="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg><span class="mock-server-name">staging-api</span><span class="mock-server-status online"></span></div>
<div class="mock-server"><svg class="mock-server-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="6" rx="2"/><rect x="2" y="15" width="20" height="6" rx="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg><span class="mock-server-name">dev-redis</span><span class="mock-server-status offline"></span></div>
<div class="mock-server"><svg class="mock-server-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="6" rx="2"/><rect x="2" y="15" width="20" height="6" rx="2"/><line x1="6" y1="6" x2="6.01" y2="6"/><line x1="6" y1="18" x2="6.01" y2="18"/></svg><span class="mock-server-name">backup-sftp</span><span class="mock-server-status offline"></span></div>
</div>
</div>
<div class="mock-main">
<div class="mock-tabs">
<div class="mock-tab active">prod-web-01</div>
<div class="mock-tab">prod-db-02</div>
</div>
<div class="mock-terminal" id="mock-terminal"></div>
<div class="mock-statusbar">
<span class="badge">connected</span>
<span>root@prod-web-01</span>
<span class="spacer"></span>
<svg class="icon-btn" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>
<svg class="icon-btn" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
</div>
</div>
</div>
</div>
</div>
</div>
</div>
<div id="history-section" class="section hidden">
<h2>Version History</h2>
<div id="history-list" class="history-list"></div>
</div>
<footer>Built by <a href="https://snakestudios.net" target="_blank" rel="noopener">Snake Studios</a></footer>
</main>
<noscript>
<div style="max-width:680px;margin:0 auto;padding:40px 24px;color:#ececf4;background:#070710;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<h1>Server Atlas: SSH Client with Terminal & SFTP</h1>
<p style="margin-top:12px;font-size:1.1rem;color:#a0a0b8">A modern SSH client with built-in terminal, SFTP, and multi-server management. Connect to Linux and Unix servers from Windows or macOS.</p>
${noscriptVersion}
${noscriptDownloadLinks ? `<div style="margin-top:16px"><strong>Downloads:</strong><br>\n      ${noscriptDownloadLinks}</div>` : ''}
${noscriptNotes}
</div>
</noscript>
<script>
const PLATFORM_INFO = {
  'windows-x86_64': {
    name: 'Windows',
    icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 5.5L10.5 4.5V11.5H3V5.5M11.5 4.4L21 3V11.5H11.5V4.4M3 12.5H10.5V19.5L3 18.5V12.5M11.5 12.5H21V21L11.5 19.6V12.5Z"/></svg>'
  },
  'darwin-aarch64': {
    name: 'macOS (Apple Silicon)',
    icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.7 19.5c-.8 1.2-1.8 2.4-3.2 2.4-1.4 0-1.8-.9-3.4-.9-1.6 0-2.1.9-3.4.9-1.4 0-2.5-1.1-3.3-2.3C3.5 16.5 2.8 11 5.2 8.1c1.2-1.4 3-2.2 4.8-2.2c1.4 0 2.3.9 3.4.9c1.1 0 2-.9 3.4-.9c1.3 0 2.7.7 3.7 1.9c-3.2 1.8-2.7 6.4.2 7.7c-.3.8-.5 1.2-.9 1.9M14.5 4.3c.7-.9 1.3-2.1 1.1-3.3c-1.1.1-2.3.8-3.1 1.7c-.7.8-1.3 2-1.1 3.1c1.2.1 2.4-.6 3.1-1.5Z"/></svg>'
  },
  'darwin-x86_64': {
    name: 'macOS (Intel)',
    icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18.7 19.5c-.8 1.2-1.8 2.4-3.2 2.4-1.4 0-1.8-.9-3.4-.9-1.6 0-2.1.9-3.4.9-1.4 0-2.5-1.1-3.3-2.3C3.5 16.5 2.8 11 5.2 8.1c1.2-1.4 3-2.2 4.8-2.2c1.4 0 2.3.9 3.4.9c1.1 0 2-.9 3.4-.9c1.3 0 2.7.7 3.7 1.9c-3.2 1.8-2.7 6.4.2 7.7c-.3.8-.5 1.2-.9 1.9M14.5 4.3c.7-.9 1.3-2.1 1.1-3.3c-1.1.1-2.3.8-3.1 1.7c-.7.8-1.3 2-1.1 3.1c1.2.1 2.4-.6 3.1-1.5Z"/></svg>'
  }
};

function detectPlatform() {
  const ua = navigator.userAgent;
  if (ua.includes('Win')) return 'windows-x86_64';
  if (ua.includes('Mac')) return 'darwin-aarch64';
  return null;
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d)) return dateStr;
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function init() {
  try {
    if (!MANIFEST) throw new Error('Manifest not available');
    const manifest = MANIFEST;
    const platforms = Object.keys(manifest.platforms || {});

    document.getElementById('loading').classList.add('hidden');

    if (platforms.length === 0) {
      const heroLeft = document.querySelector('.hero-left');
      const msg = document.createElement('div');
      msg.className = 'error-msg';
      msg.textContent = 'No downloads available yet. Please check back soon.';
      heroLeft.appendChild(msg);
      return;
    }

    const detected = detectPlatform();
    const primary = detected && manifest.platforms[detected] ? detected : platforms[0];

    if (primary && manifest.platforms[primary]) {
      const info = PLATFORM_INFO[primary] || { name: primary, icon: '' };
      const entry = manifest.platforms[primary];
      const btn = document.getElementById('primary-download');
      btn.href = entry.url;
      document.getElementById('download-wrap').classList.remove('hidden');
      document.getElementById('primary-icon').innerHTML = info.icon;
      document.getElementById('primary-label').textContent = 'Download for ' + info.name;
    }

    document.getElementById('version-text').textContent = 'v' + manifest.version;
    document.getElementById('version-date').textContent = formatDate(manifest.pub_date);
    document.getElementById('version-badge').classList.remove('hidden');

    const menu = document.getElementById('download-menu');
    const toggle = document.getElementById('dropdown-toggle');
    platforms.forEach(function(key) {
      const info = PLATFORM_INFO[key] || { name: key, icon: '' };
      const entry = manifest.platforms[key];
      const a = document.createElement('a');
      a.href = entry.url;
      a.innerHTML = info.icon + '<span>' + info.name + '</span>';
      menu.appendChild(a);
    });
    if (platforms.length <= 1) {
      toggle.style.display = 'none';
    }
    toggle.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      menu.classList.toggle('open');
      toggle.classList.toggle('open');
    });
    document.addEventListener('click', function() {
      menu.classList.remove('open');
      toggle.classList.remove('open');
    });

  } catch (err) {
    const loading = document.getElementById('loading');
    if (loading) loading.remove();
    const existing = document.querySelector('.error-msg');
    if (existing) existing.remove();
    const heroLeft = document.querySelector('.hero-left');
    const msg = document.createElement('div');
    msg.className = 'error-msg';
    msg.textContent = 'Downloads temporarily unavailable. Please try again later.';
    heroLeft.appendChild(msg);
  }
}

init();

(function() {
  var term = document.getElementById('mock-terminal');
  if (!term) return;

  var lines = [
    { t: 'prompt', text: 'root@prod-web-01:~$ ' },
    { t: 'cmd', text: 'systemctl status nginx' },
    { t: 'output', text: '\u25cf nginx.service - high performance web server' },
    { t: 'success', text: '   Active: active (running) since Mon 2025-08-14' },
    { t: 'dim', text: '   Main PID: 12345 (nginx)' },
    { t: 'prompt', text: '\\nroot@prod-web-01:~$ ' },
    { t: 'cmd', text: 'docker ps --format "table {{.Names}}\\t{{.Status}}"' },
    { t: 'output', text: 'NAMES               STATUS' },
    { t: 'success', text: 'api-gateway         Up 3 days' },
    { t: 'success', text: 'auth-service        Up 3 days' },
    { t: 'warn', text: 'redis-cache         Restarting (1)' },
    { t: 'prompt', text: '\\nroot@prod-web-01:~$ ' },
    { t: 'cmd', text: 'tail -f /var/log/app.log' },
    { t: 'info', text: '[INFO]  Request: GET /api/users 200 12ms' },
    { t: 'info', text: '[INFO]  Request: POST /api/auth 200 45ms' },
    { t: 'warn', text: '[WARN]  Rate limit: 192.168.1.50' },
    { t: 'info', text: '[INFO]  Request: GET /api/health 200 3ms' },
    { t: 'err', text: '[ERROR] Connection timeout: db-secondary' },
    { t: 'info', text: '[INFO]  Request: GET /api/metrics 200 8ms' },
    { t: 'prompt', text: '\\nroot@prod-web-01:~$ ' },
    { t: 'cmd', text: '', cursor: true }
  ];

  var lineIdx = 0;
  var charIdx = 0;
  var currentLine = null;

  function nextLine() {
    if (lineIdx >= lines.length) {
      return;
    }
    var data = lines[lineIdx];
    var text = data.text;
    if (text.startsWith('\\n')) {
      term.appendChild(document.createElement('br'));
      text = text.substring(1);
    }
    currentLine = document.createElement('div');
    currentLine.className = 'line';
    var span = document.createElement('span');
    span.className = data.t;
    currentLine.appendChild(span);
    term.appendChild(currentLine);
    data._text = text;
    charIdx = 0;
    typeChar();
  }

  function typeChar() {
    if (!currentLine) { nextLine(); return; }
    var data = lines[lineIdx];
    var span = currentLine.querySelector('.' + data.t);
    var text = data._text !== undefined ? data._text : data.text;
    if (charIdx < text.length) {
      span.textContent += text[charIdx];
      charIdx++;
      term.scrollTop = term.scrollHeight;
      setTimeout(typeChar, data.t === 'cmd' ? 45 : 12);
    } else {
      if (data.cursor) {
        var c = document.createElement('span');
        c.className = 'mock-cursor';
        currentLine.appendChild(c);
      }
      lineIdx++;
      if (data.t === 'cmd' && text.length > 0) {
        setTimeout(nextLine, 400);
      } else if (data.t === 'prompt') {
        setTimeout(nextLine, 200);
      } else {
        setTimeout(nextLine, 80);
      }
    }
  }

  setTimeout(nextLine, 1000);
})();
</script>
</body>
</html>`;

    return new Response(html, {
        headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'public, max-age=300',
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'strict-origin-when-cross-origin',
        },
    });
}
