// TEAM P05 | STEP P05-032 | Review this file, then remove this marker only.
export class ProviderError extends Error {
    provider;
    kind;
    status;
    constructor(provider, kind, message, status) {
        super(message);
        this.provider = provider;
        this.kind = kind;
        this.status = status;
        this.name = 'ProviderError';
    }
    get retryable() {
        return this.kind === 'rate_limit' || this.kind === 'server' || this.kind === 'network';
    }
}
export function classifyHttpError(provider, status, body) {
    const detail = body.slice(0, 300);
    if (status === 401 || status === 403)
        return new ProviderError(provider, 'auth', 'Invalid API key.', status);
    if (status === 429)
        return new ProviderError(provider, 'rate_limit', 'Quota exhausted.', status);
    if (status >= 500)
        return new ProviderError(provider, 'server', `Gemini error ${status}.`, status);
    return new ProviderError(provider, 'invalid', detail || `Request failed (${status}).`, status);
}
