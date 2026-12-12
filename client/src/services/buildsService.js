import { calculateBuildTotals } from '@/lib/buildTotals';
import { isValidComponentPrice } from '@/lib/offerRanking';
import { slugify } from '@/lib/utils';
import { supabase } from './supabaseClient';

function makeSlug(name) {
    const base = slugify(name || 'build') || 'build';
    const suffix = typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().slice(0, 8)
        : Math.random().toString(36).slice(2, 10);
    return `${base}-${suffix}`;
}

function mapBuildRowsWithPriceHealth(rows) {
    return (rows ?? []).map((row) => {
        const snapshot = row?.component_snapshot ?? null;
        const component = row?.components ?? snapshot ?? (row?.component_key
            ? {
                id: row.component_key,
                category: 'unknown',
                name: '',
                brand: '',
                specs: {},
                price: null,
                currency: 'EGP',
                stockStatus: 'unknown',
            }
            : null);
        if (!component)
            return { component: null, quantity: row?.quantity ?? 1, priceAtAdd: null, componentKey: row?.component_key ?? null };
        return {
            component: {
                ...component,
                stockStatus: component.stockStatus ?? 'unknown',
                price: row?.price_at_add ?? component.price,
            },
            quantity: row?.quantity ?? 1,
            priceAtAdd: row?.price_at_add ?? null,
            componentKey: row?.component_key ?? component.id,
        };
    });
}

/** Persist the current selection with its per-part price snapshot. */
export async function saveBuild({ name = '', items = {}, quantities = {}, useCase = 'gaming', budget = 0, user = null } = {}) {
    if (!supabase)
        throw new Error('supabase_not_configured');
    const lineItems = Object.values(items).filter(Boolean);
    if (lineItems.length === 0)
        throw new Error('empty_build');
    for (const component of lineItems) {
        if (!isValidComponentPrice(component))
            throw new Error('invalid_price');
    }
    const totals = calculateBuildTotals(lineItems, quantities);
    if (!totals.priceComplete)
        throw new Error('incomplete_price');

    const { data: build, error } = await supabase
        .from('builds')
        .insert({
            user_id: user?.id ?? null,
            // builds.name is NOT NULL, and a generated build can be unnamed
            // ("Untitled Build"), so a name is always written. A null here made
            // every save of an unnamed build fail with 23502 after the parts were
            // already priced.
            name: (name || '').trim() || 'Untitled build',
            slug: makeSlug(name),
            use_case: useCase,
            budget,
            total_price: totals.totalPrice,
            total_power_watts: totals.totalWatts,
            is_public: false,
        })
        .select()
        .single();
    if (error)
        throw error;

    const rows = lineItems.map((component) => ({
        build_id: build.id,
        // component_id is a uuid that pointed at the retired seeded components
        // table. The part's identity is the SKU in component_key plus the snapshot,
        // and writing a SKU into the uuid column failed with
        // "invalid input syntax for type uuid". The column stays for old rows only.
        component_key: component.id,
        component_snapshot: { ...component, priceIsStale: component.priceIsStale ?? true },
        price_at_add: component.price,
        quantity: quantities[component.category] ?? 1,
    }));
    const { error: itemsError } = await supabase.from('build_items').insert(rows);
    if (itemsError) {
        // Roll the header row back: a build with no parts is not a saved build, and
        // a failed insert used to leave an empty "Untitled Build" on the dashboard
        // (measured: two orphan rows after two failed saves).
        await supabase.from('builds').delete().eq('id', build.id);
        throw itemsError;
    }
    return { build, totals };
}

function savedSelect() {
    return '*, build_items(price_at_add, component_key, component_snapshot, quantity, components(*))';
}

