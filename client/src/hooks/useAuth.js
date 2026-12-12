import { useEffect, useState } from 'react';
import { apiUrl } from '@/lib/apiBase';
import { isSupabaseConfigured, supabase } from '@/services/supabaseClient';

async function readPayload(response) {
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
        // The API answers with a machine-readable `code` plus an English fallback.
        // The UI shows its own localised sentence for the code, so a validation
        // error never arrives in one language inside the other language's page.
        const failure = new Error(payload?.error ?? 'request_failed');
        failure.code = payload?.code ?? 'request_failed';
        failure.status = response.status;
        throw failure;
    }
    return payload;
}

async function applySession(payload) {
    if (!supabase)
        throw new Error('auth_unavailable');
    const tokens = payload?.session;
    if (!tokens?.access_token || !tokens?.refresh_token)
        throw new Error('session_missing');
    const { data, error } = await supabase.auth.setSession({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
    });
    if (error)
        throw error;
    return data?.user ?? payload?.user ?? null;
}

/**
 * Optional account state.
 *
 * Guests are first-class: with Supabase unconfigured every action reports
 * `auth_unavailable`, but the rest of the app keeps working. Sign-in and sign-up
 * go through the Node API (username/password), then the returned tokens are
 * installed with `supabase.auth.setSession` so the browser client owns refresh.
 */
export function useAuth() {
    const [session, setSession] = useState(null);
    const [isLoading, setIsLoading] = useState(Boolean(supabase));

    useEffect(() => {
        if (!supabase) {
            setIsLoading(false);
            return undefined;
        }
        let active = true;
        supabase.auth.getSession().then(({ data }) => {
            if (!active)
                return;
            setSession(data?.session ?? null);
            setIsLoading(false);
        }).catch(() => {
            if (active)
                setIsLoading(false);
        });
        const { data: subscription } = supabase.auth.onAuthStateChange((_event, nextSession) => {
            if (active)
                setSession(nextSession ?? null);
        });
        return () => {
            active = false;
            subscription?.subscription?.unsubscribe?.();
        };
    }, []);

    async function signIn({ username, password }) {
        if (!supabase)
            throw new Error('auth_unavailable');
        const response = await fetch(apiUrl('/api/auth/login'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password }),
        });
        const payload = await readPayload(response);
        return applySession(payload);
    }

    async function signUp({ username, password }) {
        if (!supabase)
            throw new Error('auth_unavailable');
        const response = await fetch(apiUrl('/api/auth/signup'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, password }),
        });
        const payload = await readPayload(response);
        return applySession(payload);
    }

    async function signOut() {
        if (supabase)
            await supabase.auth.signOut();
        setSession(null);
    }

    return {
        user: session?.user ?? null,
        session,
        isLoading,
        available: isSupabaseConfigured,
        signIn,
        signUp,
        signOut,
    };
}
