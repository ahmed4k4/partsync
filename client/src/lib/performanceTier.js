import { clamp } from '@/lib/utils';

const BASE_SCORE = {
    cpu: 45,
    gpu: 45,
    motherboard: 55,
    ram: 55,
    storage: 50,
    psu: 55,
    case: 50,
    cooling: 50,
};

const GPU_FAMILIES = [
    { pattern: /\b(?:rtx|geforce rtx)\s*50(90|80|70|60)\b/i, scores: { 90: 100, 80: 94, 70: 84, 60: 72 } },
    { pattern: /\b(?:rtx|geforce rtx)\s*40(90|80|70|60)\b/i, scores: { 90: 96, 80: 88, 70: 78, 60: 66 } },
    { pattern: /\b(?:rtx|geforce rtx)\s*30(90|80|70|60)\b/i, scores: { 90: 82, 80: 74, 70: 64, 60: 54 } },
    { pattern: /\b(?:rx)\s*9(070|060)\b/i, scores: { '070': 82, '060': 70 } },
    { pattern: /\b(?:rx)\s*7(900|800|700|600)\b/i, scores: { 900: 88, 800: 78, 700: 68, 600: 58 } },
];

const CPU_FAMILIES = [
    { pattern: /\bryzen\s*9\b/i, score: 96 },
    { pattern: /\bryzen\s*7\b/i, score: 86 },
    { pattern: /\bryzen\s*5\b/i, score: 74 },
    { pattern: /\bryzen\s*3\b/i, score: 58 },
    { pattern: /\bcore\s*ultra\s*9\b/i, score: 96 },
    { pattern: /\bcore\s*ultra\s*7\b/i, score: 86 },
    { pattern: /\bcore\s*ultra\s*5\b/i, score: 72 },
    { pattern: /\bi9\b/i, score: 92 },
    { pattern: /\bi7\b/i, score: 82 },
    { pattern: /\bi5\b/i, score: 70 },
    { pattern: /\bi3\b/i, score: 54 },
];

function gpuScore(name) {
    for (const family of GPU_FAMILIES) {
        const match = family.pattern.exec(name);
        if (!match)
            continue;
        const tier = match[1];
        return family.scores[tier] ?? family.scores[Number(tier)] ?? 60;
    }
    return null;
}

function cpuScore(name) {
    for (const family of CPU_FAMILIES) {
        if (family.pattern.test(name))
            return family.score;
    }
    return null;
}

/**
 * Relative tier from the model name.
 *
 * The catalogue does not carry a measured benchmark for every SKU, so this is a
 * keyword tier, not a benchmark. Callers label it as estimated.
 */
export function estimatePerformanceScore(name, category) {
    const text = String(name ?? '');
    const base = BASE_SCORE[category] ?? 50;
    if (category === 'gpu') {
        const score = gpuScore(text);
        if (score !== null)
            return clamp(score, 0, 100);
    }
    if (category === 'cpu') {
        const score = cpuScore(text);
        if (score !== null)
            return clamp(score, 0, 100);
    }
    if (category === 'ram') {
        const capacity = Number(/(\d{2,3})\s*gb/i.exec(text)?.[1] ?? 0);
        return clamp(base + Math.min(30, capacity / 2), 0, 100);
    }
    if (category === 'storage') {
        const capacity = Number(/(\d+)\s*(tb|gb)/i.exec(text)?.[1] ?? 0);
        const unit = /tb/i.test(text) ? 1000 : 1;
        const gb = capacity * unit;
        const nvme = /nvme|pcie/i.test(text) ? 18 : 0;
        return clamp(base + Math.min(22, gb / 100) + nvme, 0, 100);
    }
    if (category === 'psu') {
        const watts = Number(/(\d{3,4})\s*w/i.exec(text)?.[1] ?? 0);
        return clamp(base + Math.min(35, watts / 30), 0, 100);
    }
    return base;
}
