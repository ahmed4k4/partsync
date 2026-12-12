/**
 * What the user actually asked for, in the free-text notes.
 *
 * "I want an Intel CPU", "make it an SN850X", "I only trust Nvidia" are
 * requirements, not decoration. They used to be pasted into the prompt and
 * then ignored: the model picked whatever it liked, the deterministic builder
 * never read them at all, and the page showed a build that quietly broke the
 * one thing the user cared about.
 *
 * This module turns the notes into constraints both builders can enforce, and
 * turns the gap between "asked" and "delivered" into a sentence the result page
 * can show. It is deliberately small and explainable: a vendor rule per slot,
 * plus any catalogue model the notes name outright.
 */

const INTEL = /\bintel\b/i;
const AMD = /\b(?:amd|ryzen|threadripper)\b/i;
const NVIDIA = /\b(?:nvidia|geforce|rtx|gtx)\b/i;
const RADEON = /\b(?:radeon|rx\s?\d{3,4})\b/i;

/** Tokens too common to identify one product. */
const GENERIC = new Set([
    'gaming', 'edition', 'series', 'black', 'white', 'pro', 'plus', 'max', 'oc',
    'rgb', 'argb', 'ddr4', 'ddr5', 'ssd', 'nvme', 'sata', 'pcie', 'gb', 'tb',
    'mhz', 'ghz', 'core', 'thread', 'cpu', 'gpu', 'ram', 'psu', 'atx', 'itx',
    'micro', 'mini', 'tower', 'case', 'cooler', 'fan', 'wifi', 'gen', 'gen3',
    'gen4', 'gen5', 'v2', 'v3', 'rev', 'new', 'wired', 'wireless',
]);

function modelTokens(name) {
    return String(name ?? '')
        .toLowerCase()
        .split(/[^a-z0-9-]+/)
        .filter((token) => token.length >= 3 && /\d/.test(token) && !GENERIC.has(token));
}

/**
 * Constraint set for one request.
 *
 * `required` holds catalogue ids the notes named outright; `wanted` holds the
 * same thing as human text, so the result page can say what was asked for.
 */
export function parseBuildConstraints(notes, catalogue = []) {
    const text = String(notes ?? '').trim();
    const constraints = {
        cpuVendor: null,
        gpuVendor: null,
        required: [],
        missing: [],
        wanted: [],
    };
    if (!text)
        return constraints;

    if (INTEL.test(text))
        constraints.cpuVendor = 'intel';
    else if (AMD.test(text))
        constraints.cpuVendor = 'amd';

    if (NVIDIA.test(text))
        constraints.gpuVendor = 'nvidia';
    else if (RADEON.test(text) && !AMD.test(text))
        constraints.gpuVendor = 'amd';

    // A model named outright: "SN850X", "RTX 5070", "i5-14400".
    const rows = Array.isArray(catalogue) ? catalogue : [];
    const lowered = text.toLowerCase();
    const byToken = new Map();
    for (const component of rows) {
        for (const token of modelTokens(component?.name)) {
            const list = byToken.get(token) ?? [];
            list.push(component);
            byToken.set(token, list);
        }
    }
    /**
     * A model the notes name that the catalogue does not carry at all.
     *
     * "I want an RTX 5090" cannot become a catalogue id when no listing matches,
     * and it used to disappear without a trace: the build came back with a
     * different card and no note. The patterns below name a GPU or CPU model
     * plainly enough that the result page can say it was not available.
     */
    const MISSING_PATTERNS = [
        { category: 'gpu', pattern: /\b(?:rtx|gtx|rx)\s?\d{3,4}\s?(?:ti|super|xt|xtx)?\b/i },
        { category: 'cpu', pattern: /\bi[3579][\s-]?\d{4,5}[a-z]{0,2}\b/i },
        { category: 'cpu', pattern: /\bryzen\s?[3579]\s?\d{4}[a-z]{0,3}\b/i },
    ];

    const seen = new Set();
    for (const [token, components] of byToken) {
        // A token shared by many rows ("5070") still names a family the user
        // wants, but only a token that is specific enough is worth enforcing.
        if (components.length > 12)
            continue;
        if (!new RegExp(`(^|[^a-z0-9])${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`, 'i').test(lowered))
            continue;
        for (const component of components) {
            if (seen.has(component.id))
                continue;
            seen.add(component.id);
            constraints.required.push({ category: component.category, id: component.id, name: component.name });
            constraints.wanted.push(component.name);
        }
    }
    for (const { category, pattern } of MISSING_PATTERNS) {
        const match = pattern.exec(text);
        if (!match)
            continue;
        const label = match[0].replace(/\s+/g, ' ').toUpperCase();
        // Already covered by a catalogue row the notes named: nothing is missing.
        const covered = constraints.required.some((item) => (
            item.category === category
            && modelTokens(item.name).some((token) => label.toLowerCase().includes(token))
        ));
        if (covered)
            continue;
        constraints.missing.push({ category, label });
    }

    return constraints;
}

