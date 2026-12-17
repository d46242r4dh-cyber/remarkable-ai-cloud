// Agent 6 S9: owner-run acceptance of P-2 (Agent 8: acceptance files stay in the private recognition folder) on the
// owner's Windows PC. Procedure, pre-checks and reporting: docs/agent6/S9-WINDOWS-PROCEDURES.md. Agent 6 has not run
// it on Windows; the cloud tests run it on Linux with Agent 8's test variable (s9PrivateFiles.test.ts).
//
//   node tests/security/agent6/s9WinAcceptance.ts
//
// Synthetic files only. It creates two new folders and nothing anywhere else:
//   R = <private recognition folder>\a6-acceptance        O = <LocalAppData>\a6-acceptance-outside
// The folders that look synced are stand-ins named "OneDrive - Test" inside R and O. Nothing is created in OneDrive,
// Documents, Desktop or Downloads: they appear only as names of files that do not exist. At the end it removes its
// links one by one without following them, checks that no link is left, and only then removes R and O. It deletes
// nothing else, and if anything is unexpected it leaves the folders and says so.
// Output: one line per case, PASS, OPEN (a known Agent 6 finding, still open), SKIP (with the reason) or FAIL, and
// never a path or the account name. Exit: 0 no FAIL, 1 a FAIL or an incomplete cleanup, 2 stopped before creating anything.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const WIN = process.platform === 'win32';
const P = WIN ? path.win32 : path.posix;
const out: string[] = [];
const say = (s: string) => { out.push(s); console.log(s); };
const stop = (why: string): never => { say(`STOP: ${why}; nothing was created`); process.exit(2); };

const mod = async (rel: string): Promise<any> => {
  const f = path.join(REPO, rel);
  return fs.existsSync(f) ? import(pathToFileURL(f).href) : null;
};
const PF = await mod('benchmarks/agent8/lib/privateFiles.ts');
const ACC = await mod('benchmarks/agent8/lib/acceptance.ts');
const SP = await mod('src/storage/storagePaths.ts');
const CLI = path.join(REPO, 'benchmarks', 'agent8', 'acceptance.ts');
if (PF?.checkPrivateFile === undefined || ACC?.ACCEPTANCE_SCHEMA === undefined || SP?.hasKnownSyncComponent === undefined || !fs.existsSync(CLI)) stop('Agent 8 private-file check absent at this commit');

