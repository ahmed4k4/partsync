import { handleAiRoute, readGeminiConfig, splitRoute } from '../../lib/geminiProxy.js';
import { readSupabaseConfig, supabaseApiKeyHeaders } from '../../lib/supabaseEnv.js';

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const AUTH_RATE_LIMIT = 60;
const GUEST_RATE_LIMIT = 30;
const RATE_WINDOW_SECONDS = 60;
const UPSTREAM_TIMEOUT_MS = 55_000;
function json(status, payload) {
    return Response.json(payload, {
        status,
        headers: {
            'Cache-Control': 'no-store',
            'X-Content-Type-Options': 'nosniff',
        },
    });
}
function routeOf(request) {
    const url = new URL(request.url);
    const routedPath = splitRoute(url.searchParams.get('path') ?? undefined);
    if (routedPath)
        return routedPath;
    const prefix = '/api/ai';
    if (url.pathname === prefix || url.pathname === `${prefix}/`)
        return '';
    if (url.pathname.startsWith(`${prefix}/`)) {
        return splitRoute(url.pathname.slice(prefix.length));
    }
    return '';
}
function searchWithoutRoute(search) {
    const params = new URLSearchParams(search);
    params.delete('path');
    return params.toString();
}
function safeError(error) {
    if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError')) {
        return 'GEMINI_TIMEOUT';
    }
    return 'GEMINI_UPSTREAM_UNAVAILABLE';
}
async function sha256(value) {
    const bytes = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
async function verifyUserAndConsumeQuota(request) {
    const { url: supabaseUrl, publishableKey } = readSupabaseConfig();
    if (!supabaseUrl || !publishableKey) {
        return json(503, {
            error: {
                message: 'Server-side Supabase usage protection is not configured.',
                status: 'FAILED_PRECONDITION',
                hint: 'Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in the backend environment, then apply migrations 013 and 014.',
            },
        });
    }
    const authorization = request.headers.get('authorization') ?? '';
    const tokenMatch = /^Bearer\s+([^\s]+)$/i.exec(authorization);
    const forwarded = (request.headers.get('x-vercel-forwarded-for') ?? request.headers.get('x-forwarded-for'))?.split(',')[0]?.trim();
    const clientIp = forwarded || request.headers.get('x-real-ip') || 'unknown-client';
    const configuredSalt = String(process.env.AI_RATE_LIMIT_SALT ?? '').trim();
    if (!configuredSalt && process.env.NODE_ENV === 'production') {
        return json(503, {
            error: {
                message: 'AI guest rate-limit protection is not fully configured.',
                status: 'FAILED_PRECONDITION',
                hint: 'Set a stable random AI_RATE_LIMIT_SALT in the backend environment.',
            },
        });
    }
    const salt = configuredSalt || `development:${supabaseUrl}`;
    const fingerprint = await sha256(`${salt}:${clientIp}`);
    const isAuthenticated = Boolean(tokenMatch);
    const rpc = isAuthenticated
        ? 'consume_ai_usage_for_current_user'
        : 'consume_ai_usage_for_guest';
    let quotaResponse;
    try {
        quotaResponse = await fetch(`${supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/${rpc}`, {
            method: 'POST',
            headers: {
                ...supabaseApiKeyHeaders(publishableKey, { accessToken: tokenMatch?.[1] }),
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify(isAuthenticated
                ? { p_limit: AUTH_RATE_LIMIT, p_window_seconds: RATE_WINDOW_SECONDS }
                : { p_fingerprint: fingerprint, p_limit: GUEST_RATE_LIMIT, p_window_seconds: RATE_WINDOW_SECONDS }),
            signal: AbortSignal.timeout(3_500),
        });
    }
    catch {
        return json(503, { error: { message: 'Could not verify AI usage allowance with Supabase.', status: 'UNAVAILABLE' } });
    }
    const quotaBody = await quotaResponse.json().catch(() => null);
    if (!quotaResponse.ok) {
        const details = quotaBody && !Array.isArray(quotaBody) ? `${quotaBody.code ?? ''} ${quotaBody.message ?? quotaBody.msg ?? ''}` : '';
        if (quotaResponse.status === 401 || /UNAUTHENTICATED|invalid JWT|JWT expired/i.test(details)) {
            return json(401, { error: { message: 'Your session is invalid or expired. Sign in again, or continue as guest.', status: 'UNAUTHENTICATED' } });
        }
        if (/consume_ai_usage_for_guest|schema cache|function .* does not exist/i.test(details)) {
            return json(503, { error: { message: 'AI guest quota migration 014 is missing. Apply the latest Supabase migrations.', status: 'FAILED_PRECONDITION' } });
        }
        console.error('[AI proxy] quota RPC failed:', quotaResponse.status, details.slice(0, 180));
        return json(503, { error: { message: 'AI usage protection is not ready. Check Supabase migrations 013 and 014.', status: 'FAILED_PRECONDITION' } });
    }
    const quotaRows = Array.isArray(quotaBody) ? quotaBody : null;
    if (!quotaRows || typeof quotaRows[0]?.allowed !== 'boolean') {
        return json(503, { error: { message: 'AI usage protection returned an invalid response.', status: 'FAILED_PRECONDITION' } });
    }
    if (!quotaRows[0].allowed) {
        const limit = isAuthenticated ? AUTH_RATE_LIMIT : GUEST_RATE_LIMIT;
        return json(429, {
            error: { message: `AI limit reached (${limit} requests per minute). ${isAuthenticated ? 'Try again shortly.' : 'Create an optional account for a higher personal limit.'}`, status: 'RESOURCE_EXHAUSTED' },
            retryAfterSeconds: RATE_WINDOW_SECONDS,
        });
    }
    return null;
}
async function handleRequest(request) {
    const url = new URL(request.url);
    const route = routeOf(request);
    const primaryKey = (process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? '').trim();
    const fallbackKey = (process.env.GEMINI_API_KEY_FALLBACK ?? '').trim();
    const key = primaryKey || fallbackKey;
    const fallbackKeys = primaryKey && fallbackKey && primaryKey !== fallbackKey ? [fallbackKey] : [];
    const geminiConfig = readGeminiConfig(process.env);
    const { url: supabaseUrl, publishableKey: supabasePublishableKey } = readSupabaseConfig();
    const supabaseReady = Boolean(supabaseUrl && supabasePublishableKey);
    if (request.method === 'OPTIONS') {
        return new Response(null, {
            status: 204,
            headers: { 'Cache-Control': 'no-store', Allow: 'GET, POST, OPTIONS' },
        });
    }


    const origin = request.headers.get('origin');
    if (origin) {
        try {
            if (new URL(origin).origin !== url.origin) {
                return json(403, { error: { message: 'Cross-origin requests are not allowed.', status: 'FORBIDDEN' } });
            }
        }
        catch {
            return json(403, { error: { message: 'Invalid request origin.', status: 'FORBIDDEN' } });
        }
    }
    if (route === 'config' && request.method === 'GET') {
        const ready = geminiConfig.configured && supabaseReady;
        const reason = !geminiConfig.configured
            ? 'GEMINI_API_KEY is not configured for this deployment.'
            : !supabaseReady
                ? 'Server-side Supabase quota protection is not configured.'
                : null;
        return json(200, {
            ok: ready,
            gemini: ready,
            fallbackConfigured: Boolean(fallbackKey && fallbackKey !== primaryKey),
            ...(reason
                ? {
                    reason,
                    hint: 'In Set GEMINI_API_KEY, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in server/.env or the backend host environment, apply migrations 013 and 014, then restart the backend.',
                }
                : {}),
        });
    }
    if (request.method !== 'POST') {
        return json(405, { error: { message: 'Method not allowed.', status: 'METHOD_NOT_ALLOWED' } });
    }
    if (!geminiConfig.configured || !key) {
        return json(503, {
            error: { message: 'GEMINI_API_KEY is not configured on the server.', status: 'FAILED_PRECONDITION' },
        });
    }
    const declaredLength = Number(request.headers.get('content-length') ?? 0);
    if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
        return json(413, { error: { message: 'The AI request is too large.', status: 'RESOURCE_EXHAUSTED' } });
    }
    if (!/^v1beta\/models\/(gemini-3\.8-flash|gemini-3\.5-flash-lite|gemini-3\.1-flash-lite|gemini-3\.5-flash|gemini-3\.6-flash):(generateContent|streamGenerateContent|countTokens)$/.test(route)) {
        return json(404, { error: { message: 'Unknown AI route or unsupported model.', status: 'NOT_FOUND' } });
    }
    if (!(request.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) {
        return json(415, { error: { message: 'Content-Type must be application/json.', status: 'UNSUPPORTED_MEDIA_TYPE' } });
    }
    let body;
    try {
        body = await request.text();
    }
    catch {
        return json(400, { error: { message: 'Could not read the request body.', status: 'INVALID_ARGUMENT' } });
    }
    if (new TextEncoder().encode(body).byteLength > MAX_BODY_BYTES) {
        return json(413, { error: { message: 'The AI request is too large.', status: 'RESOURCE_EXHAUSTED' } });
    }
    try {
        JSON.parse(body);
    }
    catch {
        return json(400, { error: { message: 'The AI request body must be valid JSON.', status: 'INVALID_ARGUMENT' } });
    }
    const authFailure = await verifyUserAndConsumeQuota(request);
    if (authFailure)
        return authFailure;


    const timeoutSignal = AbortSignal.timeout(UPSTREAM_TIMEOUT_MS);
    const signal = AbortSignal.any([request.signal, timeoutSignal]);
    try {
        const result = await handleAiRoute({
            route,
            search: searchWithoutRoute(url.search),
            method: request.method,
            body,
            signal,
        }, geminiConfig, key, fallbackKeys);
        const headers = new Headers(result.headers);
        headers.set('Cache-Control', result.headers['Cache-Control'] ?? 'no-store');
        headers.set('X-Content-Type-Options', 'nosniff');
        if (result.status === 204)
            return new Response(null, { status: 204, headers });
        return new Response(result.body ?? result.text ?? null, { status: result.status, headers });
    }
    catch (error) {
        console.error('[AI proxy] request failed:', error instanceof Error ? error.message : 'unknown error');
        return json(error instanceof Error && error.name === 'TimeoutError' ? 504 : 502, {
            error: { message: safeError(error), status: 'UNAVAILABLE' },
        });
    }
}


export default {
    fetch(request) {
        return handleRequest(request);
    },
};
