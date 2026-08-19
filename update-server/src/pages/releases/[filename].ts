import type { APIRoute } from 'astro';
import { getContentType } from '../../lib/shared';

export const prerender = false;

export const GET: APIRoute = async ({ locals, params }) => {
    const env = locals.runtime.env as Env;
    const filename = params.filename!;

    const object = await env.R2.get(`releases/${filename}`);
    if (!object) {
        return new Response('File not found', { status: 404 });
    }

    const headers = new Headers();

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
};
