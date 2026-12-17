// P1f section H (Agent 7 H-1): the faster base64 encoder is byte-identical to the previous encoder
// and to Node's Buffer (used here as an oracle only), refuses malformed and oversize input before
// allocating, and honours a cancelled request. Synthetic bytes only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { HELPER_LIMITS, base64 } from '../../../src/recognition/index.ts';
import { base64Legacy } from '../../fixtures/recognition/base64Legacy.ts';

let seed = 3;
const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed >>> 24; };
const bytes = (n: number) => Uint8Array.from({ length: n }, rnd);
const oracle = (b: Uint8Array) => Buffer.from(b.buffer, b.byteOffset, b.byteLength).toString('base64');

describe('base64: identical output', () => {
  test('RFC 4648 test vectors', () => {
    const enc = (s: string) => base64(new TextEncoder().encode(s));
    assert.deepEqual(['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar'].map(enc), ['', 'Zg==', 'Zm8=', 'Zm9v', 'Zm9vYg==', 'Zm9vYmE=', 'Zm9vYmFy']);
  });
  test('every length 0..400 equals the previous encoder and the oracle', () => {
    for (let n = 0; n <= 400; n++) { const b = bytes(n); const o = oracle(b); assert.equal(base64(b), o, `n=${n}`); assert.equal(base64Legacy(b), o); }
  });
  test('all byte values, and subarray views', () => {
    const all = Uint8Array.from({ length: 256 }, (_, i) => i);
    assert.equal(base64(all), oracle(all));
    const big = bytes(1000);
    for (const [s, e] of [[1, 2], [5, 9], [10, 999], [333, 334]]) assert.equal(base64(big.subarray(s, e)), oracle(big.subarray(s, e)));
  });
  test('the maximum permitted bitmap (2048 × 2048 gray8) is identical, and fits the request line limit', () => {
    const b = bytes(HELPER_LIMITS.maxImagePixels);
    const s = base64(b, { maxBytes: HELPER_LIMITS.maxImagePixels });
    assert.equal(s, oracle(b));
    assert.equal(s.length, Math.ceil(HELPER_LIMITS.maxImagePixels / 3) * 4);
    assert.match(s.slice(0, 64), /^[A-Za-z0-9+/]+$/);
  });
});

describe('base64: malformed input, limits and cancellation', () => {
  test('non-byte input is refused (no silent coercion)', () => {
    for (const bad of ['abc', [1, 2, 3], null, undefined, new Uint16Array(3), new ArrayBuffer(3)]) assert.throws(() => base64(bad as never), TypeError);
  });
  test('input above maxBytes is refused before any allocation', () => {
    assert.throws(() => base64(new Uint8Array(HELPER_LIMITS.maxImagePixels + 1), { maxBytes: HELPER_LIMITS.maxImagePixels }), RangeError);
  });
  test('a cancelled request is refused before any work', () => {
    const ac = new AbortController(); ac.abort();
    assert.throws(() => base64(bytes(10), { signal: ac.signal }), (e: Error) => e.name === 'AbortError');
  });
});
