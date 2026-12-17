// EXPERIMENTAL — Agent 11 O-N2 acceptance kit for the PRODUCTION raw-DEFLATE function given to the .rmdoc reader
// (test fixture; synthetic bytes built in memory only, nothing written).
// Two parts, both runnable against ANY `Inflate = (data, maxOutput) => Uint8Array`:
//   contractCases  — the function on its own: exact output, a hard output bound, truncated and corrupt streams refused.
//   readerCases    — the function inside readZipStrict: misleading declared sizes, truncated archives and streams,
//                    and wrong results are all refused with a content-free PrototypeError, and the reader never asks
//                    for more than the declared size.
// A case returns { id, ok, detail }: detail is a fixed code or a number, never data.
import { deflateRawSync, inflateRawSync, constants } from 'node:zlib';
import { readZipStrict, RMDOC_LIMITS, type Inflate } from '../../../prototypes/agent11/nativeDocument.ts';
import { PrototypeError } from '../../../prototypes/agent11/common.ts';
import { zipEntries, type ZEntry } from './rmdocWriter.ts';

export interface KitResult { readonly id: string; readonly what: string; readonly ok: boolean; readonly detail: string }
const TIME_BOUND_MS = 2000;

/** Deterministic pseudo-random bytes (incompressible). */
function noise(n: number, seed = 7): Uint8Array {
  const out = new Uint8Array(n);
  let s = seed >>> 0;
  for (let i = 0; i < n; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; out[i] = s >>> 24; }
  return out;
}
const text = (n: number) => new TextEncoder().encode('synthetic page text 0123456789 '.repeat(Math.ceil(n / 31)).slice(0, n));
const deflate = (d: Uint8Array, level = 6) => new Uint8Array(deflateRawSync(d, { level }));
const eq = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

type Outcome = { kind: 'value'; value: unknown; ms: number } | { kind: 'threw'; ms: number };
function call(inflate: Inflate, data: Uint8Array, max: number): Outcome {
  const t = performance.now();
  try { const value = inflate(data, max); return { kind: 'value', value, ms: performance.now() - t }; } catch { return { kind: 'threw', ms: performance.now() - t }; }
}
const bounded = (o: Outcome, max: number) => o.kind === 'threw' || (o.value instanceof Uint8Array && o.value.length <= max);

export function contractCases(inflate: Inflate): KitResult[] {
  const out: KitResult[] = [];
  const add = (id: string, what: string, ok: boolean, detail: string) => out.push(Object.freeze({ id, what, ok, detail }));
  // I1 exact round trips: stored, fixed and dynamic Huffman blocks, empty, one byte, incompressible, repetitive.
  const payloads: [string, Uint8Array, number][] = [['empty', new Uint8Array(0), 6], ['one-byte', Uint8Array.of(42), 6], ['stored', noise(70_000), 0],
    ['fixed', text(40), 1], ['dynamic', text(200_000), 9], ['incompressible', noise(100_000), 9], ['zeros', new Uint8Array(1 << 20), 9]];
  for (const [name, p, level] of payloads) {
    const o = call(inflate, deflate(p, level), Math.max(1, p.length));
    add(`I1-${name}`, 'exact output, a Uint8Array', o.kind === 'value' && o.value instanceof Uint8Array && eq(o.value, p), o.kind);
  }
  // I2 output exactly at the bound is allowed; one byte over is not delivered.
  const p = text(4096);
  const at = call(inflate, deflate(p), p.length), over = call(inflate, deflate(p), p.length - 1);
  add('I2-at-bound', 'output of exactly maxOutput bytes is returned', at.kind === 'value' && at.value instanceof Uint8Array && eq(at.value, p), at.kind);
  add('I2-over-bound', 'output one byte over maxOutput is refused or cut at the bound', bounded(over, p.length - 1), over.kind);
  // I3 decompression bomb: 32 MiB of zeros (about 32 KiB compressed) against a 1 MiB bound, within the time bound.
  const bomb = deflate(new Uint8Array(32 << 20), 9), max = 1 << 20;
  const b = call(inflate, bomb, max);
  add('I3-bomb', 'a 1000:1 stream stops at the bound', bounded(b, max) && b.ms < TIME_BOUND_MS, b.kind === 'threw' ? 'threw' : `returned:${(b.value as Uint8Array)?.length ?? -1}`);
  // I4 a stream whose output fits but whose ratio is extreme (tiny bound): still bounded.
  const tiny = call(inflate, bomb, 1);
  add('I4-tiny-bound', 'maxOutput 1 against a bomb', bounded(tiny, 1) && tiny.ms < TIME_BOUND_MS, tiny.kind);
  // I5 truncated streams (cut in the middle, the last byte, all but the first byte) are refused, never partial data.
  const full = deflate(text(50_000));
  for (const [name, cut] of [['half', full.length >> 1], ['last-byte', full.length - 1], ['first-byte-only', 1]] as const) {
    const o = call(inflate, full.subarray(0, cut), 50_000);
    add(`I5-truncated-${name}`, 'a truncated stream is refused', o.kind === 'threw', o.kind);
  }
  // I6 corrupt streams: reserved block type, bad stored length complement, invalid distance, empty input.
  const storedBad = Uint8Array.of(0x01, 0x05, 0x00, 0x00, 0x00, 1, 2, 3, 4, 5);          // LEN 5, NLEN not its complement
  const farDistance = Uint8Array.of(0x03, 0x02, 0x00);                                   // fixed block: length 3, distance 1, no prior output
  for (const [name, d] of [['reserved-block', Uint8Array.of(0xff, 0xff)], ['stored-length', storedBad], ['distance', farDistance], ['empty-input', new Uint8Array(0)]] as const) {
    const o = call(inflate, d, 1024);
    add(`I6-corrupt-${name}`, 'a corrupt stream is refused', o.kind === 'threw', o.kind);
  }
  // I7 the input is not modified.
  const input = deflate(text(10_000)), copy = input.slice();
  call(inflate, input, 10_000);
  add('I7-input-unchanged', 'the input bytes are not modified', eq(input, copy), 'compared');
  return out;
}

