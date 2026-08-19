import type { APIRoute } from 'astro';
import type { LatestManifest, PlatformEntry } from '../../lib/shared';

export const prerender = false;

export const GET: APIRoute = async ({ locals, params }) => {
    const env = locals.runtime.env as Env;
    const target = params.target!;
    const currentVersion = params.current_version!;

    const manifestObj = await env.R2.get('releases/latest.json');
    if (!manifestObj) {
        return new Response('Manifest not found', { status: 404 });
    }

    const manifest = (await manifestObj.json()) as LatestManifest;

    if (manifest.version === currentVersion) {
        return new Response(null, { status: 204 });
    }

    let platformEntry: PlatformEntry | undefined = manifest.platforms[target];
    if (!platformEntry) {
        const matchKey = Object.keys(manifest.platforms).find((k) =>
            k.startsWith(target + '-'),
        );
        platformEntry = matchKey ? manifest.platforms[matchKey] : undefined;
    }
    if (!platformEntry) {
        return new Response(null, { status: 204 });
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
        headers: { 'Content-Type': 'application/json' },
    });
};
