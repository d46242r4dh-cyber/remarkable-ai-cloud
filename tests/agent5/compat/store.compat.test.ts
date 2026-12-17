// Agent 5 (I3, aligned with CC-2 in I9): K-1 storage scenarios mapped onto the shared store
// contract (PrivateStore). Runs by default against Agent 1's memory mock on main.
//
// Opt-in, the production store: A5_STORE_ADAPTER=<path to a module exporting
//   openStore(dir: string): PrivateStore | Promise<PrivateStore>>
// (the same adapter shape as Agent 6's s7StoreKit). Every test then also runs against a fresh
// temporary directory, and the file-level cases (refs 45 and 46) run as well. They assume one file
// per record (W1 handoff S2 and S3) and report a skip otherwise.
//
// I9 (2026-12-15): refs 40 and 41 follow the owner-approved CC-2 (Agent 5 DECISION-REGISTER.md D2
// and §2.2). Until I9 they expected refusals that CC-2 rules out. A store keeps every key of 1 to
// 256 characters as a distinct record (it derives file names; callers follow the key rule) and
// stores values of up to 4 MiB. The in-memory mock is not evidence of durability, atomicity or
// collision handling (D2): only the adapter runs say anything about a production store.
import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PrivateStore } from '../../../src/contracts/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';

const b = (s: string) => new TextEncoder().encode(s);
const text = (v: Uint8Array | null) => (v === null ? null : new TextDecoder().decode(v));
const PENDING = 'pending-contract: PrivateStore has no revision, compareAndSet or tombstone (I2-CONTRACT-SPEC §1, package P2; owner decision OD-2, later)';
const CRASH = 'needs process kills on the production store: independent crash-consistency verification by Agent 9 (owner decision D2; W1 handoff, acceptance 3)';
const MAX_VALUE = 4 * 1024 * 1024;
const ESCAPE_PROBE = `a5-escape-probe-${process.pid}`;

const adapter = process.env.A5_STORE_ADAPTER;
const roots: string[] = [];
after(() => { for (const d of roots) rmSync(d, { recursive: true, force: true }); });

interface Opened { readonly st: PrivateStore; readonly dir: string | null; readonly parent: string | null }
interface Target { readonly name: string; readonly fileBacked: boolean; open(): Promise<Opened> }
const targets: Target[] = [{ name: 'memory mock (main)', fileBacked: false, open: async () => ({ st: createMemoryStore(), dir: null, parent: null }) }];
if (adapter !== undefined && adapter !== '') {
  targets.push({
    name: 'production store (A5_STORE_ADAPTER)',
    fileBacked: true,
    open: async () => {
      const parent = mkdtempSync(join(tmpdir(), 'a5-store-'));
      roots.push(parent);
      const dir = join(parent, 'store');
      mkdirSync(dir);
      const mod = await import(pathToFileURL(adapter).href) as { openStore(dir: string): PrivateStore | Promise<PrivateStore> };
      return { st: await mod.openStore(dir), dir, parent };
    },
  });
}

/** Every regular file under dir, recursively, with its bytes. */
function snapshot(dir: string): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  const walk = (d: string) => {
    for (const e of readdirSync(d)) {
      const p = join(d, e);
      if (statSync(p).isDirectory()) walk(p); else out.set(p, readFileSync(p));
    }
  };
  walk(dir);
  return out;
}
/** Files that are new or changed between two snapshots. */
function changed(before: Map<string, Buffer>, now: Map<string, Buffer>): string[] {
  return [...now].filter(([f, bytes]) => !before.has(f) || !before.get(f)!.equals(bytes)).map(([f]) => f);
}

