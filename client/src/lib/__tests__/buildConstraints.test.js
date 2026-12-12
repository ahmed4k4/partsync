import { describe, expect, it } from 'vitest';
import { parseBuildConstraints, unmetConstraints } from '@/lib/buildConstraints';
const part = (id, category, name, price = 1000) => ({ id, category, name, price, stockStatus: 'in_stock' });
const CAT = [part('c1', 'cpu', 'AMD Ryzen 5 5600X Processor'), part('c2', 'cpu', 'Intel Core i5-14400 Processor'), part('g1', 'gpu', 'ASUS TUF RTX 5070 12GB'), part('g2', 'gpu', 'Sapphire Radeon RX 7900 XT 20GB'), part('s1', 'storage', 'WD Black SN850X 1TB NVMe')];
describe('notes', () => {
    it('reads an Intel request', () => {
        const c = parseBuildConstraints('I want an Intel CPU, quiet please', CAT);
        expect(c.cpuVendor).toBe('intel');
    });
    it('finds a part named outright', () => {
        const c = parseBuildConstraints('I want the SN850X for storage', CAT);
        expect(c.required.some((r) => r.id === 's1')).toBe(true);
    });
    it('says what had to differ', () => {
        const c = parseBuildConstraints('I want an Intel CPU', CAT);
        const notes = unmetConstraints(c, { cpu: CAT[0], gpu: CAT[2] }, CAT);
        expect(notes[0].code).toBe('cpuVendor');
        expect(notes[0].params.brand).toBe('Intel');
        expect(notes[0].params.part).toMatch(/Ryzen 5 5600X/);
    });
    it('names the real reason when no board takes that chip', () => {
        const amdOnly = CAT.filter((row) => row.category !== 'motherboard')
            .concat([{ id: 'm9', category: 'motherboard', name: 'Gigabyte B450M H', price: 1188, specs: { socket: 'AM4' } }]);
        const c = parseBuildConstraints('I want an Intel CPU', amdOnly);
        const notes = unmetConstraints(c, { cpu: CAT[0] }, amdOnly);
        expect(notes[0].code).toBe('noBoardForBrand');
    });
    it('stays quiet when the build honours the notes', () => {
        const c = parseBuildConstraints('I want an Intel CPU', CAT);
        expect(unmetConstraints(c, { cpu: CAT[1] })).toEqual([]);
    });
});

describe('a model the catalogue does not carry', () => {
    it('reports it instead of dropping it silently', () => {
        const c = parseBuildConstraints('I want an RTX 5090', CAT);
        expect(c.missing.some((m) => m.category === 'gpu')).toBe(true);
        const notes = unmetConstraints(c, { gpu: CAT[2] }, CAT);
        expect(notes[0].code).toBe('missingModel');
        expect(notes[0].params.label).toMatch(/5090/);
        expect(notes[0].params.part).toMatch(/RTX 5070/);
    });
});
