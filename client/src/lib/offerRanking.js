// TEAM P04 | STEP P04-041 | Review this file, then remove this marker only.
/**
 * Below this, an "EGP" figure is a store placeholder, not a price.
 *
 * The 3 Nov 2026 retailer snapshot contains 170 Elbadr placeholder rows
 * priced at 1 EGP; these are not purchasable component prices.
 */
export const MIN_REAL_PRICE_EGP = 100;

/** Prices older than 24 hours are shown with a freshness warning, not as live quotes. */
const PRICE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** One price rule for all Egyptian catalogue/build paths. Missing currency means EGP. */
export function isValidComponentPrice(component, minimumEgp = MIN_REAL_PRICE_EGP) {
    const price = Number(component?.price);
    if (!Number.isFinite(price) || price < minimumEgp)
        return false;
    const currency = String(component?.currency ?? 'EGP').trim().toUpperCase();
    return currency === 'EGP';
}

/** Unknown, invalid, future-dated or old timestamps are never described as fresh. */
export function isPriceStale(checkedAt, now = Date.now()) {
    if (typeof checkedAt !== 'string' || !checkedAt.trim())
        return true;
    const timestamp = Date.parse(checkedAt);
    if (!Number.isFinite(timestamp))
        return true;
    const age = now - timestamp;
    return age < -5 * 60 * 1000 || age > PRICE_MAX_AGE_MS;
}
/**
 * True when an offer's price cannot be presented as the product's price.
 *
 * The parser sets the flag; the threshold is the second net for older snapshots
 * captured before the flag existed.
 */
export function isPlaceholderPrice(offer) {
    const price = Number(offer?.priceEgp);
    return offer?.priceIsPlaceholder === true || !Number.isFinite(price) || price < MIN_REAL_PRICE_EGP;
}
/**
 * The comparison order every consumer uses.
 *
 *   1. real prices before placeholders  (a 1 EGP 5090 must never win)
 *   2. confirmed in-stock before limited, unknown, and out-of-stock
 *   3. fresher price data before stale price data
 *   4. cheapest first
 *   5. stable tiebreak on retailer, so equal prices do not jump between renders
 */
export function compareOffers(a, b) {
    const aReal = isPlaceholderPrice(a) ? 1 : 0;
    const bReal = isPlaceholderPrice(b) ? 1 : 0;
    if (aReal !== bReal)
        return aReal - bReal;
    const stockRank = {
        in_stock: 0,
        limited: 1,
        unknown: 2,
        out_of_stock: 3,
    };
    const aStock = stockRank[a.stockStatus] ?? stockRank.unknown;
    const bStock = stockRank[b.stockStatus] ?? stockRank.unknown;
    if (aStock !== bStock)
        return aStock - bStock;
    const aStale = a.priceIsStale === true ? 1 : 0;
    const bStale = b.priceIsStale === true ? 1 : 0;
    if (aStale !== bStale)
        return aStale - bStale;
    const priceDiff = Number(a.priceEgp) - Number(b.priceEgp);
    return (Number.isFinite(priceDiff) ? priceDiff : 0) || String(a.retailerId ?? '').localeCompare(String(b.retailerId ?? ''));
}
/** `compareOffers` as an array helper. */
export function rankOffers(offers) {
    return [...offers].sort(compareOffers);
}
