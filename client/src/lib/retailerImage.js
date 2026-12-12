// TEAM P04 | STEP P04-044 | Review this file, then remove this marker only.
/**
 * Retailer image URLs.
 *
 * Product photos are hotlinked from each store's CDN.
 *
 * Sigma's worker used to emit its photos through the store's own Next.js image
 * proxy (`sigma-computer.com/_next/image?url=…`), on the theory that the proxy
 * serves them as WebP to anyone. Measured in a browser it does not: the proxy
 * answers 403 to a request that did not come from Sigma's own pages, so every
 * Sigma listing rendered an empty frame. The file behind it
 * (`api.sigma-computer.com/media/…`) loads fine at 750x750, so the optimizer
 * wrapper is unwrapped here and the direct media URL is used instead.
 *
 * Everything about "how do I display this retailer photo" lives here so the
 * search card, the autocomplete list and the compare table cannot drift apart.
 */
/** True for URLs that are placeholders rather than photographs. */
const UNUSABLE = /(placeholder|no_image|noimage|spacer|blank|pixel)\b/i;
/**
 * Normalise a retailer image URL for use in an `<img src>`.
 *
 * Returns null when the URL is missing or known-unusable, so callers fall back to
 * the category illustration instead of rendering an empty frame.
 */
export function retailerImageUrl(url) {
    if (!url)
        return null;
    if (!/^https?:\/\//i.test(url))
        return null;
    const direct = unwrapNextImage(url);
    if (!direct)
        return null;
    if (UNUSABLE.test(direct))
        return null;
    return direct;
}
/**
 * `…/_next/image?url=<encoded>&w=…&q=…` → the encoded source URL.
 *
 * Only absolute http(s) sources are unwrapped: a relative one would be resolved
 * against our own origin and 404. Anything that is not an optimizer URL is
 * returned unchanged.
 */
function unwrapNextImage(url) {
    if (!/\/_next\/image\?/i.test(url))
        return url;
    let inner = null;
    try {
        inner = new URL(url).searchParams.get('url');
    }
    catch {
        return url;
    }
    if (!inner || !/^https?:\/\//i.test(inner))
        return url;
    return inner;
}
