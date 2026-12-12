#!/usr/bin/env node
/**
 * Capture the three Egyptian retailers' live catalogue into the snapshot the app serves.
 *
 * The app reads prices from `client/public/data/retailer_snapshot.json` (and its
 * per-category split). Those files used to be produced by a capture script that
 * was retired, so the prices froze on 2026-11-03. This script is that capture
 * step again, rebuilt on the same parser the retailer-sync Edge Function uses
 * (`server/supabase/functions/retailer-sync/parsers.js`) so a row is classified
 * exactly once, the same way, everywhere.
 *
 * Why plain HTTP and not a browser: all three stores answer a normal browser
 * user-agent. What was being refused was the bot user-agent the old sync
 * function sent. Nothing here bypasses a challenge: if a store answers with a
 * challenge page or no rows, that retailer is reported as failed and its
 * previous rows are carried over untouched instead of being replaced with
 * invented data.
 *
 * Usage:
 *   node server/scripts/snapshot-retailers.mjs [--delay 900] [--max-pages 40]
 *                                              [--only elbadr,elnekhely,alfrensia]
 *                                              [--dry-run]
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    BROWSER_HEADERS,
    MIN_REAL_PRICE_EGP,
    categoryFromPath,
    parseOpenCart,
} from '../supabase/functions/retailer-sync/parsers.js';
// The same read-time classifier the browser uses, so a row is filed the way the
// app will file it. It also returns '' for accessories (thermal paste, brackets,
// risers), which is exactly the set of listings that must never enter a build.
import { resolveCategory } from '../../client/src/lib/categoryRules.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '../..');
const DATA_DIR = resolve(ROOT, 'client/public/data');
const SNAPSHOT_PATH = resolve(DATA_DIR, 'retailer_snapshot.json');
const BY_CATEGORY_DIR = resolve(DATA_DIR, 'retailer_snapshot_by_category');
const BOOTSTRAP_PATH = resolve(ROOT, 'client/src/services/retailers/bootstrap.json');

const CATEGORIES = ['cpu', 'gpu', 'motherboard', 'ram', 'storage', 'psu', 'case', 'cooling'];

/** Elbadr is OpenCart 4 (Journal theme); these are its category ids. */
const ELBADR_TARGETS = [
    { category: 'cpu', path: 20 },
    { category: 'gpu', path: 24 },
    { category: 'motherboard', path: 33 },
    { category: 'ram', path: 18 },
    { category: 'storage', path: 108 },
    { category: 'psu', path: 57 },
    { category: 'case', path: 25 },
    { category: 'cooling', path: 62 },
];

/** Elnekhely is OpenCart 3 with SEO category URLs. */
const ELNEKHELY_TARGETS = [
    { category: 'cpu', slug: 'processors' },
    { category: 'gpu', slug: 'graphics-card' },
    { category: 'motherboard', slug: 'motherboards' },
    { category: 'ram', slug: 'ram' },
    { category: 'storage', slug: 'ssd' },
    { category: 'psu', slug: 'power-supply' },
    { category: 'case', slug: 'cases' },
    { category: 'cooling', slug: 'fans-coolers' },
];

/** Alfrensia is WooCommerce; its public Store API beats scraping the theme. */
const ALFRENSIA_TARGETS = [
    { category: 'cpu', ids: [93] },
    { category: 'gpu', ids: [101] },
    { category: 'motherboard', ids: [94] },
    { category: 'ram', ids: [95] },
    { category: 'storage', ids: [96] },
    { category: 'psu', ids: [103] },
    { category: 'case', ids: [102] },
    { category: 'cooling', ids: [104] },
];

