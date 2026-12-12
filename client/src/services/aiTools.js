import { loadCatalogueForAI } from '@/hooks/useComponents';
import { calculateBuildScore } from '@/lib/scoring/buildScore';
import { selectBudgetBalancedCandidates } from '@/lib/scoring/candidateShortlist';
import { parseBuildConstraints, vendorAllows, requiredIdsFor } from '@/lib/buildConstraints';
import { evaluateCompatibility } from '@/lib/compatibility/engine';
import { BUILD_ORDER, ESSENTIAL_CATEGORIES } from '@/lib/navigation';
import { getCompatibilityRules } from '@/services/componentsService';

const CANDIDATES_PER_CATEGORY = 12;

const defaultCatalogueLoader = (category) => loadCatalogueForAI(category);

/**
 * The specs a slot decision actually needs, per category.
 *
 * The recovery prompt used to embed the whole component: a full retailer title
 * (often 150 characters of marketing) plus the entire inferred spec object,
 * including scrape bookkeeping. Ten of those per category is a large request for
 * no extra information: the model picks by socket, memory generation, wattage,
 * length and clearance. Everything else is noise that costs latency and makes
 * the request likelier to fail.
 */
const PROMPT_SPEC_KEYS = {
    cpu: ['socket', 'ramType', 'tdp', 'cores'],
    motherboard: ['socket', 'ramType', 'formFactor', 'm2Slots'],
    gpu: ['tdp', 'length', 'recommendedPsu', 'vram'],
    ram: ['type', 'capacity', 'sticks', 'speed'],
    storage: ['type', 'interface', 'capacity'],
    psu: ['wattage', 'efficiency', 'pcieConnectors'],
    case: ['formFactorSupport', 'maxGpuLength', 'maxCoolerHeight'],
    cooling: ['type', 'tdpRating', 'socketSupport', 'height'],
};

const NAME_LIMIT = 70;

function compact(component) {
    const keys = PROMPT_SPEC_KEYS[component.category] ?? [];
    const specs = {};
    for (const key of keys) {
        const value = component?.specs?.[key];
        if (value === undefined || value === null || value === '')
            continue;
        specs[key] = value;
    }
    const name = String(component.name ?? '');
    return {
        id: component.id,
        name: name.length > NAME_LIMIT ? `${name.slice(0, NAME_LIMIT - 1)}…` : name,
        price: component.price,
        performanceScore: component.performanceScore,
        stockStatus: component.stockStatus,
        specs,
    };
}

/**
 * The only bridge between the model and the application.
 *
 * Every catalogue read is bounded and budget-balanced, every compatibility and
 * score call goes through the deterministic engines, and finalisation is checked
 * against what this run actually exposed. The model cannot name a part it has
 * not seen.
 */
class ToolExecutor {
    constructor({ catalogue = null, rules = null, build = null, budget = 60_000, useCase = 'gaming', notes = '', getCatalogue = defaultCatalogueLoader } = {}) {
        this.budget = budget;
        this.useCase = useCase;
        this.notes = notes;
        this.build = build ?? {};
        this.getCatalogue = getCatalogue;
        this.providedCatalogue = catalogue;
        this.providedRules = rules;
        this.rulesPromise = null;
        this.categoryCache = new Map();
        this.seen = new Map();
        this.seenCategories = new Map();
        this.validatedSelections = [];
        this.lastScore = null;
        this.lastCompatibility = null;
    }

    async rules() {
        if (this.providedRules)
            return this.providedRules;
        if (!this.rulesPromise)
            this.rulesPromise = getCompatibilityRules();
        return this.rulesPromise;
    }

    async catalogue(category) {
        if (this.providedCatalogue) {
            return category
                ? this.providedCatalogue.filter((component) => component.category === category)
                : this.providedCatalogue;
        }
        const key = category ?? 'all';
        if (!this.categoryCache.has(key))
            this.categoryCache.set(key, await this.getCatalogue(category));
        return this.categoryCache.get(key);
    }

