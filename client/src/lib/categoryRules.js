// TEAM P04 | STEP P04-031 | Review this file, then remove this marker only.
/**
 * Collection-path rules, ordered.
 *
 * The order is the whole point: "cpu-cooler" must reach `cooling` before the
 * `cpu` rule sees it, and a "gpu-ready" chassis must reach `case` before `gpu`.
 *
 * Anchored on path SEPARATORS, so a brand word cannot win: "cooler-master-…" is
 * not a cooling product because the company is called Cooler Master, and
 * "…-case-fan" is a fan because `/fans?/` matches after the brand.
 */
const PATH_RULES = [
    [
        /(?:^|\/)chassis(?:\/|$)|(?:^|\/)pc[-_]?cases?(?:\/|$)|(?:^|\/)cases?(?:\/|$)/,
        'case',
    ],
    [
        /cpu[-_]?coolers?(?:\/|$)|(?:^|\/)cooling(?:\/|$)|(?:^|\/)coolers?(?:\/|$)|water[-_]?cooling|liquid[-_]?cool(?:ing)?|(?:^|\/)aio(?:\/|$)|(?:^|\/)fans?(?:\/|$)|fans[-_]?coolers(?:\/|$)|heatsinks?(?:\/|$)|air[-_]?cooling/,
        'cooling',
    ],
    [
        /(?:^|\/)graphics?[-_]?cards?(?:\/|$)|(?:^|\/)graphics?(?:\/|$)|(?:^|\/)vga(?:\/|$)|(?:^|\/)gpus?(?:\/|$)|video[-_]?cards?(?:\/|$)/,
        'gpu',
    ],
    [
        /(?:^|\/)processors?(?:\/|$)|(?:^|\/)cpus?(?:\/|$)|cpu[-_]?processor(?:\/|$)|microprocessor(?:\/|$)/,
        'cpu',
    ],
    [/(?:^|\/)motherboards?(?:\/|$)|mainboards?(?:\/|$)/, 'motherboard'],
    /**
     * CHIPSETS BEFORE CPUs.
     *
     * A board is named by the CPU it supports: "GIGABYTE Z890 AORUS Master Intel
     * Core Ultra (Series 2) LGA 1851 Motherboard" and "ROG STRIX B860-G GAMING WIFI
     * | Intel Core Ultra 1851 Micro-ATX …". The CPU rule matched first and filed
     * three boards as processors — measured in `verify-catalogue-categories`.
     *
     * A chipset is a letter set plus three digits, with an optional board suffix.
     */
    [/(?:^|\/)(?:x870|b850|x670|b650|a620|x570|b550|a520|z890|b860|h810|z790|b760|h770|h710|z690|b660|h610|wrx80|trx40|x399|b840)[a-z]{0,2}(?:\/|$)/i, 'motherboard'],
    [/(?:^|\/)ram(?:\/|$)|desktop[-_]?memory(?:\/|$)|(?:^|\/)memory(?:\/|$)/, 'ram'],
    [
        /(?:^|\/)storage(?:\/|$)|(?:^|\/)ssds?(?:\/|$)|(?:^|\/)hdd(?:\/|$)|hard[-_]?drives?(?:\/|$)|(?:^|\/)nvme(?:\/|$)/,
        'storage',
    ],
    [/power[-_]?suppl(?:y|ies)(?:\/|$)|(?:^|\/)psus?(?:\/|$)/, 'psu'],
];
/**
 * Category from a product URL.
 *
 * Only the COLLECTION part of the path is considered. On WooCommerce / OpenCart
 * the final segment is the product slug, which is just the name with dashes — so
 * "…/en/product/pny-geforce-rtx-5070-ti-argb-overclocked-triple-fan…/" must not
 * be read as `cooling` because of "fan", and "…/cases/corsair-6500d-…" must be
 * read as `case` from the `cases` prefix and not from the slug.
 */