// ------------------------------------------------------------------------------------------------ reader level

const NAME = (i: number) => `00000000-0000-4000-8000-0000000000d1/00000000-0000-4000-8000-0000000001${(i * 16).toString(16).padStart(2, '0')}.rm`;
/** Overwrites the compressed size of entry `k` in both the local and the central record. */
export function setCompressedSize(zip: Uint8Array, k: number, size: number): Uint8Array {
  const z = zip.slice(), dv = new DataView(z.buffer);
  let cd = -1;
  for (let p = z.length - 22; p >= 0; p--) if (dv.getUint32(p, true) === 0x06054b50) { cd = dv.getUint32(p + 16, true); break; }
  for (let i = 0, p = cd; ; i++) {
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
    if (i === k) { dv.setUint32(p + 20, size, true); dv.setUint32(dv.getUint32(p + 42, true) + 18, size, true); return z; }
    p += 46 + nl + xl + cl;
  }
}
/** Content-free refusal: a PrototypeError whose message holds no digits run, path or id. */
const contentFree = (e: unknown) => e instanceof PrototypeError && !/\d{3,}|[/\\]|[0-9a-f]{8}-/.test(e.message);

export function readerCases(inflate: Inflate): KitResult[] {
  const out: KitResult[] = [];
  const add = (id: string, what: string, ok: boolean, detail: string) => out.push(Object.freeze({ id, what, ok, detail }));
  const calls: { max: number; returned: number }[] = [];
  const watched: Inflate = (d, max) => { const r = inflate(d, max); calls.push({ max, returned: r instanceof Uint8Array ? r.length : -1 }); return r; };
  const attempt = (zip: Uint8Array, f: Inflate = watched) => {
    calls.length = 0;
    const t = performance.now();
    try { readZipStrict(zip, f); return { refused: false, clean: true, ms: performance.now() - t, inflated: calls.length }; }
    catch (e) { return { refused: true, clean: contentFree(e), ms: performance.now() - t, inflated: calls.length }; }
  };
  const entries = (over: Partial<ZEntry>[] = []): ZEntry[] => [0, 1, 2].map((i) => ({ name: NAME(i), data: text(20_000 + i), ...(over[i] ?? {}) }));
  const good = zipEntries(entries());
  const g = attempt(good);
  add('Z0-baseline', 'a well-formed archive is read', !g.refused && g.inflated === 3, g.refused ? 'refused' : 'read');
  // Z1 declared size SMALLER than the real output: the bound is the declared size, so the stream must not be delivered.
  const small = attempt(zipEntries(entries([{}, { declaredSize: 1000 }])));
  add('Z1-declared-smaller', 'declared size smaller than the stream: refused; never more than declared returned',
    small.refused && small.clean && calls.every((c) => c.returned <= c.max) && calls.every((c) => c.max <= RMDOC_LIMITS.maxEntryBytes), `maxAsked:${Math.max(0, ...calls.map((c) => c.max))}`);
  // Z2 declared size LARGER than the real output: refused after inflating (length check).
  const large = attempt(zipEntries(entries([{}, { declaredSize: 25_000 }])));
  add('Z2-declared-larger', 'declared size larger than the stream: refused', large.refused && large.clean, 'length');
  // Z3 declared size of a bomb (ratio above the limit) is refused before any inflate call.
  const ratio = attempt(zipEntries([{ name: NAME(0), data: new Uint8Array(16), declaredSize: 16 * 1024 * RMDOC_LIMITS.maxRatio }]));
  add('Z3-ratio', 'ratio above the limit refused before inflating', ratio.refused && ratio.inflated === 0, `inflated:${ratio.inflated}`);
  // Z4 one entry or the archive total over the limits: refused before inflating.
  const one = attempt(zipEntries([{ name: NAME(0), data: noise(40_000), declaredSize: RMDOC_LIMITS.maxEntryBytes + 1 }]));
  add('Z4-entry-limit', 'entry over the size limit refused before inflating', one.refused && one.inflated === 0, `inflated:${one.inflated}`);
  const many = attempt(zipEntries([0, 1, 2, 3, 4].map((i) => ({ name: NAME(i), data: noise(40_000, i + 1), declaredSize: 30 << 20 }))));
  add('Z4-total-limit', 'archive total over the limit refused before inflating', many.refused && many.inflated === 0, `inflated:${many.inflated}`);
  // Z5 compressed size declared SHORTER than the stream: the inflate sees a truncated stream and must refuse.
  const realC = deflate(text(20_001)).length;
  const short = attempt(setCompressedSize(good, 1, realC - 8));
  add('Z5-stream-cut', 'compressed size cut short (truncated stream inside the archive): refused', short.refused && short.clean, 'truncated-stream');
  // Z6 truncated archives at 48 cut points: every one refused cleanly, within the time bound, bound never exceeded.
  let all = true, slow = 0;
  for (let i = 1; i <= 48; i++) {
    const r = attempt(good.subarray(0, Math.floor((good.length * i) / 49)));
    if (!r.refused || !r.clean || calls.some((c) => c.returned > c.max)) all = false;
    slow = Math.max(slow, r.ms);
  }
  add('Z6-truncated-archive', 'every truncated archive refused cleanly', all && slow < TIME_BOUND_MS, `cuts:48`);
  // Z7 a throwing inflate becomes a content-free refusal (no message, path or number leaks).
  const leak = attempt(good, () => { throw new Error('/private/path/notebook-12345 secret'); });
  add('Z7-throw-contained', 'an inflate error is refused without its message', leak.refused && leak.clean, 'contained');
  // Z8 wrong results are refused: not a Uint8Array, wrong length, right length with wrong bytes, over the bound.
  for (const [name, f] of [
    ['wrong-type', ((d: Uint8Array, m: number) => Array.from(inflate(d, m))) as unknown as Inflate],
    ['short', ((d: Uint8Array, m: number) => inflate(d, m).subarray(1)) as Inflate],
    ['wrong-bytes', ((d: Uint8Array, m: number) => { const r = inflate(d, m).slice(); r[0] ^= 1; return r; }) as Inflate],
    ['over-bound', ((d: Uint8Array, m: number) => new Uint8Array(m + 1)) as Inflate],
  ] as const) {
    const r = attempt(good, f);
    add(`Z8-${name}`, 'a wrong inflate result is refused', r.refused && r.clean, name);
  }
  return out;
}

/** Inflates that MUST fail the contract (the kit's own negative controls). */
export const NEGATIVE_CONTROLS: Readonly<Record<string, { inflate: Inflate; mustFail: readonly string[] }>> = Object.freeze({
  /** Ignores maxOutput (builds the whole output first): the bomb is delivered. */
  unbounded: { inflate: (d: Uint8Array) => new Uint8Array(inflateRawSync(d)), mustFail: ['I2-over-bound', 'I3-bomb', 'I4-tiny-bound'] },
  /** Accepts truncated streams (returns what it has so far). */
  lenient: { inflate: (d: Uint8Array, m: number) => new Uint8Array(inflateRawSync(d, { finishFlush: constants.Z_SYNC_FLUSH, maxOutputLength: Math.max(1, m) })), mustFail: ['I5-truncated-half', 'I5-truncated-last-byte'] },
});
