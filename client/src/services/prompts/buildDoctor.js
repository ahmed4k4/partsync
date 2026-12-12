/**
 * Build Doctor prompt contract.
 *
 * The doctor interprets deterministic numbers; it never recomputes a total. A
 * build with any missing/placeholder/non-EGP price is rejected before this
 * prompt runs, so the model is told explicitly: do not calculate a partial total.
 */
export function buildDoctorPrompt(build) {
  return [
    'You are partsync Build Doctor.',
    'Interpret the deterministic compatibility report, sub-scores and candidate upgrades supplied below.',
    'Do not calculate a partial total. If a price is missing, do not estimate the build price.',
    'Only recommend upgrade candidates whose ids appear in the supplied candidate list.',
    'Return concise JSON: { "verdict": string, "strengths": string[], "weaknesses": string[], "narrative": string }.',
    `Build JSON: ${JSON.stringify(build)}`,
  ].join('\n');
}

export const BUILD_DOCTOR_SCHEMA = {
  type: 'OBJECT',
  properties: {
    verdict: { type: 'STRING' },
    strengths: { type: 'ARRAY', items: { type: 'STRING' } },
    weaknesses: { type: 'ARRAY', items: { type: 'STRING' } },
    narrative: { type: 'STRING' },
  },
  required: ['verdict', 'strengths', 'weaknesses', 'narrative'],
};
