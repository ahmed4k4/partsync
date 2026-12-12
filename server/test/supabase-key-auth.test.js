import test from 'node:test';
import assert from 'node:assert/strict';
import { isSupabaseApiKeyAuthorized } from '../lib/supabaseKeyAuth.js';

const secretKey = 'sb_secret_test-only';
const legacyKey = 'eyJhbGciOiJIUzI1NiJ9.legacy-test';

const request = (headers = {}) => new Request('https://example.test/functions/v1/retailer-sync', { headers });

test('accepts a new secret key only from the apikey header', () => {
    assert.equal(isSupabaseApiKeyAuthorized(request({ apikey: secretKey }), secretKey), true);
    assert.equal(isSupabaseApiKeyAuthorized(request({ authorization: `Bearer ${secretKey}` }), secretKey), false);
});

test('accepts legacy JWT keys in the apikey header during migration', () => {
    assert.equal(isSupabaseApiKeyAuthorized(request({ apikey: legacyKey }), legacyKey), true);
});

test('accepts legacy JWT bearer authentication during migration', () => {
    assert.equal(isSupabaseApiKeyAuthorized(request({ authorization: `Bearer ${legacyKey}` }), legacyKey), true);
});

test('rejects missing, incorrect, or mixed invalid credentials', () => {
    assert.equal(isSupabaseApiKeyAuthorized(request(), secretKey), false);
    assert.equal(isSupabaseApiKeyAuthorized(request({ apikey: 'wrong-key' }), secretKey), false);
    assert.equal(isSupabaseApiKeyAuthorized(request({ apikey: 'wrong-key', authorization: `Bearer ${legacyKey}` }), secretKey), false);
    assert.equal(isSupabaseApiKeyAuthorized(request({ authorization: `Basic ${secretKey}` }), secretKey), false);
});
