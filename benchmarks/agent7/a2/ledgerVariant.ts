// Agent 7 P7.3 Part D: a compaction-capable variant of Agent 2's activation ledger, produced as a runtime patch
// of Agent 2's own `src/activation/ledger.ts` (read from a checkout; nothing of Agent 2's is copied into this
// repository or modified). Research model for S-1 and S-5; Agent 2 decides.
//
// V-1 pending index (S-1): a marker `pend-<key>` exists for every entry that may be non-terminal.
//   - written BEFORE an entry becomes (or is created) non-terminal; removed AFTER it is written terminal;
//   - so after any crash the marker set is a SUPERSET of the non-terminal entries (list() re-reads and filters);
//   - entries written before the index existed are found by a one-time scan (`pend-migrated` marks completion).
// V-2 token compaction with a floor (S-5): for a TERMINAL entry at revision r, `floor-<key>` = r is written
//   FIRST, then the tokens `cas-<t>-<key>` for t < r are deleted. A writer that wins `cas-<t>` re-reads the floor
//   AFTER creating its token and withdraws if t < floor. Either the token still existed (it loses, as today), or
//   it was deleted after the floor was written (so the writer sees the floor). A stale writer can never overwrite
//   a terminal entry. Entry keys are never deleted: their presence is what blocks re-triggering.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const A_TOKEN = `      const token = casKey(key, rev);
      if (!(await store.putIfAbsent('ledger', token, encode(next)))) {
        await rollForward(key, rev, token);
        return false;
      }`;
const A_TOKEN_TO = `      if (!TERMINAL_STATES.includes(to)) await store.put('ledger', PEND + key, EMPTY); // V-1: before
      const token = casKey(key, rev);
      if (!(await store.putIfAbsent('ledger', token, encode(next)))) {
        await rollForward(key, rev, token);
        return false;
      }
      if (rev < (await floorOf(key))) { await store.delete('ledger', token).catch(() => undefined); return false; } // V-2`;
const A_WRITE = `        await store.put('ledger', key, encode(next));
      } catch (e) {`;
const A_WRITE_TO = `        await store.put('ledger', key, encode(next));
        if (TERMINAL_STATES.includes(to)) await store.delete('ledger', PEND + key).catch(() => undefined); // V-1: after
      } catch (e) {`;
const A_RESERVE = `      return store.putIfAbsent('ledger', key, encode(entry));`;
const A_RESERVE_TO = `      if (!TERMINAL_STATES.includes(state)) await store.put('ledger', PEND + key, EMPTY); // V-1: before
      return store.putIfAbsent('ledger', key, encode(entry));`;
const A_LIST = `    async list(states) {
      const out: { key: string; entry: LedgerEntry }[] = [];
      for (const key of await store.keys('ledger')) {
        if (!key.startsWith(ENTRY_PREFIX)) continue;`;
const A_LIST_TO = `    async compact() {
      let floors = 0, deleted = 0;
      for (const key of await store.keys('ledger')) {
        if (!key.startsWith(ENTRY_PREFIX)) continue;
        const e = await get(key);
        if (e === null || !TERMINAL_STATES.includes(e.state)) continue;
        const r = e.rev ?? 0;
        if (r === 0 || (await floorOf(key)) >= r) continue;
        await store.put('ledger', FLOOR + key, new TextEncoder().encode(String(r))); // floor FIRST
        floors++;
        for (let t = 0; t < r; t++) { await store.delete('ledger', casKey(key, t)); deleted++; }
        await store.delete('ledger', PEND + key).catch(() => undefined);
      }
      return { floors, deleted };
    },
    async list(states) {
      const out: { key: string; entry: LedgerEntry }[] = [];
      if (states.every((s) => !TERMINAL_STATES.includes(s))) {
        if ((await store.get('ledger', 'pend-migrated')) === null) {
          for (const key of await store.keys('ledger')) {
            if (!key.startsWith(ENTRY_PREFIX)) continue;
            const e = await get(key);
            if (e === null || !TERMINAL_STATES.includes(e.state)) await store.put('ledger', PEND + key, EMPTY);
          }
          await store.put('ledger', 'pend-migrated', EMPTY);
        }
        for (const pk of await store.keys('ledger')) {
          if (!pk.startsWith(PEND)) continue;
          const key = pk.slice(PEND.length);
          const entry = await get(key);
          if (entry !== null && states.includes(entry.state)) out.push({ key, entry });
        }
        return out.sort((a, b) => a.entry.at.localeCompare(b.entry.at));
      }
      for (const key of await store.keys('ledger')) {
        if (!key.startsWith(ENTRY_PREFIX)) continue;`;
