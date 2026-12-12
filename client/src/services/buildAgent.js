import { isEligibleForBuild } from '@/lib/partEligibility';
import { calculateBuildTotals } from '@/lib/buildTotals';
import { fallbackBuild } from '@/lib/scoring/fallbackBuild';
import { parseBuildConstraints, unmetConstraints } from '@/lib/buildConstraints';
import { BUILD_ORDER, ESSENTIAL_CATEGORIES } from '@/lib/navigation';
import { evaluateCompatibility } from '@/lib/compatibility/engine';
import { geminiClient } from './ai/client';
import { createToolExecutor } from './aiTools';
import {
    BUILD_TOOLS,
    buildRecoveryPrompt,
    buildSystemPrompt,
    buildUserPrompt,
} from './prompts/buildGenerator';

export const MAX_TOOL_ROUNDS = 4;
export const MAX_OUTPUT_TOKENS = 8_192;
const MAX_TOOL_CALLS = 4;

/** Transport/quota failures must not consume the remaining AI attempts. */
const TERMINAL_ERRORS = ['rate_limited', 'unauthorized', 'not_configured', 'network', 'upstream_timeout'];

const FINALIZE_SCHEMA = {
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
};

function appendUserText(contents, text) {
    const last = contents[contents.length - 1];
    if (last?.role === 'user'
        && Array.isArray(last.parts)
        && last.parts.length > 0
        && last.parts.every((part) => typeof part?.text === 'string')) {
        last.parts.push({ text });
        return;
    }
    contents.push({ role: 'user', parts: [{ text }] });
}

function parseFinalizeJson(text) {
    const raw = String(text ?? '').trim();
    if (!raw)
        return null;
    const fenced = /^```(?:json)?\s*([\s\S]*?)```$/i.exec(raw);
    const body = (fenced?.[1] ?? raw).trim();
    try {
        return JSON.parse(body);
    }
    catch {
        return null;
    }
}

function functionCalls(parts) {
    return (parts ?? [])
        .filter((part) => part?.functionCall?.name)
        .map((part) => ({
            name: part.functionCall.name,
            args: part.functionCall.args ?? {},
            id: part.functionCall.id ?? null,
        }));
}

function normaliseSelection(payload, executor) {
    const selection = {};
    const rawItems = Array.isArray(payload?.items) ? payload.items : [];
    if (rawItems.length) {
        for (const item of rawItems) {
            const component = executor.getComponent(item?.componentId);
            if (!component || component.category !== item?.category)
                continue;
            if (component.stockStatus === 'out_of_stock')
                continue;
            // A model can return the cheapest id it saw in a category; if that id is
            // a fan tray or a case fan it cannot fill the slot. See partEligibility.
            if (!isEligibleForBuild(component))
                continue;
            selection[component.category] = component;
        }
        return selection;
    }
    for (const [category, id] of Object.entries(payload ?? {})) {
        const component = executor.getComponent(id);
        if (component && component.category === category && component.stockStatus !== 'out_of_stock'
            && isEligibleForBuild(component))
            selection[category] = component;
    }
    return selection;
}

function toItems(selection) {
    return BUILD_ORDER
        .filter((category) => selection?.[category])
        .map((category) => ({ category, componentId: selection[category].id, quantity: 1 }));
}

function buildResult(result, meta = {}) {
    const selection = result.selection ?? {};
    const chosen = BUILD_ORDER
        .map((category) => selection[category])
        .filter((component) => Boolean(component) && component.stockStatus !== 'out_of_stock');
    const totals = calculateBuildTotals(chosen);
    return {
        name: result.name ?? '',
        explanation: result.explanation ?? '',
        items: toItems(selection),
        selection,
        source: meta.source ?? 'ai',
        toolBreakdown: meta.toolBreakdown ?? {},
        recovery: meta.recovery ?? '',
        ...totals,
    };
}

async function selectBuildFromSnapshot(req, executor, attempt) {
    const snapshot = await executor.getFinalisationSnapshot(req.budget);
    const catalogueText = JSON.stringify(snapshot);
    const prompt = buildRecoveryPrompt(req, catalogueText);
    const base = {
        tier: 'quality',
        systemInstruction: buildSystemPrompt(),
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        thinkingLevel: 'MEDIUM',
        signal: req.signal,
    };
    let result;
    if (attempt === 0) {
        result = await geminiClient.structured({ ...base, responseSchema: FINALIZE_SCHEMA });
    }
    else {
        result = await geminiClient.generate(base);
    }
    const payload = result.json ?? parseFinalizeJson(result.text);
    if (!payload)
        throw new Error('invalid_selection_json');
    return {
        selection: normaliseSelection(payload, executor),
        payload,
        text: result.text,
    };
}

