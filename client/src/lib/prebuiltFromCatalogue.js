// TEAM P04 | STEP P04-042 | Review this file, then remove this marker only.
import { calculateBuildTotals } from '@/lib/buildTotals';
import i18n from '@/i18n';
import { fallbackBuild } from '@/lib/scoring/fallbackBuild';
import { evaluateCompatibility } from '@/lib/compatibility/engine';
import { calculateBuildScore } from '@/lib/scoring/buildScore';
// import { USE_CASE_MAP } from '@/lib/constants';
/**
 * Three configurations that answer the three questions this page gets: "cheapest
 * build that games", "the balanced one", "the no-compromise one".
 */
const PREBUILT_SPECS = [
    {
        id: 'prebuilt-starter',
        slug: 'starter-1080p-gaming',
        useCase: 'gaming',
        budget: 45_000,
        resolution: '1080p',
        nameKey: 'prebuilt.configs.starter.name',
        descriptionKey: 'prebuilt.configs.starter.description',
    },
    {
        id: 'prebuilt-balanced',
        slug: 'balanced-1440p-gaming',
        useCase: 'gaming',
        budget: 95_000,
        resolution: '1440p',
        nameKey: 'prebuilt.configs.balanced.name',
        descriptionKey: 'prebuilt.configs.balanced.description',
    },
    {
        id: 'prebuilt-flagship',
        slug: 'flagship-4k-gaming',
        useCase: 'gaming',
        budget: 250_000,
        resolution: '4k',
        nameKey: 'prebuilt.configs.flagship.name',
        descriptionKey: 'prebuilt.configs.flagship.description',
    },
];
const EMPTY_BREAKDOWN = {
    compatibility: 0,
    performance: 0,
    value: 0,
    efficiency: 0,
    upgradability: 0,
};
function toBuild(spec, catalogue, rules, language) {
    /**
     * Names and descriptions come from the i18n catalogue, not from a literal.
     *
     * `check-i18n` and `audit-i18n-strings` both fail the build on user-visible
     * English in `src/`, and a configuration's title is as user-visible as a button
     * label. The language is used for the i18next instance, so a language switch
     * re-generates rather than leaving one card in the old language.
     */
    const translate = (key) => i18n.getFixedT(language)(key);
    const response = fallbackBuild({
        budget: spec.budget,
        currency: 'EGP',
        useCase: spec.useCase,
        resolution: spec.resolution,
        notes: '',
        preferences: [],
    }, catalogue);
    const items = response.items
        .map((item) => catalogue.find((component) => component.id === item.componentId))
        .filter((component) => Boolean(component));
    // An empty or partial build is not worth showing: a configuration that cannot
    // be completed from live stock would advertise a PC nobody can order.
    const totals = calculateBuildTotals(items);
    if (items.length < 6 || totals.itemCount !== items.length)
        return null;
    // …and neither is one with no CPU or GPU: without them the price and the power
    // figure describe a box of accessories, not a PC.
    const hasCompute = items.some((item) => item.category === 'cpu') && items.some((item) => item.category === 'gpu');
    if (!hasCompute)
        return null;
    const byCategory = Object.fromEntries(items.map((item) => [item.category, item]));
    const totalPrice = totals.totalPrice;
    /**
     * Peak draw comes from the parts that DRAW: CPU, GPU and (a little) everything
     * else. A case, PSU or cooler has no `tdp`, so summing `powerDrawWatts` over
     * every part reported "0 W" for a real build — measured on /prebuilt, where all
     * three configurations showed 0 W next to a 175,000 EGP price.
     */
    const totalWatts = totals.totalWatts;
    /**
     * A build whose parts carry no power figures must not claim "0 W".
     *
     * The catalogues' power values are INFERRED (`lib/specInference`): a CPU and a
     * GPU always resolve to a TDP, but a board, drive or case has none by design,
     * so a build of only those parts really is ~0 W. When CPU or GPU is missing
     * from the resolved items the figure is unknown, not zero — the card then
     * shows nothing rather than a misleading number.
     */
    const hasPowerSource = items.some((item) => (item.category === 'cpu' || item.category === 'gpu') && (item.powerDrawWatts ?? 0) > 0);
    const compatibility = evaluateCompatibility(byCategory, rules);
    /**
     * A configuration is only recommended when the engine finds no open conflict.
     *
     * The page promises builds "verified against the compatibility rules", and
     * every part row carried a "Verified fit" badge while the same page showed a
     * compatibility score of 3/100 and a build that could not boot (a PSU in the
     * motherboard slot, no case, no CPU cooler). A build that does not pass the
     * rules is not a recommendation: it is dropped, and the page shows fewer
     * configurations instead of a broken one.
     */
    if (compatibility.errors.length > 0)
        return null;
    const score = calculateBuildScore({
        items: byCategory,
        compatibility,
        totalPrice,
        totalWatts,
        useCase: spec.useCase,
    });
    return {
        id: spec.id,
        name: translate(spec.nameKey),
        slug: spec.slug,
        description: translate(spec.descriptionKey),
        useCase: spec.useCase,
        totalPrice: Math.round(totalPrice),
        priceIsStale: items.some((item) => item.priceIsStale === true),
        totalPowerWatts: hasPowerSource ? totalWatts + Math.round(items.length * 5) : 0,
        buildScore: score.total,
        scoreBreakdown: score.breakdown ?? EMPTY_BREAKDOWN,
        // Per-part status for the detail page: the badge is read from this, not assumed.
        compatibility: {
            errors: compatibility.errors,
            warnings: compatibility.warnings,
            unverified: compatibility.unverified ?? [],
        },
        isPublic: true,
        componentIds: items.map((item) => item.id),
        createdAt: new Date().toISOString(),
    };
}
/**
 * The three configurations, resolved against the current catalogue.
 *
 * Pure and cheap (three fallback runs over an in-memory array), so the page
 * memoises it rather than caching it.
 */
export function buildPrebuilts(catalogue, rules, language) {
    if (catalogue.length === 0)
        return [];
    return PREBUILT_SPECS.map((spec) => toBuild(spec, catalogue, rules, language)).filter((build) => build !== null);
}
/**
 * Configurations resolve fully or not at all.
 *
 * A partial build would advertise a PC nobody can order: the page promises that
 * every part is in stock, and that promise is checked here rather than assumed.
 */
export function isBuildable(build, catalogue) {
    const ids = new Set(catalogue.map((component) => component.id));
    return build.componentIds.length >= 6 && build.componentIds.every((id) => ids.has(id));
}
