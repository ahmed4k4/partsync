// TEAM P04 | STEP P04-030 | Review this file, then remove this marker only.
import { isValidComponentPrice } from './offerRanking.js';

/** Keep quantities within a small, predictable range. */
export function normaliseQuantity(value, fallback = 1) {
    const parsed = Number(value ?? fallback);
    if (!Number.isFinite(parsed))
        return fallback;
    return Math.max(1, Math.min(16, Math.floor(parsed)));
}

/**
 * Calculate a build using one shared price policy.
 *
 * Electrical draw is calculated from every selected part, even when its price is
 * unavailable. A partial sum is never presented as a complete build price:
 * callers can check invalidPriceCount/mixedCurrencies before displaying it.
 */
export function calculateBuildTotals(componentsOrItems, quantities = {}) {
    const components = (Array.isArray(componentsOrItems)
        ? componentsOrItems
        : Object.values(componentsOrItems ?? {})).filter(Boolean);
    const valid = [];
    let invalidPriceCount = 0;
    let totalWatts = 0;
    let selectedUnitCount = 0;

    for (const component of components) {
        const quantity = normaliseQuantity((quantities ?? {})[component.category] ?? component.quantity ?? 1);
        const watts = Number(component.powerDrawWatts);
        totalWatts += (Number.isFinite(watts) && watts > 0 ? watts : 0) * quantity;
        selectedUnitCount += quantity;

        if (isValidComponentPrice(component))
            valid.push({ component, quantity });
        else
            invalidPriceCount += 1;
    }

    const currencies = new Set(valid.map(({ component }) => String(component.currency ?? 'EGP').toUpperCase()));
    const mixedCurrencies = currencies.size > 1;
    const totalPrice = mixedCurrencies
        ? 0
        : valid.reduce((sum, { component, quantity }) => sum + Number(component.price) * quantity, 0);

    return {
        totalPrice: Math.round(totalPrice * 100) / 100,
        totalWatts: Math.round(totalWatts),
        // itemCount is the number of parts with a trustworthy price. selectedCount
        // separately describes all selected categories for progress and UI counts.
        itemCount: mixedCurrencies ? 0 : valid.length,
        selectedCount: components.length,
        unitCount: mixedCurrencies ? 0 : valid.reduce((sum, item) => sum + item.quantity, 0),
        selectedUnitCount,
        filledCategories: components.length,
        invalidPriceCount,
        mixedCurrencies,
        currency: mixedCurrencies ? null : currencies.values().next().value ?? 'EGP',
        priceComplete: invalidPriceCount === 0 && !mixedCurrencies && valid.length === components.length,
    };
}