async function runToolLoop(request, executor, options, toolBreakdown) {
    /**
     * The model starts from the budget-banded shortlist instead of an empty
     * catalogue: the first prompt carries one row per candidate per slot, and
     * the tools are there to go beyond it, not to discover it.
     */
    const shortlist = await executor.firstPromptShortlist();
    const shortlistText = JSON.stringify(shortlist);
    const contents = [{ role: 'user', parts: [{ text: buildUserPrompt(request, shortlistText) }] }];
    if (request.refinement)
        appendUserText(contents, request.refinement);

    let forceCatalogue = false;
    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
        const result = await geminiClient.generate({
            tier: 'quality',
            systemInstruction: buildSystemPrompt(),
            contents,
            tools: BUILD_TOOLS,
            /**
             * `allowedFunctionNames` is only legal with mode ANY.
             *
             * Google answers 400 "Please set allowed_function_names only when
             * function calling mode is ANY" — measured on /builder/ai, where the
             * agent sent AUTO plus the full allowed list and every generation
             * died on the first tool round. Restricting the tool set is what the
             * forced round wants, and that is ANY; the free rounds use AUTO and
             * send no list.
             */
            toolConfig: {
                functionCallingConfig: forceCatalogue
                    ? { mode: 'ANY', allowedFunctionNames: ['list_components'] }
                    : { mode: 'AUTO' },
            },
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            thinkingLevel: 'MEDIUM',
            signal: request.signal,
        });
        const calls = functionCalls(result.parts);
        if (calls.length === 0) {
            if (result.text)
                options.onNarration?.(result.text);
            forceCatalogue = true;
            continue;
        }

        contents.push({ role: 'model', parts: result.parts });
        const responseParts = [];
        for (const call of calls.slice(0, MAX_TOOL_CALLS)) {
            toolBreakdown[call.name] = (toolBreakdown[call.name] ?? 0) + 1;
            const output = await executor.execute(call.name, call.args);
            if (call.name === 'finalize_build' && output?.ok)
                return buildResult(output, { source: 'ai', toolBreakdown });
            responseParts.push({
                functionResponse: {
                    name: call.name,
                    response: { result: output },
                    id: call.id,
                },
            });
        }
        contents.push({ role: 'user', parts: responseParts });
    }
    return null;
}

async function recoverWithForcedFinalisation(request, executor, options, issue) {
    const snapshot = await executor.getFinalisationSnapshot(request.budget);
    const catalogueText = JSON.stringify(snapshot);
    const prompt = [
        'FINALISATION RECOVERY OVERRIDE',
        'AUTHORITATIVE RECOVERY CATALOGUE',
        buildRecoveryPrompt(request, catalogueText),
    ].join('\n');
    const result = await geminiClient.generate({
        tier: 'quality',
        systemInstruction: buildSystemPrompt(),
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        tools: BUILD_TOOLS,
        toolConfig: { functionCallingConfig: { mode: 'ANY', allowedFunctionNames: ['finalize_build'] } },
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        thinkingLevel: 'MEDIUM',
        signal: request.signal,
    });
    if (result.text)
        options.onNarration?.(result.text);
    const call = functionCalls(result.parts).find((item) => item.name === 'finalize_build');
    if (!call)
        throw new Error('missing_finalize_build');
    const finalized = await executor.finalizeBuild(call.args);
    if (!finalized.ok)
        throw new Error('invalid_finalize_build');
    return buildResult(finalized, { source: 'ai', recovery: issue, toolBreakdown: {} });
}

/**
 * Generate a build.
 *
 * Order of attempts: complete structured selection → tool loop → previously
 * validated selection → forced finalisation → deterministic fallback. The user
 * always gets a valid build, and the response says which path produced it.
 */
/**
 * Total time the AI path may take before the rule-based build is returned.
 *
 * Ahmed's rule: he does not mind waiting, as long as the answer is right and a
 * build always comes back. The deadline is therefore generous, but it exists:
 * with three models answering 503 and a 55 s proxy deadline each, an unbounded
 * run sat on "Designing your build…" for minutes and then produced nothing. At
 * the deadline the deterministic builder answers immediately, labelled as such.
 */
