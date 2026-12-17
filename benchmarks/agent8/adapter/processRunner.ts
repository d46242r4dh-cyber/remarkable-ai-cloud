// Agent 8 (R8.7): a bounded runner for short-lived local recognition helpers that speak JSON lines on stdin and
// stdout. A reference implementation for Agent 1, who owns the execution boundary (Agent 2's helper protocol doc).
// Node built-ins only. R8.7 also meets Agent 6's S9 helper requirements H1, H3 and H4.
//   - One helper at a time (single flight; a second call is refused as 'busy', never queued). No retries. The runner
//     stays busy until the helper has exited: a cancelled, timed-out or flooding helper is killed, and the outcome is
//     given once it is gone (kill and wait, S9-H4), so two engines never hold memory at once.
//   - No shell, and only an absolute, normalized helper path (on Windows a drive path to an .exe), so a program found
//     through PATH or the working folder never runs (S9-H1). The helper starts in its own folder unless told otherwise.
//     The environment is built here, not inherited.
//   - stderr is never kept (Agent 6 S8 P-3): only its length is counted, to stop a flood (S9-H3). No helper text can
//     reach an outcome, an error or a log.
//   - A deadline and an AbortSignal both kill the process. Output after the outcome is settled is discarded.
//   - stdout is capped in bytes and in lines, must be UTF-8 and must end with a newline. A non-zero exit fails the
//     whole exchange even if a response was written (no partial use).
//   - An admission check runs before every start (owner floor 300 MB + bridge reserve + the engine's declared need).
//   - close() and closed() (Agent 7's RecognizerProcess): close() ends the live helper and resolves only once it has
//     exited, so a governed stage never counts its helper as released while it still runs.
// Windows note for Agent 1: kill() ends the helper process only. A helper that starts children of its own must run
// in a Job Object (kill on close), which Node cannot create; the helpers this project plans start none.
import { spawn, type ChildProcess } from 'node:child_process';
import { freemem } from 'node:os';
import path from 'node:path';

export interface HelperSpec {
  /** Absolute, normalized path of the helper executable (helperPathProblem). */
  readonly command: string;
  readonly args?: readonly string[];
  /** Default: the helper's own folder, never the caller's working folder. */
  readonly cwd?: string;
  /** The whole environment of the helper. Default: SystemRoot, WINDIR, TEMP and TMP of this process, if set. */
  readonly env?: Readonly<Record<string, string>>;
}
export interface RunLimits {
  /** From start to exit. */
  readonly timeoutMs: number;
  readonly maxStdoutBytes: number;
  readonly maxLines: number;
}
export type RunStatus = 'ok' | 'busy' | 'refused' | 'cancelled' | 'timeout' | 'too-large' | 'incomplete' | 'invalid' | 'failed' | 'spawn-error';
export interface RunOutcome {
  readonly status: RunStatus;
  /** Response lines (only with 'ok'), without line ends. */
  readonly lines: readonly string[];
  readonly ms: number;
  /** Agent 8's own words (an exit code, an admission reason). Never helper output. */
  readonly detail?: string;
}
/**
 * Also Agent 7's `RecognizerProcess` (benchmarks/agent7/runtime/ports.ts): `close()` and `closed()` let the governed
 * root confirm that the recognition stage released its helper.
 */
export interface Runner {
  run(spec: HelperSpec, requestLines: readonly string[], limits: RunLimits, signal?: AbortSignal): Promise<RunOutcome>;
  /** True from a helper's start until its exit is seen. No second helper starts while it is true. */
  readonly busy: boolean;
  /**
   * Ends the current helper, if any (its run settles as 'cancelled'), and resolves only once it has EXITED. With no
   * live helper it resolves at once. Repeated or concurrent calls share the same wait. It has no time bound of its own:
   * a helper that never exits keeps it pending, and the caller's bound (Agent 7: 10 s) reports it unreleased.
   */
  close(): Promise<void>;
  /** True when no helper process of this runner is alive (the same as !busy). */
  closed(): boolean;
}
export interface RunnerOptions {
  readonly admit?: () => string | null;
  /** How long a stopped helper may take to exit before its outcome is given anyway (busy stays true). 1–10,000 ms; default 2,000. */
  readonly killWaitMs?: number;
  /** The first stop signal. Default SIGKILL; SIGTERM is for tests of slow termination. SIGKILL follows after killWaitMs. */
  readonly killSignal?: 'SIGKILL' | 'SIGTERM';
}

