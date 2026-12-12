import { readSupabaseConfig } from '../../lib/supabaseEnv.js';


export default {
    fetch(request) {
        if (request.method !== 'GET')
            return Response.json({ error: 'Method not allowed.' }, { status: 405 });
        const { url: supabaseUrl, publishableKey, secretKey } = readSupabaseConfig();
        let projectRef = null;
        try {
            projectRef = new URL(supabaseUrl).hostname.split('.')[0] ?? null;
        }
        catch {
            // Ignore invalid/missing URL
        }
        return Response.json({
            ok: Boolean(supabaseUrl && publishableKey && secretKey),
            release: '1.2.1',
            signupReady: Boolean(supabaseUrl && publishableKey && secretKey),
            loginReady: Boolean(supabaseUrl && publishableKey),
            projectRef,
            environment: process.env.NODE_ENV || 'production',
        }, { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    },
};
