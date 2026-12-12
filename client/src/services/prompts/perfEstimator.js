/** Schema for absolute FPS estimates when no measured benchmark exists. */
export const PERF_ESTIMATOR_SCHEMA = {
    type: 'OBJECT',
    properties: {
        fps: { type: 'NUMBER' },
        confidence: { type: 'STRING' },
    },
    required: ['fps'],
};

export const PERF_ESTIMATOR_REQUEST = 'Estimate the average FPS for this combination.';

export function buildPerfEstimatorPrompt({ gpu, cpu, game, resolution, preset }) {
    return [
        'Estimate average FPS for this combination.',
        'Return JSON only. Be conservative and label uncertain results.',
        `GPU: ${gpu ?? 'unknown'}; CPU: ${cpu ?? 'unknown'}; game: ${game ?? 'generic'}; resolution: ${resolution}; preset: ${preset}.`,
    ].join(' ');
}
