// TEAM P04 | STEP P04-028 | Review this file, then remove this marker only.
import { describe, expect, it } from 'vitest';
import { retailerImageUrl } from '../retailerImage';
describe('retailerImageUrl', () => {
    it('passes through a normal CDN photo', () => {
        const url = 'https://elbadrgroupeg.store/image/cache/catalog/products_2025/gpu-250x250.webp';
        expect(retailerImageUrl(url)).toBe(url);
    });
    it('unwraps the Next.js image proxy Sigma used to publish', () => {
        const url = 'https://sigma-computer.com/_next/image?url=https%3A%2F%2Fapi.sigma-computer.com%2Fmedia%2Fabc&w=384&q=75';
        expect(retailerImageUrl(url)).toBe('https://api.sigma-computer.com/media/abc');
    });
    it('passes a Sigma media URL that is already direct', () => {
        const url = 'https://api.sigma-computer.com/media/750x750-abc';
        expect(retailerImageUrl(url)).toBe(url);
    });
    it.each([
        [null],
        [undefined],
        [''],
        ['/image/placeholder.png'],
        ['https://shop.example/static/no_image.jpg'],
        ['https://shop.example/img/spacer.gif'],
        ['not-a-url'],
    ])('rejects %s', (value) => {
        expect(retailerImageUrl(value)).toBeNull();
    });
    it('does not reject a filename that merely starts with a placeholder word', () => {
        const url = 'https://shop.example/image/blanket-gpu.jpg';
        expect(retailerImageUrl(url)).toBe(url);
    });
});
