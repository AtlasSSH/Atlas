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
    '.deb': 'application/vnd.debian.binary-package',
    '.sig': 'text/plain',
    '.json': 'application/json',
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

            // GET /latest.json (direct manifest access, useful for debugging)
            if (path === '/latest.json') {
                return handleManifestDirect(env);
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
    const manifestObj = await env.R2.get('latest.json');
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
    const object = await env.R2.get(filename);
    if (!object) {
        return new Response('File not found', {
            status: 404,
            headers: CORS_HEADERS,
        });
    }

    const headers = new Headers(CORS_HEADERS);
    headers.set('Content-Type', getContentType(filename));
    headers.set('Content-Disposition', `attachment; filename="${filename}"`);
    headers.set('Cache-Control', 'public, max-age=3600');

    return new Response(object.body, { headers });
}

async function handleManifestDirect(env: Env): Promise<Response> {
    const manifestObj = await env.R2.get('latest.json');
    if (!manifestObj) {
        return new Response('Manifest not found', {
            status: 404,
            headers: CORS_HEADERS,
        });
    }

    return new Response(manifestObj.body, {
        headers: {
            ...CORS_HEADERS,
            'Content-Type': 'application/json',
            'Cache-Control': 'no-cache',
        },
    });
}