function buildFromRow(row) {
    if (!row)
        return null;
    const items = row.build_items ?? [];
    const mapped = mapBuildRowsWithPriceHealth(items);
    const lineItems = mapped.map((item) => item.component).filter(Boolean);
    const totals = calculateBuildTotals(lineItems);
    const missingItems = mapped.filter((item) => !item.component).length;
    const priceComplete = missingItems === 0 && mapped.length === (items ?? []).length && totals.priceComplete;
    return {
        build: {
            ...row,
            priceComplete,
            totalPrice: priceComplete ? totals.totalPrice : null,
            totalPowerWatts: missingItems === 0 ? totals.totalWatts : null,
            totalWatts: missingItems === 0 ? totals.totalWatts : null,
        },
        items: mapped,
        missingItems,
    };
}

/** Public share route lookup. Returns null when the slug does not exist. */
export async function getBuildBySlug(slug) {
    if (!supabase || !slug)
        return null;
    const { data, error } = await supabase
        .from('builds')
        .select(savedSelect())
        .eq('slug', slug)
        .maybeSingle();
    if (error)
        throw error;
    return buildFromRow(data);
}

/** Dashboard detail lookup by id (used by the Build Doctor route). */
export async function getBuildById(id) {
    if (!supabase || !id)
        return null;
    const { data, error } = await supabase
        .from('builds')
        .select(savedSelect())
        .eq('id', id)
        .maybeSingle();
    if (error)
        throw error;
    return buildFromRow(data);
}

/** Saved builds for one signed-in user. */
export async function listMyBuilds(userId) {
    if (!supabase || !userId)
        return [];
    const { data, error } = await supabase
        .from('builds')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
    if (error)
        throw error;
    return data ?? [];
}

/** Flip a saved build's public flag. */
export async function publishBuild(buildId, isPublic = true) {
    if (!supabase)
        throw new Error('supabase_not_configured');
    const { data, error } = await supabase
        .from('builds')
        .update({ is_public: isPublic })
        .eq('id', buildId)
        .select()
        .single();
    if (error)
        throw error;
    return data;
}

/** Public community feed.
 *
 * Each build is annotated with whether its parts can still be identified and
 * priced: the feed used to print a card price (EGP 173,100) for seeded demo rows
 * whose items carried no component identity at all, and opening one showed every
 * part as "Price unavailable". A card may only quote a price the build can back
 * up.
 */
export async function listCommunityBuilds(limit = 24) {
    if (!supabase)
        return [];
    const { data, error } = await supabase
        .from('builds')
        .select('*')
        .eq('is_public', true)
        .order('created_at', { ascending: false })
        .limit(limit);
    if (error)
        throw error;
    const rows = data ?? [];
    if (rows.length === 0)
        return [];
    const { data: items, error: itemsError } = await supabase
        .from('build_items')
        .select('build_id, component_key, component_snapshot, price_at_add')
        .in('build_id', rows.map((row) => row.id));
    if (itemsError)
        return rows.map((row) => ({ ...row, priceComplete: false }));
    const byBuild = new Map();
    for (const item of items ?? []) {
        const list = byBuild.get(item.build_id) ?? [];
        list.push(item);
        byBuild.set(item.build_id, list);
    }
    return rows.map((row) => {
        const parts = byBuild.get(row.id) ?? [];
        const identified = parts.filter((item) => item.component_key || item.component_snapshot?.id);
        const priced = identified.filter((item) => isValidComponentPrice({
            price: item.component_snapshot?.price ?? item.price_at_add,
            currency: item.component_snapshot?.currency ?? 'EGP',
        }));
        return {
            ...row,
            partCount: parts.length,
            priceComplete: parts.length > 0 && identified.length === parts.length && priced.length === parts.length,
        };
    });
}

/** One rating per user per build. */
export async function rateBuild(buildId, rating, userId) {
    if (!supabase)
        throw new Error('supabase_not_configured');
    const { data, error } = await supabase
        .from('build_ratings')
        .upsert({ build_id: buildId, user_id: userId, rating }, { onConflict: 'build_id,user_id' })
        .select()
        .single();
    if (error)
        throw error;
    return data;
}
