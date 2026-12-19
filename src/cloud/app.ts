// Cloud bridge: the commands (connect, run, status, check, repair, lock, unlock). Everything that reaches
// outside (the reMarkable cloud, Gemini, the clock, the environment) is passed in, so the
// commands are tested against rmapi-js's simulated cloud. main.ts wires the real things.
// Nothing here loads rmapi-js itself (types only), so this file also loads where it is not installed.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Client, DeviceToken } from 'rmapi-js';
import type { CloudTablet } from './cloudTablet.ts';
import { checkAccount } from './check.ts';
import { removeOwnTypedPages } from './repair.ts';
import { collectFiles, open, restoreFiles, seal, type VaultContent } from './vault.ts';
import { runSession, type SessionOptions } from './session.ts';
import { trialStep, trialSummary, type TrialState } from './trial.ts';
import type { NotebookReader } from '../live/reader.ts';
import { StateFile } from '../live/state.ts';
import { LiveBridge } from '../live/loop.ts';

export interface AppDeps {
  /** A setting by name ('' when unset). See main.ts for the list. */
  readonly env: (name: string) => string;
  /** Prints one line. Lines may quote notebook names: the caller redacts them. */
  readonly say: (line: string) => void;
  /** Data folder: holds vault.bin, and while a command runs the live bridge's state. */
  readonly dir: string;
  readonly register: (code: string) => Promise<DeviceToken>;
  readonly parseToken: (text: string) => DeviceToken;
  readonly makeClient: (token: DeviceToken) => Client;
  /** The live bridge's view of the account, on top of a cloud client. */
  readonly makeTablet: (client: Client) => CloudTablet;
  readonly makeReader: (apiKey: string, models: readonly string[]) => NotebookReader;
  /** True for the error the cloud client throws when the pairing is no longer accepted. */
  readonly isAuthError: (e: unknown) => boolean;
  /** Aborted when the run is cancelled. */
  readonly signal: AbortSignal;
  /** Tells the workflow something (chain=true: the next run should take over). */
  readonly output: (name: string, value: string) => void;
  /** True when a newer run is waiting to take over: this one then ends cleanly (see session.ts). */
  readonly newerRunWaiting?: SessionOptions['newerRunWaiting'];
  readonly now?: () => number;
  readonly sleep?: SessionOptions['sleep'];
}

/** Keeps notebook names, questions and reply titles out of the (possibly public) log. */
export function redact(line: string): string {
  const l = line.replace(/"[^"]*"/g, '"…"');
  // Reply titles carry the topic: keep only the part before them.
  return /^(Answered|Sent the exam key)/.test(l) ? l.replace(/:\s.*$/, '') : l;
}

/** The name the workflow gives a run that was started by hand or by the run before it (its run-name). */
export const BRIDGE_RUN_TITLE = 'Bridge';

/** A run of the workflow, as GitHub lists it. */
export interface WorkflowRun { readonly id: number; readonly status: string; readonly event: string; readonly display_title: string }

/**
 * True when a bridge run that was started after this one is waiting: somebody asked for a restart
 * (new code, or "Run workflow" pressed again). This run then ends and lets it take over.
 */
export function newerBridgeWaiting(runs: readonly WorkflowRun[], myRunId: number): boolean {
  return runs.some((r) => r.id > myRunId && r.status !== 'completed' && r.event === 'workflow_dispatch' && r.display_title === BRIDGE_RUN_TITLE);
}

/** Where and as which run the bridge runs, inside a GitHub workflow run. */
export interface GitHubRun {
  /** GitHub's API address (GITHUB_API_URL). */
  readonly api: string;
  /** owner/name */
  readonly repo: string;
  /** The workflow's file name. */
  readonly workflow: string;
  readonly runId: number;
  readonly token: string;
}

