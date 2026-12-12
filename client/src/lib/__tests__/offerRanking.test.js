// TEAM P04 | STEP P04-025 | Review this file, then remove this marker only.
import { describe, expect, it } from 'vitest';
import { isPriceStale, isValidComponentPrice, isPlaceholderPrice, MIN_REAL_PRICE_EGP, rankOffers } from '@/lib/offerRanking';

describe('shared price policy', () => {
    it('rejects zero, negative, non-finite and placeholder EGP prices', () => {
        expect(isValidComponentPrice({ price: 0, currency: 'EGP' })).toBe(false);
        expect(isValidComponentPrice({ price: -10, currency: 'EGP' })).toBe(false);
        expect(isValidComponentPrice({ price: 1, currency: 'EGP' })).toBe(false);
        expect(isValidComponentPrice({ price: MIN_REAL_PRICE_EGP - 1, currency: 'EGP' })).toBe(false);
        expect(isPlaceholderPrice({ priceEgp: 1 })).toBe(true);
    });
    it('accepts genuine EGP prices and rejects foreign-currency values', () => {
        expect(isValidComponentPrice({ price: MIN_REAL_PRICE_EGP, currency: 'EGP' })).toBe(true);
        expect(isValidComponentPrice({ price: 25_000, currency: 'USD' })).toBe(false);
        expect(isValidComponentPrice({ price: 25_000, currency: 'EGP' })).toBe(true);
    });
    it('marks missing, invalid, future and old timestamps as stale', () => {
        const now = Date.parse('2026-11-18T12:00:00.000Z');
        expect(isPriceStale('', now)).toBe(true);
        expect(isPriceStale('not-a-date', now)).toBe(true);
        expect(isPriceStale('2026-11-18T11:30:00.000Z', now)).toBe(false);
        expect(isPriceStale('2026-11-17T10:00:00.000Z', now)).toBe(true);
        expect(isPriceStale('2026-11-19T10:00:00.000Z', now)).toBe(true);
    });
    it('prefers a fresh quote over an older cheaper quote for the same stock state', () => {
        const offers = rankOffers([
            { retailerId: 'old', priceEgp: 18_000, stockStatus: 'in_stock', priceIsStale: true },
            { retailerId: 'fresh', priceEgp: 19_000, stockStatus: 'in_stock', priceIsStale: false },
        ]);
        expect(offers[0].retailerId).toBe('fresh');
    });
});
