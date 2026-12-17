// Pure SHA-256 (FIPS 180-4) for ledger keys and activation claim identities. Agent areas may not
// import node:crypto (tests/unit/productionSafety.test.ts), so this implementation keeps the
// activation layer dependency-free. Not used for secrecy: only for stable, collision-resistant keys
// and for accidental-corruption checks.
//
// P1f (Agent 7 P7.2, C-3 regression): the same algorithm, restructured for speed with BOUNDED
// allocation. Blocks are read straight from the input (no padded copy of the whole message); only
// the final one or two blocks are assembled in a fixed 128-byte buffer; state lives in local int32
// variables; the 64-word schedule is one reused array. Extra memory is constant (≈ 0.4 KB) whatever
// the input size. Digests are identical to the previous implementation and to node:crypto
// (tests/unit/activation/sha256.test.ts). Every stroke is still hashed: coverage is unchanged.

const K = new Int32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const W = new Int32Array(64);
const H = new Int32Array(8);
const TAIL = new Uint8Array(128);
const ENCODER = new TextEncoder();

/** Compresses the 64-byte block at `off` of `m` into H. */
function block(m: Uint8Array, off: number): void {
  for (let i = 0; i < 16; i++) { const j = off + i * 4; W[i] = (m[j]! << 24) | (m[j + 1]! << 16) | (m[j + 2]! << 8) | m[j + 3]!; }
  for (let i = 16; i < 64; i++) {
    const x = W[i - 15]!, y = W[i - 2]!;
    const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
    const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
    W[i] = (W[i - 16]! + s0 + W[i - 7]! + s1) | 0;
  }
  let a = H[0]!, b = H[1]!, c = H[2]!, d = H[3]!, e = H[4]!, f = H[5]!, g = H[6]!, h = H[7]!;
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i]! + W[i]!) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  H[0] = (H[0]! + a) | 0; H[1] = (H[1]! + b) | 0; H[2] = (H[2]! + c) | 0; H[3] = (H[3]! + d) | 0;
  H[4] = (H[4]! + e) | 0; H[5] = (H[5]! + f) | 0; H[6] = (H[6]! + g) | 0; H[7] = (H[7]! + h) | 0;
}

export function sha256(data: Uint8Array): Uint8Array {
  if (!(data instanceof Uint8Array)) throw new TypeError('sha256 expects a Uint8Array');
  const len = data.length;
  H[0] = 0x6a09e667; H[1] = 0xbb67ae85 | 0; H[2] = 0x3c6ef372; H[3] = 0xa54ff53a | 0;
  H[4] = 0x510e527f; H[5] = 0x9b05688c | 0; H[6] = 0x1f83d9ab; H[7] = 0x5be0cd19;
  const full = len - (len % 64);
  for (let off = 0; off < full; off += 64) block(data, off);
  // Final one or two blocks: the remaining bytes, 0x80, zeros and the 64-bit big-endian bit length.
  const rest = len - full;
  const tailLen = rest + 9 <= 64 ? 64 : 128;
  TAIL.fill(0, 0, tailLen);
  TAIL.set(data.subarray(full), 0);
  TAIL[rest] = 0x80;
  const hi = Math.floor(len / 0x20000000), lo = (len << 3) >>> 0;
  TAIL[tailLen - 8] = hi >>> 24; TAIL[tailLen - 7] = hi >>> 16; TAIL[tailLen - 6] = hi >>> 8; TAIL[tailLen - 5] = hi;
  TAIL[tailLen - 4] = lo >>> 24; TAIL[tailLen - 3] = lo >>> 16; TAIL[tailLen - 2] = lo >>> 8; TAIL[tailLen - 1] = lo;
  block(TAIL, 0);
  if (tailLen === 128) block(TAIL, 64);
  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) { const v = H[i]!; out[i * 4] = v >>> 24; out[i * 4 + 1] = v >>> 16; out[i * 4 + 2] = v >>> 8; out[i * 4 + 3] = v; }
  return out;
}

const HEX_CODES = Uint16Array.from('0123456789abcdef', (c) => c.charCodeAt(0));
const HEX_OUT = new Uint16Array(64);
export function sha256Hex(text: string): string {
  const d = sha256(ENCODER.encode(text));
  for (let i = 0; i < 32; i++) { HEX_OUT[i * 2] = HEX_CODES[d[i]! >>> 4]!; HEX_OUT[i * 2 + 1] = HEX_CODES[d[i]! & 15]!; }
  return String.fromCharCode.apply(null, HEX_OUT as unknown as number[]); // one flat 64-character string
}
