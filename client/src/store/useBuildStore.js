// TEAM P04 | STEP P04-069 | Review this file, then remove this marker only.
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { calculateBuildTotals, normaliseQuantity } from '@/lib/buildTotals';
export const useBuildStore = create()(persist(immer((set) => ({
    // Empty means "not named yet"; the UI shows the translated placeholder so
    // a build created in English does not keep an English name in Arabic.
    buildName: '',
    useCase: 'gaming',
    // EGP. The old 1800 was a USD-era default; at the current rate it is about
    // $36 and cannot buy a CPU. 60,000 EGP is a realistic 1440p gaming budget.
    budget: 60_000,
    items: {},
    quantities: {},
    lastUpdatedAt: null,
    addComponent: (component) => set((state) => {
        state.items[component.category] = component;
        state.quantities[component.category] = state.quantities[component.category] ?? 1;
        state.lastUpdatedAt = new Date().toISOString();
    }),
    removeComponent: (category) => set((state) => {
        delete state.items[category];
        delete state.quantities[category];
        state.lastUpdatedAt = new Date().toISOString();
    }),
    setQuantity: (category, quantity) => set((state) => {
        if (quantity <= 0) {
            delete state.items[category];
            delete state.quantities[category];
        }
        else {
            state.quantities[category] = normaliseQuantity(quantity);
        }
        state.lastUpdatedAt = new Date().toISOString();
    }),
    clearBuild: () => set((state) => {
        state.items = {};
        state.quantities = {};
        state.lastUpdatedAt = new Date().toISOString();
    }),
    setBuildName: (name) => set((state) => {
        state.buildName = name;
    }),
    setUseCase: (useCase) => set((state) => {
        state.useCase = useCase;
    }),
    setBudget: (budget) => set((state) => {
        state.budget = Math.max(0, budget);
    }),
    syncCataloguePrices: (catalogue) => set((state) => {
        const byId = new Map((catalogue ?? []).map((component) => [component.id, component]));
        let changed = false;
        for (const [category, selected] of Object.entries(state.items)) {
            const current = byId.get(selected?.id);
            if (!current || current.category !== category)
                continue;
            const previousSignature = JSON.stringify([selected.price, selected.stockStatus, selected.priceIsStale, selected.storeLinks]);
            const nextSignature = JSON.stringify([current.price, current.stockStatus, current.priceIsStale, current.storeLinks]);
            if (previousSignature === nextSignature)
                continue;
            state.items[category] = { ...selected, ...current };
            changed = true;
        }
        if (changed)
            state.lastUpdatedAt = new Date().toISOString();
    }),
    hydrateFromSelection: (selection, name, quantities = {}) => set((state) => {
        state.items = selection;
        state.quantities = Object.fromEntries(Object.keys(selection).map((category) => [
            category,
            normaliseQuantity(quantities?.[category] ?? 1),
        ]));
        if (name)
            state.buildName = name;
        state.lastUpdatedAt = new Date().toISOString();
    }),
})), {
    name: 'nexus-build',
    version: 1,
    storage: createJSONStorage(() => localStorage),
    // Only the user's data is persisted — never actions.
    partialize: (state) => ({
        buildName: state.buildName,
        useCase: state.useCase,
        budget: state.budget,
        items: state.items,
        quantities: state.quantities,
        lastUpdatedAt: state.lastUpdatedAt,
    }),
}));
/* -------------------------------------------------------------------------- */
/*  Selectors — derived values (kept pure so they work with useMemo too)       */
/* -------------------------------------------------------------------------- */
/**
 * Derived build totals.
 *
 * Deliberately subscribes to three PRIMITIVE slices instead of running one
 * selector that returns a tuple/object. React 18's dev `useSyncExternalStore`
 * calls `getSnapshot` during the passive-effect phase and rejects a fresh
 * object/array reference, which throws "Maximum update depth exceeded".
 * Everything derived from them is computed in the hook body, so the snapshot
 * stays referentially stable.
 */
export function useBuildTotals() {
    const items = useBuildStore((state) => state.items);
    const quantities = useBuildStore((state) => state.quantities);
    return calculateBuildTotals(items, quantities);
}
