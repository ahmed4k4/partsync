// TEAM P04 | STEP P04-056 | Review this file, then remove this marker only.
import { mergeCompatibilityRules } from '@/lib/compatibility/defaultRules';
import { supabase } from './supabaseClient';
/** The rule set the compatibility engine evaluates. */
export async function getCompatibilityRules() {
    if (!supabase)
        return mergeCompatibilityRules([]);
    try {
        const { data, error } = await supabase.from('compatibility_rules').select('*').order('rule_key');
        if (error) {
            console.warn('[Compatibility] Using bundled rules because the database read failed:', error.message);
            return mergeCompatibilityRules([]);
        }
        const remote = (data ?? []).map((row) => ({
            ruleKey: row.rule_key,
            categoryA: row.category_a,
            categoryB: row.category_b,
            ruleType: row.rule_type,
            specPathA: row.spec_path_a,
            specPathB: row.spec_path_b,
            config: (row.config ?? {}),
            message: row.message,
            severity: row.severity,
        }));
        return mergeCompatibilityRules(remote);
    }
    catch (error) {
        console.warn('[Compatibility] Using bundled rules after an unexpected database error:', error);
        return mergeCompatibilityRules([]);
    }
}
