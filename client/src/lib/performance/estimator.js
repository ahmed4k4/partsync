import { clamp } from '@/lib/utils';
import {
    GAME_WEIGHTS,
    PRESET_FACTORS,
    REFERENCE_CPU_SCORE,
    REFERENCE_GPU_SCORE,
    RESOLUTION_FACTORS,
} from './constants';

function scoreOf(component) {
    const score = Number(component?.performanceScore);
    return Number.isFinite(score) ? clamp(score, 0, 100) : 0;
}

/**
 * Absolute FPS estimate for a GPU/CPU pair.
 *
 * This is deliberately an estimate, not a benchmark claim. It is only used when
 * no measured `fps_benchmarks` row exists, and the UI labels it as estimated.
 */
export function estimateFps({ gpuScore, cpuScore, resolution = '1440p', preset = 'high', gameStyle = 'balanced' }) {
    const gpu = Number.isFinite(Number(gpuScore)) ? Number(gpuScore) : 0;
    const cpu = Number.isFinite(Number(cpuScore)) ? Number(cpuScore) : 0;
    if (gpu <= 0 && cpu <= 0)
        return 0;
    const resolutionFactor = RESOLUTION_FACTORS[resolution] ?? RESOLUTION_FACTORS['1440p'];
    const presetFactor = PRESET_FACTORS[preset] ?? PRESET_FACTORS.high;
    const gameFactor = GAME_WEIGHTS[gameStyle] ?? GAME_WEIGHTS.balanced;
    const gpuContribution = (gpu / REFERENCE_GPU_SCORE) * 95;
    const cpuContribution = (cpu / REFERENCE_CPU_SCORE) * 55;
    const combined = Math.min(gpuContribution, cpuContribution * 1.35);
    return Math.round(clamp(combined * resolutionFactor * presetFactor * gameFactor, 0, 480));
}

/** Estimate from a category-keyed build selection. */
export function estimatePerformanceFromParts(items, options = {}) {
    const gpu = scoreOf(items?.gpu);
    const cpu = scoreOf(items?.cpu);
    return estimateFps({ gpuScore: gpu, cpuScore: cpu, ...options });
}
