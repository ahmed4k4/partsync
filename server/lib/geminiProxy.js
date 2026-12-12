const GEMINI_ORIGIN = 'https://generativelanguage.googleapis.com';

const ALLOWED_PATH = /^v1(alpha|beta)\/models\/[A-Za-z0-9._-]+:(generateContent|streamGenerateContent|countTokens)$/;

export function readGeminiConfig(env = process.env) {
    const key = (env.GEMINI_API_KEY ?? env.GOOGLE_API_KEY ?? env.GEMINI_API_KEY_FALLBACK ?? '').trim();
    return { configured: key.length > 0 };
}
const PREFLIGHT_HEADERS = {

    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
};
const NO_STORE = 'no-store';
function json(status, payload) {
    return {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': NO_STORE },
        body: null,
        text: JSON.stringify(payload),
    };
}


export async function handleAiRoute(req, config, apiKey, fallbackApiKeys = []) {
    if (req.method === 'OPTIONS') {
        return { status: 204, headers: PREFLIGHT_HEADERS, body: null };
    }


    if (req.route === 'config') {
        return json(200, {
            ok: config.configured,
            gemini: config.configured,
            model: config.model,
            ...(config.configured
                ? {}
                : {
                    reason: 'GEMINI_API_KEY is not set for this deployment.',
                    hint: 'Add GEMINI_API_KEY to the backend environment and restart the service.',
                }),
        });
    }
    if (!ALLOWED_PATH.test(req.route)) {
        return json(404, { error: { message: 'Unknown AI route', status: 'NOT_FOUND' } });
    }
    if (!config.configured || !apiKey) {
        return json(503, {
            error: {
                message: 'GEMINI_API_KEY is not configured on the server.',
                status: 'FAILED_PRECONDITION',
                hint: 'Set it in the backend environment and restart the service.',
            },
        });
    }
    const target = `${GEMINI_ORIGIN}/${req.route}${req.search ? `?${req.search}` : ''}`;
    const apiKeys = [apiKey, ...fallbackApiKeys]
        .map((value) => value?.trim())
        .filter((value) => Boolean(value));
    let upstream = null;
    try {
        for (let index = 0; index < apiKeys.length; index += 1) {
            upstream = await fetch(target, {
                method: req.method,
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': apiKeys[index],
                },
                body: req.method === 'GET' || req.method === 'HEAD' ? undefined : (req.body ?? undefined),
                signal: req.signal,
            });

            if (upstream.status !== 429 || index === apiKeys.length - 1)
                break;
            console.warn(`[Gemini proxy] API key slot ${index + 1} hit HTTP 429; trying configured fallback project key.`);
            await upstream.body?.cancel().catch(() => undefined);
        }
    }
    catch (error) {
        const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
        return json(timedOut ? 504 : 502, {
            error: {
                message: timedOut ? 'GEMINI_TIMEOUT' : 'GEMINI_UPSTREAM_UNAVAILABLE',
                status: timedOut ? 'DEADLINE_EXCEEDED' : 'UNAVAILABLE',
            },
        });
    }
    if (!upstream)
        return json(502, { error: { message: 'GEMINI_UPSTREAM_UNAVAILABLE', status: 'UNAVAILABLE' } });
    const contentType = upstream.headers.get('content-type') ?? 'application/json';
    const isStream = contentType.includes('text/event-stream');
    return {
        status: upstream.status,
        headers: {
            'Content-Type': contentType,
            'Cache-Control': isStream ? 'no-cache, no-transform' : NO_STORE,
            'X-AI-Upstream': 'google',
            ...(upstream.headers.get('retry-after') ? { 'Retry-After': upstream.headers.get('retry-after') } : {}),
            ...(isStream ? { 'X-Accel-Buffering': 'no' } : {}),
        },
        body: upstream.body,
    };
}

export function splitRoute(segments) {
    const list = Array.isArray(segments) ? segments : (segments ?? '').split('/');
    return list.filter(Boolean).join('/');
}
