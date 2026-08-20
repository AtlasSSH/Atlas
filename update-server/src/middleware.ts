import { defineMiddleware } from 'astro:middleware';
import { CORS_HEADERS } from './lib/shared';

export const onRequest = defineMiddleware(async (context, next) => {
    const { request } = context;

    if (request.method === 'OPTIONS') {
        return new Response(null, {
            status: 204,
            headers: CORS_HEADERS,
        });
    }

    const response = await next();
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(CORS_HEADERS)) {
        headers.set(key, value);
    }
    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
    });
});
