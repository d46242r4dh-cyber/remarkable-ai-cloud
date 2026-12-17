// Cloud bridge: one session of the polling loop. Pure (the cloud, the clock and the waiting are
// passed in), so the stop rules can be tested without the network.
import type { PassReport } from '../live/loop.ts';

export interface SessionOptions {
  /** One pass of the live bridge. */
  readonly pass: (signal: AbortSignal) => Promise<PassReport>;
  /** Called after every pass: persists the state. */
  readonly save: () => void;
  readonly log: (line: string) => void;
  /** How long to keep watching. 0 = one quick check (two passes), then stop. */
  readonly minutes: number;
  /** Wait between passes. */
  readonly intervalMs: number;
  /** Shorter wait while a seen change is still waiting to be read. */
  readonly quickMs: number;
  /** Aborted when the run is cancelled: the session ends at once. */
  readonly signal: AbortSignal;
  /** True for an error that means the reMarkable cloud no longer accepts the pairing. */
  readonly isAuthError: (e: unknown) => boolean;
  /**
   * Asked about once a minute between passes: true when a newer run is waiting to take over
   * (a restart was asked for). The session then ends cleanly so that it can.
   */
  readonly newerRunWaiting?: (signal: AbortSignal) => Promise<boolean>;
  /** A pass that has not ended after this long is given up (default PASS_TIMEOUT_MS). */
  readonly passTimeoutMs?: number;
  readonly now?: () => number;
  readonly sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

/**
 * Why the session ended: 'time' (watched for the full time: the next run should take over),
 * 'handover' (a newer run is waiting and takes over), 'restart' (it stayed stuck or failing:
 * a new run should start fresh), 'checked' (quick check done), 'stopped' (cancelled),
 * 'auth' (the pairing is no longer accepted).
 */
export type SessionEnd = 'time' | 'handover' | 'restart' | 'checked' | 'stopped' | 'auth';

export interface SessionResult {
  readonly end: SessionEnd;
  /** Passes that reached the cloud, and passes that failed. */
  readonly passes: number;
  readonly failedPasses: number;
  readonly read: number;
  readonly answered: number;
  readonly errors: number;
}

/** The pairing is given up only after this many refusals in a row, spread over at least this long. */
export const AUTH_REFUSALS_TO_STOP = 3;
export const AUTH_REFUSAL_SPAN_MS = 3 * 60_000;
/** How often a long session asks whether a newer run is waiting. */
export const HANDOVER_CHECK_MS = 60_000;
/** When every check has failed for this long, the session ends so that a new run starts fresh. */
export const FRESH_START_AFTER_MS = 30 * 60_000;
/** A single check normally takes seconds (a few minutes with a slow AI reply). */
export const PASS_TIMEOUT_MS = 15 * 60_000;

const TIMED_OUT = Symbol('timed out');

/** The work's result, or TIMED_OUT when it has not ended after `ms` (the work itself goes on). */
function withTimeout<T>(work: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve(TIMED_OUT), ms);
    work.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

/** A wait that ends early when the signal is aborted. */
export function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((done) => {
    if (signal.aborted) { done(); return; }
    const end = () => { clearTimeout(timer); signal.removeEventListener('abort', end); done(); };
    const timer = setTimeout(end, ms);
    signal.addEventListener('abort', end, { once: true });
  });
}

export async function runSession(o: SessionOptions): Promise<SessionResult> {
  const now = o.now ?? Date.now;
  const sleep = o.sleep ?? abortableSleep;
  const stopAt = now() + o.minutes * 60_000;
  let passes = 0, failedPasses = 0, read = 0, answered = 0, errors = 0;
  let failing = false, failingSince = 0;
  let refusals = 0, firstRefusalAt = 0;
  const passTimeoutMs = o.passTimeoutMs ?? PASS_TIMEOUT_MS;
  let handoverCheckedAt = now();
  const result = (end: SessionEnd): SessionResult => ({ end, passes, failedPasses, read, answered, errors });

  for (;;) {
    if (o.signal.aborted) return result('stopped');
    let pending = 0;
    try {
      const r = await withTimeout(o.pass(o.signal), passTimeoutMs);
      if (r === TIMED_OUT) {
        // The check may be holding a request that never ends: only a new process is sure to be rid of it.
        failedPasses++;
        o.log(`A check got no answer for ${Math.round(passTimeoutMs / 60_000)} minutes: starting fresh.`);
        o.save();
        return result(o.signal.aborted ? 'stopped' : 'restart');
      }
      passes++;
      read += r.read; answered += r.answered; errors += r.errors; pending = r.pending;
      if (failing) { o.log('reMarkable cloud reachable again.'); failing = false; }
      refusals = 0;
    } catch (e) {
      if (o.signal.aborted) { o.save(); return result('stopped'); }
      failedPasses++;
      if (o.isAuthError(e)) {
        if (refusals === 0) firstRefusalAt = now();
        refusals++;
        if (refusals >= AUTH_REFUSALS_TO_STOP && now() - firstRefusalAt >= AUTH_REFUSAL_SPAN_MS) { o.save(); return result('auth'); }
      } else {
        refusals = 0;
      }
      if (!failing) { o.log(`reMarkable cloud not reachable: ${(e as Error).message}`); failingSince = now(); }
      failing = true;
    }
    o.save();
    if (o.minutes === 0) {
      // Quick check: a change seen in the first pass is read in the second, once it has settled.
      if (passes + failedPasses >= 2) return result('checked');
      await sleep(o.quickMs, o.signal);
      continue;
    }
    if (failing && now() - failingSince >= FRESH_START_AFTER_MS) {
      o.log(`Every check has failed for ${Math.round(FRESH_START_AFTER_MS / 60_000)} minutes: starting fresh.`);
      return result('restart');
    }
    if (o.newerRunWaiting && now() - handoverCheckedAt >= HANDOVER_CHECK_MS) {
      handoverCheckedAt = now();
      let waiting = false;
      // Only a convenience (a clean restart): a failed question never stops the bridge.
      try { waiting = await o.newerRunWaiting(o.signal); } catch { /* ask again in a minute */ }
      if (o.signal.aborted) return result('stopped');
      if (waiting) return result('handover');
    }
    const wait = pending > 0 ? o.quickMs : o.intervalMs;
    if (now() + wait > stopAt) return result('time');
    await sleep(wait, o.signal);
  }
}
