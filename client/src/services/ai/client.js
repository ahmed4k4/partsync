import i18n from '@/i18n';
import { AIError, toAIError } from '@/lib/aiError';
import { generate, stream } from './providers/geminiProvider';

function normalise(options) {
    return {
        ...options,
        tier: options.tier ?? 'chat',
        model: options.model,
    };
}

/**
 * The single client every agent and page talks to.
 *
 * It adds two things over the raw provider: the user-facing quota message is
 * preserved instead of being replaced by a generic one, and the structured
 * path parses JSON with a clear error when the model ignored the schema.
 */
export const geminiClient = {
    async generate(options) {
        try {
            return await generate(normalise(options));
        }
        catch (error) {
            throw toAIError(error, error.message || i18n.t('advisor.errors.quota'));
        }
    },

    async stream(options) {
        try {
            return await stream(normalise(options));
        }
        catch (error) {
            throw toAIError(error, error.message || i18n.t('advisor.errors.quota'));
        }
    },

    async structured(options) {
        const response = await this.generate({
            ...options,
            model: options.model,
            responseMimeType: 'application/json',
            responseSchema: options.responseSchema,
        });
        const text = String(response.text ?? '').trim();
        try {
            return { ...response, json: JSON.parse(text) };
        }
        catch (error) {
            throw new AIError('invalid_json', { code: 'invalid_json', cause: error });
        }
    },

    async testConnection(options = {}) {
        try {
            await this.generate({
                tier: 'chat',
                contents: [{ role: 'user', parts: [{ text: 'ping' }] }],
                maxOutputTokens: 8,
                ...options,
            });
            return 'ok';
        }
        catch (error) {
            if (error?.status === 429 || error?.code === 'rate_limited')
                return 'rate_limited';
            throw error;
        }
    },
};

/** Named helper for the diagnostics panel (keeps the panel free of the client object). */
export function testAiConnection(options) {
    return geminiClient.testConnection(options);
}
