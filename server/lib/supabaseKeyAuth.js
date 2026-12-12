export function isSupabaseApiKeyAuthorized(request, expectedKey) {
    const expected = String(expectedKey ?? '').trim();
    if (!expected) return false;

    const apiKey = String(request.headers.get('apikey') ?? '').trim();
    if (apiKey) return apiKey === expected;

    if (expected.startsWith('eyJ')) {
        const authorization = String(request.headers.get('authorization') ?? '').trim();
        const match = authorization.match(/^Bearer\s+(.+)$/i);
        return Boolean(match && match[1] === expected);
    }

    return false;
}
