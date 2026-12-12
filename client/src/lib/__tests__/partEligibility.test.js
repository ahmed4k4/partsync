import { describe, expect, it } from 'vitest';
import { isChassis, isCpuCooler, isEligibleForBuild } from '../partEligibility';

/**
 * A retailer's "Cooling" aisle holds CPU coolers, case fans and fan trays, and its
 * "Case" aisle holds chassis bundles. Search may show all of them; a BUILD may not.
 *
 * Every name below is a real catalogue row. Two of them shipped inside generated
 * builds before this filter existed: a ring-blade case fan in the CASE slot and a
 * hydraulic-bearing case fan in the COOLING slot.
 */
describe('isCpuCooler', () => {
    it('accepts a cooler that names itself one', () => {
        expect(isCpuCooler('ID-COOLING SE-214-XT CPU Cooler')).toBe(true);
        expect(isCpuCooler('DeepCool AK400 Air Cooler')).toBe(true);
        expect(isCpuCooler('NZXT Kraken 240 AIO Liquid Cooler')).toBe(true);
        expect(isCpuCooler('Thermalright Peerless Assassin 120 SE CPU Cooler with 2 Fans')).toBe(true);
    });
    it('rejects a bare case fan even when the brand says COOLING', () => {
        expect(isCpuCooler('ID-COOLING DK-03 120mm Hydraulic Bearing Fan Black')).toBe(false);
        expect(isCpuCooler('Cooler Master SickleFlow 120mm Fan')).toBe(false);
    });
    it('rejects a fan tray', () => {
        expect(isCpuCooler('DeepCool Pre-Installed Fans for MATREXX40 (Fan Tray)')).toBe(false);
    });
});

describe('isChassis', () => {
    it('accepts a real case, including one that advertises its fans', () => {
        expect(isChassis('Xigmatek Heaven Air Arctic White 8-Fan ARGB Mid-Tower Case')).toBe(true);
        expect(isChassis('Corsair 4000D Airflow Mid-Tower ATX Case')).toBe(true);
        expect(isChassis('DeepCool MATREXX40 Mid-Tower Case')).toBe(true);
    });
    it('rejects a fan that merely mentions a PC case', () => {
        expect(isChassis('Cooler Master Mobius 120P ARGB Interconnecting Ring Blade Fan for PC Case, Liquid and Air Cooler')).toBe(false);
    });
});

describe('isEligibleForBuild', () => {
    it('only constrains the two ambiguous categories', () => {
        expect(isEligibleForBuild({ category: 'gpu', name: 'ASUS Dual GeForce RTX 5070' })).toBe(true);
        expect(isEligibleForBuild({ category: 'case', name: 'Cooler Master Mobius 120P Fan for PC Case' })).toBe(false);
        expect(isEligibleForBuild({ category: 'cooling', name: 'ID-COOLING DK-03 120mm Fan' })).toBe(false);
    });
});

describe('enclosure vocabulary', () => {
    /**
     * Measured on the published prebuilt /b/flagship-4k-gaming: its MOTHERBOARD
     * slot held a "Cooler Master MasterBox 600" chassis. The title says
     * "Back-connected motherboard support" and "Front Panel", and the brand says
     * "Cooler" - three words that are not the product's own noun.
     */
    const MASTERBOX = 'Cooler Master MasterBox 600 White — Back-connected motherboard support, FineMesh Performance Front Panel, Optimized airflow, Removable HDD cage - MB600-WGNN-S00';
    it('never reads a chassis as a cooler, whatever the brand is called', () => {
        expect(isCpuCooler(MASTERBOX)).toBe(false);
    });
    it('never reads a chassis as a motherboard', () => {
        expect(isEligibleForBuild({ category: 'motherboard', name: MASTERBOX })).toBe(false);
    });
    it('accepts a glass-front chassis that ships with pre-installed fans', () => {
        const c102 = 'GIGABYTE C102 GLASS 2x 120mm Fans — Optimized Airflow Design, Full-Size Tempered Glass, USB 3.0 x2 on I/O panel';
        expect(isChassis(c102)).toBe(true);
        expect(isCpuCooler(c102)).toBe(false);
    });
    it('still accepts a board that lists a front-panel header', () => {
        const board = 'ASUS TUF Gaming Z790-PRO WiFi 6E — LGA 1700 - ATX Gaming Motherboard DDR5,PCIe 5.0X 16,Front Panel USB 20Gbps Type-C';
        expect(isEligibleForBuild({ category: 'motherboard', name: board })).toBe(true);
    });
});

describe('memory', () => {
    it('does not put laptop SO-DIMM memory in a desktop build', () => {
        expect(isEligibleForBuild({ category: 'ram', name: 'Crucial 32Gb DDR4 2666Mhz Laptop Memory' })).toBe(false);
        expect(isEligibleForBuild({ category: 'ram', name: 'ADATA Premier 32GB DDR4 2666MHz non-ECC Unbuffered CL19 UDIMM' })).toBe(true);
    });
});

describe('cooler brand versus cooler product', () => {
    it('does not accept an RGB controller from Cooler Master as a CPU cooler', () => {
        expect(isCpuCooler('Cooler Master C10L Wired RGB Controller')).toBe(false);
        expect(isEligibleForBuild({ category: 'cooling', name: 'Cooler Master C10L Wired RGB Controller' })).toBe(false);
    });
    it('still accepts a real Cooler Master air cooler', () => {
        expect(isCpuCooler('Cooler Master Hyper 212 Black Edition CPU Air Cooler')).toBe(true);
    });
});
