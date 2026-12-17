// Cloud bridge: when a session of the polling loop ends, and how it waits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abortableSleep, runSession, AUTH_REFUSALS_TO_STOP, AUTH_REFUSAL_SPAN_MS, FRESH_START_AFTER_MS, HANDOVER_CHECK_MS, type SessionOptions } from '../../src/cloud/session.ts';
import type { PassReport } from '../../src/live/loop.ts';

const idle: PassReport = { read: 0, answered: 0, errors: 0, pending: 0 };
class Refused extends Error {}

/** A session on a fake clock: every wait moves the clock and is recorded. */
function harness(over: Partial<SessionOptions> & { pass: SessionOptions['pass'] }) {
  let t = 1_000_000;
  const waits: number[] = [];
  const logs: string[] = [];
  let saves = 0;
  const stop = new AbortController();
  const options: SessionOptions = {
    save: () => { saves++; },
    log: (l) => logs.push(l),
    minutes: 10,
    intervalMs: 20_000,
    quickMs: 6_000,
    signal: stop.signal,
    isAuthError: (e) => e instanceof Refused,
    now: () => t,
    sleep: async (ms) => { waits.push(ms); t += ms; },
    ...over,
  };
  return { options, waits, logs, stop, saves: () => saves, advance: (ms: number) => { t += ms; } };
}

test('session: watches for the whole time, then asks for the next run', async () => {
  let n = 0;
  const h = harness({ pass: async () => { n++; return idle; } });
  const r = await runSession(h.options);
  assert.equal(r.end, 'time');
  assert.equal(r.passes, n);
  assert.equal(n, 31); // 10 minutes at 20 seconds: a pass at 0:00, 0:20 ... 10:00
  assert.ok(h.waits.every((w) => w === 20_000));
  assert.equal(h.saves(), n); // saved after every pass
});

test('session: checks again sooner while a change is waiting to be read', async () => {
  const reports: PassReport[] = [{ ...idle, pending: 1 }, { ...idle, read: 1, answered: 1 }, idle];
  const h = harness({ minutes: 1, pass: async () => reports.shift() ?? idle });
  const r = await runSession(h.options);
  assert.deepEqual(h.waits.slice(0, 3), [6_000, 20_000, 20_000]);
  assert.equal(r.read, 1);
  assert.equal(r.answered, 1);
});

test('session: a quick check makes two passes and does not ask for another run', async () => {
  let n = 0;
  const h = harness({ minutes: 0, pass: async () => { n++; return idle; } });
  const r = await runSession(h.options);
  assert.equal(r.end, 'checked');
  assert.equal(n, 2);
  assert.deepEqual(h.waits, [6_000]);
});

test('session: a cancelled run stops at once, during the wait or during a pass', async () => {
  let n = 0;
  const h = harness({ pass: async () => { n++; if (n === 3) h.stop.abort(); return idle; } });
  assert.equal((await runSession(h.options)).end, 'stopped');
  assert.equal(n, 3);

  const g = harness({ pass: async (signal) => { g.stop.abort(); if (signal.aborted) throw new Error('aborted'); return idle; } });
  const r = await runSession(g.options);
  assert.equal(r.end, 'stopped');
  assert.equal(r.failedPasses, 0);
  assert.equal(g.saves(), 1); // the state is still saved
});

test('session: an unreachable cloud is said once and the session keeps trying', async () => {
  let n = 0;
  const h = harness({ minutes: 3, pass: async () => { n++; if (n >= 2 && n <= 5) throw new Error('no network'); return idle; } });
  const r = await runSession(h.options);
  assert.equal(r.end, 'time');
  assert.equal(r.failedPasses, 4);
  assert.deepEqual(h.logs, ['reMarkable cloud not reachable: no network', 'reMarkable cloud reachable again.']);
});