export const AI_BUDGET_MS = 180_000;

export async function generateBuild(request, options = {}) {
    const executor = createToolExecutor({
        catalogue: options.catalogue ?? null,
        rules: options.rules ?? null,
        build: options.build ?? null,
        budget: request.budget,
        useCase: request.useCase,
        notes: request.notes ?? '',
    });
    const toolBreakdown = {};
    let recoveryIssue = '';

    // One clock for every attempt: the structured selection, the tool loop and
    // the forced finalisation share the same budget, so a slow first step cannot
    // leave the later ones with no time and no result.
    const budgetSignal = AbortSignal.timeout(AI_BUDGET_MS);
    const req = {
        ...request,
        signal: request.signal ? AbortSignal.any([request.signal, budgetSignal]) : budgetSignal,
    };
    const budgetSpent = () => (budgetSignal.aborted ? 'ai_budget_exceeded' : '');

    try {
        const initialSelection = await selectBuildFromSnapshot(req, executor, 0);
        if (initialSelection && Object.keys(initialSelection.selection).length >= ESSENTIAL_CATEGORIES.length) {
            const finalized = await executor.finalizeBuild({
                items: toItems(initialSelection.selection),
                name: initialSelection.payload?.name,
                explanation: initialSelection.payload?.explanation,
            });
            if (finalized.ok)
                return buildResult(finalized, { source: 'ai', toolBreakdown });
            recoveryIssue = 'initial_selection_rejected';
        }
    }
    catch (error) {
        recoveryIssue = budgetSpent() || error.message;
        if (TERMINAL_ERRORS.includes(error?.code) || budgetSpent())
            return fallbackResult(req, options, executor, recoveryIssue, toolBreakdown);
    }

    try {
        const loopResult = await runToolLoop(req, executor, options, toolBreakdown);
        if (loopResult)
            return loopResult;
    }
    catch (error) {
        recoveryIssue = budgetSpent() || error.message;
        if (TERMINAL_ERRORS.includes(error?.code) || budgetSpent())
            return fallbackResult(req, options, executor, recoveryIssue, toolBreakdown);
    }

    const validated = executor.getValidatedSelections();
    if (validated.length > 0) {
        const last = validated[validated.length - 1];
        return buildResult(
            { ok: true, selection: last.selection, name: '', explanation: '' },
            { source: 'ai', recovery: recoveryIssue, toolBreakdown },
        );
    }

    if (!budgetSpent()) {
        try {
            const forced = await recoverWithForcedFinalisation(req, executor, options, recoveryIssue);
            if (forced)
                return forced;
        }
        catch (error) {
            recoveryIssue = budgetSpent() || error.message;
        }
    }

    return fallbackResult(req, options, executor, budgetSpent() || recoveryIssue, toolBreakdown);
}

async function fallbackResult(request, options, executor, recoveryIssue, toolBreakdown) {
    const catalogue = options.catalogue ?? await executor.catalogue();
    let fallback = fallbackBuild(request, catalogue);
    /**
     * A stated requirement never wins over a machine that boots.
     *
     * If honouring the notes produced a build the rule engine rejects, the
     * requirement is what gives: the build is rebuilt without the constraints and
     * the page shows what had to differ. Shipping "this build won't boot as it
     * is" because the user asked for an Intel CPU is not an acceptable answer.
     */
    try {
        const rules = options.rules ?? await executor.rules();
        const byId = new Map(catalogue.map((component) => [component.id, component]));
        const byCategory = Object.fromEntries((fallback.items ?? [])
            .map((item) => [item.category, byId.get(item.componentId)])
            .filter(([, component]) => Boolean(component)));
        const check = evaluateCompatibility(byCategory, rules);
        if (check.errors.length > 0 && request.notes) {
            fallback = fallbackBuild({ ...request, notes: '' }, catalogue);
        }
    }
    catch {
        // A failed check must not lose the build the user is waiting for.
    }
    const recovery = `recovery: ${recoveryIssue.slice(0, 220)}`.replace(/^recovery: /, '');
    return {
        ...fallback,
        source: 'fallback',
        toolBreakdown,
        recovery,
    };
}
