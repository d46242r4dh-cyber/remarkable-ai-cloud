// P7.3 Part G: the K-1 reference store model keeps CAS, stale-restoration refusal, early size refusal, no-fallback
// corruption and crash atomicity for both monolithic and segmented records.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crashMatrix, semantics } from '../storage/sizing.ts';

test('store model semantics', () => { const s = semantics(); assert.equal(s.pass, true, JSON.stringify(s)); });
test('crash matrix: monolithic', () => { const r = crashMatrix('mono', 64); assert.equal(r.pass, true, JSON.stringify(r.rows)); });
test('crash matrix: segmented', () => { const r = crashMatrix('seg', 64); assert.equal(r.pass, true, JSON.stringify(r.rows)); });
