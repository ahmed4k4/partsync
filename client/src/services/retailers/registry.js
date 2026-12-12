// TEAM P04 | STEP P04-065 | Review this file, then remove this marker only.
/**
 * Retailer registry.
 *
 * `live: false` means the scraper cannot read the store today — Sigma renders its
 * catalogue client-side from React Server Component streams, so it is listed but
 * never shown with a price (see docs/AUDIT.md § Retailer status).
 */
export const RETAILERS = {
    sigma: {
        id: 'sigma',
        name: 'Sigma Computer',
        nameAr: 'سيجما كمبيوتر',
        monogram: 'Σ',
        tone: 'primary',
        homeUrl: 'https://sigma-computer.com/en',
        live: false,
    },
    alfrensia: {
        id: 'alfrensia',
        name: 'Alfrensia',
        nameAr: 'الفورنسيا',
        monogram: 'A',
        tone: 'accent',
        homeUrl: 'https://alfrensia.com/',
        live: true,
    },
    elnekhely: {
        id: 'elnekhely',
        name: 'Elnekhely Technology',
        nameAr: 'النخيلي تكنولوجي',
        monogram: 'N',
        tone: 'success',
        homeUrl: 'https://www.elnekhelytechnology.com/',
        live: true,
    },
    elbadr: {
        id: 'elbadr',
        name: 'Elbadr Group',
        nameAr: 'مجموعة البدر',
        monogram: 'B',
        tone: 'warning',
        homeUrl: 'https://elbadrgroupeg.store/',
        live: true,
    },
};
export const RETAILER_IDS = Object.keys(RETAILERS);
