import {
    PERFORMANCE_WEIGHTS,
    REFERENCE_PERFORMANCE,
    REFERENCE_PRICE_EGP,
    SCORE_WEIGHTS,
    UPGRADE_FOCUS,
} from './reference.js';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Value is performance per EGP against a fixed Egyptian reference point.
 *
 * `valueScore(90, 100_000)` is the 100-point anchor; a part that costs twice as
 * much for the same performance scores 50. Only EGP is accepted: mixing a USD
 * figure into this curve would silently reward a foreign price.
 */
export function valueScore(performanceScore, priceEgp, currency = 'EGP') {
    if (String(currency).toUpperCase() !== 'EGP')
        return 0;
    const performance = Number(performanceScore);
    const price = Number(priceEgp);
    if (!Number.isFinite(performance) || performance <= 0)
        return 0;
    if (!Number.isFinite(price) || price <= 0)
        return 0;
    const ratio = (performance / REFERENCE_PERFORMANCE) * (REFERENCE_PRICE_EGP / price);
    return clamp(Math.round(ratio * 100), 0, 100);
}

function componentList(items) {
    if (Array.isArray(items))
        return items.filter(Boolean);
    return Object.values(items ?? {}).filter(Boolean);
}

function scoreOf(component) {
    const score = Number(component?.performanceScore);
    return Number.isFinite(score) ? clamp(score, 0, 100) : 0;
}

function performanceBreakdown(items, useCase) {
    const weights = PERFORMANCE_WEIGHTS[useCase] ?? PERFORMANCE_WEIGHTS.gaming;
    const gpu = scoreOf(items.gpu);
    const cpu = scoreOf(items.cpu);
    const others = componentList(items).filter((item) => item.category !== 'gpu' && item.category !== 'cpu');
    const rest = others.length
        ? others.reduce((sum, item) => sum + scoreOf(item), 0) / others.length
        : 0;
    return clamp(Math.round(gpu * weights.gpu + cpu * weights.cpu + rest * weights.rest), 0, 100);
}

function compatibilityScore(compatibility) {
    if (!compatibility || typeof compatibility !== 'object')
        return 0;
    const errors = Array.isArray(compatibility.errors) ? compatibility.errors.length : 0;
    const warnings = Array.isArray(compatibility.warnings) ? compatibility.warnings : [];
    const unverified = Array.isArray(compatibility.unverified) ? compatibility.unverified.length : 0;
    const missing = warnings.filter((warning) => String(warning?.ruleKey ?? '').startsWith('missing_')).length;
    const realWarnings = warnings.length - missing;
    return clamp(100 - errors * 35 - realWarnings * 12 - unverified * 5 - missing * 4, 0, 100);
}

function efficiencyScore(items, totalWatts) {
    const watts = Number(totalWatts);
    if (!Number.isFinite(watts) || watts <= 0)
        return 0;
    const psuWatts = Number(items.psu?.specs?.wattage ?? 0);
    if (Number.isFinite(psuWatts) && psuWatts > 0) {
        const load = watts / psuWatts;
        return clamp(Math.round(100 - Math.max(0, load - 0.5) * 100), 0, 100);
    }
    return clamp(Math.round(100 - watts / 10), 0, 100);
}

function upgradabilityScore(items) {
    let score = 35;
    const board = items.motherboard;
    const psu = items.psu;
    const pcCase = items.case;
    if (Number(board?.specs?.m2Slots ?? 0) >= 2)
        score += 15;
    if (Number(board?.specs?.maxRam ?? 0) >= 128)
        score += 10;
    if (Number(psu?.specs?.wattage ?? 0) >= 750)
        score += 15;
    if (Number(pcCase?.specs?.maxGpuLength ?? 0) >= 320)
        score += 15;
    const present = UPGRADE_FOCUS.filter((category) => Boolean(items[category])).length;
    score += present * 2.5;
    return clamp(Math.round(score), 0, 100);
}

/**
 * Deterministic 0–100 build score with five explainable sub-scores.
 *
 * The model never computes this: the agents receive the result from this
 * function, which is why the number cannot drift between pages.
 */
export function calculateBuildScore({ items, compatibility, totalPrice, totalWatts, useCase = 'gaming', budget = 0 }) {
    const byCategory = Array.isArray(items)
        ? Object.fromEntries(items.filter(Boolean).map((item) => [item.category, item]))
        : (items ?? {});
    const list = componentList(items);
    const performance = performanceBreakdown(byCategory, useCase);
    const compatibilityValue = compatibilityScore(compatibility);
    const value = valueScore(performance, totalPrice, 'EGP');
    const efficiency = efficiencyScore(byCategory, totalWatts);
    const upgradability = upgradabilityScore(byCategory);

    const breakdown = {
        compatibility: compatibilityValue,
        performance,
        value,
        efficiency,
        upgradability,
    };

    const weighted = Object.entries(SCORE_WEIGHTS).reduce(
        (sum, [key, weight]) => sum + (breakdown[key] ?? 0) * weight,
        0,
    );
    const overBudgetPenalty = Number(budget) > 0 && Number(totalPrice) > Number(budget) ? 8 : 0;
    const total = clamp(Math.round(weighted) - overBudgetPenalty, 0, 100);

    return {
        total,
        breakdown,
        // Kept for callers that want the raw inputs next to the score.
        itemCount: list.length,
        totalPrice: Number(totalPrice) || 0,
        totalWatts: Number(totalWatts) || 0,
    };
}
