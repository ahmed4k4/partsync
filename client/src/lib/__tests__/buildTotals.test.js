// TEAM P04 | STEP P04-023 | Review this file, then remove this marker only.
import { describe, expect, it } from 'vitest';
import { calculateBuildTotals } from '@/lib/buildTotals';

describe('calculateBuildTotals', () => {
    it('does not include placeholder EGP values in price or item totals', () => {
        const totals = calculateBuildTotals([
            { category: 'cpu', price: 12_000, currency: 'EGP', powerDrawWatts: 65 },
            { category: 'gpu', price: 1, currency: 'EGP', powerDrawWatts: 200 },
        ]);
        expect(totals.totalPrice).toBe(12_000);
        expect(totals.itemCount).toBe(1);
        expect(totals.unitCount).toBe(1);
        expect(totals.totalWatts).toBe(265);
        expect(totals.selectedCount).toBe(2);
        expect(totals.priceComplete).toBe(false);
    });
    it('rejects foreign-currency prices instead of presenting them as EGP', () => {
        const totals = calculateBuildTotals([{ category: 'cpu', price: 25_000, currency: 'USD', powerDrawWatts: 65 }]);
        expect(totals.totalPrice).toBe(0);
        expect(totals.itemCount).toBe(0);
        expect(totals.invalidPriceCount).toBe(1);
        expect(totals.priceComplete).toBe(false);
    });
    it('multiplies totals by bounded category quantities', () => {
        const totals = calculateBuildTotals([{ category: 'ram', price: 2_000, currency: 'EGP', powerDrawWatts: 4 }], { ram: 2 });
        expect(totals.totalPrice).toBe(4_000);
        expect(totals.totalWatts).toBe(8);
        expect(totals.unitCount).toBe(2);
    });
    it('does not combine foreign-currency values with Egyptian catalogue prices', () => {
        const totals = calculateBuildTotals([
            { category: 'cpu', price: 12_000, currency: 'EGP' },
            { category: 'gpu', price: 500, currency: 'USD' },
        ]);
        expect(totals.mixedCurrencies).toBe(false);
        expect(totals.totalPrice).toBe(12_000);
        expect(totals.itemCount).toBe(1);
        expect(totals.totalWatts).toBe(0);
        expect(totals.invalidPriceCount).toBe(1);
        expect(totals.selectedCount).toBe(2);
        expect(totals.priceComplete).toBe(false);
    });
    it('reports invalid component prices separately', () => {
        const totals = calculateBuildTotals([
            { category: 'cpu', price: 12_000, currency: 'EGP' },
            { category: 'gpu', price: 1, currency: 'EGP' },
        ]);
        expect(totals.invalidPriceCount).toBe(1);
    });
});