/** Asks GitHub for the workflow's newest runs: true when a newer bridge run is waiting behind this one. */
export async function askNewerRunWaiting(g: GitHubRun, signal: AbortSignal, fetchImpl?: typeof fetch): Promise<boolean> {
  const doFetch = fetchImpl ?? fetch;
  const res = await doFetch(`${g.api}/repos/${g.repo}/actions/workflows/${g.workflow}/runs?per_page=20`, {
    headers: { authorization: `Bearer ${g.token}`, accept: 'application/vnd.github+json', 'user-agent': 'remarkable-ai-bridge' },
    signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  if (!res.ok) return false;
  const body = await res.json() as { workflow_runs?: WorkflowRun[] };
  return newerBridgeWaiting(body.workflow_runs ?? [], g.runId);
}

/** A scheduled run does not retry a refused pairing more often than this. */
export const AUTH_RETRY_MS = 6 * 60 * 60_000;

/** Lines of the live bridge that are printed even in quiet mode. */
const PROBLEM = /^(Could not|reMarkable cloud|Free AI quota|Upload of)/;

export async function runCommand(command: string, d: AppDeps): Promise<number> {
  const { env, say, dir } = d;
  const now = d.now ?? Date.now;
  const apiKey = env('GEMINI_API_KEY');
  const secret = env('BRIDGE_SECRET') || apiKey;
  const seconds = (name: string, fallback: number, least: number) => {
    const n = Number(env(name) || NaN);
    return Math.max(least, Number.isFinite(n) ? n : fallback) * 1000;
  };
  if (!apiKey) { say('The GEMINI_API_KEY secret is missing. Add it in the repository settings (Secrets and variables, Actions).'); return 1; }

  mkdirSync(dir, { recursive: true });
  const vaultFile = join(dir, 'vault.bin');
  const vault: VaultContent = existsSync(vaultFile) ? open(readFileSync(vaultFile), secret) : { deviceToken: '', files: {} };
  const saveVault = (v: VaultContent) => {
    // Written whole or not at all: the run can be cancelled at any moment.
    const tmp = `${vaultFile}.tmp`;
    writeFileSync(tmp, seal(v, secret));
    renameSync(tmp, vaultFile);
  };

  if (command === 'connect') {
    const code = env('REMARKABLE_CODE').replace(/\s+/g, '');
    if (!/^[a-z0-9]{8}$/i.test(code)) { say('Paste the 8-letter code from https://my.remarkable.com/device/browser/connect into the code box.'); return 1; }
    let token: DeviceToken;
    try {
      token = await d.register(code);
    } catch (e) {
      say(`The reMarkable cloud did not accept the code (${(e as Error).message}). Codes work once and only for a few minutes: get a new one at https://my.remarkable.com/device/browser/connect and run connect again.`);
      return 1;
    }
    // Saved before anything else can fail: the code cannot be used twice.
    saveVault({ deviceToken: token.toString(), files: vault.files, ...(vault.trial ? { trial: vault.trial } : {}) });
    try {
      const listing = await d.makeClient(token).listItems();
      say(`Connected to the reMarkable cloud: ${[...listing.items].length} items visible.`);
    } catch (e) {
      say(`Paired with the reMarkable cloud, but the first look at the account failed (${(e as Error).message}). The bridge will try again by itself.`);
    }
    return 0;
  }

  const scheduled = env('BRIDGE_EVENT') === 'schedule';
  if (!vault.deviceToken) {
    say('Not connected yet. Run the workflow with action connect and a code from https://my.remarkable.com/device/browser/connect');
    // A scheduled run has nobody to tell: it ends quietly instead of failing every time.
    return scheduled ? 0 : 1;
  }
  if (command === 'run' && scheduled && vault.authFailedAt && now() - Date.parse(vault.authFailedAt) < AUTH_RETRY_MS) {
    say('Waiting for a new pairing: the reMarkable cloud refused the saved one. Run the workflow with action connect.');
    return 0;
  }

  restoreFiles(dir, vault.files);
  const store = new StateFile(dir);
  const save = () => saveVault({ ...vault, files: collectFiles(dir) });
  const client = d.makeClient(d.parseToken(vault.deviceToken));
  const tablet = d.makeTablet(client);
  const models = env('BRIDGE_MODELS').split(',').map((s) => s.trim()).filter(Boolean);

  if (command === 'lock' || command === 'unlock') {
    const b = new LiveBridge({ tablet, reader: { name: 'none', read: async () => [] }, store, log: say });
    b.setLocked(command === 'lock');
    save();
    say(command === 'lock' ? 'AI locked: nothing is answered until it is unlocked.' : 'AI unlocked.');
    return 0;
  }

  /** The trial's test pages nobody wrote on: counted (dry) or taken back out. False when some would not go. */
  const trialPagesBack = async (dry: boolean): Promise<boolean> => {
    await tablet.listAll();
    let all = true;
    for (const nb of tablet.trialNotebooks()) {
      const r = await tablet.takeBackTrialPages(nb.id, dry);
      say(dry
        ? `Test notebook ${nb.id.slice(0, 4)}: ${r.found} test page(s) nobody else wrote on. Nothing was changed.`
        : `Test notebook ${nb.id.slice(0, 4)}: ${r.removed} of ${r.found} test page(s) taken back out.`);
      if (!dry && r.removed !== r.found) all = false;
    }
    return all;
  };

  if (command === 'status') {
    // Reads only. The saved state is the one of the last finished run: a run in progress knows more.
    const s = store.load();
    const all = await tablet.listAll();
    const notebooks = all.filter((e) => e.kind === 'notebook');
    const recent = [...notebooks].sort((a, b) => b.modified.localeCompare(a.modified)).slice(0, 6);
    for (const n of recent) {
      const doc = s.docs[n.id];
      const h = s.handled[n.id] ?? [];
      const last = h[h.length - 1];
      const state = !doc ? 'not seen yet' : doc.processed === n.modified ? 'read at this version' : doc.seen === n.modified ? 'waiting to be read' : 'change not seen yet';
      const more = tablet.details(n.id);
      const opened = more.opened ? `; last opened on the tablet ${more.opened}${more.openPage ? ` at page ${more.openPage}` : ''}` : '';
      say(`Notebook ${n.id.slice(0, 4)}: ${more.pages ?? '?'} page(s), changed ${n.modified}${opened}; ${state}; handled ${h.length}${last ? ` (last ${last.kind} p${last.page} ${last.outcome} ${last.at})` : ''}`);
    }
    const newestOther = all.filter((e) => e.kind !== 'notebook' && e.kind !== 'folder').map((e) => e.modified).sort().pop();
    say(`Cloud: ${notebooks.length} notebooks, ${all.length} items; newest other document changed ${newestOther ?? 'never'}.`);
    say(trialSummary(vault.trial));
    say(`Saved state (last finished run): AI is ${s.locked ? 'LOCKED' : 'on'}; replies waiting to upload: ${s.pending.length}; commands handled: ${Object.values(s.handled).flat().length}${vault.authFailedAt ? `; pairing refused at ${vault.authFailedAt}` : ''}.`);
    return 0;
  }
  if (command === 'check') {
    // Reads only: how the cloud stores the newest documents, file by file (see check.ts), and
    // which typed pages of the bridge "repair" would remove.
    await checkAccount(client, say, { days: 3, most: 16, now: now() });
    await removeOwnTypedPages(client, say, { days: 7, now: now(), dry: true });
    await trialPagesBack(true);
    return 0;
  }
  if (command === 'repair') {
    // Takes back the typed reply pages an earlier version added inside notebooks (see repair.ts),
    // and the trial's test pages that nobody wrote on.
    const r = await removeOwnTypedPages(client, say, { days: 7, now: now(), dry: false });
    const back = await trialPagesBack(false);
    return r.removed === r.found && back ? 0 : 1;
  }
  if (command !== 'run') { say(`Unknown command ${command}. Use connect, run, status, check, repair, lock or unlock.`); return 1; }

  // Every state change also goes into the vault file at once, so a cancelled run loses nothing.
  const writeState = store.save.bind(store);
  store.save = (state) => { writeState(state); save(); };

  const quiet = env('BRIDGE_LOG').toLowerCase() === 'quiet';
  let unprinted = 0;
  // A reply goes into the notebook it was asked in only once the owner's tablet has shown that it
  // opens the pages the bridge writes (trial.ts); until then, and for a reply with a graph, it is
  // a separate PDF. BRIDGE_REPLY=pdf keeps every reply a PDF and leaves the test notebook alone;
  // BRIDGE_REPLY=notebook writes into notebooks without waiting for the proof.
  const replyMode = env('BRIDGE_REPLY').toLowerCase();
  const trial: TrialState = vault.trial ??= { notebooks: {} };
  const inNotebook = () => replyMode !== 'pdf' && (replyMode === 'notebook' || trial.provenAt !== undefined);
  let trialRetryAt = 0;
  const lookAfterTrial = async () => {
    if (replyMode === 'pdf' || now() < trialRetryAt) return;
    try {
      if (await trialStep(tablet, trial, new Date(now()), say)) save();
    } catch (e) {
      if (d.signal.aborted || d.isAuthError(e)) throw e;
      trialRetryAt = now() + 5 * 60_000;
      // Ids and checksums are kept out of the log.
      say(`Could not look after the test notebook (${(e as Error).message.replace(/[0-9a-f]{8}[0-9a-f-]*/gi, '…').slice(0, 120)}); trying again in 5 min.`);
    }
  };
  const bridge = new LiveBridge({
    tablet, store,
    reader: d.makeReader(apiKey, models),
    // In quiet mode only problems are printed; the rest is counted.
    log: (l) => { if (!quiet || PROBLEM.test(l)) say(l); else unprinted++; },
    get inNotebook() { return inNotebook(); },
    // A notebook reaches the cloud whole, when the tablet syncs it: no need to wait long for the writing to stop.
    settleMs: seconds('BRIDGE_SETTLE', 5, 0),
    now: () => new Date(now()),
  });
  const minutes = Math.max(0, Number(env('BRIDGE_MINUTES') || '0') || 0);
  say(`Cloud bridge running${minutes ? ` for ${minutes} min` : ' one check'}. AI is ${bridge.locked ? 'LOCKED' : 'on'}. Replies: ${inNotebook() ? 'inside the notebook (a separate PDF when there is a graph)' : 'separate PDF'}.`);

  const result = await runSession({
    pass: async (signal) => {
      const r = await bridge.pass(signal);
      if (vault.authFailedAt) { delete vault.authFailedAt; save(); }
      await lookAfterTrial();
      return r;
    },
    save,
    log: say,
    minutes,
    intervalMs: seconds('BRIDGE_INTERVAL', 20, 10),
    quickMs: seconds('BRIDGE_QUICK', 6, 2),
    signal: d.signal,
    isAuthError: d.isAuthError,
    now,
    ...(d.newerRunWaiting ? { newerRunWaiting: d.newerRunWaiting } : {}),
    ...(d.sleep ? { sleep: d.sleep } : {}),
  });
  save();
  say(`Done (${result.end}): ${result.passes} checks, ${result.failedPasses} failed checks, ${result.read} notebook reads, ${result.answered} replies sent, ${result.errors} problems${unprinted ? `, ${unprinted} activity lines not printed` : ''}.`);
  if (result.end === 'auth') {
    vault.authFailedAt = new Date(now()).toISOString();
    save();
    say('The reMarkable cloud no longer accepts the saved pairing (it may have been removed in the reMarkable account). Pair again: run the workflow with action connect.');
    return 1;
  }
  if (result.end === 'handover') say('A newer run is waiting: it takes over from here.');
  // Watched for the whole time, or stuck: the workflow starts the next run.
  if (minutes > 0 && (result.end === 'time' || result.end === 'restart')) d.output('chain', 'true');
  // A run that gave up is shown as failed, even if it worked earlier.
  if (result.end === 'restart') return 1;
  if (result.passes === 0 && result.failedPasses > 0 && result.end !== 'stopped') {
    // Shown as a failed run, so that a bridge that never got through is not mistaken for a working one.
    say('No check reached the reMarkable cloud in this run.');
    return 1;
  }
  return 0;
}
