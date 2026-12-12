import { readSupabaseConfig, supabaseApiKeyHeaders } from '../../lib/supabaseEnv.js';
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_.-]{2,23}$/;
function json(status, payload) {
    return Response.json(payload, {
        status,
        headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
}
function record(value) {
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}
export default {
    async fetch(request) {
        const requestId = crypto.randomUUID();
        const startedAt = Date.now();
        const finish = (stage, details = {}) => {
            console.info('[auth login]', { requestId, stage, elapsedMs: Date.now() - startedAt, ...details });
        };
        if (request.method !== 'POST')
            return json(405, { requestId, code: 'method_not_allowed', error: 'Method not allowed.' });
        const origin = request.headers.get('origin');
        if (origin) {
            try {
                if (new URL(origin).origin !== new URL(request.url).origin)
                    return json(403, { requestId, code: 'cross_origin', error: 'Cross-origin requests are not allowed.' });
            }
            catch {
                return json(403, { requestId, code: 'cross_origin', error: 'Invalid request origin.' });
            }
        }
        let body;
        try {
            const raw = await request.text();
            if (new TextEncoder().encode(raw).byteLength > 8 * 1024)
                return json(413, { requestId, code: 'payload_too_large', error: 'Request is too large.' });
            body = JSON.parse(raw);
        }
        catch {
            return json(400, { requestId, code: 'invalid_json', error: 'Invalid JSON.' });
        }
        const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
        const password = typeof body.password === 'string' ? body.password : '';
        if (!USERNAME_PATTERN.test(username) || password.length < 8 || password.length > 72) {
            return json(400, { requestId, code: 'invalid_credentials', error: 'Check the username and password.' });
        }
        const { url: supabaseUrl, publishableKey } = readSupabaseConfig();
        if (!supabaseUrl || !publishableKey)
            return json(503, { requestId, code: 'auth_not_configured', error: 'Supabase is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY on the server.' });
        finish('password_grant_started');
        try {
            const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
                method: 'POST',
                headers: { ...supabaseApiKeyHeaders(publishableKey), 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: `${username}@accounts.nexus.invalid`, password }),
                signal: AbortSignal.timeout(12_000),
            });
            const payload = record(await response.json().catch(() => ({})));
            if (!response.ok) {
                const code = String(payload.code ?? payload.error_code ?? payload.error ?? '');
                finish('password_grant_rejected', { status: response.status, code: code.slice(0, 80) });
                if (response.status === 400 || response.status === 401) {
                    return json(401, { requestId, stage: 'password_grant', code: 'invalid_credentials', error: 'Wrong username or password, or the account is not confirmed.' });
                }
                return json(response.status >= 500 ? 502 : response.status, { requestId, stage: 'password_grant', code: 'upstream_error', error: 'The accounts service could not sign you in. Try again.' });
            }
            if (typeof payload.access_token !== 'string' || typeof payload.refresh_token !== 'string') {
                finish('session_payload_invalid');
                return json(502, { requestId, stage: 'session_payload', code: 'session_failed', error: 'The accounts service did not return a valid session.' });
            }
            finish('completed');
            return json(200, {
                ok: true,
                requestId,
                session: { access_token: payload.access_token, refresh_token: payload.refresh_token },
            });
        }
        catch (error) {
            finish('password_grant_timeout', { errorName: error instanceof Error ? error.name : 'unknown' });
            return json(504, { requestId, stage: 'password_grant', code: 'timeout', error: 'Sign-in timed out. Try again.' });
        }
    },
};
