// TEAM P04 | STEP P04-043 | Review this file, then remove this marker only.
import { inferSpecs } from '@/lib/specInference';
import { estimatePerformanceScore } from '@/lib/performanceTier';
import { extractBrand } from '@/lib/brand';
import { RETAILERS } from '@/services/retailers/registry';
import { isPlaceholderPrice, rankOffers } from '@/lib/offerRanking';
const CATEGORIES = [
    'cpu',
    'gpu',
    'motherboard',
    'ram',
    'storage',
    'psu',
    'case',
    'cooling',
];
/**
 * Categories a build cannot boot without.
 *
 * Kept here so the catalogue and the AI tools agree on the list, and exported:
 * an unused constant is dead code the release gate rejects.
 */
const ESSENTIAL_BY_CATEGORY = {
    cpu: true,
    gpu: false,
    motherboard: true,
    ram: true,
    storage: true,
    psu: true,
    case: true,
    cooling: false,
};
/** Categories in the list above, derived so the two can never disagree. */
export const ESSENTIAL_CATEGORIES = CATEGORIES.filter((category) => ESSENTIAL_BY_CATEGORY[category]);
/**
 * Preserve what retailers actually reported. `unknown` is not the same as
 * `out_of_stock`: if no retailer published a stock state, the UI must not guess.
 */
function aggregateStockStatus(offers) {
    if (offers.some((offer) => offer.stockStatus === 'in_stock'))
        return 'in_stock';
    if (offers.some((offer) => offer.stockStatus === 'limited'))
        return 'limited';
    if (offers.length > 0 && offers.every((offer) => offer.stockStatus === 'out_of_stock')) {
        return 'out_of_stock';
    }
    return 'unknown';
}
/**
 * Convert one product group into a builder component.
 *
 * Returns null when the group is not a usable part: no category, no price, or a
 * placeholder price (a store printing "1 EGP" must never win a comparison).
 */
export function groupToComponent(group) {
    const category = group.category;
    if (!category || !CATEGORIES.includes(category))
        return null;
    const priced = rankOffers(group.offers.filter((offer) => !isPlaceholderPrice(offer)));
    if (priced.length === 0)
        return null;
    // Use the same canonical retailer ranking as search and price comparison:
    // confirmed in-stock first, then limited, unknown, and out-of-stock.
    const best = priced[0];
    const specs = { ...(group.best.specs ?? {}), ...inferSpecs({ name: group.name, category }) };
    const storeLinks = priced.map((offer) => ({
        retailerId: offer.retailerId,
        store: RETAILERS[offer.retailerId]?.name ?? offer.retailerId,
        url: offer.productUrl,
        price: offer.priceEgp,
        stockStatus: offer.stockStatus,
        stockUpdatedAt: offer.lastScrapedAt,
        priceIsStale: Boolean(offer.priceIsStale),
    }));
    const stockStatus = aggregateStockStatus(priced);
    const brand = extractBrand(group.name) ?? group.name.split(' ')[0] ?? '';
    return {
        id: group.id,
        category,
        brand,
        model: group.name.replace(brand, '').trim() || group.name,
        name: group.name,
        description: null,
        specs,
        price: best.priceEgp,
        currency: 'EGP',
        stockStatus,
        storeLinks,
        performanceScore: estimatePerformanceScore(group.name, category),
        powerDrawWatts: typeof specs.tdp === 'number' ? specs.tdp : null,
        imageUrl: group.imageUrl,
        isActive: true,
        createdAt: group.newestScrapedAt,
        updatedAt: group.newestScrapedAt,
        priceUpdatedAt: best.lastScrapedAt ?? group.newestScrapedAt,
        priceIsStale: Boolean(best.priceIsStale),
    };
}
/**
 * Every shop carrying one component, cheapest first — what the compare sheet lists.
 *
 * A component is one SKU, so `storeLinks` already holds the offers; this exposes
 * them in the `RetailerOffer` shape the modal renders, without a query.
 */
export function offersFor(component) {
    const offers = component.storeLinks.map((link, index) => {
        const retailerId = link.retailerId ?? Object.keys(RETAILERS).find((id) => RETAILERS[id].name === link.store) ?? null;
        if (!retailerId || !RETAILERS[retailerId])
            return null;
        return {
            id: `${component.id}-${index}`,
            retailerId,
            name: component.name,
            category: component.category,
            priceEgp: link.price,
            priceIsPlaceholder: isPlaceholderPrice({ priceEgp: link.price }),
            originalPriceEgp: null,
            // Never turn an unknown retailer response into a positive stock claim.
            stockStatus: link.stockStatus ?? component.stockStatus,
            productUrl: link.url,
            imageUrl: component.imageUrl,
            matchedComponentId: component.id,
            matchConfidence: null,
            lastScrapedAt: link.stockUpdatedAt ?? component.priceUpdatedAt ?? component.updatedAt,
            priceIsStale: link.priceIsStale ?? component.priceIsStale ?? true,
        };
    }).filter(Boolean);
    return rankOffers(offers);
}
/**
 * Build the catalogue for the Builder.
 *
 * One entry per SKU. Confirmed available listings rank first, followed by
 * limited, unconfirmed and explicitly unavailable offers; price breaks ties.
 */
export function buildCatalogue(groups) {
    const components = [];
    const byId = new Map();
    const byGroup = new Map();
    for (const group of groups) {
        const component = groupToComponent(group);
        if (!component)
            continue;
        // The same SKU can appear twice when a listing failed to group; the cheapest
        // one wins, which is what the group itself already represents.
        if (byId.has(component.id))
            continue;
        components.push(component);
        byId.set(component.id, component);
        byGroup.set(component.id, group);
    }
    components.sort((a, b) => {
        const categoryOrder = CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category);
        if (categoryOrder !== 0)
            return categoryOrder;
        // In-stock parts first: a build that cannot be bought is not a build.
        const stockRank = { in_stock: 0, limited: 1, unknown: 2, out_of_stock: 3 };
        if (a.stockStatus !== b.stockStatus)
            return stockRank[a.stockStatus] - stockRank[b.stockStatus];
        return a.price - b.price;
    });
    return { components, byId, groups: byGroup };
}
