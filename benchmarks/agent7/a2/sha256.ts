// Agent 7 P7.2: Agent 2's pure-JS SHA-256 (activation claim identities) vs an exact pure-JS variant with the same
// output. Agent areas may not import node:crypto (Agent 1's production-safety test), so the alternative stays
// pure JS; node:crypto is used HERE only as the correctness oracle. Research only: Agent 2 owns sha256.ts.
// Complete baseline coverage (every stroke fingerprinted, S6-D02) is NOT reduced: only the hash gets faster.
//
//   node benchmarks/agent7/a2/sha256.ts --a2=<checkout> [--write]

import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const W = new Int32Array(64);
const HEX: string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
const enc = new TextEncoder();
let scratch = new Uint8Array(4096);

/** FIPS 180-4 SHA-256, pure JS: local int32 state, one reused message schedule, no per-block allocation. */
export function sha256Fast(data: Uint8Array): Uint8Array {
  const len = data.length, total = Math.ceil((len + 9) / 64) * 64;
  if (scratch.length < total) scratch = new Uint8Array(total * 2);
  const m = scratch; m.set(data); m.fill(0, len, total); m[len] = 0x80;
  const bitsHi = Math.floor(len / 0x20000000), bitsLo = (len << 3) >>> 0;
  m[total - 8] = bitsHi >>> 24; m[total - 7] = bitsHi >>> 16; m[total - 6] = bitsHi >>> 8; m[total - 5] = bitsHi;
  m[total - 4] = bitsLo >>> 24; m[total - 3] = bitsLo >>> 16; m[total - 2] = bitsLo >>> 8; m[total - 1] = bitsLo;
  let h0 = 0x6a09e667 | 0, h1 = 0xbb67ae85 | 0, h2 = 0x3c6ef372 | 0, h3 = 0xa54ff53a | 0, h4 = 0x510e527f | 0, h5 = 0x9b05688c | 0, h6 = 0x1f83d9ab | 0, h7 = 0x5be0cd19 | 0;
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) { const j = off + i * 4; W[i] = (m[j]! << 24) | (m[j + 1]! << 16) | (m[j + 2]! << 8) | m[j + 3]!; }
    for (let i = 16; i < 64; i++) {
      const x = W[i - 15]!, y = W[i - 2]!;
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      W[i] = (W[i - 16]! + s0 + W[i - 7]! + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i]! + W[i]!) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + h) | 0;
  }
  const out = new Uint8Array(32);
  [h0, h1, h2, h3, h4, h5, h6, h7].forEach((v, i) => { out[i * 4] = v >>> 24; out[i * 4 + 1] = v >>> 16; out[i * 4 + 2] = v >>> 8; out[i * 4 + 3] = v; });
  return out;
}
export function sha256HexFast(text: string): string { const d = sha256Fast(enc.encode(text)); let s = ''; for (let i = 0; i < 32; i++) s += HEX[d[i]!]; return s; }

async function main(): Promise<void> {
  const root = process.argv.find((a) => a.startsWith('--a2='))?.slice(5);
  if (root === undefined) throw new Error('--a2=<checkout> required');
  const A2 = await import(pathToFileURL(join(root, 'src/activation/sha256.ts')).href) as { sha256(d: Uint8Array): Uint8Array; sha256Hex(t: string): string };
  const F = await import('../lib/fixtures.ts') as Record<string, any>;
  // Correctness: lengths 0..300 (every padding boundary), random bytes, plus 1 MB; three-way equality.
  let seed = 5; const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed >>> 24; };
  let mismatches = 0, cases = 0;
  const check = (d: Uint8Array): void => { cases++; const o = createHash('sha256').update(d).digest('hex'); const a = Buffer.from(A2.sha256(d)).toString('hex'); const b = Buffer.from(sha256Fast(d)).toString('hex'); if (o !== a || o !== b) mismatches++; };
  for (let n = 0; n <= 300; n++) check(Uint8Array.from({ length: n }, rnd));
  check(Uint8Array.from({ length: 1 << 20 }, rnd));
  // Workload: the claim-id text of every stroke of a 60-page typical synthetic notebook (as identity.ts builds it).
  const texts: string[] = [];
  for (const page of F.syntheticNotebook(23, 60, 'typical')) for (const s of page.strokes) { const x0 = s.points[0].x, y0 = s.points[0].y; texts.push(s.points.map((p: { x: number; y: number }) => `${Math.round(p.x - x0)},${Math.round(p.y - y0)}`).join(' ')); }
  const bytes = texts.reduce((t, s) => t + s.length, 0);
  const time = (f: (s: string) => string): number => { for (const s of texts.slice(0, 200)) f(s); const t = performance.now(); for (let r = 0; r < 3; r++) for (const s of texts) f(s); return Math.round(((performance.now() - t) / 3) * 10) / 10; };
  const sameHex = texts.every((s) => A2.sha256Hex(s) === sha256HexFast(s));
  const out = { generatedAt: new Date().toISOString(), node: process.version, correctness: { cases, mismatches, claimTextsIdentical: sameHex }, workload: { strokes: texts.length, bytes }, ms: { a2: time(A2.sha256Hex), fast: time(sha256HexFast), nodeCryptoReferenceOnly: time((s) => createHash('sha256').update(s).digest('hex')) } };
  console.log(JSON.stringify(out));
  if (process.argv.includes('--write')) {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'results'); mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'a2-sha256.json'), `${JSON.stringify(out, null, 1)}\n`);
  }
}
if (import.meta.main) await main();
