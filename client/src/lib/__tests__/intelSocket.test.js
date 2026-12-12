import { describe, expect, it } from 'vitest';
import { inferSpecs } from '@/lib/specInference';
describe('Intel socket from the model number', () => {
    it('reads "Core I9 10900F" with a space as LGA1200', () => {
        expect(inferSpecs({ category: 'cpu', name: 'Intel Core I9 10900F Processor' })?.socket).toBe('LGA1200');
    });
    it('still reads the hyphenated and 12th-gen forms', () => {
        expect(inferSpecs({ category: 'cpu', name: 'Intel Core i9-11900K' })?.socket).toBe('LGA1200');
        expect(inferSpecs({ category: 'cpu', name: 'Intel Core i5-12400F' })?.socket).toBe('LGA1700');
    });
});
