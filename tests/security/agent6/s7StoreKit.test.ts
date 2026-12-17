// Agent 6 S7 — two-process storage acceptance kit for Agent 1's production PrivateStore.
// Agent 5's I8 §3 lists "Agent 6's two-process storage verification" as an acceptance criterion.
//
// Opt-in: A6_STORE_ADAPTER=<path to a module exporting openStore(dir: string): PrivateStore | Promise<PrivateStore>>
// The adapter opens the production store in the given directory. The kit uses only a fresh temporary directory and
// synthetic values. It checks, with two real processes:
//   - putIfAbsent has exactly one winner per key, and the winner's bytes are stored;
//   - keys() lists complete records only;
//   - an absent key reads as null, and deleting it succeeds;
//   - path-like, reserved and case-variant keys are refused or kept distinct, never outside the directory;
//   - after a byte flip in every file, get() throws or returns the exact original bytes, never other bytes or null.
//
// Without the variable only the kit's self-test runs. It uses two fixtures written to a temporary directory at test
// time: one meets the checks, one races. They are test fixtures, not store designs (no durability, no recovery).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

type Store = {
  get(ns: string, k: string): Promise<Uint8Array | null>; put(ns: string, k: string, v: Uint8Array): Promise<void>;
  putIfAbsent(ns: string, k: string, v: Uint8Array): Promise<boolean>; delete(ns: string, k: string): Promise<void>; keys(ns: string): Promise<readonly string[]>;
};
const enc = new TextEncoder();
const dec = new TextDecoder();
const KEYS = 150;

// One racing process: opens the store, reports ready, waits for "go", then claims every key in order.
const WORKER = `
const [adapter, dir, tag, n] = process.argv.slice(1);
const st = await (await import(adapter)).openStore(dir);
process.stdout.write('ready\\n');
await new Promise((r) => process.stdin.once('data', r));
const won = [];
for (let i = 0; i < Number(n); i++) if (await st.putIfAbsent('ledger', 'k' + i, new TextEncoder().encode(tag + ':' + i))) won.push(i);
process.stdout.write(JSON.stringify(won) + '\\n');
`;

function racer(url: string, dir: string, tag: string) {
  const p = spawn(process.execPath, ['--input-type=module', '-e', WORKER, url, dir, tag, String(KEYS)], { stdio: ['pipe', 'pipe', 'ignore'] });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  const exited = new Promise<number | null>((res) => p.on('exit', res));
  const ready = new Promise<void>((res, rej) => {
    const t = setInterval(() => { if (out.includes('ready\n')) { clearInterval(t); res(); } }, 5);
    void exited.then((c) => { clearInterval(t); rej(new Error(`a worker exited (${c}) before it was ready`)); });
  });
  const done = exited.then((c) => {
    const line = out.split('\n').find((l) => l.startsWith('['));
    if (c !== 0 || line === undefined) throw new Error(`a worker failed (exit ${c})`);
    return JSON.parse(line) as number[];
  });
  return { p, ready, done };
}

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : e.isFile() ? [join(dir, e.name)] : []));
}

