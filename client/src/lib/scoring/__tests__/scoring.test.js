import { describe, expect, it } from 'vitest';
import { calculateBuildScore, valueScore } from '@/lib/scoring/buildScore';
import { selectBudgetBalancedCandidates } from '@/lib/scoring/candidateShortlist';
import { fallbackBuild } from '@/lib/scoring/fallbackBuild';
import { estimateFps, estimatePerformanceFromParts } from '@/lib/performance/estimator';
import { estimatePerformanceScore } from '@/lib/performanceTier';
import { parseGoogleApiError } from '@/services/ai/providers/googleError';
import { probeModels } from '@/services/ai/models';
import { toNeutralMessages } from '@/services/ai/translate';
import { AIError, toAIError } from '@/lib/aiError';

const component = (id, price, performanceScore, stockStatus = 'in_stock', extra = {}) => ({
    id,
    category: 'gpu',
    price,
    currency: 'EGP',
    performanceScore,
    stockStatus,
    ...extra,
});

describe('valueScore', () => {
    it('anchors 90 performance at 100,000 EGP to 100', () => {
        expect(valueScore(90, 100_000, 'EGP')).toBe(100);
        expect(valueScore(90, 200_000, 'EGP')).toBe(50);
    });
    it('rejects non-EGP and invalid inputs', () => {
        expect(valueScore(90, 100_000, 'USD')).toBe(0);
        expect(valueScore(0, 100_000)).toBe(0);
        expect(valueScore(90, 0)).toBe(0);
    });
});

describe('calculateBuildScore', () => {
    const items = {
        cpu: component('cpu-1', 12_000, 80, 'in_stock', { category: 'cpu', powerDrawWatts: 65 }),
        gpu: component('gpu-1', 30_000, 85, 'in_stock', { powerDrawWatts: 220 }),
        motherboard: component('mb-1', 8_000, 70, 'in_stock', { category: 'motherboard', specs: { m2Slots: 2, maxRam: 128 } }),
        ram: component('ram-1', 4_000, 65, 'in_stock', { category: 'ram' }),
        storage: component('ssd-1', 4_000, 70, 'in_stock', { category: 'storage' }),
        psu: component('psu-1', 5_000, 60, 'in_stock', { category: 'psu', specs: { wattage: 850 } }),
        case: component('case-1', 3_000, 55, 'in_stock', { category: 'case', specs: { maxGpuLength: 340 } }),
    };
    it('returns five explainable sub-scores and a bounded total', () => {
        const score = calculateBuildScore({
            items,
            compatibility: { errors: [], warnings: [], unverified: [] },
            totalPrice: 66_000,
            totalWatts: 285,
            useCase: 'gaming',
            budget: 70_000,
        });
        expect(score.total).toBeGreaterThan(0);
        expect(score.total).toBeLessThanOrEqual(100);
        expect(Object.keys(score.breakdown).sort()).toEqual([
            'compatibility', 'efficiency', 'performance', 'upgradability', 'value',
        ]);
    });
    it('penalises confirmed compatibility errors', () => {
        const clean = calculateBuildScore({ items, compatibility: { errors: [], warnings: [] }, totalPrice: 66_000, totalWatts: 285 });
        const broken = calculateBuildScore({ items, compatibility: { errors: [{ ruleKey: 'x' }], warnings: [] }, totalPrice: 66_000, totalWatts: 285 });
        expect(broken.breakdown.compatibility).toBeLessThan(clean.breakdown.compatibility);
    });
});

describe('selectBudgetBalancedCandidates', () => {
    const rows = [
        component('placeholder-one', 1, 100),
        component('budget-1', 1_500, 20),
        component('budget-2', 2_000, 25),
        component('budget-3', 2_500, 30),
        component('mid-1', 5_000, 60),
        component('mid-2', 6_000, 65),
        component('high-1', 18_000, 98),
        component('high-2', 19_000, 99),
        component('limited-cheap', 1_200, 15, 'limited'),
        component('unknown-cheap', 1_100, 12, 'unknown'),
        component('sold-out', 500, 100, 'out_of_stock'),
        component('over-budget', 20_001, 100),
    ];
    it('keeps affordable and high-performance rows within the cap', () => {
        const ids = selectBudgetBalancedCandidates(rows, 20_000, 8).map((row) => row.id);
        expect(ids).toContain('budget-1');
        expect(ids).toContain('high-2');
        expect(ids).toContain('limited-cheap');
        expect(ids).not.toContain('placeholder-one');
        expect(ids).not.toContain('sold-out');
        expect(ids).not.toContain('over-budget');
        expect(ids.length).toBeLessThanOrEqual(8);
    });
    it('returns nothing for a zero budget', () => {
        expect(selectBudgetBalancedCandidates(rows, 0, 8)).toEqual([]);
    });
    it('drops placeholder prices', () => {
        const result = selectBudgetBalancedCandidates([
            component('bad', 1, 100),
            component('good', 15_000, 70),
        ], 30_000);
        expect(result.map((row) => row.id)).toEqual(['good']);
    });
});

