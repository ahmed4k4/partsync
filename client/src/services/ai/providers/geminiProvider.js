import { apiUrl } from '@/lib/apiBase';
import { AIError } from '@/lib/aiError';
import { isTier, modelsForTier } from '../models';
import { toGeminiContents } from '../translate';
import { parseGoogleApiError } from './googleError';

/**
 * A stream that has sent NOTHING for this long is treated as dead.
 *
 * It used to be 8 s, and it cleared only when the first TEXT token arrived.
 * Gemini 3 models think before answering, and the first text token regularly
 * lands 10-20 s after the request, so every advisor message was aborted and the
 * user saw a red `upstream_timeout` with an empty bubble. The timer is now a
 * no-activity guard, reset by any chunk the stream sends (thinking parts
 * included), and generous enough for a long thinking pass.
 */
export const FIRST_TOKEN_TIMEOUT_MS = 60_000;

const TERMINAL_CODES = new Set(['rate_limited', 'unauthorized', 'not_configured', 'network', 'upstream_timeout', 'cancelled']);

function endpointFor(model, stream) {
    const method = stream ? 'streamGenerateContent?alt=sse' : 'generateContent';
    return apiUrl(`/api/ai/v1beta/models/${model}:${method}`);
}

/**
 * Build the REST body. `toolConfig` and `thinkingConfig` are the two fields the
 * agent relies on, so they are forwarded explicitly instead of being lost in a
 * spread of an unknown options object.
 */
/**
 * `allowedFunctionNames` is only valid when the mode is ANY.
 *
 * The Gemini API rejects the combination with 400 INVALID_ARGUMENT ("Please set
 * allowed_function_names only when function calling mode is ANY"), which is
 * what every Smart Builder generation hit. The pair is stripped here so no
 * caller can reintroduce it, rather than trusting each call site to remember.
 */
function sanitiseToolConfig(toolConfig) {
    const config = toolConfig?.functionCallingConfig;
    if (!config || !Array.isArray(config.allowedFunctionNames))
        return toolConfig;
    if (String(config.mode ?? '').toUpperCase() === 'ANY')
        return toolConfig;
    const { allowedFunctionNames, ...rest } = config;
    return { ...toolConfig, functionCallingConfig: rest };
}

function buildRequestBody(req) {
    const { thinkingLevel } = req;
    const generationConfig = {
        ...(req.generationConfig ?? {}),
    };
    if (req.temperature !== undefined)
        generationConfig.temperature = req.temperature;
    if (req.maxOutputTokens !== undefined)
        generationConfig.maxOutputTokens = req.maxOutputTokens;
    if (req.responseMimeType)
        generationConfig.responseMimeType = req.responseMimeType;
    if (req.responseSchema)
        generationConfig.responseSchema = req.responseSchema;

    const body = {
        contents: toGeminiContents(req.contents ?? req.messages ?? []),
        generationConfig: {
            ...generationConfig,
            ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
        },
    };
    if (req.systemInstruction)
        body.systemInstruction = { parts: [{ text: req.systemInstruction }] };
    if (req.tools)
        body.tools = req.tools;
    if (req.toolConfig)
        body.toolConfig = sanitiseToolConfig(req.toolConfig);
    return body;
}

async function safeJson(response) {
    try {
        return await response.json();
    }
    catch {
        return null;
    }
}

