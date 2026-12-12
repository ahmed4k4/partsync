/**
 * Reference points for the deterministic scoring engines.
 *
 * Egypt is the target market, so the value curve is anchored to EGP. A build at
 * the reference performance for the reference price scores 100 on value; every
 * other point is a ratio against it. Keeping the anchors here means the score
 * cannot drift silently when a page is edited.
 */
export const REFERENCE_PERFORMANCE = 90;
export const REFERENCE_PRICE_EGP = 100_000;

/** Component weights. They sum to 1 so the total stays on the 0–100 scale. */
export const SCORE_WEIGHTS = {
    compatibility: 0.3,
    performance: 0.25,
    value: 0.2,
    efficiency: 0.15,
    upgradability: 0.1,
};

/** Use-case emphasis for the performance sub-score. */
export const PERFORMANCE_WEIGHTS = {
    gaming: { gpu: 0.6, cpu: 0.25, rest: 0.15 },
    ai: { gpu: 0.7, cpu: 0.15, rest: 0.15 },
    editing: { gpu: 0.4, cpu: 0.4, rest: 0.2 },
    programming: { gpu: 0.2, cpu: 0.5, rest: 0.3 },
    workstation: { gpu: 0.4, cpu: 0.35, rest: 0.25 },
    streaming: { gpu: 0.45, cpu: 0.35, rest: 0.2 },
};

/** Category importance when computing the upgradeability sub-score. */
export const UPGRADE_FOCUS = ['motherboard', 'psu', 'case', 'storage'];
