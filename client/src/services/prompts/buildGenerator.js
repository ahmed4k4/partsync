/**
 * Smart Builder prompt + tool contract.
 *
 * The model may only choose IDs that appear in a tool result. The system prompt
 * states that rule, and the finalisation-recovery prompt repeats it with the
 * authoritative recovery catalogue snapshot so a model that missed the tool
 * round cannot invent a part.
 */
export const BUILD_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'list_components',
        description: 'List up to 12 real catalogue candidates for one category, budget-balanced.',
        parameters: {
          type: 'OBJECT',
          properties: {
            category: {
              type: 'STRING',
              description: 'cpu, gpu, motherboard, ram, storage, psu, case or cooling',
            },
            budget: { type: 'NUMBER', description: 'The whole build budget in EGP' },
          },
          required: ['category'],
        },
      },
      {
        name: 'get_component_details',
        description: 'Return one component from the catalogue by its exact id.',
        parameters: {
          type: 'OBJECT',
          properties: { id: { type: 'STRING' } },
          required: ['id'],
        },
      },
      {
        name: 'check_compatibility',
        description: 'Run the deterministic compatibility engine on a candidate selection.',
        parameters: {
          type: 'OBJECT',
          properties: {
            items: {
              type: 'OBJECT',
              description: 'Category -> component id map.',
            },
          },
          required: ['items'],
        },
      },
      {
        name: 'get_build_score',
        description: 'Run the deterministic build score on a candidate selection.',
        parameters: {
          type: 'OBJECT',
          properties: {
            items: { type: 'OBJECT' },
            useCase: { type: 'STRING' },
          },
          required: ['items'],
        },
      },
      {
        name: 'suggest_alternatives',
        description: 'Return up to three alternatives for a category, with price and performance.',
        parameters: {
          type: 'OBJECT',
          properties: {
            category: { type: 'STRING' },
            budget: { type: 'NUMBER' },
          },
          required: ['category'],
        },
      },
      {
        name: 'finalize_build',
        description: 'Finish the build. Every id must have been returned by a tool in this run.',
        parameters: {
          type: 'OBJECT',
          properties: {
            name: { type: 'STRING' },
            explanation: { type: 'STRING' },
            items: {
              type: 'ARRAY',
              items: {
                type: 'OBJECT',
                properties: {
                  category: { type: 'STRING' },
                  componentId: { type: 'STRING' },
                  quantity: { type: 'NUMBER' },
                  reason: { type: 'STRING' },
                },
                required: ['category', 'componentId'],
              },
            },
          },
          required: ['items'],
        },
      },
    ],
  },
];

export function buildSystemPrompt() {
  return [
    'You are partsync Smart Builder, a PC-building agent for the Egyptian market.',
    'All prices are EGP. Never convert currencies and never invent a price.',
    'You must use the provided tools. Every component id in finalize_build must come from a list_components or get_component_details result in this run.',
    'Prefer in-stock parts. Exclude out_of_stock parts. Keep the total at or below the budget.',
    'Build a complete PC: cpu, motherboard, ram, storage, psu and case are essential; gpu is strongly preferred for gaming and AI.',
    'Call finalize_build exactly once when the selection is complete. Do not answer with prose instead of finalize_build.',
  ].join(' ');
}

export function buildUserPrompt(request, shortlistText = '') {
  return [
    `Budget: ${request.budget} EGP.`,
    `Use case: ${request.useCase}.`,
    request.resolution ? `Resolution: ${request.resolution}.` : '',
    Array.isArray(request.preferences) && request.preferences.length
      ? `Preferences: ${request.preferences.join(', ')}.`
      : '',
    request.notes ? `Notes: ${request.notes}` : '',
    /**
     * The candidate shortlist, per slot, already filtered by this slot's share
     * of the budget and the current catalogue. It is the starting point, not a
     * cage: the tools can still fetch more, but a pick from here is a real
     * listing at a price that fits the slot.
     */
    shortlistText
      ? 'Candidate shortlist by slot (real listings, current EGP prices). Prefer these; use the tools only to go beyond them:'
      : '',
    shortlistText,
    'Design the best complete build and finalise it.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function buildRecoveryPrompt(request, catalogueText) {
  return [
    'FINALISATION RECOVERY OVERRIDE: the tool research phase is over.',
    'Use only ids in the authoritative recovery catalogue snapshot below.',
    'Call finalize_build now with a complete build. Do not call research tools.',
    `Budget: ${request.budget} EGP. Use case: ${request.useCase}.`,
    'authoritative recovery catalogue snapshot:',
    catalogueText,
  ].join('\n');
}
