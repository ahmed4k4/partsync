import { estimateFps } from '@/lib/performance/estimator';
import { geminiClient } from './ai/client';
import { PERF_ESTIMATOR_REQUEST, PERF_ESTIMATOR_SCHEMA, buildPerfEstimatorPrompt } from './prompts/perfEstimator';

/**
 * FPS estimate with an optional model pass.
 *
 * Measured benchmarks are the only authoritative source; this function is the
 * labelled fallback. The model is only asked when `useAi` is true and its answer
 * is clamped to a plausible range so a bad response cannot become a headline.
 */
export async function estimateBuildFps({ items = {}, game = '', resolution = '1440p', preset = 'high', useAi = false, signal } = {}) {
    const deterministic = estimateFps({
        gpuScore: items?.gpu?.performanceScore,
        cpuScore: items?.cpu?.performanceScore,
        resolution,
        preset,
    });
    if (!useAi)
        return { fps: deterministic, source: 'deterministic' };

    try {
        const result = await geminiClient.structured({
            tier: 'quality',
            systemInstruction: buildPerfEstimatorPrompt({
                gpu: items?.gpu?.name,
                cpu: items?.cpu?.name,
                game,
                resolution,
                preset,
            }),
            contents: [{ role: 'user', parts: [{ text: PERF_ESTIMATOR_REQUEST }] }],
            responseSchema: PERF_ESTIMATOR_SCHEMA,
            maxOutputTokens: 200,
            thinkingLevel: 'MINIMAL',
            signal,
        });
        const fps = Number(result.json?.fps);
        if (!Number.isFinite(fps) || fps <= 0)
            return { fps: deterministic, source: 'deterministic' };
        return { fps: Math.round(Math.min(480, fps)), source: 'ai' };
    }
    catch {
        return { fps: deterministic, source: 'deterministic' };
    }
}
