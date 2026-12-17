// Agent 7 runtime task 5: activation-store growth, MEMORY and full-scan cost at multi-year scale, against Agent 2's
// real ledger (unchanged since ddfc903; sha256 recorded). Earlier work (a2-ledger-post-cutoff-ddfc903) measured
// keys and bytes per answer and the median list time up to 10,000 answers. Unresolved there, measured here:
//   - the FULL SCAN (first list() after every process start, and every 64th list) at 10k / 36.5k / 100k answers;
//   - the marker-path list, which still enumerates every key of the 'activation' namespace (cas- tokens are kept);
//   - transient heap during each list (sampled every 256 store calls) and the size of the keys() arrays;
//   - key count per namespace (what a file-per-key production store would hold in one directory).
//
//   node --expose-gc benchmarks/agent7/a2/growthMemory.ts --a2=<checkout> [--sizes=10000,36500,100000] [--write] [--tag=x]
//
// In-memory store: cloud [M] only. The production store (Agent 1, private data root) is not in the repository; its
// per-key cost on Windows is [E] until measured on the laptop (acceptance procedure step W-7).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { envLabel } from '../lib/resourcePolicy.ts';

type M = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const HERE = dirname(fileURLToPath(import.meta.url));
const MB = (b: number) => Math.round(b / 1048576 * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;
const gc = () => { (globalThis as M).gc?.(); (globalThis as M).gc?.(); };
const heap = () => process.memoryUsage().heapUsed;
const idKey = (i: number) => `act-v2-${i.toString(16).padStart(64, '0')}`;
const LIFE = ['processing', 'composed', 'delivery-pending', 'delivered'] as const;
const PENDING = ['composed', 'delivery-pending', 'delivery-unknown', 'needs-owner'];

function store() {
  const data = new Map<string, Uint8Array>();
  const s = { calls: 0, gets: 0, peak: 0, base: 0, keysLen: 0 };
  const sample = () => { if ((++s.calls & 255) === 0) s.peak = Math.max(s.peak, heap() - s.base); };
  const k = (ns: string, key: string) => `${ns}\u0000${key}`;
  const api = {
    async get(ns: string, key: string) { sample(); s.gets++; const v = data.get(k(ns, key)); return v ? new Uint8Array(v) : null; },
    async put(ns: string, key: string, v: Uint8Array) { sample(); data.set(k(ns, key), new Uint8Array(v)); },
    async putIfAbsent(ns: string, key: string, v: Uint8Array) { sample(); const kk = k(ns, key); if (data.has(kk)) return false; data.set(kk, new Uint8Array(v)); return true; },
    async delete(ns: string, key: string) { sample(); data.delete(k(ns, key)); },
    async keys(ns: string) {
      sample(); const p = `${ns}\u0000`; const out: string[] = [];
      for (const kk of data.keys()) if (kk.startsWith(p)) out.push(kk.slice(p.length));
      s.keysLen = Math.max(s.keysLen, out.length); s.peak = Math.max(s.peak, heap() - s.base);
      return out;
    },
  };
  return { api, data, s };
}

async function measure(L: M, n: number): Promise<M> {
  const st = store();
  let tick = 0; const clock = () => new Date(Date.parse('2026-12-15T06:00:00Z') + 1000 * tick++);
  const build0 = performance.now();
  const writer = L.createLedger(st.api, clock, async () => 'e1');
  for (let i = 0; i < n; i++) { const key = idKey(i); await writer.reserve(key, 'ANSWER'); for (const x of LIFE) await writer.advance(key, x); }
  for (let i = n; i < n + 5; i++) { const key = idKey(i); await writer.reserve(key, 'ANSWER'); for (const x of LIFE.slice(0, 3)) await writer.advance(key, x); }
  const buildMs = performance.now() - build0;
  const perNs: Record<string, { keys: number; bytes: number; keyBytes: number }> = {};
  for (const [kk, v] of st.data) { const [ns, key] = kk.split('\u0000') as [string, string]; const e = (perNs[ns] ??= { keys: 0, bytes: 0, keyBytes: 0 }); e.keys++; e.bytes += v.length; e.keyBytes += key.length; }
  // A fresh ledger instance = a process start: its first list() is a full scan; the next ones use markers.
  const runs: M[] = [];
  const reader = L.createLedger(st.api, clock, async () => 'e1');
  for (const path of ['full (process start)', 'marker', 'marker']) {
    gc(); st.s.base = heap(); st.s.peak = 0; st.s.keysLen = 0; const g0 = st.s.gets;
    const t0 = performance.now(); const l = await reader.list(PENDING); const ms = performance.now() - t0;
    if (l.length !== 5) throw new Error(`listed ${l.length}`);
    runs.push({ path, ms: r2(ms), entryReads: st.s.gets - g0, largestKeysArray: st.s.keysLen, transientHeapPeakMB: MB(st.s.peak) });
  }
  // Bound only, NOT a safe change: drop the cas- tokens of terminal entries and list again. Deleting tokens without
  // the floor guard of P7.3 V-2 lets a stale writer replay a transition; this row only shows what the marker path
  // would cost if Agent 2 adopted a guarded token compaction.
  for (const kk of [...st.data.keys()]) if (kk.startsWith('activation\u0000cas-') && BigInt('0x' + kk.slice(-64)) < BigInt(n)) st.data.delete(kk); // idKey(i), i < n: terminal
  const bound = L.createLedger(st.api, clock, async () => 'e1');
  await bound.list(PENDING); // its own full scan
  gc(); st.s.base = heap(); st.s.peak = 0; st.s.keysLen = 0; const g1 = st.s.gets;
  const tb = performance.now(); const lb = await bound.list(PENDING); const msb = performance.now() - tb;
  if (lb.length !== 5) throw new Error(`bound listed ${lb.length}`);
  runs.push({ path: 'marker, terminal tokens removed (bound, not safe as is)', ms: r2(msb), entryReads: st.s.gets - g1, largestKeysArray: st.s.keysLen, transientHeapPeakMB: MB(st.s.peak) });
  gc();
  const totalBytes = Object.values(perNs).reduce((a, b) => a + b.bytes, 0);
  const keyBytes = Object.values(perNs).reduce((a, b) => a + b.keyBytes, 0);
  return { answers: n, buildMs: Math.round(buildMs), namespaces: perNs, totalKeys: Object.values(perNs).reduce((a, b) => a + b.keys, 0), totalMB: MB(totalBytes),
    valueBytesPerAnswer: Math.round(totalBytes / n), keyBytesPerAnswer: Math.round(keyBytes / n), keysPerAnswer: r2(Object.values(perNs).reduce((a, b) => a + b.keys, 0) / n), lists: runs };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const root = args.find((a) => a.startsWith('--a2='))?.slice(5);
  if (!root) throw new Error('--a2=<checkout> required');
  const sizes = (args.find((a) => a.startsWith('--sizes='))?.slice(8) ?? '10000,36500,100000').split(',').map(Number);
  const tag = args.find((a) => a.startsWith('--tag='))?.slice(6) ?? '';
  if (tag && !/^[a-z0-9-]{1,32}$/.test(tag)) throw new Error('tag must match ^[a-z0-9-]{1,32}$');
  if (!(globalThis as M).gc) throw new Error('run with --expose-gc');
  const src = join(root, 'src', 'activation', 'ledger.ts');
  const L = await import(pathToFileURL(src).href);
  const head = execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  const rows: M[] = [];
  for (const n of sizes) { const r = await measure(L, n); rows.push(r); console.log(JSON.stringify(r)); }
  const out = { generatedAt: new Date().toISOString(), evidence: 'M (cloud container, in-memory store)', a2: head,
    ledgerSha256: createHash('sha256').update(readFileSync(src)).digest('hex'), env: envLabel(), rows };
  if (args.includes('--write')) {
    const dir = join(HERE, '..', 'results'); mkdirSync(dir, { recursive: true });
    const f = join(dir, `a2-growth-memory${tag ? '-' + tag : ''}.json`);
    writeFileSync(f, JSON.stringify(out, null, 2) + '\n'); console.log('wrote', f.slice(f.indexOf('benchmarks')));
  }
}
await main();
