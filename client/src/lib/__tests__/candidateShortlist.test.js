import { describe, expect, it } from 'vitest';
import { selectBudgetBalancedCandidates } from '@/lib/scoring/candidateShortlist';

describe('slot price bands', () => {
    /**
     * Measured on the live Smart Builder: at a 60,000 EGP gaming budget the
     * shortlist offered a GT 1030 next to a Ryzen 9, because the cheapest half
     * of the GPU bucket is all decade-old cards. The band makes the slot's
     * share of the budget decide what is offered.
     */
    const gpu = (id, price, score) => ({
        id,
        category: 'gpu',
        name: `GPU ${id}`,
        price,
        performanceScore: score,
        stockStatus: 'in_stock',
        currency: 'EGP',
    });
    const rows = [gpu('a', 1_900, 10), gpu('b', 17_500, 70), gpu('c', 40_000, 95)];

    it('does not offer a 1,900 EGP card for a 60,000 EGP gaming build', () => {
        const picked = selectBudgetBalancedCandidates(rows, 60_000, 3, { category: 'gpu', useCase: 'gaming' });
        expect(picked.map((row) => row.id)).not.toContain('a');
        expect(picked.map((row) => row.id)).toContain('b');
    });
    it('falls back to the whole pool when the band is empty', () => {
        const cheap = [gpu('x', 500, 10), gpu('y', 900, 12)];
        const picked = selectBudgetBalancedCandidates(cheap, 60_000, 3, { category: 'gpu', useCase: 'gaming' });
        expect(picked.length).toBeGreaterThan(0);
    });
});
