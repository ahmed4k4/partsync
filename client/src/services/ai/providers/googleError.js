/**
 * Decode Google's error envelope.
 *
 * Google returns retry information in two different places (`RetryInfo` details
 * and the `Retry-After` header), and the model that exhausted the quota is in
 * `QuotaFailure.violations[].quotaDimensions.model`, not in the message. The
 * user needs both, so this parser normalises them into one object.
 */
function parseDelay(value) {
    if (typeof value === 'number' && Number.isFinite(value))
        return Math.max(0, Math.round(value));
    if (typeof value !== 'string')
        return null;
    if (/^\s*\d+(?:\.\d+)?\s*$/.test(value))
        return Math.max(0, Math.round(Number(value)));
    const match = /(\d+(?:\.\d+)?)\s*s/i.exec(value);
    if (!match)
        return null;
    return Math.max(0, Math.round(Number(match[1])));
}

function detailType(detail) {
    return String(detail?.['@type'] ?? '');
}

export function parseGoogleApiError(value, retryAfterHeader) {
    const envelope = value && typeof value === 'object' ? value : {};
    const error = envelope.error && typeof envelope.error === 'object' ? envelope.error : envelope;
    const message = String(error.message ?? envelope.message ?? '');
    const status = String(error.status ?? envelope.status ?? '');

    let retryAfterSeconds = parseDelay(envelope.retryAfterSeconds);
    if (retryAfterSeconds === null)
        retryAfterSeconds = parseDelay(error.retryAfterSeconds);

    const details = Array.isArray(error.details) ? error.details : [];
    const quotaLabels = [];

    for (const detail of details) {
        const type = detailType(detail);
        if (retryAfterSeconds === null && /RetryInfo/i.test(type)) {
            retryAfterSeconds = parseDelay(detail.retryDelay);
        }
        if (/QuotaFailure/i.test(type) && Array.isArray(detail.violations)) {
            for (const violation of detail.violations) {
                const quotaId = String(violation?.quotaId ?? '');
                const dimensions = violation?.quotaDimensions ?? {};
                const model = String(dimensions.model ?? '');
                const location = String(dimensions.location ?? '');
                const suffix = [model, location].filter(Boolean).join(', ');
                quotaLabels.push(suffix ? `${quotaId} (${suffix})` : quotaId);
            }
        }
    }

    if (retryAfterSeconds === null)
        retryAfterSeconds = parseDelay(retryAfterHeader);

    return {
        status,
        retryAfterSeconds,
        message,
        quotaLabels,
    };
}
