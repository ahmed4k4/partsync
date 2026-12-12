import { calculateBuildTotals } from '@/lib/buildTotals';
import { parseBuildConstraints, vendorAllows, requiredIdsFor } from '../buildConstraints.js';
import { ESSENTIAL_CATEGORIES } from '@/lib/navigation';
import { isEligibleForBuild } from '@/lib/partEligibility';
import { isValidComponentPrice } from '@/lib/offerRanking';

/** How much of the budget each category deserves when no model is available. */
const CATEGORY_SHARE = {
    cpu: 0.2,
    motherboard: 0.1,
    gpu: 0.35,
    ram: 0.08,
    storage: 0.07,
    psu: 0.07,
    case: 0.06,
    cooling: 0.07,
};

/** Essential parts first, then the GPU, then the optional cooler. */
const PICK_ORDER = [
    'cpu',
    'motherboard',
    'gpu',
    'ram',
    'storage',
    'psu',
    'case',
    'cooling',
];

function performanceOf(component) {
    const score = Number(component?.performanceScore);
    return Number.isFinite(score) ? score : 0;
}

function priceOf(component) {
    return Number(component?.price);
}

function bestWithinShare(candidates, remaining, share) {
    const affordable = candidates.filter((component) => priceOf(component) <= remaining);
    if (affordable.length === 0)
        return null;
    const withinShare = affordable.filter((component) => priceOf(component) <= share * 1.15);
    const pool = withinShare.length > 0 ? withinShare : affordable;
    return [...pool].sort(
        (a, b) => performanceOf(b) - performanceOf(a) || priceOf(a) - priceOf(b),
    )[0];
}

/**
 * Deterministic build generator.
 *
 * This is the guaranteed fallback: it never calls Gemini, it only reads the
 * catalogue, and it always returns component IDs that exist. It is intentionally
 * simple — a budget-weighted greedy pick — because a fallback that is clever is
 * also a fallback that can be wrong.
 */
/**
 * The parts a build cannot boot without must AGREE with each other.
 *
 * The generator picks one part per slot by price and score, so it used to pair an
 * AM4 processor with an AM5 board, DDR4 with a DDR5 board, or a 550 W unit with a
 * card that asks for 800 W — and the page then either published an unbootable
 * build or dropped every configuration it generated. These predicates are the
 * minimum a pick must satisfy given what is already chosen; the full rule engine
 * still runs afterwards and remains the authority.
 */
const norm = (value) => (typeof value === 'string' ? value.trim().toUpperCase() : '');

/** Socket a processor or board is built for. */
const socketOf = (component) => norm(component?.specs?.socket);

/** Memory generation, however the row spells it (ramType / type / ddr). */
const ramGenOf = (component) => norm(component?.specs?.ramType ?? component?.specs?.type ?? component?.specs?.ddr);

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : null);

function compatiblePick(component, bySlot) {
    const cpu = bySlot.cpu;
    const board = bySlot.motherboard;
    const ram = bySlot.ram;
    const gpu = bySlot.gpu;
    const psu = bySlot.psu;
    const pcCase = bySlot.case;
    const cooling = bySlot.cooling;

    if (component.category === 'motherboard') {
        const boardSocket = socketOf(component);
        const cpuSocket = socketOf(cpu);
        if (cpuSocket && boardSocket && cpuSocket !== boardSocket)
            return false;
        /**
         * A board whose socket is unknown cannot be shown to fit the CPU.
         *
         * Measured with a note that asked for an Intel CPU: the builder paired an
         * Intel Core i9 10900F (LGA1200) with a Gigabyte B450M (AM4), because the
         * B450 chipset is not in the inference map, its socket came back empty,
         * and the comparison above needs two values. The rule engine treated the
         * empty socket as a mismatch and the page said "this build won't boot as
         * it is" — after the build had already been assembled. An unverifiable
         * board is not offered for a CPU whose socket is known.
         */
        if (cpuSocket && !boardSocket)
            return false;
        const boardRam = ramGenOf(component);
        const cpuRam = ramGenOf(cpu);
        if (cpuRam && boardRam && cpuRam !== boardRam)
            return false;
    }
    if (component.category === 'ram') {
        const ramGen = ramGenOf(component);
        const wanted = ramGenOf(board) || ramGenOf(cpu);
        if (ramGen && wanted && ramGen !== wanted)
            return false;
    }
    if (component.category === 'psu') {
        const needed = num(gpu?.specs?.recommendedPsu);
        const watts = num(component?.specs?.wattage);
        if (needed && watts && watts < needed)
            return false;
    }
    if (component.category === 'case') {
        /**
         * A Micro-ATX board does not fit a Mini-ITX chassis.
         *
         * Measured on a generated build: an A520M (Micro-ATX) board was paired with
         * an NZXT H210 (Mini-ITX) case, which the rule engine correctly flagged as
         * "this build won't boot as-is".
         */
        const supported = String(component?.specs?.formFactorSupport ?? '')
            .toUpperCase()
            .split(/[,/|]+/)
            .map((entry) => entry.trim())
            .filter(Boolean);
        const boardForm = norm(board?.specs?.formFactor);
        if (supported.length > 0 && boardForm && !supported.includes(boardForm))
            return false;
        const cardLength = num(gpu?.specs?.length);
        const clearance = num(component?.specs?.maxGpuLength);
        if (cardLength && clearance && clearance < cardLength)
            return false;
        const coolerHeight = num(cooling?.specs?.height);
        const maxCooler = num(component?.specs?.maxCoolerHeight);
        if (coolerHeight && maxCooler && maxCooler < coolerHeight)
            return false;
    }
    if (component.category === 'cooling') {
        const maxCooler = num(pcCase?.specs?.maxCoolerHeight);
        const coolerHeight = num(component?.specs?.height);
        if (maxCooler && coolerHeight && maxCooler < coolerHeight)
            return false;
    }
    return true;
}