// Pre-checks: the owner's resource floor, and a private folder that is a plain folder, not a link and not synced.
if (os.freemem() < 300 * 1024 * 1024) stop('less than 300 MB of memory available (owner floor)');
const r0 = PF.privateRecognitionRoot();
if (r0 === null) stop('no private recognition folder (on Linux: set the test variable)');
let root: string;
try {
  if (fs.lstatSync(r0.root).isSymbolicLink()) stop('the private recognition folder is itself a link or junction; tell Agent 6');
  root = fs.realpathSync.native(r0.root);
} catch { stop('the private recognition folder does not exist yet'); }
const same = (a: string, b: string) => (WIN ? a.toLowerCase() === b.toLowerCase() : a === b);
if (!same(root!, r0.root)) stop('a folder above the private recognition folder is a link, junction or redirected folder; tell Agent 6');
if (SP.hasKnownSyncComponent(WIN ? root! : root!.split('/').join('\\'))) stop('the private recognition folder is inside a folder a sync client may upload; tell Agent 6');
for (const v of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']) {
  const s = process.env[v];
  if (WIN && s && (same(root!, s) || root!.toLowerCase().startsWith(`${s.toLowerCase().replace(/\\+$/, '')}\\`))) stop('the private recognition folder is inside OneDrive; tell Agent 6');
}
const R = P.join(root!, 'a6-acceptance');
const O = P.join(P.dirname(P.dirname(root!)), 'a6-acceptance-outside');
for (const d of [R, O]) { try { fs.lstatSync(d); stop('a test folder from an earlier run is still there; remove it only if it is this test\'s own, or tell Agent 6'); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') stop('a test folder cannot be checked'); } }
const secrets = [root!, R, O, os.homedir(), ...(os.userInfo().username.length >= 4 ? [os.userInfo().username] : [])].map((s) => s.toLowerCase());
const leaks = (s: string) => secrets.some((x) => s.toLowerCase().includes(x));

// The cases.
let failed = false;
const rec = (id: string, verdict: 'PASS' | 'OPEN' | 'SKIP' | 'FAIL', what: string) => { if (verdict === 'FAIL') failed = true; say(`${verdict.padEnd(4)} ${id.padEnd(4)} ${what}`); };
const refused = (p: unknown) => typeof p === 'string' && !leaks(p) && !/[\\/]/.test(p);
const cli = (...args: string[]) => {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: REPO, encoding: 'utf8', timeout: 30000, env: { ...process.env, [PF.TEST_ROOT_VARIABLE]: r0!.root } });
  return { status: r.status, text: `${r.stdout ?? ''}${r.stderr ?? ''}`, timedOut: r.error !== undefined };
};
const cliRefused = (r: ReturnType<typeof cli>) => !r.timedOut && r.status === 1 && /^refused: /m.test(r.text) && !leaks(r.text);
const links: { p: string; dir: boolean }[] = [];
const files: string[] = [];
let cleanupOk = false;
try {
  const sR = P.join(R, 'OneDrive - Test'), plain = P.join(O, 'plain'), sO = P.join(O, 'OneDrive - Test');
  for (const d of [sR, plain, sO]) fs.mkdirSync(d, { recursive: true });
  const item = { id: 'i0', split: 'heldout', session: 's2', sessionOrder: 2, page: 'p2', style: 'normal', tags: ['general'], encoding: 'text', reference: 'synthetic line',
    transcriptions: [{ pass: 'pass-1', text: 'synthetic line', blind: true }, { pass: 'pass-2', text: 'synthetic line', blind: true }] };
  const itemsJson = JSON.stringify({ schema: ACC.ACCEPTANCE_SCHEMA, synthetic: true, items: [item] });
  const items = P.join(R, 'items.json'), outs = P.join(R, 'out.json');
  for (const f of [items, P.join(sR, 'items.json'), P.join(plain, 'items.json')]) fs.writeFileSync(f, itemsJson);
  fs.writeFileSync(outs, JSON.stringify({ schema: ACC.OUTPUTS_SCHEMA, configHash: 'a'.repeat(64), outputs: [{ id: 'i0', text: 'synthetic line', activated: ACC.expectedActivation(item) }] }));
  const sealed = cli('seal', items);
  const seal = sealed.status === 0 ? (JSON.parse(sealed.text).seal as string) : '';
  const score = (log: string) => cli('score', items, outs, '--split', 'heldout', '--seal', seal, '--log', log);
  const link = (target: string, p: string, dir: boolean) => { fs.symlinkSync(target, p, dir ? (WIN ? 'junction' : 'dir') : 'file'); links.push({ p, dir }); };
  const check = (p: string, w: boolean) => PF.checkPrivateFile(p, w);

  const c1 = score(P.join(R, 'runs.json'));
  rec('C1', c1.status === 0 && seal !== '' && JSON.parse(fs.readFileSync(P.join(R, 'runs.json'), 'utf8')).length === 1 ? 'PASS' : 'FAIL', 'control: a held-out score records its run log in the private folder');
  rec('L1', refused(check(P.join(plain, 'items.json'), false)) && cliRefused(cli('seal', P.join(plain, 'items.json'))) ? 'PASS' : 'FAIL', 'a file outside the private folder is refused, without its path');
  rec('L2', refused(check(P.join(sR, 'items.json'), false)) ? 'PASS' : 'FAIL', 'a folder named like a sync folder inside the private folder is refused');
  const absent = [process.env.OneDrive, process.env.OneDriveCommercial, P.join(os.homedir(), 'Documents'), P.join(os.homedir(), 'Desktop'), P.join(os.homedir(), 'Downloads')]
    .filter((d): d is string => !!d).map((d) => P.join(d, 'a6-acceptance-absent.json'));
  rec('L3', absent.every((f) => refused(check(f, true)) && cliRefused(score(f)) && !fs.existsSync(f)) ? 'PASS' : 'FAIL', 'OneDrive, Documents, Desktop, Downloads: a run log there is refused and nothing is created');
  link(plain, P.join(R, 'j-out'), true);
  link(sR, P.join(R, 'j-sync'), true);
  rec('L4', refused(check(P.join(R, 'j-out', 'items.json'), false)) && cliRefused(cli('seal', P.join(R, 'j-out', 'items.json'))) ? 'PASS' : 'FAIL', 'a junction that leads out of the private folder is refused (read)');
  rec('L5', cliRefused(score(P.join(R, 'j-out', 'runs.json'))) && !fs.existsSync(P.join(plain, 'runs.json')) ? 'PASS' : 'FAIL', 'a run log through a junction out of the private folder is refused and not written');
  rec('L6', refused(check(P.join(R, 'j-sync', 'items.json'), false)) ? 'PASS' : 'FAIL', 'a junction to a folder named like a sync folder is refused once resolved');
  rec('L7', refused(check(R, false)) && refused(check(P.join(R, 'nofolder', 'runs.json'), true)) ? 'PASS' : 'FAIL', 'a folder given as a file, and a log in a missing folder, are refused');
  const big = P.join(R, 'big.json'); fs.writeFileSync(big, ''); fs.truncateSync(big, 16 * 1024 * 1024 + 1);
  rec('L8', refused(check(big, false)) ? 'PASS' : 'FAIL', 'a file over 16 MiB is refused');
  if (WIN) {
    const drive = R.slice(0, 1);
    rec('W1', [`${items}:a6`, `\\\\localhost\\${drive}$${R.slice(2)}\\items.json`, `\\\\?\\${items}`, `${drive}:items.json`].every((p) => refused(check(p, false)))
      ? 'PASS' : 'FAIL', 'an alternate data stream, a UNC or device path, and a drive-relative path are refused');
    const con = cli('seal', P.join(R, 'CON'));
    rec('W2', cliRefused(con) ? 'PASS' : 'FAIL', 'a device name (CON) in the private folder is refused without waiting for input');
  } else rec('W1', 'SKIP', 'Windows only: data streams, UNC, device and drive-relative paths; device names');

  const escaped = P.join(sO, 'runs.json');
  try { link(escaped, P.join(R, 'dangling.json'), false); } catch { /* recorded below */ }
  if (links.some((l) => l.p.endsWith('dangling.json'))) {
    const r = score(P.join(R, 'dangling.json'));
    rec('P2a', !fs.existsSync(escaped) && !leaks(r.text) ? 'PASS' : 'OPEN', 'S9-P2a: no run log is written through a dangling link out of the private folder');
  } else rec('P2a', 'SKIP', 'S9-P2a: file links need Developer Mode or administrator rights; neither is changed for this test');
  const shared = P.join(sO, 'shared.json'); fs.writeFileSync(shared, '[]');
  const hard = P.join(R, 'hard.json'); fs.linkSync(shared, hard); files.push(hard);
  const r2b = score(hard);
  rec('P2b', fs.readFileSync(shared, 'utf8') === '[]' && !leaks(r2b.text) ? 'PASS' : 'OPEN', 'S9-P2b: a run log with a second name (hard link) never changes that other copy');
  const ro = P.join(R, 'ro.json'); fs.writeFileSync(ro, '[]'); fs.chmodSync(ro, 0o444); files.push(ro);
  // Root ignores read-only files, so the cloud run (as root) uses a name too long to create but short enough to pass the check.
  const longName = 399 - R.length - 6;
  const r2c = WIN || process.getuid?.() !== 0 ? score(ro) : longName > 255 ? score(P.join(R, `${'n'.repeat(longName)}.json`)) : null;
  if (r2c === null) rec('P2c', 'SKIP', 'S9-P2c: no way to make the write fail here');
  else rec('P2c', cliRefused(r2c) ? 'PASS' : 'OPEN', 'S9-P2c: a run log that cannot be written gives a fixed refusal, without the path');
} catch (e) {
  rec('X', 'FAIL', `the procedure stopped unexpectedly (${(e as NodeJS.ErrnoException).code ?? 'error'})`);
} finally {
  // Links first, never followed; then check that no link is left before removing R and O.
  for (const l of links) { try { if (fs.lstatSync(l.p).isSymbolicLink()) (l.dir && WIN ? fs.rmdirSync : fs.unlinkSync)(l.p); } catch { /* checked below */ } }
  for (const f of files) { try { fs.chmodSync(f, 0o666); } catch { /* checked below */ } }
  const left: string[] = [];
  const walk = (d: string) => { for (const n of fs.readdirSync(d)) { const p = P.join(d, n); const st = fs.lstatSync(p); if (st.isSymbolicLink()) left.push(n); else if (st.isDirectory()) walk(p); } };
  try {
    for (const d of [R, O]) if (fs.existsSync(d)) walk(d);
    if (left.length === 0) { for (const d of [R, O]) fs.rmSync(d, { recursive: true, force: true }); cleanupOk = !fs.existsSync(R) && !fs.existsSync(O); }
  } catch { /* reported below */ }
  if (!cleanupOk) { failed = true; say('FAIL CLN  cleanup incomplete: the test folders were left as they are; tell Agent 6 (do not remove links by hand with a recursive delete)'); }
  say(`${failed ? 'RESULT FAIL' : 'RESULT OK'}: P-2 acceptance, synthetic files only, test folders ${cleanupOk ? 'removed' : 'left in place'}`);
  process.exitCode = failed ? 1 : 0;
}
