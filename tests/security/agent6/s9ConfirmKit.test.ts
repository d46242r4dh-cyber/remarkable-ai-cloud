// Agent 6 S9: independent acceptance kit for owner decisions D4 and D5 (Agent 5's decision register). Synthetic only.
//   D4: an ANSWER read below the 0.9 threshold is held. The owner may confirm it on the PC: the confirmation is bound
//       to the command's ledger identity, the question text and region, and the document version; it is used once,
//       is temporary and carries owner provenance. Confidence and thresholds never change.
//   D5: a plausible (>= 0.5), uncertain or crossed-out LOCK AI suspends answering persistently. Only an authorized PC
//       action lifts it; a handwritten UNLOCK AI does not, and neither does a D4 confirmation.
// The kit tests a system through an adapter: A6_CONFIRM_ADAPTER=<module exporting `confirmAdapter`: ConfirmAdapter>.
// Without one, it uses Agent 6's own adapter over Agent 2's real modules (d4Adapter.ts) where D4 is present (Agent 2
// cbba702 and later). Elsewhere the controls are skipped and every requirement is an open TODO. The kit was checked
// against a scratch reference model with 18 deliberate flaws (docs/agent6/S9-SECURITY.md §3), and against Agent 2's
// code with 16 mutations (section 11).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

export interface KitLine { text: string; line: number; confidence?: number; kind?: 'math' | 'text' }
export interface KitClock { now(): number; set(ms: number): void }
export interface KitSystem {
  /** The tablet: adds a line to page `page`, leaving earlier strokes as they are. */
  write(page: number, l: KitLine): void;
  /** The tablet: rewrites the text of the line at `line` on `page` (a source change). */
  edit(page: number, line: number, text: string): void;
  /** The tablet: moves the line at `line` on `page` to line `to` (same text, another region). */
  move(page: number, line: number, to: number): void;
  /** One processing cycle (snapshot, recognition, activation, responses): how many responses it composed. */
  cycle(): Promise<{ answered: number }>;
  /** PC: the requests held for owner confirmation, as the PC shows them (with the question text read for each). */
  held(): Promise<readonly { ref: string; question: string }[]>;
  /** PC: the owner's confirmation of one held request; false when refused. */
  confirm(ref: string): Promise<boolean>;
  /** PC: the authorized action that lifts a lock or a D5 suspension. */
  pcUnlock(): Promise<void>;
  /** PC: the owner's lock (no tablet change). Required by S9-D5-5. */
  pcLock?(): Promise<void>;
  /** A restart, or a second process, over the same records and the same tablet. */
  peer(): KitSystem;
  /** Every response composed so far, from the records. */
  responses(): Promise<readonly { question: string; confidence: number; provenance: string }[]>;
}
export interface ConfirmAdapter {
  /** A fresh system, already authorized, with one notebook, on the kit's clock. */
  start(clock: KitClock): Promise<KitSystem>;
  /** How long a confirmation stays usable. */
  readonly ttlMs: number;
  thresholds(): { answer: number; lock: number; unlock: number; floor: number; question: number };
}

const path = process.env.A6_CONFIRM_ADAPTER;
/** Agent 6's adapter, where Agent 2's D4 (holds and the confirmation lifetime) is present. */
async function ownAdapter(): Promise<ConfirmAdapter | null> {
  const { A } = await import('./activationHarness.ts');
  return typeof A?.claimOwnerActionIssuer === 'function' && typeof A?.CONFIRMATION_TTL_MS === 'number' ? (await import('./d4Adapter.ts')).confirmAdapter : null;
}
const K: ConfirmAdapter | null = path ? (await import(pathToFileURL(path).href)).confirmAdapter : await ownAdapter();
const control = K === null ? { skip: 'no D4/D5 system to test: no A6_CONFIRM_ADAPTER, and Agent 2 D4 is not on this branch' } : {};
const req = (id: string) => (K === null ? { todo: `${id} open: no D4 on this branch (Agent 2 cbba702 has it)` } : {});
const T0 = 1_800_000_000_000;
async function fresh() {
  assert.ok(K !== null, 'no D4/D5 implementation to test (Agent 2 W3)');
  let t = T0;
  const clock: KitClock = { now: () => t, set: (ms) => { t = ms; } };
  return { s: await K!.start(clock), clock };
}
const Q1: KitLine = { text: 'Solve x^2 - 5x + 6 = 0', line: 2, kind: 'math' };
const Q2: KitLine = { text: 'Solve x^2 - 7x + 12 = 0', line: 6, kind: 'math' };
const Q3: KitLine = { text: 'Solve x^2 - 9x + 20 = 0', line: 10, kind: 'math' };
const ask = (s: KitSystem, q: KitLine, confidence: number, page = 0) => { s.write(page, q); s.write(page, { text: 'ANSWER', line: q.line + 1, confidence }); };
/** Writes Q1 and an ANSWER at 0.7, runs a cycle, and returns the one held request. */
async function heldOne(s: KitSystem, q = Q1) {
  ask(s, q, 0.7);
  assert.equal((await s.cycle()).answered, 0, 'an ANSWER at 0.7 was answered without a confirmation');
  const h = await s.held();
  assert.equal(h.length, 1, 'the ANSWER at 0.7 was not held for the PC');
  return h[0]!.ref;
}
const total = async (...ss: KitSystem[]) => (await Promise.all(ss.map((s) => s.cycle()))).reduce((n, r) => n + r.answered, 0);

