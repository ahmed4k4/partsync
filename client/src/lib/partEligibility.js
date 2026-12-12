/**
 * Can this catalogue row fill this build slot?
 *
 * The catalogue's buckets are broad on purpose: a retailer's "Cooling" aisle
 * holds CPU coolers, case fans and fan trays, and its "Case" aisle holds
 * chassis bundles with a PSU inside. That is fine for search — those are real
 * listings at real prices — but it is wrong for a BUILD: a fan tray cannot cool
 * a processor, and a single case fan is not a chassis.
 *
 * The generator used to pick purely by price and performance score inside a
 * category share, so the cheapest "cooling" part (a 200 EGP fan tray) won the
 * cooler slot and every generated build shipped without a CPU cooler. This
 * module is the one place that decides "is this really a cooler / a chassis",
 * so the deterministic fallback and the AI selection cannot disagree.
 */

/** A tray, a single case fan or a fan kit is not a CPU cooler. */
const NOT_A_COOLER = /fan tray|case fan|chassis fan|fans? for|pre-installed fan|replacement fan|fan kit|fan hub|\bcontroller\b|\brgb hub\b/i;

/**
 * Words that make a cooling listing an actual CPU cooler.
 *
 * Deliberately narrow: the brand "ID-COOLING"/"Cooler Master" is not evidence
 * that a product is a cooler, and a 120mm fan titled "... Hydraulic Bearing Fan"
 * carries the brand and nothing else. A cooler names itself one.
 */
/**
 * "Cooler" only counts when it is not the brand.
 *
 * Measured on a generated build: a "Cooler Master C10L Wired RGB Controller"
 * filled the COOLING slot because the brand supplied the word "Cooler".
 */
const CPU_COOLER = /\bcpu cool|\bair cool|\bliquid cool|\bwater cool|\bheatsink\b|\bheat ?pipe\b|\baio\b|\bcooler\b(?!\s*master)/i;

/** A cooling listing that is really a bare fan. */
const BARE_FAN = /\bfans?\b/i;

/** Chassis form factors: the words a case is actually sold under. */
const CHASSIS = /\bchassis\b|\b(?:mid|full|super|mini)[- ]?tower\b|\btower case\b|\b(?:pc|computer|gaming) case\b/i;

/** A single fan or a fan tray is never a chassis. */
const FAN_PRODUCT = /\bfans?\b/i;

/**
 * Panels and drive cages: parts only a chassis has.
 *
 * Checked before the fan guard because a case legitimately says "2x 120mm Fans"
 * (they come pre-installed) and must still be a chassis.
 */
const ENCLOSURE = /\btempered glass\b|\bhdd cage\b|\bi\/o panel\b|\bmasterbox\b|\bmesh front\b|\bside panel\b/i;

export function isCpuCooler(name) {
    const text = String(name ?? '');
    if (!text)
        return false;
    if (NOT_A_COOLER.test(text))
        return false;
    // A chassis is not a cooler, whatever its brand is called: "Cooler Master
    // MasterBox 600 ... Front Panel" carries the word "Cooler" in the brand only.
    if (ENCLOSURE.test(text))
        return false;
    // "... 120mm Fan" with no cooler noun is a case fan, whatever the brand says.
    if (BARE_FAN.test(text) && !/\bcpu cool|\bair cool|\bliquid cool|\bwater cool|\bheatsink\b|\baio\b|\btower\b/i.test(text))
        return false;
    return CPU_COOLER.test(text);
}

export function isChassis(name) {
    const text = String(name ?? '');
    if (!text)
        return false;
    // "... Ring Blade Fan ... for PC Case" is a fan that mentions a case; a chassis
    // names a form factor and does not sell itself as a fan. "8-Fan Mid-Tower Case"
    // still passes on "mid-tower".
    if (ENCLOSURE.test(text))
        return true;
    if (FAN_PRODUCT.test(text) && !/\bchassis\b|\b(?:mid|full|super|mini)[- ]?tower\b/i.test(text))
        return false;
    return CHASSIS.test(text);
}

/**
 * True when a component may be used for its own category in a build.
 *
 * Only the two ambiguous categories need a predicate; every other bucket is
 * already specific (a processor listing is a processor).
 */
export function isEligibleForBuild(component) {
    if (!component)
        return false;
    switch (component.category) {
        case 'cooling':
            return isCpuCooler(component.name);
        case 'case':
            return isChassis(component.name);
        case 'ram':
            // Measured on a generated build: "Crucial 32Gb DDR4 2666Mhz Laptop
            // Memory" filled the MEMORY slot of a desktop board. A SO-DIMM does
            // not fit a DIMM slot, whatever its generation says.
            return !/\b(?:laptop|notebook|so-?dimm)\b/i.test(String(component.name ?? ''));
        case 'motherboard':
            // A chassis is not a board. Measured on /b/flagship-4k-gaming, whose
            // MOTHERBOARD slot held a "Cooler Master MasterBox 600" case that the
            // classifier had filed as a board on the words "motherboard support".
            return !ENCLOSURE.test(String(component.name ?? '')) && !CHASSIS.test(String(component.name ?? ''));
        default:
            return true;
    }
}
