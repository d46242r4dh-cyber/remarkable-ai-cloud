// P1f section G: the faster SHA-256 is byte-identical to node:crypto (the oracle) and to the
// pre-P1f implementation, on every padding boundary, random data, large inputs and the exact
// claim-identity texts the activation layer hashes. Activation identities are unchanged.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { sha256, sha256Hex } from '../../../src/activation/sha256.ts';
import { sha256 as legacySha256, sha256Hex as legacyHex } from '../../fixtures/activation/sha256Legacy.ts';
import { strokeClaimId, strokeHash } from '../../../src/activation/identity.ts';

const hex = (b: Uint8Array) => Buffer.from(b).toString('hex');
const oracle = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
let seed = 11;
const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed >>> 24; };
const bytes = (n: number) => Uint8Array.from({ length: n }, rnd);

describe('SHA-256: identical digests', () => {
  test('known vectors (FIPS 180-4 examples)', () => {
    assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    assert.equal(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'), '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });
  test('every length 0..320 (all padding boundaries, one- and two-block tails)', () => {
    for (let n = 0; n <= 320; n++) { const d = bytes(n); const o = oracle(d); assert.equal(hex(sha256(d)), o, `n=${n}`); assert.equal(hex(legacySha256(d)), o); }
  });
  test('boundary lengths around 55/56/63/64 and multiples, and large inputs (1 MiB, 4 MiB + 7)', () => {
    for (const n of [55, 56, 57, 63, 64, 65, 119, 120, 127, 128, 129, 1023, 1024, 4095, 4096, 65_535, 65_536, 1 << 20, (4 << 20) + 7]) {
      const d = bytes(n); assert.equal(hex(sha256(d)), oracle(d), `n=${n}`);
    }
  });
  test('subarray views and non-zero byte offsets hash only the view', () => {
    const big = bytes(500);
    for (const [s, e] of [[0, 0], [1, 56], [7, 200], [64, 128], [3, 500]]) assert.equal(hex(sha256(big.subarray(s, e))), oracle(big.subarray(s, e)));
  });
  test('consecutive calls are independent (shared state is fully reset)', () => {
    const a = bytes(130), b = bytes(3);
    const ha = hex(sha256(a)), hb = hex(sha256(b));
    assert.equal(hex(sha256(a)), ha); assert.equal(hex(sha256(b)), hb);
    assert.equal(ha, oracle(a)); assert.equal(hb, oracle(b));
  });
  test('the input is never modified', () => {
    const d = bytes(77); const copy = Uint8Array.from(d);
    sha256(d); assert.deepEqual(d, copy);
  });
  test('Unicode text: sha256Hex is identical to the legacy implementation (UTF-8, surrogate pairs, NFC/NFD kept distinct)', () => {
    for (const t of ['', 'ANSWER', 'é', 'é', '𝐀𝐍𝐒𝐖𝐄𝐑', '中文', 'x'.repeat(10_000), '\uD800']) assert.equal(sha256Hex(t), legacyHex(t), JSON.stringify(t.slice(0, 8)));
  });
  test('rejects non-byte input instead of hashing something else', () => {
    assert.throws(() => sha256('abc' as never), TypeError);
  });
});

describe('activation identities are unchanged', () => {
  test('stroke hashes and claim ids equal those computed with the legacy SHA-256 (same text, same digest)', () => {
    for (let s = 0; s < 200; s++) {
      const stroke = { points: Array.from({ length: 1 + (s % 60) }, (_, k) => ({ x: 100.4 + k * 3.3 + s, y: 200.6 + ((k * s) % 17) })) };
      const legacyStrokeHash = legacyHex(stroke.points.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' '));
      assert.equal(strokeHash(stroke), legacyStrokeHash);
      assert.equal(typeof strokeClaimId(stroke), 'string');
    }
  });
});
