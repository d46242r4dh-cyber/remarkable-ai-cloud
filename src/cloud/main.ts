// Cloud bridge entry point: the live bridge, running on a free GitHub Actions runner and reaching
// the tablet through the reMarkable cloud, so no laptop has to be on. See docs/CLOUD-BRIDGE.md.
//
//   node src/cloud/main.ts connect   pair once with the code in REMARKABLE_CODE
//   node src/cloud/main.ts run       watch the account and answer, for BRIDGE_MINUTES minutes
//                                    (0 = one quick check: two passes, then stop)
//   node src/cloud/main.ts lock | unlock | status
//
// Settings (environment): GEMINI_API_KEY (required), BRIDGE_SECRET (vault key; defaults to the
// Gemini key), BRIDGE_DATA (folder, default .cloud-data), BRIDGE_MINUTES, BRIDGE_INTERVAL (seconds),
// BRIDGE_MODELS (comma list), BRIDGE_REPLY (pdf = always reply as a separate PDF), REMARKABLE_CODE (connect only).
//
// The run's log may be public (a public repository's Actions logs are), so it never prints
// notebook names, questions or answers: quoted text in log lines is replaced by "…".
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Client, DeviceToken } from 'rmapi-js';
import { CloudTablet } from './cloudTablet.ts';
import { collectFiles, open, restoreFiles, seal, type VaultContent } from './vault.ts';
import { createGeminiReader, DEFAULT_MODELS } from '../live/reader.ts';
import { StateFile } from '../live/state.ts';
import { LiveBridge } from '../live/loop.ts';

const command = process.argv[2] ?? 'run';
const env = (k: string) => (process.env[k] ?? '').trim();
const dir = resolve(env('BRIDGE_DATA') || '.cloud-data');
const vaultFile = join(dir, 'vault.bin');
const apiKey = env('GEMINI_API_KEY');
const secret = env('BRIDGE_SECRET') || apiKey;

const redact = (line: string) => {
  const l = line.replace(/"[^"]*"/g, '"…"');
  // Reply titles carry the topic: keep only the part before them.
  return /^(Answered|Sent the exam key)/.test(l) ? l.replace(/:\s.*$/, '') : l;
};
const log = (l: string) => console.log(`[${new Date().toISOString().slice(11, 19)} UTC] ${redact(l)}`);

function loadVault(): VaultContent {
  if (!existsSync(vaultFile)) return { deviceToken: '', files: {} };
  return open(readFileSync(vaultFile), secret);
}
function saveVault(v: VaultContent): void {
  mkdirSync(dir, { recursive: true });
  writeFileSync(vaultFile, seal(v, secret));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<number> {
  if (!apiKey) { log('The GEMINI_API_KEY secret is missing. Add it in the repository settings (Secrets and variables, Actions).'); return 1; }
  mkdirSync(dir, { recursive: true });
  const vault = loadVault();

  if (command === 'connect') {
    const code = env('REMARKABLE_CODE').replace(/\s+/g, '');
    if (!/^[a-z0-9]{8}$/i.test(code)) { log('Paste the 8-letter code from https://my.remarkable.com/device/browser/connect into the code box.'); return 1; }
    const token = await DeviceToken.register(code);
    const client = new Client(token);
    const listing = await client.listItems();
    saveVault({ deviceToken: token.toString(), files: vault.files });
    log(`Connected to the reMarkable cloud: ${[...listing.items].length} items visible. The bridge starts on its next scheduled run.`);
    return 0;
  }

  if (!vault.deviceToken) { log('Not connected yet. Run the workflow with action connect and a code from https://my.remarkable.com/device/browser/connect'); return 1; }
  restoreFiles(dir, vault.files);
  const store = new StateFile(dir);
  const save = () => saveVault({ deviceToken: vault.deviceToken, files: collectFiles(dir) });
  const client = new Client(DeviceToken.parse(vault.deviceToken));
  const tablet = new CloudTablet(client);
  const models = env('BRIDGE_MODELS').split(',').map((s) => s.trim()).filter(Boolean);

  if (command === 'lock' || command === 'unlock') {
    const b = new LiveBridge({ tablet, reader: { name: 'none', read: async () => [] }, store, log });
    b.setLocked(command === 'lock');
    save();
    log(command === 'lock' ? 'AI locked: nothing is answered until it is unlocked.' : 'AI unlocked.');
    return 0;
  }
  if (command === 'status') {
    const s = store.load();
    const all = await tablet.listAll();
    const recent = all.filter((e) => e.kind === 'notebook').sort((a, b) => b.modified.localeCompare(a.modified)).slice(0, 5);
    for (const n of recent) {
      const d = s.docs[n.id];
      const h = s.handled[n.id] ?? [];
      log(`Notebook ${n.id.slice(0, 4)}: changed ${n.modified}; ${!d ? 'not seen yet' : d.processed === n.modified ? 'read at this version' : d.seen === n.modified ? 'waiting to be read' : 'change not seen yet'}; handled ${h.length}${h.length ? ` (last ${h[h.length - 1]!.kind} p${h[h.length - 1]!.page} ${h[h.length - 1]!.outcome} ${h[h.length - 1]!.at})` : ''}`);
    }
    log(`Cloud: ${all.filter((e) => e.kind === 'notebook').length} notebooks. AI is ${s.locked ? 'LOCKED' : 'on'}. Replies waiting: ${s.pending.length}. Commands handled so far: ${Object.values(s.handled).flat().length}.`);
    return 0;
  }
  if (command !== 'run') { log(`Unknown command ${command}. Use connect, run, lock, unlock or status.`); return 1; }

  const reader = createGeminiReader({ apiKey, models: models.length ? models : DEFAULT_MODELS });
  const bridge = new LiveBridge({ tablet, reader, store, log, inNotebook: env('BRIDGE_REPLY').toLowerCase() !== 'pdf' });
  const minutes = Math.max(0, Number(env('BRIDGE_MINUTES') || '0'));
  const intervalMs = Math.max(10, Number(env('BRIDGE_INTERVAL') || '30')) * 1000;
  const stopAt = Date.now() + minutes * 60_000;
  let stop = false;
  for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { stop = true; });
  log(`Cloud bridge running${minutes ? ` for ${minutes} min` : ' one check'}. AI is ${bridge.locked ? 'LOCKED' : 'on'}.`);
  let totals = { read: 0, answered: 0, errors: 0 };
  let failing = false;
  // One-check mode makes two passes: a notebook seen changed in the first is read in the second,
  // once it has stayed the same for the settle time.
  for (let i = 0; !stop; i++) {
    try {
      const r = await bridge.pass();
      totals = { read: totals.read + r.read, answered: totals.answered + r.answered, errors: totals.errors + r.errors };
      if (failing) { log('reMarkable cloud reachable again.'); failing = false; }
    } catch (e) {
      if (!failing) log(`reMarkable cloud not reachable: ${(e as Error).message}`);
      failing = true;
    }
    save();
    if (minutes === 0 ? i >= 1 : Date.now() + intervalMs > stopAt) break;
    await sleep(minutes === 0 ? 25_000 : intervalMs);
  }
  save();
  log(`Done: ${totals.read} notebook reads, ${totals.answered} replies sent, ${totals.errors} problems.`);
  return 0;
}

process.exitCode = await main().catch((e) => { log(`Stopped: ${(e as Error).message}`); return 1; });
