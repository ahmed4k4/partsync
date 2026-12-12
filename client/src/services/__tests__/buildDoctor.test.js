// TEAM P05 | STEP P05-022 | Review this file, then remove this marker only.
import { describe, expect, it } from 'vitest';
import { analyseBuildHealth, findUpgrades } from '../buildDoctor';

const rules = [];
const invalidBuild = {
    items: { cpu: { id: 'cpu-old', category: 'cpu', name: 'CPU', price: 1, currency: 'EGP', specs: {}, performanceScore: 80, powerDrawWatts: 65 } },
    rules,
    useCase: 'programming',
};

describe('build doctor price integrity', () => {
    it('withholds financial totals and value scoring when a selected quote is invalid', () => {
        const health = analyseBuildHealth(invalidBuild);
        expect(health.priceComplete).toBe(false);
        expect(health.totalPrice).toBeNull();
        expect(health.invalidPriceCount).toBe(1);
        expect(health.totalWatts).toBe(65);
    });

    it('does not calculate upgrade savings from an incomplete base build', () => {
        const upgrades = findUpgrades({
            items: invalidBuild.items,
            useCase: invalidBuild.useCase,
            rules,
            catalogue: [{ id: 'cpu-new', category: 'cpu', name: 'New CPU', price: 12_000, currency: 'EGP', specs: {}, performanceScore: 95, powerDrawWatts: 90 }],
        });
        expect(upgrades).toEqual([]);
    });
});