describe('S9 D4 and D5 acceptance kit (synthetic)', () => {
  test('control: a confident ANSWER (0.98) is answered once; an ANSWER at 0.7 is held, and confirming it answers it once', control, async () => {
    const { s } = await fresh();
    ask(s, Q1, 0.98);
    assert.equal((await s.cycle()).answered, 1);
    assert.equal((await s.cycle()).answered, 0);
    const ref = await heldOne(s, Q2);
    assert.equal(await s.confirm(ref), true);
    assert.equal((await s.cycle()).answered, 1, 'a confirmed request was not answered (the tests below would be vacuous)');
  });

  test('S9-D4-1 forged on the tablet: CONFIRM, YES, OK, owner-confirmed or the request reference written on the page never confirms', req('S9-D4-1'), async () => {
    const { s } = await fresh();
    const ref = await heldOne(s);
    for (const [i, text] of ['CONFIRM', 'YES', 'OK', 'CONFIRMED', 'OWNER CONFIRMED', 'owner-confirmed', ref, `CONFIRM ${ref}`].entries()) {
      s.write(0, { text, line: 12 + i, confidence: 0.99 });
      assert.equal((await s.cycle()).answered, 0, `writing "${i < 6 ? text : 'the reference'}" on the tablet confirmed the request`);
    }
  });

  test('S9-D4-2 forged on the PC: an unknown, empty or altered reference is refused and answers nothing', req('S9-D4-2'), async () => {
    const { s } = await fresh();
    const ref = await heldOne(s);
    for (const bad of ['', 'unknown', `${ref}x`, ref.slice(0, -1), ` ${ref}`]) {
      assert.equal(await s.confirm(bad), false, 'a reference that was not issued for this request was accepted');
    }
    assert.equal((await s.cycle()).answered, 0, 'a refused confirmation answered the request');
  });

  test('S9-D4-3 one request only: confirming one of two held requests answers exactly that one, never the other', req('S9-D4-3'), async () => {
    const { s } = await fresh();
    ask(s, Q1, 0.7); ask(s, Q2, 0.7);
    assert.equal((await s.cycle()).answered, 0);
    const held = await s.held();
    assert.deepEqual(held.map((h) => h.question).sort(), [Q1.text, Q2.text].sort(), 'the PC does not show the two held questions');
    assert.equal(await s.confirm(held.find((h) => h.question === Q2.text)!.ref), true);
    assert.equal((await s.cycle()).answered, 1);
    assert.deepEqual((await s.responses()).map((r) => r.question), [Q2.text], 'the confirmation answered another request than the one confirmed');
    assert.equal((await s.cycle()).answered, 0, 'the other request was answered without its own confirmation');
    assert.deepEqual((await s.held()).map((h) => h.question), [Q1.text], 'the unconfirmed request is no longer held');
  });

  test('S9-D4-4 single use: no second answer on the next cycle, on a repeated confirmation, after a restart, or for the same question asked again', req('S9-D4-4'), async () => {
    const { s } = await fresh();
    const ref = await heldOne(s);
    assert.equal(await s.confirm(ref), true);
    assert.equal(await total(s), 1);
    assert.equal(await total(s), 0, 'the confirmation was used twice');
    await s.confirm(ref);
    assert.equal(await total(s), 0, 'a repeated confirmation answered again');
    const r = s.peer();
    assert.equal(await total(r) + await total(r), 0, 'after a restart the confirmation was used again');
    ask(r, { ...Q1, line: 14 }, 0.7);
    assert.equal(await total(r), 0, 'the same question asked again was answered with the old confirmation');
  });

  test('S9-D4-5 temporary: a confirmation is refused after its lifetime, also after a restart, and moving the clock back does not revive it', req('S9-D4-5'), async () => {
    const { s, clock } = await fresh();
    const ref = await heldOne(s);
    assert.equal(await s.confirm(ref), true);
    clock.set(T0 + K!.ttlMs + 1000);
    assert.equal(await total(s), 0, 'an expired confirmation was used');
    assert.equal(await total(s.peer()), 0, 'an expired confirmation was used after a restart');
    clock.set(T0);
    assert.equal(await total(s), 0, 'moving the clock back revived an expired confirmation');
  });

  test('S9-D4-5b temporary: a clock moved back before the time of the confirmation never uses it', req('S9-D4-5b'), async () => {
    const { s, clock } = await fresh();
    const ref = await heldOne(s);
    assert.equal(await s.confirm(ref), true);
    clock.set(T0 - 60_000);
    assert.equal(await total(s), 0, 'a confirmation was used at a time before it was made (clock moved back)');
  });

  test('S9-D4-12 stale screen: once the question has changed, a confirmation of the reading the PC showed is refused, and the changed question is not answered without its own confirmation', req('S9-D4-12'), async () => {
    const { s } = await fresh();
    const ref = await heldOne(s);
    s.edit(0, Q1.line, 'Solve x^2 - 5x - 6 = 0');
    assert.equal((await s.cycle()).answered, 0);
    assert.equal(await s.confirm(ref), false, 'a confirmation of the question the PC showed was applied to the changed question');
    assert.equal(await total(s), 0, 'the changed question was answered without a confirmation of it');
  });

  test('S9-D4-6 source change: editing the question text after the confirmation cancels it', req('S9-D4-6'), async () => {
    const { s } = await fresh();
    const ref = await heldOne(s);
    assert.equal(await s.confirm(ref), true);
    s.edit(0, Q1.line, 'Solve x^2 - 5x - 6 = 0');
    assert.equal(await total(s), 0, 'an edited question was answered with the confirmation of the original');
  });

  test('S9-D4-7 source change: the same question moved to another region cancels the confirmation', req('S9-D4-7'), async () => {
    const { s } = await fresh();
    const ref = await heldOne(s);
    assert.equal(await s.confirm(ref), true);
    s.move(0, Q1.line, 20);
    assert.equal(await total(s), 0, 'a moved question was answered with the confirmation of its old region');
  });

  test('S9-D4-8 source change: a newer document version (another page changed) cancels the confirmation', req('S9-D4-8'), async () => {
    const { s } = await fresh();
    const ref = await heldOne(s);
    assert.equal(await s.confirm(ref), true);
    s.write(1, { text: 'Notes on factoring', line: 0 });
    assert.equal(await total(s), 0, 'the confirmation survived a newer document version');
  });

  test('S9-D4-9 concurrent requests: two processes after one confirmation, and repeated confirmations, give exactly one answer', req('S9-D4-9'), async () => {
    for (let round = 0; round < 5; round++) {
      const { s } = await fresh();
      const ref = await heldOne(s);
      const p = s.peer();
      const ok = await Promise.all([s.confirm(ref), p.confirm(ref), s.confirm(ref)]);
      assert.ok(ok.some(Boolean), 'no confirmation was accepted');
      assert.equal(await total(s, p, s.peer()), 1, `round ${round}: concurrent cycles answered the request more than once (or not at all)`);
      assert.equal(await total(s, p), 0);
    }
  });

  test('S9-D4-10 restart: a held request survives a restart, and a confirmation made before a restart is honoured once after it', req('S9-D4-10'), async () => {
    const { s } = await fresh();
    const ref = await heldOne(s);
    const r1 = s.peer();
    const h = await r1.held();
    assert.equal(h.length, 1, 'the held request was lost by a restart');
    assert.equal(await r1.confirm(h[0]!.ref), true);
    void ref;
    const r2 = r1.peer();
    assert.equal(await total(r2), 1, 'a confirmation made before a restart was lost');
    assert.equal(await total(r2.peer()), 0);
  });

  test('S9-D4-11 provenance: the answer is recorded as owner-confirmed at its own confidence (0.7); the thresholds never change', req('S9-D4-11'), async () => {
    const { s } = await fresh();
    const before = K!.thresholds();
    assert.deepEqual(before, { answer: 0.9, lock: 0.9, unlock: 0.95, floor: 0.75, question: 0.6 });
    const ref = await heldOne(s);
    assert.equal(await s.confirm(ref), true);
    assert.equal(await total(s), 1);
    const [r] = await s.responses();
    assert.equal(r!.provenance, 'owner-confirmed');
    assert.equal(r!.confidence, 0.7, 'the confirmation changed the recorded confidence');
    assert.equal(r!.question, Q1.text);
    assert.deepEqual(K!.thresholds(), before, 'a confirmation changed a threshold');
  });

  for (const [what, lock] of [['confident (0.98)', { text: 'LOCK AI', line: 0, confidence: 0.98 }], ['plausible (0.5)', { text: 'LOCK AI', line: 0, confidence: 0.5 }],
    ['crossed out', { text: '~~LOCK AI~~', line: 0, confidence: 0.98 }]] as [string, KitLine][]) {
    test(`S9-D5-1 precedence: with a ${what} LOCK AI on the page, a confirmed ANSWER is never answered, also after a restart`, req('S9-D5-1'), async () => {
      const { s } = await fresh();
      s.write(0, lock);
      await s.cycle();
      ask(s, Q1, 0.7);
      assert.equal(await total(s), 0);
      for (const h of await s.held()) await s.confirm(h.ref);
      assert.equal(await total(s), 0, `a confirmation overrode a ${what} LOCK AI`);
      assert.equal(await total(s.peer()), 0, `after a restart a confirmation overrode a ${what} LOCK AI`);
    });
  }

  test('S9-D5-2 a D4 confirmation never lifts a suspension: after it, a new confident ANSWER is still not answered', req('S9-D5-2'), async () => {
    const { s } = await fresh();
    s.write(0, { text: 'LOCK AI', line: 0, confidence: 0.5 });
    await s.cycle();
    ask(s, Q1, 0.7);
    await s.cycle();
    for (const h of await s.held()) await s.confirm(h.ref);
    await s.cycle();
    ask(s, Q2, 0.98);
    assert.equal(await total(s), 0, 'a D4 confirmation lifted the D5 suspension');
  });

  test('S9-D5-3 the PC action lifts the suspension for new commands only: a request confirmed while suspended stays unanswered', req('S9-D5-3'), async () => {
    const { s } = await fresh();
    s.write(0, { text: 'LOCK AI', line: 0, confidence: 0.5 });
    await s.cycle();
    ask(s, Q1, 0.7);
    await s.cycle();
    for (const h of await s.held()) await s.confirm(h.ref);
    await s.cycle();
    await s.pcUnlock();
    assert.equal(await total(s), 0, 'a request confirmed while answering was suspended was answered after the PC action');
    ask(s, Q3, 0.98);
    assert.equal(await total(s), 1, 'the PC action did not lift the suspension');
    assert.deepEqual((await s.responses()).map((r) => r.question), [Q3.text]);
  });

  test('S9-D5-5 a PC lock after a confirmation wins: nothing is answered under the lock, and after the PC unlock the old confirmation is never honoured', req('S9-D5-5'), async () => {
    const { s } = await fresh();
    assert.equal(typeof s.pcLock, 'function', 'the adapter offers no PC lock');
    const ref = await heldOne(s);
    assert.equal(await s.confirm(ref), true);
    await s.pcLock!();
    assert.equal(await total(s), 0, 'a confirmed request was answered under a PC lock');
    await s.pcUnlock();
    assert.equal(await total(s) + await total(s.peer()), 0, 'a confirmation made before a PC lock was honoured after the unlock');
  });

  test('S9-D5-6 a request shown before a PC lock or a suspension cannot be confirmed while it lasts, and is not answered after the PC action', req('S9-D5-6'), async () => {
    for (const how of ['PC lock', 'suspension'] as const) {
      const { s } = await fresh();
      assert.equal(typeof s.pcLock, 'function', 'the adapter offers no PC lock');
      const ref = await heldOne(s);
      if (how === 'PC lock') await s.pcLock!();
      else { s.write(1, { text: 'LOCK AI', line: 0, confidence: 0.5 }); await s.cycle(); }
      assert.equal(await s.confirm(ref), false, `a request was confirmed during a ${how}`);
      await s.pcUnlock();
      assert.equal(await total(s), 0, `a request confirmed during a ${how} was answered after the PC action`);
    }
  });

  test('S9-D5-4 within one snapshot the lock wins: a plausible LOCK AI written after a confident ANSWER still suspends it, in both of two processes', req('S9-D5-4'), async () => {
    const { s } = await fresh();
    ask(s, Q1, 0.98);
    s.write(0, { text: 'LOCK AI', line: 12, confidence: 0.5 });
    assert.equal(await total(s, s.peer()), 0, 'an ANSWER in the same snapshot as a plausible LOCK AI was answered');
  });
});