for (const target of targets) {
  const fileLevel = target.fileBacked ? {} : { skip: 'needs a file-backed store: set A5_STORE_ADAPTER' };

  describe(`K-1 against PrivateStore: ${target.name}`, () => {
    test('[ref 39] simultaneous creators: exactly one putIfAbsent wins', async () => {
      const { st } = await target.open();
      const results = await Promise.all(Array.from({ length: 8 }, (_, i) => st.putIfAbsent('ledger', 'act-x', b(`w${i}`))));
      assert.equal(results.filter(Boolean).length, 1);
    });

    test('[ref 37] create then read returns the value; an absent key reads null; deleting it succeeds', async () => {
      const { st } = await target.open();
      await st.put('lock', 'state', b('locked'));
      assert.equal(text(await st.get('lock', 'state')), 'locked');
      assert.equal(await st.get('lock', 'absent'), null);
      await st.delete('lock', 'absent');
    });

    test('[ref 41, CC-2] path-like, reserved and case-variant keys are distinct records that read back exactly and stay inside the store', async () => {
      const { st, parent } = await target.open();
      const keys = ['../x', `../../${ESCAPE_PROBE}`, 'a/b', 'a\\b', '..', '.', 'a.', 'a ', 'aux.txt', 'con', 'nul', 'Ledger', 'ledger', 'LEDGER', 'x'.repeat(256)];
      for (const k of keys) await st.put('study', k, b(`v:${k}`));
      for (const k of keys) assert.equal(text(await st.get('study', k)), `v:${k}`, JSON.stringify(k));
      assert.deepEqual([...await st.keys('study')].sort(), [...keys].sort(), 'keys lists each record once, under its exact key');
      if (parent !== null) {
        assert.deepEqual(readdirSync(parent), ['store'], 'nothing written beside the store directory');
        assert.equal(existsSync(join(tmpdir(), ESCAPE_PROBE)), false, 'nothing written two levels up');
      }
    });

    test('[CC-2] a key that is not a string of 1 to 256 characters is refused before anything is written', async () => {
      const { st } = await target.open();
      for (const k of ['', 'x'.repeat(257), 7 as unknown as string, null as unknown as string]) {
        await assert.rejects(Promise.resolve().then(() => st.put('study', k, b('v'))), String(k).slice(0, 12));
      }
      assert.deepEqual([...await st.keys('study')], []);
    });

    test('[ref 40, CC-2] values of up to 4 MiB are stored exactly', async () => {
      const { st } = await target.open();
      for (const n of [0, 64 * 1024 + 1, MAX_VALUE]) {
        const v = new Uint8Array(n);
        for (let i = 0; i < n; i += 4093) v[i] = (i / 4093) & 0xff;
        await st.put('activation', `v-${n}`, v);
        assert.deepEqual(await st.get('activation', `v-${n}`), v, `${n} bytes`);
      }
    });

    test('[CC-2] a value above 4 MiB is stored exactly or refused, leaving the previous record unchanged', async () => {
      const { st } = await target.open();
      await st.put('activation', 'big', b('previous'));
      const v = new Uint8Array(MAX_VALUE + 1).fill(7);
      let refused = false;
      try { await st.put('activation', 'big', v); } catch { refused = true; }
      const got = await st.get('activation', 'big');
      if (refused) assert.equal(text(got), 'previous');
      else assert.deepEqual(got, v);
    });

    test('[ref 45, CC-2] a flipped byte in any stored file: get throws or returns the original bytes, never other bytes or null', fileLevel, async () => {
      const { st, dir } = await target.open();
      const value = b('synthetic value 0123456789');
      await st.put('ledger', 'k1', value);
      for (const [f, bytes] of snapshot(dir!)) {
        for (const at of new Set([0, Math.floor(bytes.length / 2), bytes.length - 1])) {
          if (bytes.length === 0) continue;
          const damaged = Buffer.from(bytes);
          damaged[at] = damaged[at]! ^ 0x55;
          writeFileSync(f, damaged);
          let got: Uint8Array | null | 'threw';
          try { got = await st.get('ledger', 'k1'); } catch { got = 'threw'; }
          if (got !== 'threw') assert.deepEqual(got, value, `byte ${at} of a stored file: never other bytes or null`);
          writeFileSync(f, bytes);
        }
      }
    });

    test('[ref 46, CC-2] another key\'s record copied over a record is never returned for that key', fileLevel, async (t) => {
      const { st, dir } = await target.open();
      const s0 = snapshot(dir!);
      await st.put('ledger', 'a', b('value of a'));
      const s1 = snapshot(dir!);
      await st.put('ledger', 'b', b('value of b'));
      const s2 = snapshot(dir!);
      const fileOfA = changed(s0, s1);
      const fileOfB = changed(s1, s2);
      if (fileOfA.length !== 1 || fileOfB.length !== 1 || fileOfA[0] === fileOfB[0]) {
        t.skip('the store does not keep one file per record; not applicable');
        return;
      }
      writeFileSync(fileOfB[0]!, s1.get(fileOfA[0]!)!);
      let got: Uint8Array | null | 'threw';
      try { got = await st.get('ledger', 'b'); } catch { got = 'threw'; }
      const shown = got === 'threw' ? 'an error' : got === null ? 'null' : JSON.stringify(text(got));
      assert.ok(got === 'threw', `b must not read as another key's record (collision clause); got ${shown}`);
      assert.equal(text(await st.get('ledger', 'a')), 'value of a', 'a is unaffected');
    });

    test('[ref 38] stale expected revision rejected', { skip: PENDING }, () => {});
    test('[ref 49] deletion is a compare-and-swap', { skip: PENDING }, () => {});
    test('[ref 48] deleted data does not reappear through older revisions', { skip: PENDING }, () => {});
    test('[ref 47] bounded retention of revisions', { skip: PENDING }, () => {});
    test('[ref 42] crash after temp write', { skip: CRASH }, () => {});
    test('[ref 43] crash mid temp write', { skip: CRASH }, () => {});
    test('[ref 44] torn publication is CORRUPT, no fallback', { skip: CRASH }, () => {});
  });
}
