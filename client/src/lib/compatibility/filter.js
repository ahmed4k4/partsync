// TEAM P04 | STEP P04-039 | Review this file, then remove this marker only.
/**
 * The compatible-only view hides only a confirmed hard conflict.
 * `unverified` and `review` must remain visible: missing counterpart parts or
 * missing specs do not prove incompatibility, and hiding them empties entire
 * GPU/PSU/cooling categories before their related parts have been selected.
 */
export function passesCompatibilityFilter(status, enabled) {
    if (!enabled)
        return true;
    return status !== 'incompatible';
}