const A_HELPERS = `  const casKey = (key: string, rev: number) => \`cas-\${rev}-\${key}\`;`;
const A_HELPERS_TO = `  const casKey = (key: string, rev: number) => \`cas-\${rev}-\${key}\`;
  const PEND = 'pend-', FLOOR = 'floor-', EMPTY = new Uint8Array(0);
  async function floorOf(key: string): Promise<number> {
    const b = await store.get('ledger', FLOOR + key);
    if (b === null) return 0;
    const n = Number(new TextDecoder().decode(b));
    return Number.isSafeInteger(n) && n >= 0 ? n : Number.MAX_SAFE_INTEGER; // a corrupt floor blocks (fail closed)
  }`;

export const ANCHORS = [['token', A_TOKEN, A_TOKEN_TO], ['write', A_WRITE, A_WRITE_TO], ['reserve', A_RESERVE, A_RESERVE_TO], ['list', A_LIST, A_LIST_TO], ['helpers', A_HELPERS, A_HELPERS_TO]] as const;

/** `mutant` builds a deliberately broken variant for mutation checks:
 *  'pend-order': the reservation writes its pending marker AFTER the entry, and a terminal advance deletes the
 *  marker BEFORE writing the entry (a crash in between loses a pending entry from the index);
 *  'no-floor-check': the writer does not re-read the floor after winning its token. */
export function buildLedgerVariant(a2Root: string, mutant?: 'pend-order' | 'no-floor-check'): { url: string; sourceSha256: string } {
  const src = readFileSync(join(a2Root, 'src', 'activation', 'ledger.ts'), 'utf8');
  let out = src;
  for (const [name, from, to] of ANCHORS) {
    const n = src.split(from).length - 1;
    if (n !== 1) throw new Error(`anchor ${name} found ${n} times in Agent 2's ledger.ts: the variant must be re-derived`);
    let t: string = to;
    if (mutant === 'no-floor-check' && name === 'token') t = t.replace(/\n      if \(rev < \(await floorOf\(key\)\)\)[^\n]*/, '');
    if (mutant === 'pend-order' && name === 'reserve') t = `      const ok = await store.putIfAbsent('ledger', key, encode(entry));\n      if (!TERMINAL_STATES.includes(state)) await store.put('ledger', PEND + key, EMPTY);\n      return ok;`;
    if (mutant === 'pend-order' && name === 'write') t = `        if (TERMINAL_STATES.includes(to)) await store.delete('ledger', PEND + key).catch(() => undefined);\n        await store.put('ledger', key, encode(next));\n      } catch (e) {`;
    if (mutant !== undefined && t === to && ((mutant === 'no-floor-check' && name === 'token') || (mutant === 'pend-order' && (name === 'reserve' || name === 'write')))) throw new Error(`mutant ${mutant} did not apply to ${name}`);
    out = out.replace(from, t);
  }
  const base = pathToFileURL(join(a2Root, 'src')).href;
  out = out.replace(/from '\.\.\/([A-Za-z/]+\.ts)'/g, (_m, f: string) => `from '${base}/${f}'`).replace(/from '\.\/([A-Za-z]+\.ts)'/g, (_m, f: string) => `from '${base}/activation/${f}'`);
  const sourceSha256 = createHash('sha256').update(src).digest('hex');
  const dir = join(tmpdir(), `agent7-a2-ledger-${sourceSha256.slice(0, 12)}${mutant ? `-${mutant}` : ''}`);
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'ledgerVariant.ts');
  writeFileSync(file, out);
  return { url: pathToFileURL(file).href, sourceSha256 };
}