/** Does this component satisfy the vendor part of the constraints? */
export function vendorAllows(constraints, component) {
    if (!constraints)
        return true;
    const name = String(component?.name ?? '');
    if (component?.category === 'cpu' && constraints.cpuVendor === 'intel' && !INTEL.test(name))
        return false;
    if (component?.category === 'cpu' && constraints.cpuVendor === 'amd' && !AMD.test(name))
        return false;
    if (component?.category === 'gpu' && constraints.gpuVendor === 'nvidia' && !NVIDIA.test(name))
        return false;
    if (component?.category === 'gpu' && constraints.gpuVendor === 'amd' && !RADEON.test(name))
        return false;
    return true;
}

/** Ids the notes named for one slot. */
export function requiredIdsFor(constraints, category) {
    return (constraints?.required ?? []).filter((item) => item.category === category).map((item) => item.id);
}

/**
 * The honest sentence for a requirement the build could not meet.
 *
 * One line per unmet requirement, naming what was asked and what was used
 * instead. Empty when everything the notes asked for is in the build.
 */
export function unmetConstraints(constraints, selection, catalogue = []) {
    const notes = [];
    if (!constraints)
        return notes;
    const cpu = selection?.cpu;
    const gpu = selection?.gpu;

    /**
     * Why a brand request failed, truthfully.
     *
     * The note used to say "the best fit inside the budget was ..." for every
     * case, including the one where the real reason was that no board in the
     * catalogue takes that chip. A note that invents a reason is worse than no
     * note: it sends the reader looking for a budget problem that does not exist.
     */
    const brandHasPlatform = (brand) => {
        const pattern = brand === 'intel' ? INTEL : AMD;
        const boards = new Set((catalogue ?? [])
            .filter((component) => component?.category === 'motherboard')
            .map((component) => String(component?.specs?.socket ?? '').toUpperCase())
            .filter(Boolean));
        if (boards.size === 0)
            return true;
        return (catalogue ?? []).some((component) => (
            component?.category === 'cpu'
            && pattern.test(String(component.name ?? ''))
            && boards.has(String(component?.specs?.socket ?? '').toUpperCase())
        ));
    };

    const cpuNote = (brand) => {
        if (!cpu)
            return;
        const matched = brand === 'intel' ? INTEL.test(String(cpu.name)) : AMD.test(String(cpu.name));
        if (matched)
            return;
        const label = brand === 'intel' ? 'Intel' : 'AMD';
        if (!brandHasPlatform(brand)) {
            notes.push({ code: 'noBoardForBrand', params: { brand: label, part: cpu.name } });
            return;
        }
        notes.push({ code: 'cpuVendor', params: { brand: label, part: cpu.name } });
    };

    if (constraints.cpuVendor)
        cpuNote(constraints.cpuVendor);

    if (constraints.gpuVendor === 'nvidia' && gpu && !NVIDIA.test(String(gpu.name)))
        notes.push({ code: 'gpuVendor', params: { brand: 'Nvidia', part: gpu.name } });
    if (constraints.gpuVendor === 'amd' && gpu && !RADEON.test(String(gpu.name)))
        notes.push({ code: 'gpuVendor', params: { brand: 'Radeon', part: gpu.name } });

    for (const item of constraints.missing ?? []) {
        const picked = selection?.[item.category];
        if (!picked)
            continue;
        notes.push({ code: 'missingModel', params: { label: item.label, part: picked.name } });
    }
    for (const item of constraints.required ?? []) {
        const picked = selection?.[item.category];
        if (!picked || picked.id === item.id)
            continue;
        const shared = modelTokens(item.name).some((token) => modelTokens(picked.name).includes(token));
        if (shared)
            continue;
        notes.push({ code: 'requiredPart', params: { label: item.name, part: picked.name } });
    }
    // The same sentence can be reached twice (a brand rule and a named part);
    // show it once.
    const seen = new Set();
    return notes.filter((note) => {
        const key = `${note.code}:${JSON.stringify(note.params)}`;
        if (seen.has(key))
            return false;
        seen.add(key);
        return true;
    });
}
