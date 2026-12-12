// TEAM P03 | STEP P03-057 | Review this file, then remove this marker only.
import LZString from 'lz-string';
import { appUrl } from './appUrl';
/**
 * Anonymous build sharing — everything happens in the URL fragment.
 *
 * A build is encoded into `#b=<lz-string>`, so a shared link carries the whole
 * selection with it: no account, no database row, no server round-trip. The
 * fragment is used rather than a query string because it is never sent to the
 * server and never appears in referrer headers.
 *
 * Payload shape is deliberately narrow — only component ids and quantities, so a
 * link cannot smuggle arbitrary data into the app. Recipients resolve the ids
 * against their own catalogue, which also means a removed part degrades to
 * "missing" instead of corrupting the build.
 */
const SHARE_HASH_PREFIX = '#b=';
/** Current payload version. Bump only on a breaking shape change. */
const PAYLOAD_VERSION = 1;
/** Serialise the current selection into a compact payload object. */
function createSharePayload(selection, name, quantities) {
    const items = {};
    for (const [category, component] of Object.entries(selection)) {
        if (component?.id)
            items[category] = component.id;
    }
    const payload = { v: PAYLOAD_VERSION, i: items };
    const trimmed = name?.trim();
    if (trimmed)
        payload.n = trimmed.slice(0, 60);
    const qty = {};
    for (const [category, count] of Object.entries(quantities ?? {})) {
        if (count && count > 1)
            qty[category] = count;
    }
    if (Object.keys(qty).length)
        payload.q = qty;
    return payload;
}
/**
 * Encode a selection into the `#b=` fragment value.
 * Returns an empty string when there is nothing worth sharing.
 */
function encodeBuildFragment(selection, name, quantities) {
    const payload = createSharePayload(selection, name, quantities);
    if (Object.keys(payload.i).length === 0)
        return '';
    return LZString.compressToEncodedURIComponent(JSON.stringify(payload));
}
/** Absolute share URL for the current origin. */
export function buildShareUrl(selection, name, quantities) {
    const payload = encodeBuildFragment(selection, name, quantities);
    if (!payload)
        return null;
    // Always point at the landing/build page — a shared build is a fresh session,
    // not a snapshot of the sharer's current route.
    // `appUrl()` honours VITE_APP_URL so a staging deploy does not hand out
    // preview links.
    return `${appUrl()}/${SHARE_HASH_PREFIX}${payload}`;
}
function isPayload(value) {
    if (!value || typeof value !== 'object')
        return false;
    const candidate = value;
    return typeof candidate.v === 'number' && Boolean(candidate.i) && typeof candidate.i === 'object';
}
/**
 * Decode an encoded fragment back into component ids.
 * Returns `null` for anything malformed — a bad link must never throw.
 */
function decodeBuildFragment(encoded) {
    if (!encoded)
        return null;
    try {
        const json = LZString.decompressFromEncodedURIComponent(encoded);
        if (!json)
            return null;
        const parsed = JSON.parse(json);
        if (!isPayload(parsed))
            return null;
        if (parsed.v > PAYLOAD_VERSION)
            return null;
        return parsed;
    }
    catch {
        return null;
    }
}
/**
 * Read `#b=` from a hash string (defaults to the current location).
 * Accepts both `#b=…` and a bare encoded value.
 */
export function readShareFragment(hash) {
    const source = hash ?? (typeof window === 'undefined' ? '' : window.location.hash);
    if (!source)
        return null;
    const trimmed = source.startsWith('#') ? source.slice(1) : source;
    const value = trimmed.startsWith('b=') ? trimmed.slice(2) : trimmed;
    return decodeBuildFragment(value);
}
/**
 * Resolve a payload's ids against a catalogue.
 *
 * Unknown ids are reported back so the UI can tell the user that a part in the
 * shared build no longer exists, instead of silently dropping it.
 */
export function resolveSharedBuild(payload, catalogue) {
    const byId = new Map(catalogue.map((component) => [component.id, component]));
    const selection = {};
    const quantities = {};
    const missing = [];
    for (const [category, id] of Object.entries(payload.i)) {
        const component = byId.get(id);
        if (!component) {
            missing.push(id);
            continue;
        }
        // Trust the catalogue's own category over the payload's.
        selection[component.category] = component;
        quantities[component.category] = payload.q?.[category] ?? 1;
    }
    return { selection, quantities, missing };
}