export const RUNNER_CAPS = Object.freeze({ maxTimeoutMs: 120_000, maxStdoutBytes: 16 * 1024 * 1024, maxLines: 2_000, maxRequestBytes: 32 * 1024 * 1024, maxStderrBytes: 1024 * 1024 });
/** How long a stopped helper may take to exit before its outcome is given anyway. The runner stays busy until it exits. */
const KILL_WAIT_MS = 2_000;
const NOT_EXITED = 'the helper had not exited when this outcome was given';

/** Why `command` may not be started (null = it may): absolute and normalized; on Windows a drive path to an .exe. */
export function helperPathProblem(command: string, platform: string = process.platform): string | null {
  const p = platform === 'win32' ? path.win32 : path.posix;
  if (typeof command !== 'string' || command.length === 0 || command.length > 400 || command.includes('\0')) return 'the helper path is not valid';
  if (!p.isAbsolute(command) || p.normalize(command) !== command) return 'the helper path must be absolute and normalized';
  // A drive path only (no UNC or device path), an .exe named in full: never .bat or .cmd, and never a guessed extension.
  if (platform === 'win32' && (!/^[A-Za-z]:\\/.test(command) || !/\.exe$/i.test(command) || command.slice(2).includes(':'))) return 'the helper path must be a drive path to an .exe';
  return null;
}

function defaultEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const k of ['SystemRoot', 'WINDIR', 'TEMP', 'TMP']) { const v = process.env[k]; if (v !== undefined) env[k] = v; }
  return env;
}
const positiveInt = (n: number, max: number) => Number.isInteger(n) && n > 0 && n <= max;

