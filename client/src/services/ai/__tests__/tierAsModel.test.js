import { afterEach, describe, expect, it, vi } from 'vitest';
/**
 * A tier name is not a model id.
 *
 * Measured on /builder/ai: every generation asked for
 * `models/quality:generateContent` (three rounds, three 404s) because the build
 * agent passed `model: 'quality'` next to `tier: 'quality'`, and the provider
 * used `model` literally. The AI path died on all three rounds and the page
 * silently fell back to the rule-based builder.
 */
afterEach(() => {
    vi.unstubAllGlobals();
});

const OK_BODY = { candidates: [{ content: { role: 'model', parts: [{ text: 'ok' }] } }] };

describe('a tier name passed as `model`', () => {
    it('is resolved through the tier route instead of being sent as a model', async () => {
        const calls = [];
        vi.stubGlobal('fetch', vi.fn(async (url) => {
            calls.push(String(url));
            return new Response(JSON.stringify(OK_BODY), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }));
        const { generate } = await import('@/services/ai/providers/geminiProvider');
        await generate({
            tier: 'quality',
            model: 'quality',
            contents: [{ role: 'user', parts: [{ text: 'pick parts' }] }],
        });
        expect(calls).toHaveLength(1);
        expect(calls[0]).toContain('/models/gemini-');
        expect(calls[0]).not.toContain('/models/quality');
    });
    it('still sends an explicit model id unchanged', async () => {
        const calls = [];
        vi.stubGlobal('fetch', vi.fn(async (url) => {
            calls.push(String(url));
            return new Response(JSON.stringify(OK_BODY), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }));
        const { generate } = await import('@/services/ai/providers/geminiProvider');
        await generate({
            tier: 'chat',
            model: 'gemini-3.6-flash',
            contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
        });
        expect(calls[0]).toContain('/models/gemini-3.6-flash');
    });
});

describe('tool calling config', () => {
    /**
     * Google: "Please set allowed_function_names only when function calling mode
     * is ANY." The build agent sent AUTO plus the allowed list on every round, so
     * each generation died with 400 before the first tool ran.
     */
    it('drops allowedFunctionNames unless the mode is ANY', async () => {
        const bodies = [];
        vi.stubGlobal('fetch', vi.fn(async (url, init) => {
            bodies.push(JSON.parse(init.body));
            return new Response(JSON.stringify(OK_BODY), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }));
        const { generate } = await import('@/services/ai/providers/geminiProvider');
        await generate({
            tier: 'quality',
            contents: [{ role: 'user', parts: [{ text: 'pick parts' }] }],
            toolConfig: { functionCallingConfig: { mode: 'AUTO', allowedFunctionNames: ['list_components'] } },
        });
        expect(bodies[0].toolConfig.functionCallingConfig.allowedFunctionNames).toBeUndefined();
        expect(bodies[0].toolConfig.functionCallingConfig.mode).toBe('AUTO');
    });
    it('keeps allowedFunctionNames when the mode is ANY', async () => {
        const bodies = [];
        vi.stubGlobal('fetch', vi.fn(async (url, init) => {
            bodies.push(JSON.parse(init.body));
            return new Response(JSON.stringify(OK_BODY), { status: 200, headers: { 'Content-Type': 'application/json' } });
        }));
        const { generate } = await import('@/services/ai/providers/geminiProvider');
        await generate({
            tier: 'quality',
            contents: [{ role: 'user', parts: [{ text: 'pick parts' }] }],
            toolConfig: { functionCallingConfig: { mode: 'ANY', allowedFunctionNames: ['list_components'] } },
        });
        expect(bodies[0].toolConfig.functionCallingConfig.allowedFunctionNames).toEqual(['list_components']);
    });
});
