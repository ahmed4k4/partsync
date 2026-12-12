#!/usr/bin/env node
/**
 * Spot-check the snapshot against the retailers' own product pages.
 *
 * The capture reads category listing pages, because that is the only complete
 * catalogue a store publishes. This script re-reads a random sample of the
 * individual product pages and compares the price printed there with the price
 * the snapshot recorded, so "the catalogue was refreshed" is a measured claim
 * and not a file timestamp.
 *
 *   node server/scripts/verify-live-prices.mjs [--sample 18] [--seed 7]
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BROWSER_HEADERS, parseEgpPrice, parseJsonLd } from '../supabase/functions/retailer-sync/parsers.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const SNAPSHOT_PATH = resolve(HERE, '../../client/public/data/retailer_snapshot.json');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const SAMPLE = Number(flag('sample', 18));
let seed = Number(flag('seed', 7));
const random = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
};

/**
 * Alfrensia publishes the same price through its public Store API, and that
 * surface reports the price a buyer pays today (sale price, not the list price).
 * The product page also carries a second JSON-LD node with the pre-sale price,
 * so the API is the honest comparison there; the other two stores print one
 * price and it lives in their product page JSON-LD.
 */
async function storeApiPrice(row) {
    const url = `https://alfrensia.com/wp-json/wc/store/v1/products?slug=${encodeURIComponent(row.externalId)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
        const response = await fetch(url, { headers: { ...BROWSER_HEADERS, Accept: 'application/json' }, signal: controller.signal });
        const items = await response.json();
        const item = Array.isArray(items) ? items[0] : null;
        if (!item?.prices) return null;
        const minor = Number(item.prices.currency_minor_unit ?? 0);
        const price = Number(item.prices.price) / 10 ** minor;
        return Number.isFinite(price) ? price : null;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

async function fetchHtml(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25_000);
    try {
        const response = await fetch(url, { headers: BROWSER_HEADERS, redirect: 'follow', signal: controller.signal });
        return { status: response.status, html: await response.text() };
    } catch {
        return { status: 0, html: '' };
    } finally {
        clearTimeout(timer);
    }
}

/** Price the product page itself prints, JSON-LD first, visible markup second. */
function priceOnPage(html, row) {
    const jsonLd = parseJsonLd(html, row.productUrl, row.retailerId, row.category);
    const exact = jsonLd.find((candidate) => candidate.productUrl === row.productUrl) ?? jsonLd[0];
    if (exact && Number.isFinite(exact.priceEgp)) return { price: exact.priceEgp, source: 'json-ld' };
    const patterns = [
        /<span class="price-normal">([\s\S]{0,60}?)<\/span>/i,
        /<span class="price-new">([\s\S]{0,60}?)<\/span>/i,
        /<meta[^>]+itemprop="price"[^>]+content="([\d.,]+)"/i,
        /"price"\s*:\s*"?([\d.,]+)"?/i,
    ];
    for (const pattern of patterns) {
        const match = pattern.exec(html);
        const price = match ? parseEgpPrice(match[1].replace(/<[^>]+>/g, ' ')) : null;
        if (price && price > 0) return { price, source: 'page-markup' };
    }
    return { price: null, source: 'not-found' };
}

async function main() {
    const snapshot = JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8'));
    const byRetailer = new Map();
    for (const row of snapshot.products) {
        const list = byRetailer.get(row.retailerId) ?? [];
        list.push(row);
        byRetailer.set(row.retailerId, list);
    }
    const perRetailer = Math.max(2, Math.round(SAMPLE / byRetailer.size));
    const sample = [];
    for (const [retailerId, rows] of byRetailer) {
        const picked = new Set();
        while (picked.size < Math.min(perRetailer, rows.length)) picked.add(Math.floor(random() * rows.length));
        for (const index of picked) sample.push(rows[index]);
    }

    const results = [];
    for (const row of sample) {
        let found;
        if (row.retailerId === 'alfrensia') {
            const price = await storeApiPrice(row);
            found = { price, source: price === null ? 'store-api-miss' : 'store-api' };
        } else {
            const { status, html } = await fetchHtml(row.productUrl);
            found = status === 200 ? priceOnPage(html, row) : { price: null, source: `HTTP ${status}` };
        }
        const delta = found.price === null ? null : found.price - row.priceEgp;
        results.push({
            retailerId: row.retailerId,
            category: row.category,
            name: row.name.slice(0, 70),
            snapshotPrice: row.priceEgp,
            livePrice: found.price,
            source: found.source,
            match: delta === 0 ? 'exact' : delta === null ? 'unreadable' : Math.abs(delta) / row.priceEgp <= 0.02 ? 'within-2%' : 'differs',
            delta,
        });
        await new Promise((r) => setTimeout(r, 400));
    }

    const tally = results.reduce((acc, r) => ({ ...acc, [r.match]: (acc[r.match] ?? 0) + 1 }), {});
    console.log(JSON.stringify({ capturedAt: snapshot.capturedAt, sample: results.length, tally, results }, null, 2));
    const bad = results.filter((r) => r.match === 'differs').length;
    process.exit(bad > Math.floor(results.length / 3) ? 1 : 0);
}

main().catch((error) => {
    console.error(String(error?.stack ?? error));
    process.exit(1);
});
