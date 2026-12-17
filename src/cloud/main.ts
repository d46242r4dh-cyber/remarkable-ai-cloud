// Cloud bridge entry point: the live bridge, running on a free GitHub Actions runner and reaching
// the tablet through the reMarkable cloud, so no laptop has to be on. See docs/CLOUD-BRIDGE.md.
//
//   node src/cloud/main.ts connect   pair once with the code in REMARKABLE_CODE
//   node src/cloud/main.ts run       watch the account and answer, for BRIDGE_MINUTES minutes
//                                    (0 = one quick check: two passes, then stop)
//   node src/cloud/main.ts status    what the cloud holds and what the bridge last did (changes nothing)
//   node src/cloud/main.ts lock | unlock
//
// Settings (environment):
//   GEMINI_API_KEY    required
//   BRIDGE_SECRET     key of the encrypted vault (defaults to the Gemini key)
//   BRIDGE_DATA       data folder (default .cloud-data)
//   BRIDGE_MINUTES    how long "run" watches (default 0 = one quick check)
//   BRIDGE_INTERVAL   seconds between checks (default 20); BRIDGE_QUICK while a change waits (default 6)
//   BRIDGE_SETTLE     seconds a synced notebook must stay unchanged before it is read (default 5)
//   BRIDGE_MODELS     comma list of Gemini models
//   BRIDGE_REPLY      notebook = reply as a typed page in the notebook; anything else = a separate PDF
//   BRIDGE_LOG        quiet = log problems and totals only (no line per reply)
//   BRIDGE_EVENT      what started the run (schedule, workflow_dispatch)
//   REMARKABLE_CODE   connect only: the one-time code
//   GH_TOKEN, WORKFLOW_FILE (with GitHub's own GITHUB_REPOSITORY and GITHUB_RUN_ID): inside a
//                     workflow run, lets "run" notice that a newer run is waiting and hand over to it
//
// The run's log may be public (a public repository's Actions logs are), so it never prints
// notebook names, questions or answers: quoted text in log lines is replaced by "…".
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Client, DeviceToken, UnauthorizedError } from 'rmapi-js';
import { newerBridgeWaiting, redact, runCommand, type WorkflowRun } from './app.ts';
import { createGeminiReader, DEFAULT_MODELS } from '../live/reader.ts';

const env = (name: string) => (process.env[name] ?? '').trim();

const say = (l: string) => console.log(`[${new Date().toISOString().slice(11, 19)} UTC] ${redact(l)}`);

const stop = new AbortController();
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => stop.abort());

/** Inside a workflow run: asks GitHub whether a newer bridge run is waiting behind this one. */
const github = { api: env('GITHUB_API_URL') || 'https://api.github.com', repo: env('GITHUB_REPOSITORY'), run: Number(env('GITHUB_RUN_ID')), token: env('GH_TOKEN'), workflow: env('WORKFLOW_FILE') };
const newerRunWaiting = github.repo && github.run && github.token && github.workflow
  ? async (signal: AbortSignal): Promise<boolean> => {
      const res = await fetch(`${github.api}/repos/${github.repo}/actions/workflows/${github.workflow}/runs?per_page=20`, {
        headers: { authorization: `Bearer ${github.token}`, accept: 'application/vnd.github+json', 'user-agent': 'remarkable-ai-bridge' },
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
      });
      if (!res.ok) return false;
      const body = await res.json() as { workflow_runs?: WorkflowRun[] };
      return newerBridgeWaiting(body.workflow_runs ?? [], github.run);
    }
  : undefined;

const code = await runCommand(process.argv[2] ?? 'run', {
  env,
  say,
  dir: resolve(env('BRIDGE_DATA') || '.cloud-data'),
  register: (code) => DeviceToken.register(code),
  parseToken: (text) => DeviceToken.parse(text),
  makeClient: (token) => new Client(token),
  makeReader: (apiKey, models) => createGeminiReader({ apiKey, models: models.length ? models : DEFAULT_MODELS }),
  isAuthError: (e) => e instanceof UnauthorizedError,
  signal: stop.signal,
  ...(newerRunWaiting ? { newerRunWaiting } : {}),
  output: (name, value) => { const file = env('GITHUB_OUTPUT'); if (file) appendFileSync(file, `${name}=${value}\n`); },
}).catch((e) => { say(`Stopped: ${(e as Error).message}`); return 1; });
// Ends at once, even if a request that never finished is still open (after the log is written out).
process.stdout.write('', () => process.exit(code));
