// TEAM P04 | STEP P04-020 | Review this file, then remove this marker only.
import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getAggregatedProducts, getBootstrapOffers } from '@/services/retailers/aggregator';
import { groupListings } from '@/services/searchService';
import { buildCatalogue } from '@/lib/retailerCatalogue';
import { useBuildStore } from '@/store/useBuildStore';
/**
 * The Builder's catalogue: real Egyptian retailer listings, one entry per SKU.
 *
 * ── Why this replaced `useComponents` + `sampleData` ────────────────────────
 * The builder used to read `lib/sampleData.js` whenever Supabase was unconfigured
 * (and the seeded `components` table otherwise). Either way the parts a user
 * added to a build were not the parts the price comparison could quote, so the
 * same page showed "Ryzen 7 7800X3D — EGP 21,000" next to a live retailer price
 * for a different SKU.
 *
 * Every page that builds — Builder, AI advisor, Prebuilt — now reads this hook,
 * so what you add is what you can buy.
 *
 * Data flow:
 *   retailer_products (or the scrape snapshot)
 *     → aggregator offers (URL-derived category, inferred specs)
 *     → groupListings (one entry per SKU, cheapest offer wins)
 *     → buildCatalogue (PCComponent with store links)
 *
 * The whole chain runs in the browser on data that is already in memory: the
 * snapshot is 3,000 rows, grouping them is a few milliseconds, and there is no
 * extra request per category.
 */
export const CATALOGUE_KEY = ['retailer-catalogue'];
// Render a small, bundled catalogue immediately. The complete snapshot/Supabase
// feed refreshes it in the background, so pages do not wait through network timeouts.
const BOOTSTRAP_CATALOGUE = buildCatalogue(groupListings(getBootstrapOffers())).components;
/** 30 minutes: prices change nightly, not per keystroke. */
const STALE_MS = 30 * 60 * 1000;
const CATALOGUE_CACHE_MS = 5 * 60 * 1000;
let catalogueCache = null;
let catalogueInFlight = null;
const aiCatalogueCache = new Map();
const aiCatalogueInFlight = new Map();
async function createCatalogue(includeSigma, category) {
    const offers = await getAggregatedProducts(category ? { category } : {}, { includeSigma });
    const rows = offers.length === 0 ? [] : buildCatalogue(groupListings(offers)).components;
    return rows.length ? rows : BOOTSTRAP_CATALOGUE;
}
/** Shared in-memory catalogue cache for pages, agents and repeated chat turns. */
export async function loadCatalogue() {
    if (catalogueCache && Date.now() - catalogueCache.loadedAt < CATALOGUE_CACHE_MS)
        return catalogueCache.rows;
    if (catalogueInFlight)
        return catalogueInFlight;
    catalogueInFlight = createCatalogue(true)
        .then((rows) => {
        catalogueCache = { rows, loadedAt: Date.now() };
        return rows;
    })
        .finally(() => { catalogueInFlight = null; });
    return catalogueInFlight;
}
/** Fast AI catalogue: uses live retailer DB or the full snapshot, but skips the
 * separately-hosted Sigma feed so an unreachable feed cannot delay an answer. */
export async function loadCatalogueForAI(category) {
    const key = category ?? 'all';
    const cached = aiCatalogueCache.get(key);
    if (cached && Date.now() - cached.loadedAt < CATALOGUE_CACHE_MS)
        return cached.rows;
    const inFlight = aiCatalogueInFlight.get(key);
    if (inFlight)
        return inFlight;
    const pending = createCatalogue(false, category)
        .then((rows) => {
        aiCatalogueCache.set(key, { rows, loadedAt: Date.now() });
        return rows;
    })
        .finally(() => { aiCatalogueInFlight.delete(key); });
    aiCatalogueInFlight.set(key, pending);
    return pending;
}
/** Start loading only when the user asks a catalogue-dependent AI question. */
export function warmCatalogueForAI() {
    void loadCatalogueForAI().catch(() => undefined);
}
/**
 * Components of one category (or the whole catalogue).
 *
 * The query key is the catalogue itself, not the category: one fetch fills every
 * category, so switching between CPU and GPU does not re-group 3,000 rows.
 */
export function useComponents(category) {
    const syncCataloguePrices = useBuildStore((state) => state.syncCataloguePrices);
    const query = useQuery({
        queryKey: CATALOGUE_KEY,
        queryFn: loadCatalogue,
        initialData: BOOTSTRAP_CATALOGUE,
        initialDataUpdatedAt: 0,
        staleTime: STALE_MS,
    });
    useEffect(() => {
        if (Array.isArray(query.data) && query.data.length)
            syncCataloguePrices(query.data);
    }, [query.data, syncCataloguePrices]);
    return {
        data: query.data
            ? category
                ? query.data.filter((component) => component.category === category)
                : query.data
            : undefined,
        isLoading: query.isLoading,
        isFetching: query.isFetching,
        isError: query.isError && !query.data,
    };
}
/**
 * Number of catalogue parts per category, independent of stock state.
 * The count is not an availability claim; each card reports its own retailer
 * stock state separately.
 */
export function useCategoryCounts() {
    const { data } = useComponents();
    const counts = {};
    for (const component of data ?? []) {
        counts[component.category] = (counts[component.category] ?? 0) + 1;
    }
    return counts;
}
