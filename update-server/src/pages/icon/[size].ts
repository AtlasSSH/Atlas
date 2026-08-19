import type { APIRoute } from 'astro';
import { ICON_MAP, getContentType } from '../../lib/shared';

export const prerender = false;

export const GET: APIRoute = async ({ locals, params }) => {
    const env = locals.runtime.env as Env;
    const size = params.size!;

    const key = ICON_MAP[size];
    if (!key) {
        return new Response(
            'Icon size not found. Available: 32, 64, 128, 256, 310, ico',
            { status: 404 },
        );
    }

    const object = await env.R2.get(key);
    if (!object) {
        return new Response('Icon not found', { status: 404 });
    }

    const headers = new Headers();
    headers.set('Content-Type', getContentType(key));
    headers.set('Cache-Control', 'public, max-age=86400');

    return new Response(object.body, { headers });
};