export function categoryFromUrl(url) {
    if (!url)
        return '';
    let pathname = url;
    try {
        pathname = new URL(url).pathname;
    }
    catch {
        // Not absolute — treat the input as a path. A bare word has no signal.
        pathname = url.split('?')[0] ?? url;
        if (!pathname.includes('/'))
            return '';
    }
    const segments = pathname.toLowerCase().split('/').filter(Boolean);
    if (segments.length === 0)
        return '';
    /**
     * A SINGLE segment is usually a product slug, not a collection.
     *
     * Elbadr publishes flat product URLs (`/<product-name>`). The path rules are
     * anchored on segment boundaries, so a slug only matches them when the WHOLE
     * segment is the category word (`/cpu`, `/vga`, `/power-supply`) — those are
     * real collection paths and still classify. What must not happen is a
     * substring match inside a slug: the chipset rule is anchored below, so
     * "antec-b650-650w-power-supply" no longer reads as a motherboard.
     */
    /**
     * `/product-category/<collection>/` and `/category/<collection>` are
     * COLLECTION pages: the segment AFTER the marker is the category.
     *
     * Checked first because a collection is the store explicitly naming a
     * category — stronger evidence than a page category deeper in the path.
     */
    const collectionAt = segments.findIndex((segment) => /^(product-category)$/.test(segment));
    if (collectionAt >= 0) {
        const slug = segments[collectionAt + 1] ?? '';
        for (const [pattern, category] of PATH_RULES) {
            if (pattern.test(`/${slug}/`))
                return category;
        }
        // A collection that names no category (`/product-category/featured/`) is not
        // a product path: classify from its own slug rather than guessing.
        return categoryFromTitleLike(slug.replace(/[-_]+/g, ' '));
    }
    /**
     * Walk the path FORWARD and take the first segment that names a category.
     *
     * Forward, not "last segment": `/gpu/msi-geforce-rtx-5070-ti-gaming-trio…`
     * keeps the listing next to its category, while the slug — the product name
     * with dashes — is never consulted.
     */
    const productAt = segments.findIndex((segment) => /^(product|products|item|items)$/.test(segment));
    for (let index = 0; index < segments.length; index += 1) {
        const segment = segments[index] ?? '';
        // The last segment of a nested product path IS the slug.
        if (segments.length > 1 && index === segments.length - 1)
            break;
        if (productAt >= 0 && index > productAt)
            break; // everything after /product/
        for (const [pattern, category] of PATH_RULES) {
            if (pattern.test(`/${segment}/`))
                return category;
        }
    }
    /**
     * A FLAT path is a slug — Elbadr publishes `/<product-name>` — so there is no
     * segment left to read and the listing keeps the category of the page it was
     * scraped from.
     *
     * The slug is deliberately NOT classified. Measured on the live catalogue it
     * is wrong often enough to matter: "Cooler Master HAF 700 EVO Full Tower Case"
     * (a chassis, but the company is called Cooler Master), "AMD Ryzen 5 5600 with
     * Wraith Stealth Fan" (a CPU, but it ships with a fan), "RTX 5090 LIGHTNING Z
     * Liquid Cooled GPU". The page category is the store's own classification and
     * has none of those ambiguities.
     */
    return '';
}
/**
 * Title-only fallback.
 *
 * Order and anchoring were both decided by measuring the live catalogue:
 *
 *  · A CHASSIS IS NOT A PSU. "Tortox Zion ATX/ITX Gaming PC Case – Includes 350W
 *    Power Supply" is a case; the wattage describes what ships inside it.
 *  · AN APU IS NOT A GPU. "AMD Ryzen 5 3400G … with Radeon RX Vega 11" is a
 *    processor.
 *  · A DRIVE WITH A HEATSINK IS STORAGE. "WD_BLACK SN850X 2TB with Heatsink".
 *  · A LIQUID-COOLED CARD IS A GPU. "RTX 5090 LIGHTNING Z Liquid Cooled GPU".
 *  · A BRAND IS NOT A CATEGORY. "COOLER MASTER", "GIGABYTE" — matched words are
 *    anchored (`\b`) and the case rules come before the cooler rules.
 *  · A CHASSIS IS DESCRIBED BY CLEARANCE. "(AIR Up To 162mm)(VGA Up To 450mm)"
 *    is what fits inside a case, never what a graphics card needs.
 *
 * Anything it cannot name returns '' and the caller keeps the listing's page
 * category — a wrong guess is worse than an inherited truth.
 */
/**
 * Case clearance vocabulary.
 *
 * A chassis is described by what fits IN it: "(AIR Up To 162mm)(VGA Up To
 * 450mm)" is cooler and card clearance. A graphics card never states the case it
 * needs, so these phrases identify a chassis even when the word "case" is absent
 * — measured on an Aerocool P500C listing that was filed as a GPU.
 */
