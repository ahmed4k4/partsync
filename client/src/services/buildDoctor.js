import { calculateBuildTotals } from '@/lib/buildTotals';
import { calculateBuildScore } from '@/lib/scoring/buildScore';
import { evaluateCompatibility } from '@/lib/compatibility/engine';
import { isValidComponentPrice } from '@/lib/offerRanking';
import { BUILD_ORDER } from '@/lib/navigation';
import { getCompatibilityRules } from './componentsService';
import { geminiClient } from './ai/client';
import { BUILD_DOCTOR_SCHEMA, buildDoctorPrompt } from './prompts/buildDoctor';

async function loadRules() {
    return await getCompatibilityRules();
}

function verdictFor(score) {
    if (score >= 85)
        return 'excellent';
    if (score >= 70)
        return 'good';
    if (score >= 50)
        return 'needs_work';
    return 'rebuild';
}

function findUpgrades({ items, catalogue, rules, useCase, budget, score, basePrice }) {
    const upgrades = [];
    for (const category of BUILD_ORDER) {
        const current = items[category];
        const currentScore = Number(current?.performanceScore ?? 0);
        for (const candidate of catalogue) {
            if (!candidate || candidate.category !== category || candidate.id === current?.id)
                continue;
            if (!isValidComponentPrice(candidate) || candidate.stockStatus === 'out_of_stock')
                continue;
            if (Number(candidate.performanceScore ?? 0) <= currentScore)
                continue;
            const nextItems = { ...items, [category]: candidate };
            const totals = calculateBuildTotals(nextItems);
            if (!totals.priceComplete)
                continue;
            const compatibility = evaluateCompatibility(nextItems, rules);
            const nextScore = calculateBuildScore({
                items: nextItems,
                compatibility,
                totalPrice: totals.totalPrice,
                totalWatts: totals.totalWatts,
                useCase,
                budget,
            });
            const gain = nextScore.total - score.total;
            if (gain <= 0)
                continue;
            const extra = totals.totalPrice - basePrice;
            const value = extra <= 0 ? gain * 10 : (gain / extra) * 1000;
            upgrades.push({
                category,
                componentId: candidate.id,
                name: candidate.name,
                price: candidate.price,
                gain,
                value: Math.round(value * 10) / 10,
            });
        }
    }
    return upgrades.sort((a, b) => b.value - a.value).slice(0, 3);
}

/**
 * Deterministic diagnosis plus an optional model-written narrative.
 *
 * The score, compatibility and upgrade deltas are computed here; the model only
 * interprets them. A build with an incomplete price is rejected before any AI
 * call because a partial total is not a diagnosis.
 */
export async function diagnoseBuild({ items = {}, useCase = 'gaming', budget = 0, catalogue = [], withNarrative = false, signal } = {}) {
    const base = calculateBuildTotals(items);
    if (!base.priceComplete) return [];
    const rules = await loadRules();
    const compatibility = evaluateCompatibility(items, rules);
    const score = calculateBuildScore({
        items,
        compatibility,
        totalPrice: base.totalPrice,
        totalWatts: base.totalWatts,
        useCase,
        budget,
    });
    const { priceComplete, invalidPriceCount } = base;
    const upgrades = findUpgrades({
        items,
        catalogue,
        rules,
        useCase,
        budget,
        score,
        basePrice: base.totalPrice,
    });

    let narrative = '';
    let strengths = [];
    let weaknesses = [];
    if (withNarrative) {
        try {
            const result = await geminiClient.structured({
                tier: 'quality',
                systemInstruction: buildDoctorPrompt({ score, compatibility, upgrades }),
                contents: [{ role: 'user', parts: [{ text: 'Diagnose this build.' }] }],
                responseSchema: BUILD_DOCTOR_SCHEMA,
                maxOutputTokens: 900,
                thinkingLevel: 'MEDIUM',
                signal,
            });
            narrative = String(result.json?.narrative ?? '');
            strengths = Array.isArray(result.json?.strengths) ? result.json.strengths : [];
            weaknesses = Array.isArray(result.json?.weaknesses) ? result.json.weaknesses : [];
        }
        catch {
            // The deterministic diagnosis is complete without the narrative.
        }
    }

    return {
        ...score,
        compatibility,
        priceComplete,
        invalidPriceCount,
        totalPrice: base.totalPrice,
        totalWatts: base.totalWatts,
        verdict: verdictFor(score.total),
        upgrades,
        narrative,
        strengths,
        weaknesses,
    };
}
