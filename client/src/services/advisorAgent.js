import { geminiClient } from './ai/client';
import { createToolExecutor } from './aiTools';
import { ADVISOR_TOOLS, buildAdvisorSystemPrompt, buildAdvisorUserPrompt } from './prompts/advisor';

const MAX_TOOL_ROUNDS = 2;
const MAX_TOOL_CALLS = 4;

function functionCalls(parts) {
    return (parts ?? [])
        .filter((part) => part?.functionCall?.name)
        .map((part) => ({
            name: part.functionCall.name,
            args: part.functionCall.args ?? {},
            id: part.functionCall.id ?? null,
        }));
}

/**
 * Streaming advisor with a bounded tool loop.
 *
 * The advisor may look up catalogue parts (at most two rounds, four calls per
 * round) and then answer in prose. It never finalises a build; the Smart Builder
 * owns that path.
 */
export async function askAdvisor({ message, build = null, catalogue = null, rules = null, history = [], onToken, signal } = {}) {
    const executor = createToolExecutor({
        catalogue,
        rules,
        build,
        budget: Number(build?.budget) || 60_000,
        useCase: build?.useCase ?? 'gaming',
    });
    const contents = [
        ...(Array.isArray(history) ? history : []),
        { role: 'user', parts: [{ text: buildAdvisorUserPrompt(message, build) }] },
    ];

    let text = '';
    let rounds = 0;

    while (rounds <= MAX_TOOL_ROUNDS) {
        const result = await geminiClient.stream({
            tier: 'chat',
            systemInstruction: buildAdvisorSystemPrompt(),
            contents,
            tools: ADVISOR_TOOLS,
            toolConfig: {
                functionCallingConfig: {
                    mode: rounds < MAX_TOOL_ROUNDS ? 'AUTO' : 'NONE',
                },
            },
            maxOutputTokens: 1_200,
            thinkingLevel: 'MINIMAL',
            onToken: (chunk) => {
                text += chunk;
                onToken?.(chunk);
            },
            signal,
        });

        const calls = functionCalls(result.parts);
        if (calls.length === 0)
            return { text, parts: result.parts, rounds };

        contents.push({ role: 'model', parts: result.parts });
        const responseParts = [];
        for (const call of calls.slice(0, MAX_TOOL_CALLS)) {
            const output = await executor.execute(call.name, call.args);
            responseParts.push({
                functionResponse: {
                    name: call.name,
                    response: { result: output },
                    id: call.id,
                },
            });
        }
        contents.push({ role: 'user', parts: responseParts });
        rounds += 1;
    }

    return { text, parts: [], rounds };
}