export function createRunner(options: RunnerOptions = {}): Runner {
  const killWaitMs = options.killWaitMs ?? KILL_WAIT_MS;
  const killSignal = options.killSignal ?? 'SIGKILL';
  if (!positiveInt(killWaitMs, 10_000)) throw new RangeError('killWaitMs must be an integer from 1 to 10000');
  if (killSignal !== 'SIGKILL' && killSignal !== 'SIGTERM') throw new RangeError('killSignal must be SIGKILL or SIGTERM');
  let busy = false;
  /** The live helper: how to stop it, and a promise kept only by its exit (or by a start that never happened). */
  let live: { readonly stop: () => void; readonly exited: Promise<void> } | null = null;
  return {
    get busy() { return busy; },
    closed: () => !busy,
    close() {
      if (live === null) return Promise.resolve();
      const l = live;
      l.stop();
      return l.exited;
    },
    run(spec, requestLines, limits, signal) {
      const t0 = performance.now();
      const outcome = (status: RunStatus, lines: readonly string[] = [], detail?: string): RunOutcome =>
        ({ status, lines, ms: Math.round(performance.now() - t0), ...(detail === undefined ? {} : { detail }) });
      if (busy) return Promise.resolve(outcome('busy'));
      if (signal?.aborted === true) return Promise.resolve(outcome('cancelled'));
      const pathProblem = helperPathProblem(spec.command);
      if (pathProblem !== null) return Promise.resolve(outcome('refused', [], pathProblem));
      if (!positiveInt(limits.timeoutMs, RUNNER_CAPS.maxTimeoutMs) || !positiveInt(limits.maxStdoutBytes, RUNNER_CAPS.maxStdoutBytes) || !positiveInt(limits.maxLines, RUNNER_CAPS.maxLines)) return Promise.resolve(outcome('refused', [], 'limits out of range'));
      const input = requestLines.join('');
      if (Buffer.byteLength(input) > RUNNER_CAPS.maxRequestBytes || !requestLines.every((l) => l.endsWith('\n') && l.indexOf('\n') === l.length - 1)) return Promise.resolve(outcome('refused', [], 'request lines malformed or too large'));
      const refusal = options.admit?.() ?? null;
      if (refusal !== null) return Promise.resolve(outcome('refused', [], refusal));
      busy = true;
      return new Promise<RunOutcome>((resolve) => {
        let settled = false, exited = false, bytes = 0, errBytes = 0, child: ChildProcess | undefined;
        let stopping: RunOutcome | undefined, grace: ReturnType<typeof setTimeout> | undefined;
        let markExited: () => void = () => {};
        const exitedPromise = new Promise<void>((r) => { markExited = r; });
        // The only place the slot is freed: the helper has exited, or it never started.
        const released = () => { if (!busy) return; busy = false; live = null; markExited(); };
        const chunks: Buffer[] = [];
        const finish = (o: RunOutcome) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          clearTimeout(grace);
          signal?.removeEventListener('abort', onAbort);
          resolve(o);
        };
        // Kill and wait: the outcome is given once the helper has exited (S9-H4). One that has not exited within
        // killWaitMs is escalated to SIGKILL and still gets its outcome, marked as not exited; the runner stays busy, and
        // close() pending, until it exits.
        const stop = (o: RunOutcome) => {
          if (settled || stopping !== undefined) return;
          stopping = o;
          try { child?.kill(killSignal); } catch { /* already gone */ }
          if (exited) { finish(o); return; }
          grace = setTimeout(() => {
            // Escalate, then give the outcome; busy stays true and close() stays pending until the exit.
            try { child?.kill('SIGKILL'); } catch { /* already gone */ }
            if (!exited) finish({ ...o, detail: o.detail === undefined ? NOT_EXITED : `${o.detail}; ${NOT_EXITED}` });
          }, killWaitMs);
        };
        const onAbort = () => stop(outcome('cancelled'));
        const timer = setTimeout(() => stop(outcome('timeout')), limits.timeoutMs);
        try {
          child = spawn(spec.command, [...(spec.args ?? [])], {
            cwd: spec.cwd ?? path.dirname(spec.command), env: { ...(spec.env ?? defaultEnv()) }, stdio: ['pipe', 'pipe', 'pipe'], shell: false, windowsHide: true,
          });
        } catch {
          released();
          finish(outcome('spawn-error'));
          return;
        }
        live = { stop: () => stop(outcome('cancelled', [], 'closed')), exited: exitedPromise };
        signal?.addEventListener('abort', onAbort, { once: true });
        child.on('error', () => {
          if (child?.pid === undefined) { released(); finish(outcome('spawn-error')); } // it never started
          else stop(outcome('spawn-error'));
        });
        child.on('exit', () => {
          exited = true;
          released();
          if (stopping !== undefined) finish(stopping);
        });
        child.stdout!.on('data', (b: Buffer) => {
          if (settled || stopping !== undefined) return;
          bytes += b.length;
          if (bytes > limits.maxStdoutBytes) { stop(outcome('too-large')); return; }
          chunks.push(b);
        });
        // Counted, never kept: helper diagnostics can quote the request (S8 P-3), and a flood is stopped (S9-H3).
        child.stderr!.on('data', (b: Buffer) => {
          errBytes += b.length;
          if (errBytes > RUNNER_CAPS.maxStderrBytes) stop(outcome('too-large', [], 'helper diagnostics over the limit'));
        });
        child.stdin!.on('error', () => { /* the helper closed stdin early; its exit decides */ });
        child.on('close', (code, sig) => {
          if (settled || stopping !== undefined) return;
          if (code !== 0) { finish(outcome('failed', [], sig !== null ? `signal ${sig}` : `exit ${code}`)); return; }
          let text: string;
          try { text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)); } catch { finish(outcome('invalid', [], 'not UTF-8')); return; }
          if (text.length > 0 && !text.endsWith('\n')) { finish(outcome('incomplete')); return; }
          const lines = text === '' ? [] : text.slice(0, -1).split('\n').map((l) => l.replace(/\r$/, ''));
          if (lines.length > limits.maxLines) { finish(outcome('too-large', [], 'too many lines')); return; }
          finish(outcome('ok', lines));
        });
        child.stdin!.end(input);
      });
    },
  };
}

/**
 * Admission before a helper starts: the memory available now minus the owner floor (300 MB) and the bridge reserve
 * (50 MB, Agent 7 RH) must cover the engine's declared need. A single reading, so it is NOT the 30 s stability window
 * of a model trial (lib/resourceGuard.ts guardRun), which a trial still needs.
 */
export function memoryAdmission(needMb: number, opts: { readonly floorMb?: number; readonly reserveMb?: number; readonly availableMb?: () => number } = {}): () => string | null {
  const floor = opts.floorMb ?? 300, reserve = opts.reserveMb ?? 50;
  const available = opts.availableMb ?? (() => freemem() / 2 ** 20);
  return () => {
    if (!Number.isFinite(needMb) || needMb <= 0) return 'no declared memory need';
    const a = available();
    if (!Number.isFinite(a)) return 'available memory unknown';
    return a - floor - reserve >= needMb ? null : `available ${Math.round(a)} MB < ${floor} + ${reserve} + ${needMb} MB`;
  };
}
