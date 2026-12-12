/**
 * Which specs belong on screen.
 *
 * A catalogue row carries both the numbers a shopper cares about (`socket`,
 * `tdp`, `length`) and the bookkeeping that produced them (`template`,
 * `categorySource`, `specSource`, `specConfidence`). Printing the raw object
 * put "template: sigma-playwright" and "specSource: inferred" in front of the
 * buyer, next to "modular: —".
 *
 * This is the one place that decides what a spec chip shows, so the build
 * detail page, the component card and the compare table agree.
 */

/** Keys that describe how the row was scraped, not the part itself. */
const INTERNAL_SPEC_KEYS = new Set([
    'template',
    'categorySource',
    'specSource',
    'specConfidence',
    'source',
    'confidence',
    'scraper',
]);

/** Values that carry no information for a shopper. */
function isBlank(value) {
    if (value === null || value === undefined)
        return true;
    if (typeof value === 'string')
        return value.trim() === '' || value.trim() === '—' || value.trim() === '-';
    if (Array.isArray(value))
        return value.length === 0;
    return false;
}

/**
 * Spec entries worth rendering, in catalogue order, at most `limit`.
 *
 * `limit` is a display budget (a card shows four chips); pass `Infinity` for a
 * full spec sheet.
 */
export function displayableSpecs(specs, limit = 4) {
    const entries = Object.entries(specs ?? {}).filter(
        ([key, value]) => !INTERNAL_SPEC_KEYS.has(key) && !isBlank(value),
    );
    return Number.isFinite(limit) ? entries.slice(0, limit) : entries;
}
