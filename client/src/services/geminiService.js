/**
 * Stable service surface for the AI pages.
 *
 * Re-exporting keeps the pages from importing three deep paths, and gives a
 * single place to change if an agent is split later.
 */
export { geminiClient, testAiConnection } from './ai/client';
export { generateBuild } from './buildAgent';
export { askAdvisor } from './advisorAgent';
export { diagnoseBuild } from './buildDoctor';
export { estimateBuildFps } from './performanceAi';