async function request(model, req, stream) {
    let response;
    try {
        response = await fetch(endpointFor(model, stream), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(buildRequestBody({ ...req, model })),
            signal: req.signal,
        });
    }
    catch (error) {
        if (error?.name === 'AbortError')
            throw new AIError('cancelled', { code: 'cancelled', cause: error });
        throw new AIError(error?.message || 'network', { code: 'network', cause: error });
    }

    if (response.status === 429) {
        const payload = await safeJson(response);
        const parsed = parseGoogleApiError(payload, response.headers.get('retry-after'));
        throw new AIError(
            `Google Gemini API rate limit/quota reached: ${parsed.message || 'quota exhausted'}`,
            {
                code: 'rate_limited',
                status: 429,
                retryAfterSeconds: parsed.retryAfterSeconds,
                quotaLabels: parsed.quotaLabels,
            },
        );
    }

    if ([404, 503].includes(response.status)) {
        const upstreamIsGoogle = String(response.headers.get('x-ai-upstream') ?? '').toLowerCase() === 'google';
        throw new AIError(`model ${model} unavailable`, {
            code: upstreamIsGoogle ? 'model_unavailable' : 'upstream_error',
            status: response.status,
        });
    }

    if (response.status === 401 || response.status === 403) {
        throw new AIError('unauthorized', { code: 'unauthorized', status: response.status });
    }
    if (response.status === 503) {
        throw new AIError('not_configured', { code: 'not_configured', status: response.status });
    }
    if (!response.ok) {
        const payload = await safeJson(response);
        const parsed = parseGoogleApiError(payload);
        throw new AIError(parsed.message || `upstream ${response.status}`, {
            code: 'upstream_error',
            status: response.status,
            retryAfterSeconds: parsed.retryAfterSeconds,
            quotaLabels: parsed.quotaLabels,
        });
    }

    return response;
}

function extractParts(payload) {
    const candidate = payload?.candidates?.[0];
    const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
    const text = parts
        .map((part) => (typeof part?.text === 'string' ? part.text : ''))
        .join('');
    return { parts, text };
}

async function readSse(response, onToken, signal) {
    const reader = response.body?.getReader();
    if (!reader)
        return { parts: [], text: '' };

    const decoder = new TextDecoder();
    const firstTokenController = new AbortController();
    const timer = setTimeout(() => firstTokenController.abort(), FIRST_TOKEN_TIMEOUT_MS);
    const combined = AbortSignal.any([signal, firstTokenController.signal].filter(Boolean));

    let buffer = '';
    let text = '';
    const parts = [];
    let sawFrame = false;

    try {
        while (true) {
            if (combined.aborted)
                throw new AIError('upstream_timeout', { code: 'upstream_timeout' });
            const { done, value } = await reader.read();
            if (done)
                break;
            // Any bytes from upstream — a thinking part, a keep-alive frame, the
            // first token — prove the stream is alive, so the dead-stream guard
            // restarts instead of counting down through a long thinking pass.
            clearTimeout(timer);
            buffer += decoder.decode(value, { stream: true });
            const frames = buffer.split(/\r?\n\r?\n/);
            buffer = frames.pop() ?? '';
            for (const frame of frames) {
                for (const line of frame.split(/\r?\n/)) {
                    if (!line.startsWith('data:'))
                        continue;
                    const data = line.slice(5).trim();
                    if (!data || data === '[DONE]')
                        continue;
                    let payload;
                    try {
                        payload = JSON.parse(data);
                    }
                    catch {
                        continue;
                    }
                    const chunk = extractParts(payload);
                    sawFrame = true;
                    parts.push(...chunk.parts);
                    if (chunk.text) {
                        clearTimeout(timer);
                        text += chunk.text;
                        onToken?.(chunk.text);
                    }
                }
            }
        }
    }
    finally {
        clearTimeout(timer);
    }

    /**
     * A stream that delivered frames but no text is NOT a timeout.
     *
     * The advisor sends tools, and Gemini's first round is often a pure
     * functionCall with no text at all. Treating "no text yet" as a dead stream
     * threw `upstream_timeout` on every advisor message before the tool loop could
     * run its second round — the advisor never answered even though the model was
     * answering fine. Only a stream that produced no frame whatsoever is dead.
     */
    if (!sawFrame)
        throw new AIError('upstream_timeout', { code: 'upstream_timeout' });

    return { parts, text };
}

/**
 * Which models this request may use, in order.
 *
 * Callers used to pass `model: 'quality'` next to `tier: 'quality'`, meaning the
 * TIER. `quality` is a routing key, not a Gemini model, so every Smart Builder
 * run asked for `models/quality:generateContent`, took three 404s (one per
 * agent round) and fell back to the rule-based builder — the console errors
 * reported from /builder/ai. A tier name in `model` is now read as the tier, so
 * the same mistake cannot kill the AI path again.
 */
function modelsFor(req) {
    if (req.model && !isTier(req.model))
        return [req.model];
    return modelsForTier(req.tier ?? (isTier(req.model) ? req.model : 'chat'));
}