describe('fallbackBuild', () => {
    const catalogue = [
        component('cpu-1', 12_000, 80, 'in_stock', { category: 'cpu' }),
        component('gpu-1', 30_000, 85, 'in_stock', { category: 'gpu' }),
        component('mb-1', 8_000, 70, 'in_stock', { category: 'motherboard' }),
        component('ram-1', 4_000, 65, 'in_stock', { category: 'ram' }),
        component('ssd-1', 4_000, 70, 'in_stock', { category: 'storage' }),
        component('psu-1', 5_000, 60, 'in_stock', { category: 'psu' }),
        component('case-1', 3_000, 55, 'in_stock', { category: 'case' }),
    ];
    it('returns real ids and a complete total', () => {
        const result = fallbackBuild({ budget: 80_000, useCase: 'gaming' }, catalogue);
        expect(result.items.length).toBeGreaterThanOrEqual(6);
        expect(result.priceComplete).toBe(true);
        expect(result.source).toBe('fallback');
        const ids = new Set(catalogue.map((item) => item.id));
        for (const item of result.items)
            expect(ids.has(item.componentId)).toBe(true);
    });
});

describe('performance estimator', () => {
    it('scales down with resolution and returns zero without parts', () => {
        const base = estimateFps({ gpuScore: 90, cpuScore: 90, resolution: '1080p', preset: 'high' });
        const fourK = estimateFps({ gpuScore: 90, cpuScore: 90, resolution: '4k', preset: 'high' });
        expect(base).toBeGreaterThan(fourK);
        expect(estimateFps({ gpuScore: 0, cpuScore: 0 })).toBe(0);
        expect(estimatePerformanceFromParts({ gpu: { performanceScore: 90 }, cpu: { performanceScore: 90 } })).toBeGreaterThan(0);
    });
    it('estimates a relative tier from model names', () => {
        expect(estimatePerformanceScore('NVIDIA GeForce RTX 5090', 'gpu')).toBeGreaterThan(90);
        expect(estimatePerformanceScore('AMD Ryzen 5 7600', 'cpu')).toBeGreaterThan(0);
        expect(estimatePerformanceScore('Generic part', 'case')).toBeGreaterThan(0);
    });
});

describe('parseGoogleApiError', () => {
    it('reads RetryInfo, the quota model and the header fallback', () => {
        const parsed = parseGoogleApiError({
            error: {
                message: 'You exceeded your current quota.',
                status: 'RESOURCE_EXHAUSTED',
                details: [
                    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '32s' },
                    {
                        '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
                        violations: [{ quotaId: 'GenerateRequestsPerMinute', quotaDimensions: { model: 'gemini-3.5-flash-lite' } }],
                    },
                ],
            },
        });
        expect(parsed.status).toBe('RESOURCE_EXHAUSTED');
        expect(parsed.retryAfterSeconds).toBe(32);
        expect(parsed.quotaLabels[0]).toContain('gemini-3.5-flash-lite');
        expect(parseGoogleApiError({ retryAfterSeconds: 60, error: { message: 'limit' } }).retryAfterSeconds).toBe(60);
        expect(parseGoogleApiError({ error: { message: 'slow' } }, '12').retryAfterSeconds).toBe(12);
    });
});

describe('probeModels', () => {
    it('stops at the first rate-limited model', async () => {
        const probed = [];
        const result = await probeModels('chat', async (model) => {
            probed.push(model);
            return 'rate_limited';
        });
        expect(result.rateLimited).toBe(true);
        expect(probed).toHaveLength(1);
    });
    it('returns the first healthy model', async () => {
        const result = await probeModels('chat', async (model) => (model === 'gemini-3.1-flash-lite' ? 'ok' : 'unavailable'));
        expect(result.rateLimited).toBe(false);
        expect(result.model).toBe('gemini-3.1-flash-lite');
    });
});

describe('toNeutralMessages', () => {
    it('groups parallel tool results into one turn and preserves ids', () => {
        const modelTurn = {
            role: 'model',
            parts: [
                { functionCall: { name: 'list_components', args: { category: 'cpu' }, id: 'cpu-call' } },
                { functionCall: { name: 'list_components', args: { category: 'gpu' }, id: 'gpu-call' } },
            ],
        };
        const toolTurn = {
            role: 'user',
            parts: [
                { functionResponse: { name: 'list_components', response: {}, id: 'cpu-call' } },
                { functionResponse: { name: 'list_components', response: {}, id: 'gpu-call' } },
            ],
        };
        const neutral = toNeutralMessages([{ role: 'user', parts: [{ text: 'hi' }] }, modelTurn, toolTurn]);
        const tools = neutral.filter((message) => message.role === 'tool');
        expect(tools).toHaveLength(1);
        expect(tools[0].parts.map((part) => part.functionResponse.id)).toEqual(['cpu-call', 'gpu-call']);
    });
});

describe('AIError', () => {
    it('preserves the original message and maps a 429', () => {
        const error = toAIError({ message: 'quota', status: 429 });
        expect(error).toBeInstanceOf(AIError);
        expect(error.code).toBe('rate_limited');
        expect(error.message).toBe('quota');
    });
});
