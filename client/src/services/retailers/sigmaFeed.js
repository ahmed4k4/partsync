// TEAM P04 | STEP P04-066 | Review this file, then remove this marker only.
const FEED_PATH = 'data/sigma_products.json';
let cached = null;
let retryAfter = 0;
const RETRY_DELAY_MS = 30_000;
const FEED_TIMEOUT_MS = 2_800;
const EMPTY = { capturedAt: null, downloaded: false, products: [] };
function feedUrl() {
    const base = import.meta.env.BASE_URL || '/';
    return `${base.endsWith('/') ? base : `${base}/`}${FEED_PATH}`;
}
function isValid(row) {
    if (!row || typeof row !== 'object')
        return false;
    const candidate = row;
    return (typeof candidate.name === 'string' &&
        candidate.name.length > 3 &&
        typeof candidate.priceEgp === 'number' &&
        candidate.priceEgp > 0 &&
        typeof candidate.productUrl === 'string' &&
        candidate.productUrl.startsWith('http'));
}
/** Load Sigma's published feed. Failed/empty reads retry after a short cooldown. */
export function loadSigmaFeed() {
    if (cached)
        return cached;
    if (Date.now() < retryAfter)
        return Promise.resolve(EMPTY);
    cached = (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), FEED_TIMEOUT_MS);
        try {
            const res = await fetch(feedUrl(), {
                cache: 'no-cache',
                headers: { Accept: 'application/json' },
                signal: controller.signal,
            });
            if (!res.ok)
                throw new Error(`Sigma feed returned HTTP ${res.status}`);
            const payload = (await res.json());
            const products = (payload.products ?? []).filter(isValid).map((row) => ({
                ...row,
                retailerId: 'sigma',
            }));
            if (!products.length)
                throw new Error('Sigma feed contains no valid products');
            retryAfter = 0;
            return { capturedAt: payload.capturedAt ?? null, downloaded: true, products };
        }
        catch (error) {
            // Avoid a retry loop when a CDN or network outage persists, but recover
            // automatically instead of caching an empty response for the full session.
            cached = null;
            retryAfter = Date.now() + RETRY_DELAY_MS;
            if (import.meta.env.DEV)
                console.warn('[retailers] Sigma feed unavailable; retry scheduled.', error);
            return EMPTY;
        }
        finally {
            clearTimeout(timer);
        }
    })();
    return cached;
}
