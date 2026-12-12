/**
 * Model routing.
 *
 * The first entry is always the preferred model. On a real upstream failure
 * (404/503) the provider rotates once; a 429 is deliberately NOT a rotation
 * trigger because every fallback shares the same quota project.
 */
export const MODEL_ROUTES = {
    chat: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.6-flash'],
    /**
     * Measured on the live site at 11:50 Cairo: gemini-3.8-flash, gemini-3.5-flash
     * and gemini-3.1-flash-lite all answered 503 ("high demand") while
     * gemini-3.5-flash-lite answered 200 in 0.9 s and gemini-3.6-flash in 23.8 s.
     * The route therefore leads with the model that actually answers and keeps
     * the bigger ones behind it for when capacity returns.
     */
    quality: ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.8-flash'],
};

/** Tier names are routing keys, never model ids. */
export function isTier(value) {
    return typeof value === 'string' && Object.prototype.hasOwnProperty.call(MODEL_ROUTES, value);
}

const MODEL_CACHE_KEY = 'nexus:ai:model:v5';

function readCache() {
    try {
        if (typeof localStorage === 'undefined')
            return {};
        const raw = localStorage.getItem(MODEL_CACHE_KEY);
        return raw ? JSON.parse(raw) : {};
    }
    catch {
        return {};
    }
}

function writeCache(value) {
    try {
        if (typeof localStorage === 'undefined')
            return;
        localStorage.setItem(MODEL_CACHE_KEY, JSON.stringify(value));
    }
    catch {
        // A full/blocked storage must not break the request path.
    }
}

/** Candidate list for a tier, with a cached model promoted when still valid. */
export function modelsForTier(tier = 'chat') {
    const route = MODEL_ROUTES[tier] ?? MODEL_ROUTES.chat;
    const cached = readCache()[tier];
    if (cached && route.includes(cached))
        return [cached, ...route.filter((model) => model !== cached)];
    return [...route];
}

/** Persist the model that actually answered, so the next call starts there. */
function rememberModel(tier, model) {
    const route = MODEL_ROUTES[tier] ?? MODEL_ROUTES.chat;
    if (!route.includes(model))
        return;
    writeCache({ ...readCache(), [tier]: model });
}

/**
 * Probe models in order until one answers.
 *
 * `probe` returns `'ok'`, `'rate_limited'` or `'unavailable'`. A quota response
 * stops the loop immediately: probing the other models would spend the same
 * exhausted quota and add latency to a failure the user already understands.
 */
export async function probeModels(tier, probe) {
    for (const model of modelsForTier(tier)) {
        const result = await probe(model);
        if (result === 'rate_limited') {
            return { model, rateLimited: true, result };
        }
        if (result === 'ok') {
            rememberModel(tier, model);
            return { model, rateLimited: false, result };
        }
    }
    return { model: null, rateLimited: false, result: 'unavailable' };
}