    async listComponents({ category, budget = this.budget } = {}) {
        if (!category || !BUILD_ORDER.includes(category))
            return { category: category ?? null, candidates: [] };
        const perCategory = CANDIDATES_PER_CATEGORY;
        const shortlist = selectBudgetBalancedCandidates(await this.catalogue(category), budget, perCategory);
        for (const component of shortlist) {
            this.seen.set(component.id, component);
            this.seenCategories.set(category, (this.seenCategories.get(category) ?? 0) + 1);
        }
        return { category, candidates: shortlist.map(compact) };
    }

    hasSeen(id) {
        return this.seen.has(id);
    }

    getComponent(id) {
        return this.seen.get(id) ?? null;
    }

    getSeenCategoryCounts() {
        return Object.fromEntries(this.seenCategories.entries());
    }

    rememberValidatedSelection(selection, meta = {}) {
        this.validatedSelections.push({ selection: { ...selection }, meta });
    }

    getValidatedSelections() {
        return [...this.validatedSelections];
    }

    async getFinalisationSnapshot(budget, perCategory = 6) {
        const snapshot = {};
        for (const category of BUILD_ORDER) {
            const rows = await this.catalogue(category);
            const shortlist = selectBudgetBalancedCandidates(rows, budget, perCategory, {
                category,
                useCase: this.useCase,
            });
            if (shortlist.length === 0)
                continue;
            for (const component of shortlist) {
                this.seen.set(component.id, component);
                this.seenCategories.set(category, (this.seenCategories.get(category) ?? 0) + 1);
            }
            snapshot[category] = shortlist.map(compact);
        }
        return snapshot;
    }

    /**
     * The shortlist handed to the model in its FIRST prompt.
     *
     * Built once per run: the model chooses from parts already filtered by the
     * slot's price band and the current catalogue, instead of browsing the whole
     * catalogue through tool calls and landing on a GT 1030 for a gaming build.
     */
    async firstPromptShortlist(perCategory = 6) {
        if (!this.shortlistPromise)
            this.shortlistPromise = this.getFinalisationSnapshot(this.budget, perCategory);
        return this.shortlistPromise;
    }

    resolveItems(selection) {
        const byCategory = {};
        for (const [category, id] of Object.entries(selection ?? {})) {
            const component = this.getComponent(id);
            if (component && component.category === category)
                byCategory[category] = component;
        }
        return byCategory;
    }

    async checkCompatibility(items) {
        const rules = await this.rules();
        const report = evaluateCompatibility(items, rules);
        this.lastCompatibility = report;
        return report;
    }

    async getBuildScore(items, useCase = this.useCase) {
        const rules = await this.rules();
        const compatibility = this.lastCompatibility ?? evaluateCompatibility(items, rules);
        const list = Object.values(items ?? {});
        const totalPrice = list.reduce((sum, component) => sum + (Number(component?.price) || 0), 0);
        const totalWatts = list.reduce((sum, component) => sum + (Number(component?.powerDrawWatts) || 0), 0);
        const score = calculateBuildScore({
            items,
            compatibility,
            totalPrice,
            totalWatts,
            useCase,
            budget: this.budget,
        });
        this.lastScore = score;
        return { ...score, totalPrice, totalWatts };
    }

    async suggestAlternatives({ category, budget } = {}) {
        if (!category || !BUILD_ORDER.includes(category))
            return { category: category ?? null, alternatives: [] };
        const rows = await this.catalogue(category);
        const shortlist = selectBudgetBalancedCandidates(rows, budget ?? this.budget, 3);
        for (const component of shortlist)
            this.seen.set(component.id, component);
        return { category, alternatives: shortlist.map(compact) };
    }

    getBuild() {
        return this.build;
    }