export function fallbackBuild(request, catalogue) {
    const budget = Number(request?.budget);
    const rows = Array.isArray(catalogue) ? catalogue : [];
    const safeBudget = Number.isFinite(budget) && budget > 0 ? budget : 0;

    const byCategory = new Map();
    for (const component of rows) {
        if (!component || !isValidComponentPrice(component))
            continue;
        if (component.stockStatus === 'out_of_stock')
            continue;
        /**
         * A part must be the thing its slot needs.
         *
         * The cooling and case buckets also hold case fans, fan trays and
         * cooler-less bundles, and picking by price inside a category share is
         * exactly how a 200 EGP fan tray became the CPU cooler of every
         * generated build. See `lib/partEligibility`.
         */
        if (!isEligibleForBuild(component))
            continue;
        const list = byCategory.get(component.category) ?? [];
        list.push(component);
        byCategory.set(component.category, list);
    }

    const chosen = [];
    const bySlot = {};
    let remaining = safeBudget;
    /**
     * The notes are requirements, not decoration: "I want an Intel CPU" rules
     * out every AMD part before price is even considered. See lib/buildConstraints.
     */
    const constraints = parseBuildConstraints(request?.notes, rows);
    /**
     * Which CPU sockets the board pool can actually serve.
     *
     * A note that asks for an Intel CPU used to pick the cheapest Intel chip,
     * whose platform had no board in the catalogue, and the whole requirement
     * then had to be dropped. A CPU whose socket no board can take is not a
     * candidate when another chip of the same brand would work.
     */
    const boardSockets = new Set(
        (byCategory.get('motherboard') ?? []).map((component) => socketOf(component)).filter(Boolean),
    );

    for (const category of PICK_ORDER) {
        const candidates = byCategory.get(category) ?? [];
        if (candidates.length === 0)
            continue;
        const share = safeBudget > 0 ? safeBudget * (CATEGORY_SHARE[category] ?? 0.05) : Number.POSITIVE_INFINITY;
        // Only parts that agree with what is already chosen may fill the slot.
        const compatible = candidates.filter((component) => compatiblePick(component, bySlot));
        // A part the notes named outright wins its slot when it is compatible.
        const requiredIds = requiredIdsFor(constraints, category);
        const requiredPick = requiredIds.length > 0
            ? compatible.find((component) => requiredIds.includes(component.id) && component.price <= remaining)
            : undefined;
        if (requiredPick) {
            chosen.push(requiredPick);
            bySlot[category] = requiredPick;
            remaining -= requiredPick.price;
            continue;
        }
        let vendorOk = compatible.filter((component) => vendorAllows(constraints, component));
        /**
         * A brand request gets the whole CPU budget, not the slot's share.
         *
         * With the slot share (12-30% of 60,000) the cheapest chip of the
         * requested brand won the slot — a 10th-gen Intel whose platform has no
         * board in the catalogue — and the brand requirement then had to be
         * dropped. When the notes name a brand, the choice is made among the
         * chips that brand actually offers on a socket this catalogue can build
         * on, and the share widens to fit them.
         */
        const brandConstrained = category === 'cpu' && (constraints.cpuVendor || constraints.required.length > 0);
        if (category === 'cpu' && vendorOk.length > 1 && boardSockets.size > 0) {
            const servable = vendorOk.filter((component) => {
                const socket = socketOf(component);
                return socket ? boardSockets.has(socket) : false;
            });
            if (servable.length > 0)
                vendorOk = servable;
        }
        const pick = bestWithinShare(
            vendorOk.length > 0 ? vendorOk : compatible,
            remaining,
            brandConstrained ? remaining : share,
        );
        if (!pick)
            continue;
        chosen.push(pick);
        bySlot[category] = pick;
        remaining -= priceOf(pick);
    }

    /**
     * Repair the board before returning.
     *
     * A note can force a CPU whose platform the board pool cannot be verified
     * against (an unknown socket), and the assembled build then cannot boot. The
     * board is re-picked here from the boards whose socket matches the chosen
     * CPU; if none matches, the build keeps the board it has and the rule engine
     * still flags it, but the common case is repaired before anyone sees it.
     */
    const cpuSocket = socketOf(bySlot.cpu);
    const boardSocket = socketOf(bySlot.motherboard);
    if (bySlot.cpu && (!bySlot.motherboard || (cpuSocket && boardSocket && cpuSocket !== boardSocket))) {
        const boards = (byCategory.get('motherboard') ?? []).filter((component) => (
            socketOf(component) === cpuSocket
            && component.price <= remaining + priceOf(bySlot.motherboard)
            && compatiblePick(component, { ...bySlot, motherboard: undefined })
        ));
        const replacement = boards.sort((a, b) => priceOf(a) - priceOf(b))[0];
        if (replacement) {
            if (bySlot.motherboard) {
                remaining += priceOf(bySlot.motherboard);
                const at = chosen.indexOf(bySlot.motherboard);
                if (at >= 0)
                    chosen.splice(at, 1);
            }
            chosen.push(replacement);
            bySlot.motherboard = replacement;
            remaining -= priceOf(replacement);
        }
    }

    const totals = calculateBuildTotals(chosen);
    const missingEssential = ESSENTIAL_CATEGORIES.filter(
        (category) => !chosen.some((component) => component.category === category),
    );

    return {
        name: '',
        items: chosen.map((component) => ({
            componentId: component.id,
            category: component.category,
            quantity: 1,
        })),
        explanation: '',
        source: 'fallback',
        missingEssential,
        ...totals,
    };
}
