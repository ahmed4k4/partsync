export function readSupabaseConfig(env = process.env) {
    return {
        url: String(env.SUPABASE_URL ?? '').trim().replace(/\/+$/, ''),
        publishableKey: String(env.SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_ANON_KEY ?? '').trim(),
        secretKey: String(env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim(),
    };
}


export function supabaseApiKeyHeaders(apiKey, { accessToken } = {}) {
    const key = String(apiKey ?? '').trim();
    const headers = { apikey: key };
    if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
    } else if (key.startsWith('eyJ')) {

        headers.Authorization = `Bearer ${key}`;
    }
    return headers;
}