const CHASSIS_CLEARANCE = /\b(?:AIR|VGA|GPU|Cooler|Radiator)\s+Up\s+To\b/i;
const TITLE_RULES = [
    [
        /\b(cases?|chassis|mid[- ]?tower|full[- ]?tower|mini[- ]?tower)\b|\bpc case\b|\bMMA\b|\b(?:E-?ATX|Micro-?ATX|mATX|Mini-?ITX)\b[^|]{0,160}?\b(?:support|ready|case|chassis)\b/i,
        'case',
    ],
    /**
     * COOLING BEFORE CHIPSETS.
     *
     * A cooler model number can look exactly like a chipset: "ID-COOLING FROZN
     * **A620** PRO" matched the AM5 `A620` rule and eight coolers were filed as
     * motherboards. A product that names itself a cooler/fan/heatsink IS one, before
     * any chipset pattern is considered.
     */
    /**
     * STORAGE BEFORE COOLING.
     *
     * A drive sold with a heatsink says "heatsink", so the cooling rule below filed
     * "Sabrent Rocket 4 Plus 1TB NVMe SSD with Heatsink" as a CPU cooler, and the
     * cooler slot then accepted an SSD. A product that names itself a drive is
     * storage, whatever it is wrapped in.
     */
    [/\b(nvme|ssd|solid state drive|hard drive|hdd)\b/i, 'storage'],
    [
        /\b(cpu )?(air |liquid )?cooler\b|\bheatsink\b|\bheatpipe\b|\bdual tower\b|\bsingle tower\b|\d+\s?mm (?:pwm |rgb |argb )?fan\b|\brgb fan\b|\bcase fan\b/i,
        'cooling',
    ],
    [/\b(graphics card|geforce (?:rtx|gtx)|radeon (?:rx|pro)|intel arc|arc a\d{3})\b/i, 'gpu'],
    [/\b(power supply|psu)\b|\b80 ?plus\b/i, 'psu'],
    [
        /(?:\((?:zen|radeon)\s*\d+(?:m)?\)|\bryzen\b)|\bprocessor\b|\bcore (?:i[3579]|ultra)\b|\bthreadripper\b/i,
        'cpu',
    ],
    [/\bmotherboards?\b|\bmainboards?\b/i, 'motherboard'],
    [
        /\bcpu (?:liquid |air )?cooler\b|\bliquid cooler\b|\bliquid cooled\b|\b(?:aio|liquid|air) (?:cpu )?cooler\b|\bheatsink\b/i,
        'cooling',
    ],
    [/\bddr[345]\b/i, 'ram'],
];
/**
 * Case-insensitive, and deliberately NOT lower-cased into a single blob: the
 * rules are written for the shape real titles have, including brand casing
 * ("COOLER MASTER", "AMD Ryzen").
 *
 * A GPU MODEL WITHOUT ITS NOUN still needs catching — "Palit RTX 5070 Ti GamingPro
 * S 16GB" never says "graphics card" — so a bare RTX/GTX/RX model number is
 * accepted, but only AFTER the chassis rule has had its chance.
 */
function categoryFromTitleLike(text) {
    const name = (text ?? '').trim();
    if (!name)
        return '';
    /**
     * A product that calls itself a motherboard is one.
     *
     * The word is "motherboard", not "mainboard", and the loose chassis rule
     * below ("…Micro-ATX… support…") was filing three ASUS/GIGABYTE boards as
     * cases. A board is checked before that rule, but a title that also says
     * "case"/"chassis" still wins, because those words are never on a board.
     */
    if (ENCLOSURE.test(name))
        return 'case';
    if (/\b(?:mother|main)boards?\b/i.test(name) && !CASE_WORD.test(name))
        return 'motherboard';
    // Case clearance vocabulary: "(AIR Up To 162mm)(VGA Up To 450mm)".
    if (CHASSIS_CLEARANCE.test(name))
        return 'case';
    for (const [pattern, category] of TITLE_RULES) {
        if (pattern.test(name))
            return category;
    }
    // Last: a bare RTX/GTX/RX model number — checked AFTER the chassis rule so a
    // case that names its VGA clearance is not read as a graphics card.
    if (/\b(?:rtx|gtx|radeon rx|rx)\s?\d{3,4}[a-z]*\b/i.test(name))
        return 'gpu';
    return '';
}
export function categoryFromTitle(title) {
    // A cooler always names itself a cooler, a chassis a case: the noun wins over
    // a marketing mention of "CPU" or "GPU" further along the string.
    return categoryFromTitleLike(title);
}
/**
 * Accessories are not components.
 *
 * Retailer category pages mix them in: a "Vertical GPU Holder Kit" is listed
 * under Graphics Cards, an "Anti-Bend CPU Frame" under Processors, and a
 * "Water-Cooling Radiator Support Bracket" under Cooling. They are real listings
 * at real prices, so they survive every URL and page rule, and the landing page
 * featured an anti-bend frame as "CPU" before this check existed.
 *
 * Matched on multi-word phrases only ("mount" alone is a legitimate GPU mount
 * that ships WITH a case; "kit" alone appears in real cooler names).
 */
