/**
 * One error shape for every AI path.
 *
 * The provider, the agents and the pages all need the same three facts: what
 * went wrong, whether retrying can help, and how long Google asked us to wait.
 * Wrapping them in `AIError` keeps that contract out of the UI.
 */
export class AIError extends Error {
    constructor(message, { code = 'ai_error', status = null, retryAfterSeconds = null, quotaLabels = [], cause = null } = {}) {
        super(message, cause ? { cause } : undefined);
        this.name = 'AIError';
        this.code = code;
        this.status = status;
        this.retryAfterSeconds = retryAfterSeconds;
        this.quotaLabels = quotaLabels;
    }
}

/** True for our own errors and for anything that looks like a transport failure. */
export function isAIError(error) {
    return error instanceof AIError;
}

/**
 * Coerce anything thrown by a fetch/provider into an `AIError`.
 *
 * A plain `Error` keeps its message; the fallback is only used when the original
 * has nothing readable, so a quota reason is never replaced by a generic one.
 */
export function toAIError(error, fallback = 'ai_error') {
    if (error instanceof AIError)
        return error;
    const message = error?.message || fallback;
    const status = Number.isFinite(error?.status) ? error.status : null;
    const code = error?.code || (status === 429 ? 'rate_limited' : 'ai_error');
    return new AIError(message, {
        code,
        status,
        retryAfterSeconds: error?.retryAfterSeconds ?? null,
        quotaLabels: Array.isArray(error?.quotaLabels) ? error.quotaLabels : [],
        cause: error,
    });
}

/** A short, stable label for the diagnostics panel. */
export function aiErrorCode(error) {
    if (!error)
        return 'unknown';
    if (isAIError(error))
        return error.code;
    if (error.name === 'AbortError')
        return 'cancelled';
    return 'ai_error';
}
