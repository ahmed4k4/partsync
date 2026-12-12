/**
 * Convert the agent transcript into the neutral shape the provider sends.
 *
 * Gemini requires every `functionResponse` for one model turn to travel back in
 * a SINGLE user turn, with the original `id` on each part. Splitting them (or
 * dropping the ids) makes the next call fail with a function-call mismatch, so
 * this adapter merges consecutive tool batches and keeps the parts untouched.
 */
export function toNeutralMessages(messages) {
    const neutral = [];

    for (const message of messages ?? []) {
        const content = message ?? {};
        const parts = Array.isArray(content.parts) ? content.parts : [];

        if (content.role === 'user' && parts.some((part) => part?.functionResponse)) {
            const last = neutral[neutral.length - 1];
            if (last?.role === 'tool') {
                last.parts.push(...parts);
            }
            else {
                neutral.push({ role: 'tool', parts: [...parts] });
            }
            continue;
        }

        if (content.role === 'tool') {
            const last = neutral[neutral.length - 1];
            if (last?.role === 'tool')
                last.parts.push(...parts);
            else
                neutral.push({ role: 'tool', parts: [...parts] });
            continue;
        }

        neutral.push({
            role: content.role === 'model' ? 'model' : 'user',
            parts: content.parts,
        });
    }

    return neutral;
}

/** Provider-side role mapping: our neutral `tool` turn is a Gemini `user` turn. */
export function toGeminiContents(messages) {
    return toNeutralMessages(messages).map((message) => ({
        role: message.role === 'tool' ? 'user' : message.role,
        parts: message.parts,
    }));
}