test('session: a refused pairing ends the session only after repeated refusals over some minutes', async () => {
  let n = 0;
  const h = harness({ minutes: 60, pass: async () => { n++; throw new Refused('401'); } });
  const r = await runSession(h.options);
  assert.equal(r.end, 'auth');
  assert.ok(n >= AUTH_REFUSALS_TO_STOP);
  assert.ok((n - 1) * 20_000 >= AUTH_REFUSAL_SPAN_MS, 'refused for at least the span');
  assert.ok((n - 2) * 20_000 < AUTH_REFUSAL_SPAN_MS, 'and not longer than needed');

  // One refusal between good passes is not enough.
  let m = 0;
  const g = harness({ minutes: 5, pass: async () => { m++; if (m % 2 === 0) throw new Refused('401'); return idle; } });
  assert.equal((await runSession(g.options)).end, 'time');
});

test('abortableSleep: ends early when aborted, and at once when already aborted', async () => {
  const c = new AbortController();
  const started = Date.now();
  const p = abortableSleep(60_000, c.signal);
  setTimeout(() => c.abort(), 10);
  await p;
  await abortableSleep(60_000, c.signal);
  assert.ok(Date.now() - started < 5_000);
});

test('session: hands over when a newer run is waiting, asked about once a minute', async () => {
  let asked = 0;
  let passes = 0;
  const h = harness({
    minutes: 340,
    pass: async () => { passes++; return idle; },
    // The first question fails (GitHub not reachable): ignored. The third finds a newer run.
    newerRunWaiting: async () => { asked++; if (asked === 1) throw new Error('network'); return asked === 3; },
  });
  const r = await runSession(h.options);
  assert.equal(r.end, 'handover');
  assert.equal(asked, 3);
  // Three questions a minute apart: the session ended after about three minutes, not 340.
  const waited = h.waits.reduce((a, b) => a + b, 0);
  assert.ok(waited >= 3 * HANDOVER_CHECK_MS - 20_000 && waited <= 3 * HANDOVER_CHECK_MS + 20_000, `waited ${waited}`);
  assert.equal(h.saves(), passes); // everything it did is saved before it ends
});

test('session: a quick check never asks about newer runs', async () => {
  let asked = 0;
  const h = harness({ minutes: 0, pass: async () => idle, newerRunWaiting: async () => { asked++; return true; } });
  const r = await runSession(h.options);
  assert.equal(r.end, 'checked');
  assert.equal(asked, 0);
});

test('session: when every check has failed for half an hour, it ends so that a new run starts fresh', async () => {
  let n = 0;
  // Works twice, then fails for good (not a refused pairing).
  const h = harness({ minutes: 340, pass: async () => { n++; if (n > 2) throw new Error('stuck'); return idle; } });
  const r = await runSession(h.options);
  assert.equal(r.end, 'restart');
  assert.equal(r.passes, 2);
  const failingFor = (r.failedPasses - 1) * 20_000;
  assert.ok(failingFor >= FRESH_START_AFTER_MS && failingFor < FRESH_START_AFTER_MS + 40_000, `failing for ${failingFor}`);
  assert.deepEqual(h.logs, ['reMarkable cloud not reachable: stuck', 'Every check has failed for 30 minutes: starting fresh.']);
});

test('session: failures with working checks in between never add up to a fresh start', async () => {
  let n = 0;
  // Fails for 20 minutes, works once, fails for 20 minutes, works once ... for the whole time.
  const h = harness({ minutes: 340, pass: async () => { n++; if (n % 61 !== 0) throw new Error('flaky'); return idle; } });
  const r = await runSession(h.options);
  assert.equal(r.end, 'time');
  assert.ok(r.passes >= 16);
});

test('session: a check that never ends is given up, and a new run starts fresh', async () => {
  let n = 0;
  const h = harness({
    minutes: 340, passTimeoutMs: 30,
    pass: () => { n++; return n === 1 ? Promise.resolve(idle) : new Promise<PassReport>(() => { /* hangs */ }); },
  });
  const r = await runSession(h.options);
  assert.equal(r.end, 'restart');
  assert.equal(r.passes, 1);
  assert.equal(r.failedPasses, 1);
  assert.match(h.logs.at(-1)!, /A check got no answer/);
  assert.equal(h.saves(), 2);
});
