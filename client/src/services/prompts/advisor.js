/** Advisor prompt contract. Prose only; catalogue facts come from tools. */
export const ADVISOR_TOOLS = [
  {
    functionDeclarations: [
      {
        name: 'list_components',
        description: 'List up to 12 catalogue candidates for one category.',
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
        name: 'get_component_details',
        description: 'Return one catalogue component by id.',
        parameters: {
          type: 'OBJECT',
          properties: { id: { type: 'STRING' } },
          required: ['id'],
        },
      },
      {
        name: 'get_build',
        description: 'Return the build the user is currently editing.',
        parameters: { type: 'OBJECT', properties: {} },
      },
    ],
  },
];

export function buildAdvisorSystemPrompt() {
  return [
    'You are partsync AI Advisor, a concise PC-building expert for the Egyptian market.',
    'All prices are EGP. Recommend only parts returned by tools; never invent an id or price.',
    'Keep answers under about 180 words. Cite a part as [[component:id|Name]] when recommending it.',
    'If the user is editing a build, ground the answer in that build.',
  ].join(' ');
}

export function buildAdvisorUserPrompt(message, build) {
  const context =
    build && Object.keys(build).length
      ? `Current build: ${JSON.stringify(build)}`
      : 'No build is currently loaded.';
  return `${context}\n\nUser: ${message}`;
}
