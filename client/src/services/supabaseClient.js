import { createClient } from '@supabase/supabase-js';

/**
 * Browser Supabase client.
 *
 * Only the public URL and publishable key are ever read here. Service-role and
 * Gemini credentials stay on the Node API; a `VITE_*` variable is shipped to
 * every visitor, so a secret in one would be a public leak.
 */
const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey);

export const supabase = isSupabaseConfigured
    ? createClient(supabaseUrl, supabaseKey, {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
        },
    })
    : null;
