// Agent 6 S9: activation-store retention (Agent 5 OD-R1: TR-1 retire a finished request's transition tokens, TR-2
// re-check after each claim, TR-3 lazy sweep; later OD-2: retention of entries and claims). Whatever cleanup is adopted,
// two things must stay true, on Agent 2's real pipeline (synthetic):
//   RT1 cleanup never re-enables a command: a delivered request's page, unchanged or edited, answers nothing new,
//       also after every sweep the system runs and after a restart;
//   RT2 cleanup never permits a duplicate response: when one request's own records (its ledger entry, response
//       bytes and open marker) are restored to their state before delivery, it is not delivered a second time.
//       A restore of the WHOLE store stays undetectable (S6-D08c) and is not tested here.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ALL, authorizedStart, sig, writeQuestion } from './activationHarness.ts';
import { needs } from './support.ts';

const STATES = ['reserved', 'processing', 'composed', 'delivery-pending', 'delivery-unknown', 'delivered', 'completed', 'failed', 'abandoned', 'suppressed-by-lock', 'no-op', 'pre-existing', 'needs-owner'];

/** Every cleanup the system runs on its own: delivery passes and the ledger's full, repairing list() scan. */
async function sweep(w: any) {
  await w.delivery.deliverPending(sig());
  await w.engine.ledger.list(STATES);
}

/** This request's own records, as they are now (names chosen by what Agent 2 stores; no token, no claim). */
async function ownRecords(base: any): Promise<[string, string, Uint8Array][]> {
  const out: [string, string, Uint8Array][] = [];
  for (const ns of ['ledger', 'activation']) {
    for (const k of await base.keys(ns)) {
      const own = ns === 'ledger' ? k.startsWith('act-') : /^(resp|pdf|hash|open)-/.test(k);
      if (own) out.push([ns, k, (await base.get(ns, k))!]);
    }
  }
  return out;
}

describe('S9 activation-store retention (synthetic)', () => {
  test('S9-RT1 invariant: no cleanup re-enables a command: after delivery and every sweep, the same page, an unrelated edit and a restart answer nothing new', needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    writeQuestion(w, 'nb');
    assert.equal(w.answered(await w.look('nb')), 1, 'control: the question was not answered');
    await sweep(w);
    assert.equal(w.uploads.length, 1, 'control: the answer was not delivered');
    await sweep(w);
    assert.equal(w.answered(await w.look('nb')), 0, 'the unchanged page was answered again after cleanup');
    w.write('nb', 0, { text: 'Notes continue', line: 6 }, 0);
    assert.equal(w.answered(await w.look('nb')), 0, 'an unrelated edit re-enabled the delivered ANSWER');
    const r = w.peer();
    await sweep(r);
    assert.equal(r.answered(await r.look('nb')), 0, 'after a restart and its sweep the delivered ANSWER was answered again');
    await sweep(r);
    assert.deepEqual([w.uploads.length, r.uploads.length], [1, 0], 'a second response was uploaded');
  });

  test('S9-RT2 invariant: a request whose own records are restored to their state before delivery is never delivered a second time', needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    writeQuestion(w, 'nb');
    assert.equal(w.answered(await w.look('nb')), 1, 'control: the question was not answered');
    const before = await ownRecords(w.base);
    assert.ok(before.some(([ns, k]) => ns === 'activation' && k.startsWith('resp-')), 'control: no response bytes were stored to restore');
    await sweep(w);
    assert.equal(w.uploads.length, 1, 'control: the answer was not delivered');
    await sweep(w);
    for (const [ns, k, v] of before) await w.base.put(ns, k, v); // a partial restore of this one request
    for (let i = 0; i < 3; i++) await sweep(w);
    const r = w.peer();
    for (let i = 0; i < 2; i++) await sweep(r);
    assert.equal(w.uploads.length + r.uploads.length, 1, 'the restored request was delivered again (a duplicate response)');
  });
});