async function generateContent(req) {
    const response = await request(req.model, req, false);
    const payload = await safeJson(response);
    const { parts, text } = extractParts(payload);
    return { model: req.model, parts, text, raw: payload };
}

async function streamContent(req) {
    const response = await request(req.model, req, true);
    const { parts, text } = await readSse(response, req.onToken, req.signal);
    return { model: req.model, parts, text };
}

/**
 * One pass over the route is not enough when the whole route is at capacity.
 *
 * Measured on /builder/ai: the initial structured call got 503 from
 * gemini-3.8-flash, gemini-3.6-flash AND gemini-3.5-flash-lite inside the same
 * second ("This model is currently experiencing high demand"), the pass ended,
 * and the page fell back to the rule-based builder. A capacity spike clears in
 * seconds, so a 503-only failure retries the route once after a short pause.
 * Quota (429), auth and cancellation are NOT retried: they would fail again and
 * burn the user's time.
 */
const CAPACITY_RETRY_DELAYS_MS = [500, 1_500];

async function withCapacityRetry(run) {
    let lastError = null;
    for (let attempt = 0; attempt <= CAPACITY_RETRY_DELAYS_MS.length; attempt += 1) {
        try {
            return await run();
        }
        catch (error) {
            if (error?.status !== 503)
                throw error;
            lastError = error;
            const delay = CAPACITY_RETRY_DELAYS_MS[attempt];
            if (delay === undefined)
                break;
            await new Promise((resolve) => setTimeout(resolve, delay));
        }
    }
    throw lastError;
}

export function generate(req) {
    return withCapacityRetry(() => generateOnce(req));
}

export function stream(req) {
    return withCapacityRetry(() => streamOnce(req));
}

/**
 * Try the requested model, then the tier's fallback chain.
 *
 * Only a model-unavailable response (404/503 reported by the Google upstream)
 * rotates. Quota (429), auth, cancellation and network failures surface
 * immediately — retrying them burns the same quota or the user's time.
 */
async function generateOnce(req) {
    const models = modelsFor(req);
    let lastError = null;
    for (const model of models) {
        try {
            return await generateContent({ ...req, model });
        }
        catch (error) {
            lastError = error;
            if (TERMINAL_CODES.has(error?.code) || error?.status === 429)
                throw error;
            /**
             * A 400 is the model refusing THIS request, and it is per model.
             *
             * Measured on /builder/ai: `gemini-3.8-flash` answered 400 to the
             * build agent's tool payload while `gemini-3.5-flash-lite` answered
             * the same payload with 200. Without rotation on 400 the whole
             * generation fell back to the rule-based builder after one model
             * refused, even though the next model in the route could serve it.
             * Our own proxy refusals (413 too large, 415 content type) are not
             * rotated: no other model would accept them either.
             */
            if (error?.code === 'model_unavailable'
                || [400, 404, 503].includes(error?.status))
                continue;
            throw error;
        }
    }
    throw lastError ?? new AIError('model unavailable', { code: 'model_unavailable' });
}

/** Streaming variant used by the advisor (real token-by-token output). */
async function streamOnce(req) {
    const models = modelsFor(req);
    let lastError = null;
    for (const model of models) {
        try {
            return await streamContent({ ...req, model });
        }
        catch (error) {
            lastError = error;
            if (TERMINAL_CODES.has(error?.code) || error?.status === 429)
                throw error;
            /**
             * A 400 is the model refusing THIS request, and it is per model.
             *
             * Measured on /builder/ai: `gemini-3.8-flash` answered 400 to the
             * build agent's tool payload while `gemini-3.5-flash-lite` answered
             * the same payload with 200. Without rotation on 400 the whole
             * generation fell back to the rule-based builder after one model
             * refused, even though the next model in the route could serve it.
             * Our own proxy refusals (413 too large, 415 content type) are not
             * rotated: no other model would accept them either.
             */
            if (error?.code === 'model_unavailable'
                || [400, 404, 503].includes(error?.status))
                continue;
            throw error;
        }
    }
    throw lastError ?? new AIError('model unavailable', { code: 'model_unavailable' });
}
