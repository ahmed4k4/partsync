// TEAM P03 | STEP P03-067 | Review this file, then remove this marker only.
import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
/**
 * Unit-test config for the deterministic engine layers
 * (compatibility, scoring, performance). Browser-only code is not covered.
 */
export default defineConfig({
    resolve: {
        alias: { '@': path.resolve(__dirname, './src') },
    },
    test: {
        environment: 'node',
        include: ['src/**/*.test.{js,jsx}'],
        reporters: ['default'],
        coverage: {
            provider: 'v8',
            reporter: ['text', 'json-summary'],
            include: ['src/lib/compatibility/**/*.js', 'src/lib/scoring/**/*.js', 'src/lib/performance/**/*.js'],
            exclude: ['**/*.test.js', '**/__tests__/**'],
            thresholds: {
                lines: 80,
                functions: 80,
                statements: 80,
                branches: 75,
            },
        },
    },
});