    async finalizeBuild(payload) {
        const items = Array.isArray(payload?.items) ? payload.items : [];
        const selection = {};
        const rejected = [];
        for (const item of items) {
            const component = this.getComponent(item?.componentId);
            if (!component || component.category !== item?.category) {
                rejected.push(item?.componentId ?? null);
                continue;
            }
            if (component.stockStatus === 'out_of_stock') {
                rejected.push(component.id);
                continue;
            }
            selection[item.category] = component;
        }
        if (rejected.length > 0)
            return { ok: false, rejected };
        const missing = ESSENTIAL_CATEGORIES.filter((category) => !selection[category]);
        if (missing.length > 0)
            return { ok: false, rejected: [], missing };
        /**
         * The graphics card has to be the part a gaming build is built around.
         *
         * Measured on the live Smart Builder: with a 60,000 EGP gaming brief the
         * model returned a Ryzen 9 5900XT next to a GeForce GT 1030 and 64 GB of
         * RAM — compatible, real prices, and a machine nobody would buy for
         * games. The engine only judges what it is given, so the allocation rule
         * lives here: for a gaming or AI brief the GPU must carry at least a
         * quarter of the total. The deterministic builder's own gaming picks sit
         * at 40-45%, so a rejection here still leaves a correct answer.
         */
        /**
         * The user's own notes are requirements.
         *
         * "I want an Intel CPU" or "make it the SN850X" has to hold in the AI
         * build too, not only in the deterministic one; a build that quietly
         * ignores it is worse than a slower one.
         */
        const constraints = parseBuildConstraints(this.notes, await this.catalogue());
        const broken = [];
        for (const component of Object.values(selection)) {
            if (!vendorAllows(constraints, component))
                broken.push(component.category);
        }
        for (const category of BUILD_ORDER) {
            const requiredIds = requiredIdsFor(constraints, category);
            if (requiredIds.length === 0)
                continue;
            if (selection[category] && !requiredIds.includes(selection[category].id))
                broken.push(category);
        }
        if (broken.length > 0) {
            return {
                ok: false,
                rejected: [],
                missing: [],
                reason: 'notes_not_honoured',
                message: `The user's notes name a part or brand that is not in this selection (${[...new Set(broken)].join(', ')}). Honour the notes: pick the named part, or the named brand, for those slots.`,
            };
        }
        if (this.useCase === 'gaming' || this.useCase === 'ai') {
            const total = Object.values(selection).reduce((sum, component) => sum + (Number(component.price) || 0), 0);
            const gpuPrice = Number(selection.gpu?.price) || 0;
            if (total > 0 && gpuPrice / total < 0.25)
                return {
                    ok: false,
                    rejected: [],
                    missing: [],
                    reason: 'gpu_share_low',
                    message: 'The graphics card is under a quarter of the total. For a gaming build it should be the biggest single line item: pick a stronger GPU and rebalance the rest.',
                };
        }
        const score = await this.getBuildScore(selection);
        this.rememberValidatedSelection(selection, { source: 'finalize_build', score: score.total });
        return {
            ok: true,
            selection,
            score,
            name: String(payload?.name ?? '').trim(),
            explanation: String(payload?.explanation ?? '').trim(),
        };
    }

    async execute(name, args = {}) {
        switch (name) {
            case 'list_components':
                return this.listComponents(args);
            case 'get_component_details': {
                const component = this.getComponent(args.id);
                return component ? compact(component) : { error: 'unknown_component' };
            }
            case 'check_compatibility':
                return this.checkCompatibility(this.resolveItems(args.items));
            case 'get_build_score':
                return this.getBuildScore(this.resolveItems(args.items), args.useCase ?? this.useCase);
            case 'suggest_alternatives':
                return this.suggestAlternatives(args);
            case 'get_build':
                return this.getBuild();
            case 'finalize_build':
                return this.finalizeBuild(args);
            default:
                return { error: 'unknown_tool' };
        }
    }
}

/** Factory kept separate so pages/agents do not depend on the constructor shape. */
export function createToolExecutor(options) {
    return new ToolExecutor(options);
}
