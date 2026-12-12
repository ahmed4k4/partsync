/** Relative performance constants used by the FPS estimator. */
export const RESOLUTION_FACTORS = {
    '1080p': 1,
    '1440p': 0.68,
    '4k': 0.4,
    '4K': 0.4,
};

export const PRESET_FACTORS = {
    low: 1.25,
    medium: 1,
    high: 0.82,
    ultra: 0.68,
};

export const GAME_WEIGHTS = {
    competitive: 0.75,
    balanced: 1,
    cinematic: 1.25,
};

export const REFERENCE_GPU_SCORE = 80;
export const REFERENCE_CPU_SCORE = 75;