const args = process.argv.slice(2);
const flag = (name, fallback) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const DELAY_MS = Number(flag('delay', 900));
const MAX_PAGES = Number(flag('max-pages', 40));
const ONLY = (flag('only', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const CATEGORY_FILTER = (flag('categories', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const wanted = (category) => CATEGORY_FILTER.length === 0 || CATEGORY_FILTER.includes(category);
const DRY_RUN = args.includes('--dry-run');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Fetch a page the way a browser would, with one retry on a transient failure. */
async function fetchText(url, { accept = 'text/html,application/xhtml+xml', minLength = 500 } = {}) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30_000);
        try {
            const response = await fetch(url, {
                headers: { ...BROWSER_HEADERS, Accept: accept },
                redirect: 'follow',
                signal: controller.signal,
            });
            const body = await response.text();
            if (response.ok && body.length >= minLength) return { ok: true, status: response.status, body, headers: response.headers };
            if (attempt === 2) return { ok: false, status: response.status, body, headers: response.headers };
        } catch (error) {
            if (attempt === 2) return { ok: false, status: 0, body: '', headers: null, error: String(error) };
        } finally {
            clearTimeout(timer);
        }
        await sleep(1500 * attempt);
    }
    return { ok: false, status: 0, body: '', headers: null };
}

const looksChallenged = (body) => /just a moment|cf-browser-verification|attention required|checking your browser/i.test(body);

function keep(row) {
    if (!Number.isFinite(row.priceEgp) || row.priceEgp <= MIN_REAL_PRICE_EGP) return false;
    const resolved = resolveCategory({ url: row.productUrl, title: row.name, stored: row.category });
    if (!resolved || !CATEGORIES.includes(resolved)) return false;
    row.category = resolved;
    return true;
}

async function captureOpenCart({ retailerId, urlFor, targets, log, attempted }) {
    const rows = [];
    for (const target of targets) {
        if (!wanted(target.category)) continue;
        attempted.add(`${retailerId}:${target.category}`);
        let pages = 0;
        for (let page = 1; page <= MAX_PAGES; page += 1) {
            const url = urlFor(target, page);
            const res = await fetchText(url);
            if (!res.ok || looksChallenged(res.body)) {
                log.push(`${retailerId}:${target.category} page ${page} -> HTTP ${res.status || 'error'}${looksChallenged(res.body) ? ' (challenge page)' : ''}`);
                break;
            }
            const parsed = parseOpenCart(res.body, url, retailerId, target.category);
            const usable = parsed.filter((row) => keep(row) && !row.priceIsPlaceholder);
            pages += 1;
            rows.push(...usable);
            if (usable.length === 0) break;
            await sleep(DELAY_MS);
        }
        log.push(`${retailerId}:${target.category} ${pages} page(s)`);
    }
    return rows;
}

async function captureAlfrensia(log, attempted) {
    const rows = [];
    for (const target of ALFRENSIA_TARGETS) {
        if (!wanted(target.category)) continue;
        attempted.add(`alfrensia:${target.category}`);
        const categoryFilter = target.ids.join(',');
        let pages = 0;
        for (let page = 1; page <= MAX_PAGES; page += 1) {
            const url = `https://alfrensia.com/wp-json/wc/store/v1/products?per_page=100&page=${page}&orderby=id&order=asc&category=${categoryFilter}`;
            const res = await fetchText(url, { accept: 'application/json', minLength: 2 });
            if (!res.ok) {
                log.push(`alfrensia:${target.category} page ${page} -> HTTP ${res.status || 'error'}`);
                break;
            }
            let items = [];
            try {
                items = JSON.parse(res.body);
            } catch {
                log.push(`alfrensia:${target.category} page ${page} -> not JSON`);
                break;
            }
            if (!Array.isArray(items) || items.length === 0) break;
            for (const item of items) {
                const minor = Number(item?.prices?.currency_minor_unit ?? 0);
                const price = Number(item?.prices?.price ?? NaN) / 10 ** minor;
                if (!Number.isFinite(price) || price <= MIN_REAL_PRICE_EGP) continue;
                const links = (item.categories ?? []).map((c) => c.link).filter(Boolean);
                const category = links.map((link) => categoryFromPath(link)).find((c) => CATEGORIES.includes(c));
                if (!category) continue;
                const regular = Number(item?.prices?.regular_price ?? NaN) / 10 ** minor;
                const stock = String(item.stock_status ?? '');
                rows.push({
                    retailerId: 'alfrensia',
                    externalId: String(item.slug ?? item.id),
                    name: String(item.name ?? '').trim(),
                    category,
                    priceEgp: Math.round(price),
                    originalPriceEgp: Number.isFinite(regular) && regular > price ? Math.round(regular) : null,
                    stockStatus: stock === 'instock' ? 'in_stock' : stock === 'outofstock' ? 'out_of_stock' : stock === 'onbackorder' ? 'limited' : 'unknown',
                    productUrl: String(item.permalink ?? ''),
                    imageUrl: item.images?.[0]?.src ?? null,
                    specs: { template: 'woocommerce-store-api', categorySource: 'url' },
                });
            }
            pages += 1;
            await sleep(DELAY_MS);
        }
        log.push(`alfrensia:${target.category} ${pages} page(s)`);
    }
    return rows;
}

/** One row per (retailer, listing); a duplicate keeps the most useful copy. */
function dedupe(rows) {
    const map = new Map();
    const rank = (row) => (row.stockStatus === 'in_stock' ? 0 : row.stockStatus === 'limited' ? 1 : row.stockStatus === 'unknown' ? 2 : 3);
    for (const row of rows) {
        const key = `${row.retailerId}:${row.externalId}`;
        const existing = map.get(key);
        if (!existing || rank(row) < rank(existing)) map.set(key, row);
    }
    return [...map.values()];
}

function loadPrevious() {
    try {
        return JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8'));
    } catch {
        return { capturedAt: null, products: [] };
    }
}

function summarise(previous, products) {
    const before = new Map(previous.products.map((p) => [`${p.retailerId}:${p.externalId}`, p]));
    const changes = { up: 0, down: 0, same: 0, new: 0, gone: 0 };
    const biggest = [];
    for (const row of products) {
        const key = `${row.retailerId}:${row.externalId}`;
        const old = before.get(key);
        if (!old) { changes.new += 1; continue; }
        before.delete(key);
        const delta = row.priceEgp - Number(old.priceEgp);
        if (delta > 0) changes.up += 1;
        else if (delta < 0) changes.down += 1;
        else changes.same += 1;
        if (Math.abs(delta) > 0) {
            biggest.push({ name: row.name, retailerId: row.retailerId, from: Number(old.priceEgp), to: row.priceEgp, pct: Math.round((delta / Number(old.priceEgp)) * 1000) / 10 });
        }
    }
    changes.gone = before.size;
    biggest.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
    return { changes, biggest: biggest.slice(0, 12) };
}

function buildBootstrap(products, capturedAt) {
    const byCategory = new Map();
    for (const row of products) {
        const list = byCategory.get(row.category) ?? [];
        list.push(row);
        byCategory.set(row.category, list);
    }
    const picks = [];
    for (const category of CATEGORIES) {
        const list = (byCategory.get(category) ?? [])
            .slice()
            .sort((a, b) => (a.stockStatus === 'in_stock' ? 0 : 1) - (b.stockStatus === 'in_stock' ? 0 : 1) || a.priceEgp - b.priceEgp);
        picks.push(...list.slice(0, 6));
    }
    return {
        capturedAt,
        source: 'bootstrap subset of retailer_snapshot.json (6 cheapest in-stock listings per category)',
        retailers: [...new Set(picks.map((p) => p.retailerId))],
        products: picks,
    };
}

function writeOutputs(products, capturedAt, source) {
    const snapshot = { capturedAt, source, retailers: [...new Set(products.map((p) => p.retailerId))].sort(), products };
    mkdirSync(BY_CATEGORY_DIR, { recursive: true });
    writeFileSync(SNAPSHOT_PATH, `${JSON.stringify(snapshot, null, 2)}\n`);
    for (const category of CATEGORIES) {
        const rows = products.filter((row) => row.category === category);
        writeFileSync(resolve(BY_CATEGORY_DIR, `${category}.json`), `${JSON.stringify({ capturedAt, products: rows }, null, 2)}\n`);
    }
    writeFileSync(BOOTSTRAP_PATH, `${JSON.stringify(buildBootstrap(products, capturedAt), null, 2)}\n`);
}

/** Re-apply the read-time classifier to a snapshot already on disk, without a network call. */
function repair() {
    const current = loadPrevious();
    const before = current.products.length;
    const products = current.products.filter((row) => keep({ ...row })).map((row) => {
        const resolved = resolveCategory({ url: row.productUrl, title: row.name, stored: row.category });
        return { ...row, category: resolved };
    });
    products.sort((a, b) => a.retailerId.localeCompare(b.retailerId) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    writeOutputs(products, current.capturedAt, `${current.source} | re-classified by server/scripts/snapshot-retailers.mjs --repair`);
    const byCategory = {};
    for (const row of products) byCategory[row.category] = (byCategory[row.category] ?? 0) + 1;
    console.log(JSON.stringify({ ok: true, repaired: true, before, after: products.length, dropped: before - products.length, byCategory }, null, 2));
}

async function main() {
    if (args.includes('--repair')) {
        repair();
        return;
    }
    const previous = loadPrevious();
    const log = [];
    const capturedAt = new Date().toISOString();
    const want = (id) => ONLY.length === 0 || ONLY.includes(id);
    const previousByRetailer = new Map();
    for (const row of previous.products) {
        const list = previousByRetailer.get(row.retailerId) ?? [];
        list.push(row);
        previousByRetailer.set(row.retailerId, list);
    }

    const captured = [];
    const carried = [];
    const attempted = new Set();

    if (want('elbadr')) {
        captured.push(...await captureOpenCart({
            retailerId: 'elbadr',
            targets: ELBADR_TARGETS,
            urlFor: (t, page) => `https://elbadrgroupeg.store/index.php?route=product/category&language=en-gb&path=${t.path}&limit=100&page=${page}`,
            log,
            attempted,
        }));
    }
    if (want('elnekhely')) {
        captured.push(...await captureOpenCart({
            retailerId: 'elnekhely',
            targets: ELNEKHELY_TARGETS,
            urlFor: (t, page) => `https://www.elnekhelytechnology.com/${t.slug}?limit=100&page=${page}`,
            log,
            attempted,
        }));
    }
    if (want('alfrensia')) {
        captured.push(...await captureAlfrensia(log, attempted));
    }

    let products = dedupe(captured);
    const counts = {};
    for (const row of products) counts[row.retailerId] = (counts[row.retailerId] ?? 0) + 1;

    // A retailer that answered with nothing is a failure, not an empty catalogue:
    // keep the rows we already had for it rather than deleting its listings.
    for (const retailerId of ['elbadr', 'elnekhely', 'alfrensia']) {
        if (!want(retailerId)) continue;
        if ((counts[retailerId] ?? 0) < 40) {
            const keepRows = previousByRetailer.get(retailerId) ?? [];
            carried.push(`${retailerId} (${keepRows.length} rows carried over from ${previous.capturedAt ?? 'previous capture'})`);
            products = products.concat(keepRows);
        }
    }
    for (const retailerId of ['elbadr', 'elnekhely', 'alfrensia']) {
        if (want(retailerId)) continue;
        products = products.concat(previousByRetailer.get(retailerId) ?? []);
    }
    // A category that was not captured in this run keeps exactly the rows it had:
    // a chunked run must never delete the categories it did not touch.
    const stalePairs = [...previousByRetailer.entries()].flatMap(([retailerId, rows]) =>
        rows.filter((row) => !attempted.has(`${retailerId}:${row.category}`)));
    if (stalePairs.length) {
        products = products.concat(stalePairs);
        carried.push(`${stalePairs.length} rows in categories this run did not capture`);
    }
    products = dedupe(products);
    products.sort((a, b) => a.retailerId.localeCompare(b.retailerId) || a.category.localeCompare(b.category) || a.name.localeCompare(b.name));

    if (products.length < Math.floor(previous.products.length * 0.6)) {
        console.error(JSON.stringify({ ok: false, reason: `captured ${products.length} rows, previous snapshot had ${previous.products.length}; refusing to shrink the catalogue below 60%`, log }, null, 2));
        process.exit(1);
    }

    const sourceParts = ['captured by server/scripts/snapshot-retailers.mjs from the retailers\u2019 public category pages'];
    if (carried.length) sourceParts.push(`carried over: ${carried.join('; ')}`);
    const snapshot = { capturedAt, source: sourceParts.join(' | '), retailers: [...new Set(products.map((p) => p.retailerId))].sort(), products };
    const summary = summarise(previous, products);
    const byCategory = {};
    for (const row of products) byCategory[row.category] = (byCategory[row.category] ?? 0) + 1;

    const report = {
        ok: true,
        capturedAt,
        previousCapturedAt: previous.capturedAt,
        total: products.length,
        previousTotal: previous.products.length,
        byRetailer: counts,
        byCategory,
        carried,
        priceChanges: summary.changes,
        biggestMoves: summary.biggest,
        pages: log,
    };

    if (DRY_RUN) {
        console.log(JSON.stringify({ ...report, dryRun: true }, null, 2));
        return;
    }

    writeOutputs(products, capturedAt, snapshot.source);
    console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
    console.error(JSON.stringify({ ok: false, reason: String(error?.stack ?? error) }, null, 2));
    process.exit(1);
});