const ACCESSORY = /\b(holder|anti-?bend(?:ing)?|bend(?:ing)? frame|contact frame|riser cable|support bracket|vertical (?:gpu )?(?:mount|holder|bracket)|mounting kit|thermal (?:pad|paste|grease|compound|glue|adhesive)|cleaning kit|screwdriver|thumb screws?|flash drive|pen drive|usb (?:flash )?(?:drive|stick)|memory card|micro ?sd(?:hc|xc)?|sd ?(?:hc|xc) card|card reader)\b/i;
/**
 * Enclosure vocabulary: parts that exist only on a chassis.
 *
 * A chassis title names its panels and its drive cage, not its product class:
 * "Cooler Master MasterBox 600 White - Back-connected motherboard support,
 * FineMesh Performance Front Panel, Removable HDD cage" was filed as a
 * motherboard (the marketing mention of "motherboard support") and then filled
 * the MOTHERBOARD slot of a published prebuilt configuration. "GIGABYTE C102
 * GLASS 2x 120mm Fans - Full-Size Tempered Glass, USB 3.0 on I/O panel" was filed
 * as a cooler for the same reason, in reverse.
 *
 * A tempered-glass side panel, an HDD cage or an I/O panel is never a
 * component's own description, so these words decide the bucket before any
 * component noun gets a chance. "Front panel" alone is deliberately NOT here:
 * a motherboard lists "Front Panel USB 20Gbps Type-C" among its headers, and
 * adding it filed an ASUS TUF Z790-PRO board as a chassis.
 */
const ENCLOSURE = /\btempered glass\b|\bhdd cage\b|\bi\/o panel\b|\bmasterbox\b|\bmesh front\b|\bside panel\b/i;

/**
 * Case vocabulary: a title that names a chassis is never a board, however many
 * chipset-looking model numbers it carries.
 */
const CASE_WORD = /\b(cases?|chassis|mid[- ]?tower|full[- ]?tower|mini[- ]?tower)\b/i;
/** Cooler vocabulary: "FROZN A620 PRO" is a heatsink, not an AM5 board. */
const COOLER_WORD = /\b(cooler|heatsink|heatpipe|fan)\b/i;
/** Chipset families that name a motherboard. */
const CHIPSET = /\b(?:x870|b850|x670|b650|a620|x570|b550|a520|z890|b860|h810|z790|b760|h770|h710|z690|b660|h610|wrx80|trx40|x399|b840)[a-z]{0,2}\b/i;
/**
 * The category a listing belongs to: accessory drop, then the store's own path,
 * then the product name, then whatever the scraper recorded (the store's page),
 * then `fallback`.
 *
 * Returns '' for an accessory: the caller drops the row rather than filing it in
 * a bucket where a shopper would see a mounting bracket where a graphics card
 * should be.
 *
 * ── Order, and why it is this order ─────────────────────────────────────
 * The store's PATH is checked before the product name, because a collection is
 * the shop naming the category and a product name is marketing copy.
 *
 * A CHIPSET NAMES A BOARD — BUT NOT ALWAYS. "Antec B650 650W 80 Plus Bronze
 * Certified Power Supply" contains `B650`, so the chipset rule filed a power
 * supply as a motherboard; at EGP 1,350 it then became the cheapest "board" in
 * the catalogue and every generated build put a PSU in the motherboard slot.
 * A title that names a different kind of part therefore wins over the chipset,
 * and only a title that names nothing else is read as a board.
 */
export function resolveCategory(input) {
    const title = input.title ?? '';
    if (ACCESSORY.test(title))
        return '';
    // A chassis names its panels; nothing else does. Checked before the board
    // mention so "motherboard support" on a case cannot file it as a board.
    if (ENCLOSURE.test(title))
        return 'case';
    if (/\b(?:mother|main)boards?\b/i.test(title) && !CASE_WORD.test(title)) {
        return 'motherboard';
    }
    const fromUrl = categoryFromUrl(input.url);
    if (fromUrl)
        return fromUrl;
    const hasChipset = CHIPSET.test(title) && !CASE_WORD.test(title) && !COOLER_WORD.test(title);
    if (hasChipset) {
        // Anything the title names that is NOT a processor or memory beats the
        // chipset: a power supply, a chassis, a cooler, a card, a drive.
        const noun = categoryFromTitleLike(title);
        if (noun && noun !== 'cpu' && noun !== 'ram')
            return noun;
        return 'motherboard';
    }
    const fromTitle = categoryFromTitle(title);
    if (fromTitle)
        return fromTitle;
    const stored = (input.stored ?? '').toLowerCase();
    if (stored)
        return stored;
    return input.fallback ?? '';
}
