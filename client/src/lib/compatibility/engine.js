// TEAM P04 | STEP P04-038 | Review this file, then remove this marker only.
import { getCustomHandler } from './handlers';
import { ESSENTIAL_CATEGORIES } from './categories';
/** Read a dotted path such as `socket` or `specs.socket` from a component. */
export function readSpecPath(component, path) {
    const segments = path.split('.').filter(Boolean);
    // Bare keys resolve against `specs` first (that is where technical data lives).
    let current = component.specs;
    for (const segment of segments) {
        if (current === null || typeof current !== 'object')
            return undefined;
        current = current[segment];
    }
    if (current !== undefined)
        return current;
    // Fall back to a top-level field (e.g. `powerDrawWatts`).
    let top = component;
    for (const segment of segments) {
        if (top === null || typeof top !== 'object')
            return undefined;
        top = top[segment];
    }
    return top;
}
function asString(value) {
    if (typeof value === 'string')
        return value;
    if (typeof value === 'number')
        return String(value);
    return null;
}
function asNumber(value) {
    if (typeof value === 'number' && Number.isFinite(value))
        return value;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)))
        return Number(value);
    return null;
}
/** Case/space-insensitive comparison for sockets, form factors, RAM types. */
export function normaliseKey(value) {
    return String(value ?? '')
        .toLowerCase()
        .replace(/[\s_-]/g, '');
}
function toArray(value) {
    return Array.isArray(value) ? value : [];
}
/** Total peak draw of the selected components. */
export function totalPowerWatts(items) {
    return Object.values(items).reduce((sum, c) => sum + (c?.powerDrawWatts ?? 0), 0);
}
function isAirCooler(component) {
    return normaliseKey(component.specs.type) === 'air';
}
/** `appliesWhen: { type: 'Air' }` — the rule only applies to matching coolers. */
function appliesWhenMatches(a, b, config) {
    const condition = config.appliesWhen;
    const target = condition?.type;
    if (!target)
        return true;
    const wanted = normaliseKey(target);
    // Without an air cooler on either side there is nothing to constrain.
    if (!isAirCooler(a) && !isAirCooler(b))
        return false;
    return normaliseKey(a.specs.type) === wanted || normaliseKey(b.specs.type) === wanted;
}
/**
 * Evaluate every rule against the current selection.
 *
 * Missing components are skipped, never flagged — a half-built list is a valid
 * intermediate state and must not read as "incompatible".
 */
export function evaluateCompatibility(items, rules) {
    const errors = [];
    const warnings = [];
    const unverified = [];
    const ctx = { items, totalWatts: totalPowerWatts(items) };
    // A build cannot boot without these. Reported as warnings so the builder can
    // show "3 parts missing" instead of a misleading green "compatible".
    for (const category of ESSENTIAL_CATEGORIES) {
        if (!items[category]) {
            warnings.push({
                severity: 'warning',
                ruleKey: `missing_${category}`,
                message: `No ${category} selected yet.`,
                categoryA: category,
            });
        }
    }
    let checkedRules = 0;
    let skippedRules = 0;
    for (const rule of rules) {
        const a = items[rule.categoryA];
        const b = items[rule.categoryB];
        if (!a || !b) {
            skippedRules += 1;
            continue;
        }
        // Same component selected for both sides (defensive; shouldn't happen).
        if (a.id === b.id) {
            skippedRules += 1;
            continue;
        }
        if (!appliesWhenMatches(a, b, rule.config)) {
            skippedRules += 1;
            continue;
        }
        const outcome = evaluateRule(rule, a, b, ctx);
        if (outcome === null) {
            skippedRules += 1;
            unverified.push({
                severity: 'warning',
                ruleKey: 'unverified',
                message: `Cannot verify ${rule.categoryA} × ${rule.categoryB}: required technical data is missing.`,
                componentAId: a.id,
                componentBId: b.id,
                categoryA: rule.categoryA,
                categoryB: rule.categoryB,
            });
            continue;
        }
        checkedRules += 1;
        if (outcome.pass)
            continue;
        const issue = {
            severity: rule.severity,
            ruleKey: rule.ruleKey,
            message: outcome.detail ? `${rule.message} (${outcome.detail})` : rule.message,
            componentAId: a.id,
            componentBId: b.id,
            categoryA: rule.categoryA,
            categoryB: rule.categoryB,
        };
        (rule.severity === 'error' ? errors : warnings).push(issue);
    }
    return {
        isCompatible: errors.length === 0,
        errors,
        warnings,
        unverified,
        checkedRules,
        skippedRules,
    };
}
function evaluateRule(rule, a, b, ctx) {
    const valueA = readSpecPath(a, rule.specPathA);
    const valueB = readSpecPath(b, rule.specPathB);
    switch (rule.ruleType) {
        case 'match':
            return evaluateMatch(valueA, valueB);
        case 'formfactor': {
            const supported = toArray(valueA).map(normaliseKey);
            const actual = normaliseKey(valueB);
            if (supported.length === 0 || !actual)
                return null;
            return { pass: supported.includes(actual) };
        }
        case 'min': {
            const left = asNumber(valueA);
            const right = asNumber(valueB);
            if (left === null || right === null)
                return null;
            const headroom = asNumber(rule.config.headroomPercent) ?? 0;
            return { pass: left >= Math.ceil(right * (1 + headroom / 100)) };
        }
        case 'max': {
            // e.g. ram.capacity × sticks  <=  motherboard.maxRam
            const left = asNumber(valueA);
            const right = asNumber(valueB);
            if (left === null || right === null)
                return null;
            const multiplier = rule.config.multiplier === 'sticks' ? (asNumber(a.specs.sticks) ?? 1) : 1;
            return { pass: left * multiplier <= right };
        }
        case 'custom': {
            const handler = getCustomHandler(rule.ruleKey);
            if (!handler)
                return null;
            return handler(a, b, rule.config, ctx);
        }
        default:
            return null;
    }
}
/**
 * `match` covers three shapes:
 *   scalar === scalar      cpu.socket vs motherboard.socket
 *   member of array        cpu.socket ∈ cooling.socketSupport
 *   array ∩ array          not used today, kept for extensibility
 */
function evaluateMatch(valueA, valueB) {
    if (Array.isArray(valueA) && valueA.length > 0) {
        const target = normaliseKey(valueB);
        if (!target)
            return null;
        return { pass: valueA.map(normaliseKey).includes(target) };
    }
    if (Array.isArray(valueB) && valueB.length > 0) {
        const target = normaliseKey(valueA);
        if (!target)
            return null;
        return { pass: valueB.map(normaliseKey).includes(target) };
    }
    const left = asString(valueA);
    const right = asString(valueB);
    if (left === null || right === null)
        return null;
    return { pass: normaliseKey(left) === normaliseKey(right) };
}
export function countBySeverity(report, severity) {
    return severity === 'error' ? report.errors.length : report.warnings.length;
}
/** Short human summary used by the builder banner. */
export function summariseCompatibility(report) {
    const { errors, warnings } = report;
    if (errors.length === 0 && warnings.length === 0)
        return 'All compatible';
    const parts = [];
    if (errors.length)
        parts.push(`${errors.length} ${errors.length === 1 ? 'error' : 'errors'}`);
    if (warnings.length)
        parts.push(`${warnings.length} ${warnings.length === 1 ? 'warning' : 'warnings'}`);
    return parts.join(' · ');
}
