import { describe, expect, it } from 'vitest';
import { fallbackBuild } from '@/lib/scoring/fallbackBuild';
const part = (id, category, name, price, specs) => ({ id, category, name, price, specs, stockStatus: 'in_stock', currency: 'EGP', performanceScore: 60 });
const CAT = [
    part('c1', 'cpu', 'Intel Core I9 10900F Processor', 6500, { socket: 'LGA1200', ramType: 'DDR4', tdp: 65 }),
    part('c2', 'cpu', 'AMD Ryzen 5 5600X Processor', 7000, { socket: 'AM4', ramType: 'DDR4', tdp: 65 }),
    part('m1', 'motherboard', 'Gigabyte B450M H Motherboard', 1188, { socket: 'AM4', ramType: 'DDR4', formFactor: 'Micro-ATX' }),
    part('m2', 'motherboard', 'ASUS Prime H510M-E Motherboard', 2400, { socket: 'LGA1200', ramType: 'DDR4', formFactor: 'Micro-ATX' }),
    part('g1', 'gpu', 'Zotac RTX 5060 8GB', 17500, { tdp: 145, recommendedPsu: 550, length: 240 }),
    part('r1', 'ram', 'Crucial 32GB DDR4', 2400, { type: 'DDR4', capacity: 32 }),
    part('s1', 'storage', 'Apacer 256GB NVMe', 2750, { type: 'NVMe SSD' }),
    part('p1', 'psu', 'Antec 1000W', 4250, { wattage: 1000 }),
    part('k1', 'case', 'Bitfenix Nova Mesh', 760, { formFactorSupport: ['ATX', 'Micro-ATX'], maxGpuLength: 330, maxCoolerHeight: 160 }),
    part('f1', 'cooling', 'Xigmatek Apache Plus Air CPU Cooler', 349, { type: 'Air', socketSupport: ['AM4', 'LGA1200'], height: 150 }),
];
describe('a note that forces a platform', () => {
    it('pairs an Intel CPU with an Intel board, never an AM4 one', () => {
        const build = fallbackBuild({ budget: 60000, useCase: 'gaming', notes: 'I want an Intel CPU' }, CAT);
        const cpu = build.items.find((i) => i.category === 'cpu');
        const board = build.items.find((i) => i.category === 'motherboard');
        expect(cpu.componentId).toBe('c1');
        expect(board.componentId).toBe('m2');
    });
});