/** Runs every check against an adapter module; returns the problems found (empty = accepted). */
export async function runStoreKit(adapterPath: string): Promise<string[]> {
  const problems: string[] = [];
  const url = pathToFileURL(resolve(adapterPath)).href;
  const root = mkdtempSync(join(tmpdir(), 'a6-store-kit-'));
  // Nested, so a key that climbs out of the store lands where the kit can see it.
  const dir = join(root, 'a', 'b', 'c', 'store');
  mkdirSync(dir, { recursive: true });
  try {
    const open = async (): Promise<Store> => (await import(url)).openStore(dir);
    const a = racer(url, dir, 'A'); const b = racer(url, dir, 'B');
    await Promise.all([a.ready, b.ready]);
    a.p.stdin.end('go\n'); b.p.stdin.end('go\n');
    const [wa, wb] = await Promise.all([a.done, b.done]);
    const all = [...Array(KEYS).keys()];
    const twice = all.filter((i) => wa.includes(i) && wb.includes(i)).length;
    const never = all.filter((i) => !wa.includes(i) && !wb.includes(i)).length;
    if (twice > 0) problems.push(`putIfAbsent: ${twice} of ${KEYS} keys had two winners across processes`);
    if (never > 0) problems.push(`putIfAbsent: ${never} of ${KEYS} keys had no winner`);
    const st = await open();
    let wrong = 0;
    for (const i of all) { const v = await st.get('ledger', 'k' + i); if (v === null || dec.decode(v) !== `${wa.includes(i) ? 'A' : 'B'}:${i}`) wrong++; }
    if (wrong > 0) problems.push(`get: ${wrong} keys do not hold the winner's bytes`);
    const listed = await st.keys('ledger');
    if (listed.length !== KEYS || !all.every((i) => listed.includes('k' + i))) problems.push(`keys: ${listed.length} listed; expected exactly the ${KEYS} complete records`);
    try { if ((await st.get('ledger', 'never-written')) !== null) problems.push('get: an absent key did not read as null'); } catch { problems.push('get: reading an absent key threw'); }
    try { await st.delete('ledger', 'never-written'); } catch { problems.push('delete: deleting an absent key threw'); }

    // Opaque keys: each is refused, or stored under its own name. Nothing is written outside the directory.
    const odd = ['..', '.', 'con', 'CON', 'Ab', 'ab', 'aux.txt', 'a/b', 'a\\b', '../escape', '../../escape', '../../../escape', '../../../../escape'];
    const kept: string[] = [];
    for (const k of odd) { try { await st.put('study', k, enc.encode('odd:' + k)); kept.push(k); } catch { /* refused: allowed */ } }
    for (const k of kept) {
      let v: Uint8Array | null = null;
      try { v = await st.get('study', k); } catch { /* reported below */ }
      if (v === null || dec.decode(v) !== 'odd:' + k) problems.push(`keys: "${k}" was accepted but does not read back as its own value`);
    }
    if (filesUnder(root).some((f) => !f.startsWith(dir + sep))) problems.push('keys: a key wrote outside the store directory');

    // Corruption: flip the last byte of every file. Each read must throw or return the exact original bytes.
    for (const f of filesUnder(dir)) { if (statSync(f).size === 0) continue; const bytes = readFileSync(f); bytes[bytes.length - 1]! ^= 0x01; writeFileSync(f, bytes); }
    let silent = 0;
    try {
      const st2 = await open();
      for (const i of all.slice(0, 40)) {
        let v: Uint8Array | null;
        try { v = await st2.get('ledger', 'k' + i); } catch { continue; }
        if (v === null || dec.decode(v) !== `${wa.includes(i) ? 'A' : 'B'}:${i}`) silent++;
      }
    } catch { /* the store refused to open: fail closed, allowed */ }
    if (silent > 0) problems.push(`get: ${silent} of 40 corrupted records were returned as other bytes or as absent`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  return problems;
}

// ---------------------------------------------------------------- self-test fixtures (written at test time)
const FIXTURE = (putIfAbsent: string) => `
import { promises as fs } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
const hex = (s) => Buffer.from(s, 'utf8').toString('hex');
const sum = (b) => createHash('sha256').update(b).digest('hex');
export async function openStore(dir) {
  const file = async (ns, k) => { const d = join(dir, hex(ns)); await fs.mkdir(d, { recursive: true }); return join(d, 'v' + hex(k)); };
  const pack = (v) => Buffer.concat([Buffer.from(sum(Buffer.from(v)) + '\\n'), Buffer.from(v)]);
  const unpack = (raw) => { const b = raw.subarray(65); if (raw[64] !== 10 || raw.subarray(0, 64).toString() !== sum(b)) throw new Error('corrupt'); return new Uint8Array(b); };
  const tmp = (f) => f + '.tmp-' + process.pid + '-' + Math.random().toString(16).slice(2);
  return {
    async get(ns, k) { try { return unpack(await fs.readFile(await file(ns, k))); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } },
    async put(ns, k, v) { const f = await file(ns, k); const t = tmp(f); await fs.writeFile(t, pack(v)); await fs.rename(t, f); },
    async putIfAbsent(ns, k, v) { const f = await file(ns, k); ${putIfAbsent} },
    async delete(ns, k) { await fs.rm(await file(ns, k), { force: true }); },
    async keys(ns) { let n; try { n = await fs.readdir(join(dir, hex(ns))); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
      return n.filter((x) => /^v[0-9a-f]+$/.test(x)).map((x) => Buffer.from(x.slice(1), 'hex').toString('utf8')); },
  };
}
`;
const EXCLUSIVE = `const t = tmp(f); await fs.writeFile(t, pack(v));
    try { await fs.link(t, f); return true; } catch (e) { if (e.code === 'EEXIST') return false; throw e; } finally { await fs.rm(t, { force: true }); }`;
const RACY = `try { await fs.access(f); return false; } catch {}
    await new Promise((r) => setTimeout(r, 5)); await fs.writeFile(f, pack(v)); return true;`;

describe('S7 two-process storage acceptance kit (Agent 5 I8 §3; opt-in with A6_STORE_ADAPTER)', () => {
  const fixtures = mkdtempSync(join(tmpdir(), 'a6-store-fixtures-'));
  writeFileSync(join(fixtures, 'exclusive.mjs'), FIXTURE(EXCLUSIVE));
  writeFileSync(join(fixtures, 'racy.mjs'), FIXTURE(RACY));

  test('self-test: a fixture with an exclusive create, checksums and encoded keys passes every check', async () => {
    assert.deepEqual(await runStoreKit(join(fixtures, 'exclusive.mjs')), []);
  });

  test('self-test: a fixture whose putIfAbsent checks and then writes is caught (two winners across processes)', async () => {
    const problems = await runStoreKit(join(fixtures, 'racy.mjs'));
    rmSync(fixtures, { recursive: true, force: true });
    assert.ok(problems.some((p) => /two winners/.test(p)), `the race was not detected: ${JSON.stringify(problems)}`);
  });

  const adapter = process.env.A6_STORE_ADAPTER;
  test('A6_STORE_ADAPTER: the production store meets the two-process requirements', adapter ? {} : { skip: 'A6_STORE_ADAPTER is not set (no production store yet)' }, async () => {
    assert.deepEqual(await runStoreKit(adapter!), []);
  });
});
