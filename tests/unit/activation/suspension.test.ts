// D5 (owner decision OD-4, option C): a plausible, uncertain or crossed-out LOCK AI suspends answering
// persistently. Only an explicit, authorized PC action lifts it; a handwritten UNLOCK AI never does.
// Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { IdentitySource, OwnerAction } from '../../../src/activation/index.ts';
import { OWNER_ACTION_TTL_MS, claimOwnerActionIssuer, createActivationEngine, createLockController, sha256Hex } from '../../../src/activation/index.ts';
import type { NotebookHandle, PrivateStore, Stroke } from '../../../src/contracts/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { lineToBlock } from '../../../src/recognition/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { CONTROL, NB, NB2, result } from '../../fixtures/recognition/synthetic.ts';

let clock = new Date('2026-12-15T10:00:00Z');
const now = () => clock;
const tick = (ms = 1_000) => { clock = new Date(clock.getTime() + ms); };
const owner = claimOwnerActionIssuer(now);
const lift = () => owner.issue('lift-suspension');
const SUSPENDED = { locked: true, source: 'unresolved', examActive: false } as const;

const ID: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async (n, _s, i) => `page-key-${n}-${i}` };
const STROKES_ONLY: IdentitySource = { notebookKey: ID.notebookKey, pageKey: async () => null };

function strokesFor(lines: readonly SyntheticLine[], salt = 0): Stroke[] {
  return lines.map((l, i) => {
    const b = lineToBlock(l, i).bbox;
    const h = sha256Hex(`${l.text}|${l.line ?? i}|${salt}`);
    return { points: [0, 1, 2, 3, 4, 5].map((k) => ({ x: b.x + 5 + k * 7 + (parseInt(h[k]!, 16) % 5), y: b.y + 6 + parseInt(h[k + 6]!, 16) * 2 })) };
  });
}
const page = (lines: readonly SyntheticLine[], pageIndex = 0) => ({ result: result(lines, pageIndex) });
const sPage = (lines: readonly SyntheticLine[], pageIndex = 0) => ({ result: result(lines, pageIndex), strokes: strokesFor(lines) });

async function setup(opts: { identity?: IdentitySource; sweep?: boolean; store?: PrivateStore; provenance?: boolean } = {}) {
  const store = opts.store ?? createMemoryStore();
  const lock = createLockController(store, now);
  await lock.pcUnlock();
  const engine = createActivationEngine(store, lock, {
    aiControlNotebook: CONTROL, identity: opts.identity ?? ID,
    ...(opts.provenance === true ? { provenance: { pageUnchangedSinceEpochStart: async () => true } } : {}),
  }, now);
  if (opts.sweep !== false) await sweep(lock, engine);
  return { store, lock, engine };
}
async function sweep(lock: ReturnType<typeof createLockController>, engine: ReturnType<typeof createActivationEngine>) {
  const l = await lock.read();
  if (l.locked) return;
  for (const n of [NB, NB2, CONTROL]) await engine.baseline({ notebook: n, pages: [{ result: result([], 0) }] });
  await engine.completeBaselineSweep(l.epoch, [NB, NB2, CONTROL]);
}
const unresolvedNotes = (notes: readonly { type: string }[]) => notes.filter((n) => n.type === 'lock-unresolved').length;

const QUESTION: readonly SyntheticLine[] = [{ text: 'What is 2 + 2?', line: 0 }, { text: 'ANSWER', line: 1 }];
/** Plausible LOCK AI readings that are not clean enough to be a confident command (Agent 8 lock-unresolved). */
const UNCERTAIN_LOCKS: readonly [string, SyntheticLine][] = [
  ['read at 0.5 (unscored)', { text: 'LOCK AI', confidence: 0.5, line: 3 }],
  ['read at 0.89', { text: 'LOCK AI', confidence: 0.89, line: 3 }],
  ['crossed out, read at 0.98', { text: '~~LOCK AI~~', confidence: 0.98, line: 3 }],
  ['read in lower case', { text: 'Lock AI', confidence: 0.95, line: 3 }],
  ['with punctuation', { text: 'LOCK AI.', confidence: 0.95, line: 3 }],
  ['read as maths', { text: 'LOCK AI', kind: 'math', confidence: 0.95, line: 3 }],
  ['inside a multi-line block', { text: 'revision notes\nLOCK AI', confidence: 0.9, line: 3 }],
  ['below an ANSWER line in one multi-line block', { text: 'ANSWER\nLOCK AI', confidence: 0.95, line: 3 }],
];

describe('D5 lock state: the suspension', () => {
  test('a suspension locks, persists across a restart and is reported as unresolved', async () => {
    const store = createMemoryStore();
    const lock = createLockController(store, now);
    await lock.pcUnlock();
    assert.equal(await lock.suspend(), 'suspended');
    assert.deepEqual(await lock.read(), SUSPENDED);
    assert.equal(await lock.suspend(), 'already-suspended');
    assert.deepEqual(await createLockController(store, now).read(), SUSPENDED, 'survives a restart');
  });

  test('a handwritten UNLOCK AI cannot lift it; a handwritten LOCK AI leaves it as it is', async () => {
    const lock = createLockController(createMemoryStore(), now);
    await lock.pcUnlock();
    await lock.suspend();
    assert.equal(await lock.handwrittenUnlock(), 'refused-suspended');
    await lock.handwrittenLock();
    assert.deepEqual(await lock.read(), SUSPENDED);
  });

  test('a plain PC unlock or PC lock does not lift it: only the explicit owner lift does, with a new epoch', async () => {
    const lock = createLockController(createMemoryStore(), now);
    await lock.pcUnlock();
    const before = await lock.read();
    assert.equal(before.locked, false);
    await lock.suspend();
    assert.equal(await lock.pcUnlock(), 'refused-suspended');
    await lock.pcLock();
    assert.equal(await lock.pcUnlock(), 'refused-suspended');
    assert.deepEqual(await lock.read(), SUSPENDED);
    tick();
    assert.equal(await lock.pcLiftSuspension(lift()), 'lifted');
    const after = await lock.read();
    assert.equal(after.locked, false);
    assert.ok(!after.locked && !before.locked && after.epoch !== before.epoch, 'a lift starts a new epoch');
  });

  test('forged, replayed, wrong-kind or expired owner actions never lift it', async () => {
    const lock = createLockController(createMemoryStore(), now);
    await lock.pcUnlock();
    await lock.suspend();
    const a = lift();
    for (const fake of [{ ...a }, JSON.parse(JSON.stringify(a)), { kind: 'lift-suspension', id: a.id, issuedAt: a.issuedAt, via: 'pc' }]) {
      assert.equal(await lock.pcLiftSuspension(fake as OwnerAction), 'refused-not-owner');
    }
    assert.equal(await lock.pcLiftSuspension(owner.issue('confirm-answer')), 'refused-not-owner');
    const old = lift();
    tick(OWNER_ACTION_TTL_MS + 1);
    assert.equal(await lock.pcLiftSuspension(old), 'refused-not-owner');
    assert.deepEqual(await lock.read(), SUSPENDED);
    assert.equal(await lock.pcLiftSuspension(lift()), 'lifted');
    await lock.suspend();
    const used = lift();
    assert.equal(await lock.pcLiftSuspension(used), 'lifted');
    await lock.suspend();
    assert.equal(await lock.pcLiftSuspension(used), 'refused-not-owner', 'replay');
    assert.deepEqual(await lock.read(), SUSPENDED);
  });

  test('a lift when nothing is suspended changes nothing, and uses up the action', async () => {
    const lock = createLockController(createMemoryStore(), now);
    await lock.pcUnlock();
    const before = await lock.read();
    const a = lift();
    assert.equal(await lock.pcLiftSuspension(a), 'not-suspended');
    assert.deepEqual(await lock.read(), before);
    await lock.suspend();
    assert.equal(await lock.pcLiftSuspension(a), 'refused-not-owner');
  });

  test('an exam lock shows while active; the suspension remains when the exam ends', async () => {
    const lock = createLockController(createMemoryStore(), now);
    await lock.pcUnlock();
    await lock.suspend();
    await lock.pcExamLock(new Date(clock.getTime() + 3_600_000));
    assert.deepEqual(await lock.read(), { locked: true, source: 'exam', examActive: true });
    tick(7_200_000);
    assert.deepEqual(await lock.read(), SUSPENDED);
    assert.equal(await lock.pcUnlock(), 'refused-suspended');
  });

  test('a suspension during an exam outlasts the exam', async () => {
    const lock = createLockController(createMemoryStore(), now);
    await lock.pcUnlock();
    await lock.pcExamLock(new Date(clock.getTime() + 3_600_000));
    assert.equal(await lock.suspend(), 'suspended');
    assert.deepEqual(await lock.read(), { locked: true, source: 'exam', examActive: true });
    tick(7_200_000);
    assert.deepEqual(await lock.read(), SUSPENDED);
  });

  test('a lift during an active exam keeps the exam lock', async () => {
    const lock = createLockController(createMemoryStore(), now);
    await lock.pcUnlock();
    await lock.suspend();
    await lock.pcExamLock(new Date(clock.getTime() + 3_600_000));
    assert.equal(await lock.pcLiftSuspension(lift()), 'lifted');
    assert.deepEqual(await lock.read(), { locked: true, source: 'exam', examActive: true });
    tick(7_200_000);
    const l = await lock.read();
    assert.equal(l.locked, true, 'an ended exam lock still needs a PC unlock');
    assert.equal(await lock.pcUnlock(), 'unlocked');
  });

  test('a suspension from a missing or fail-closed state is recorded', async () => {
    const lock = createLockController(createMemoryStore(), now);
    assert.equal(await lock.suspend(), 'suspended');
    assert.deepEqual(await lock.read(), SUSPENDED);
    assert.equal(await lock.pcUnlock(), 'refused-suspended');
  });

  test('corrupt, deleted or restored security records fail closed and never lose the suspension', async () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    const cases: [string, (s: PrivateStore, saved: Uint8Array) => Promise<void>][] = [
      ['corrupt lock record', async (s) => s.put('lock', 'state', enc('{'))],
      ['deleted lock record', async (s) => s.delete('lock', 'state')],
      ['corrupt mark', async (s) => s.put('activation', 'lock-hwm', enc('{"v":1,"seq":'))],
      ['deleted mark', async (s) => s.delete('activation', 'lock-hwm')],
      ['older unlocked record restored', async (s, saved) => s.put('lock', 'state', saved)],
    ];
    for (const [name, damage] of cases) {
      const store = createMemoryStore();
      const lock = createLockController(store, now);
      await lock.pcUnlock();
      const saved = (await store.get('lock', 'state'))!;
      tick();
      await lock.suspend();
      await damage(store, saved);
      const restarted = createLockController(store, now);
      assert.equal((await restarted.read()).locked, true, name);
      assert.equal(await restarted.handwrittenUnlock(), 'refused-suspended', name);
      assert.equal(await restarted.pcUnlock(), 'refused-suspended', name);
      assert.equal((await restarted.read()).locked, true, name);
      assert.equal(await restarted.pcLiftSuspension(lift()), 'lifted', name);
      assert.equal((await restarted.read()).locked, false, name);
    }
  });

  test('an unreadable store reads as locked and refuses a handwritten unlock', async () => {
    const store = createMemoryStore();
    const lock = createLockController(store, now);
    await lock.pcUnlock();
    await lock.suspend();
    const broken: PrivateStore = { ...store, get: async () => { throw new Error('io'); } };
    const l = createLockController(broken, now);
    assert.equal((await l.read()).locked, true);
    assert.notEqual(await l.handwrittenUnlock(), 'unlocked');
  });

  test('a PC unlock or handwritten unlock racing a suspension never wins', async () => {
    for (const order of ['suspend-first', 'unlock-first'] as const) {
      const lock = createLockController(createMemoryStore(), now);
      await lock.pcUnlock();
      await lock.handwrittenLock();
      const ops = order === 'suspend-first'
        ? [lock.suspend(), lock.pcUnlock(), lock.handwrittenUnlock()]
        : [lock.handwrittenUnlock(), lock.pcUnlock(), lock.suspend()];
      await Promise.all(ops);
      assert.deepEqual(await lock.read(), SUSPENDED, order);
    }
  });
});

describe('D5 engine: an uncertain LOCK AI suspends answering', () => {
  for (const [name, line] of UNCERTAIN_LOCKS) {
    test(`a LOCK AI ${name} suspends answering; a confident ANSWER on the same page is not answered`, async () => {
      const { engine, lock } = await setup();
      const d = await engine.processBatch({ notebook: NB, pages: [sPage([...QUESTION, line])] });
      assert.equal(d.answers.length, 0);
      assert.deepEqual(await lock.read(), SUSPENDED);
      assert.equal(unresolvedNotes(d.notes), 1, 'the owner is told once');
    });
  }

  test('the one notice names the page and why (uncertain, crossed out or plausible), never the text', async () => {
    const cases: [SyntheticLine, string][] = [
      [{ text: 'LOCK AI', confidence: 0.6, line: 3 }, 'uncertain'],
      [{ text: '~~LOCK AI~~', confidence: 0.98, line: 3 }, 'crossed-out'],
      [{ text: 'Lock AI', confidence: 0.98, line: 3 }, 'plausible'],
    ];
    for (const [line, why] of cases) {
      const { engine } = await setup();
      const d = await engine.processBatch({ notebook: NB, pages: [sPage([{ text: 'notes', line: 0 }], 0), sPage([line], 1)] });
      const n = d.notes.filter((x) => x.type === 'lock-unresolved');
      assert.deepEqual(n, [{ type: 'lock-unresolved', owner: 'intervention-requested', pageIndex: 1, why }], line.text);
    }
  });

  test('a LOCK AI that shares its line with other writing suspends answering', async () => {
    const { engine, lock } = await setup();
    const d = await engine.processBatch({ notebook: NB, pages: [sPage([...QUESTION, { text: 'LOCK AI', line: 3 }, { text: '12 Dec', line: 3, x: 700 }])] });
    assert.equal(d.answers.length, 0);
    assert.deepEqual(await lock.read(), SUSPENDED);
  });

  test('controls: an implausible LOCK AI reading, a neutral uncertain line and a crossed-out neutral line do not suspend', async () => {
    for (const line of [{ text: 'LOCK AI', confidence: 0.45, line: 3 }, { text: 'revision notes', confidence: 0.5, line: 3 }, { text: '~~revision notes~~', confidence: 0.98, line: 3 }]) {
      const { engine, lock } = await setup();
      const d = await engine.processBatch({ notebook: NB, pages: [sPage([...QUESTION, line])] });
      assert.equal(d.answers.length, 1, line.text);
      assert.equal((await lock.read()).locked, false, line.text);
      assert.equal(unresolvedNotes(d.notes), 0, line.text);
    }
  });

  test('a confident LOCK AI still locks by handwriting (not a suspension)', async () => {
    const { engine, lock } = await setup();
    const d = await engine.processBatch({ notebook: NB, pages: [sPage([...QUESTION, { text: 'LOCK AI', line: 3 }])] });
    assert.equal(d.answers.length, 0);
    assert.deepEqual(await lock.read(), { locked: true, source: 'handwriting', examActive: false });
    assert.equal(unresolvedNotes(d.notes), 0);
  });

  test('a confident and an uncertain LOCK AI together: the suspension (the stronger) applies', async () => {
    const { engine, lock } = await setup();
    await engine.processBatch({ notebook: NB, pages: [sPage([{ text: 'LOCK AI', line: 0 }, { text: 'LOCK AI', confidence: 0.6, line: 3 }])] });
    assert.deepEqual(await lock.read(), SUSPENDED);
  });

  test('while suspended nothing is read, not even the AI Control notebook', async () => {
    const { engine, lock } = await setup();
    await engine.processBatch({ notebook: NB, pages: [sPage([{ text: 'LOCK AI', confidence: 0.5, line: 3 }])] });
    for (const n of [NB, NB2, CONTROL]) assert.equal(await engine.scope(n), 'none');
    const a = await engine.processBatch({ notebook: NB, pages: [sPage([{ text: 'What is 5 + 5?', line: 5 }, { text: 'ANSWER', line: 6 }])] });
    assert.equal(a.answers.length, 0);
    const u = await engine.processBatch({ notebook: CONTROL, pages: [sPage([{ text: 'UNLOCK AI', line: 0 }])] });
    assert.ok(u.notes.some((n) => n.type === 'locked-skip'));
    assert.equal(unresolvedNotes([...a.notes, ...u.notes]), 0, 'no repeated notice');
    assert.deepEqual(await lock.read(), SUSPENDED);
  });

  test('a restart during the suspension keeps it', async () => {
    const { engine, store } = await setup();
    await engine.processBatch({ notebook: NB, pages: [sPage([{ text: '~~LOCK AI~~', line: 3 }])] });
    const lock2 = createLockController(store, now);
    const engine2 = createActivationEngine(store, lock2, { aiControlNotebook: CONTROL, identity: ID }, now);
    assert.deepEqual(await lock2.read(), SUSPENDED);
    assert.equal(await engine2.scope(CONTROL), 'none');
    assert.equal((await engine2.processBatch({ notebook: NB, pages: [sPage(QUESTION)] })).answers.length, 0);
  });

  test('after the owner lifts it, the same uncertain LOCK AI never suspends again, and new questions are answered', async () => {
    const { engine, lock } = await setup();
    const written: SyntheticLine[] = [{ text: 'old notes', line: 0 }, { text: 'LOCK AI', confidence: 0.5, line: 3 }];
    const d = await engine.processBatch({ notebook: NB, pages: [sPage([...written, { text: 'What is 1 + 1?', line: 5 }, { text: 'ANSWER', line: 6 }])] });
    assert.equal(d.answers.length, 0);
    tick();
    assert.equal(await lock.pcLiftSuspension(lift()), 'lifted');
    await sweep(lock, engine);
    const first = await engine.processBatch({ notebook: NB, pages: [sPage([...written, { text: 'What is 1 + 1?', line: 5 }, { text: 'ANSWER', line: 6 }])] });
    assert.equal(first.answers.length, 0, 'the ANSWER written in the suspended batch never fires');
    assert.equal((await lock.read()).locked, false, 'the claimed uncertain LOCK AI does not suspend again');
    const next = await engine.processBatch({ notebook: NB, pages: [sPage([...written, { text: 'What is 1 + 1?', line: 5 }, { text: 'ANSWER', line: 6 }, { text: 'What is 3 + 4?', line: 8 }, { text: 'ANSWER', line: 9 }])] });
    assert.equal(next.answers.length, 1);
  });

  test('on a first look (no baseline yet) an uncertain LOCK AI suspends answering', async () => {
    const { engine, lock } = await setup({ sweep: false });
    const d = await engine.processBatch({ notebook: NB, pages: [sPage([...QUESTION, { text: 'LOCK AI', confidence: 0.7, line: 3 }])] });
    assert.deepEqual(await lock.read(), SUSPENDED);
    assert.equal(unresolvedNotes(d.notes), 1);
  });

  test('the baseline after an unlock: an uncertain LOCK AI of unknown age suspends answering', async () => {
    const { engine, lock } = await setup({ sweep: false });
    assert.equal(await engine.baseline({ notebook: NB, pages: [sPage([{ text: 'LOCK AI', confidence: 0.5, line: 3 }])] }), 'locked');
    assert.deepEqual(await lock.read(), SUSPENDED);
  });

  test('the baseline: an uncertain LOCK AI proven older than the unlock is historical and never suspends', async () => {
    const { engine, lock } = await setup({ sweep: false, provenance: true });
    assert.equal(await engine.baseline({ notebook: NB, pages: [sPage([{ text: 'LOCK AI', confidence: 0.5, line: 3 }])] }), 'established');
    assert.equal((await lock.read()).locked, false);
    const d = await engine.processBatch({ notebook: NB, pages: [sPage([{ text: 'LOCK AI', confidence: 0.5, line: 3 }, ...QUESTION.map((l) => ({ ...l, line: (l.line ?? 0) + 5 }))])] });
    assert.equal((await lock.read()).locked, false);
    assert.equal(d.answers.length, 1);
  });

  test('without a trusted notebook key an uncertain LOCK AI still suspends answering', async () => {
    const { engine, lock } = await setup({ identity: { notebookKey: async () => null, pageKey: async () => null }, sweep: false });
    await engine.processBatch({ notebook: NB, pages: [sPage([{ text: 'LOCK AI', confidence: 0.5, line: 3 }])] });
    assert.deepEqual(await lock.read(), SUSPENDED);
  });

  test('without any command identity (no strokes, no page key) an uncertain LOCK AI still suspends answering', async () => {
    const { engine, lock } = await setup({ identity: STROKES_ONLY });
    await engine.processBatch({ notebook: NB, pages: [page([{ text: 'LOCK AI', confidence: 0.5, line: 3 }])] });
    assert.deepEqual(await lock.read(), SUSPENDED);
  });

  test('on a page the baseline never covered, an uncertain LOCK AI suspends answering', async () => {
    const { engine, lock } = await setup();
    const d = await engine.processBatch({ notebook: NB, pages: [sPage([{ text: 'notes', line: 0 }], 0), sPage([{ text: 'LOCK AI', confidence: 0.5, line: 3 }], 1)] });
    assert.equal(d.answers.length, 0);
    assert.deepEqual(await lock.read(), SUSPENDED);
  });

  test('while locked by handwriting: an uncertain LOCK AI beside an UNLOCK AI in AI Control escalates to a suspension', async () => {
    const { engine, lock } = await setup();
    await engine.processBatch({ notebook: NB, pages: [sPage([{ text: 'LOCK AI', line: 0 }])] });
    assert.equal((await lock.read()).locked, true);
    const d = await engine.processBatch({ notebook: CONTROL, pages: [sPage([{ text: 'UNLOCK AI', line: 0 }, { text: 'LOCK AI', confidence: 0.6, line: 2 }])] });
    assert.deepEqual(await lock.read(), SUSPENDED);
    assert.ok(!d.notes.some((n) => n.type === 'unlock' && n.result === 'unlocked'));
    assert.equal(unresolvedNotes(d.notes), 1);
  });

  test('while locked at the PC: an uncertain LOCK AI in AI Control escalates to a suspension', async () => {
    const { engine, lock } = await setup();
    await lock.pcLock();
    await engine.processBatch({ notebook: CONTROL, pages: [sPage([{ text: 'LOCK AI', confidence: 0.6, line: 2 }])] });
    assert.deepEqual(await lock.read(), SUSPENDED);
    assert.equal(await lock.pcUnlock(), 'refused-suspended');
  });

  test('a suspension that cannot be written claims nothing; the next batch suspends', async () => {
    const inner = createMemoryStore();
    let failLock = false;
    const store: PrivateStore = { ...inner, put: async (ns, k, v) => { if (failLock && ns === 'lock') throw new Error('io'); return inner.put(ns, k, v); } };
    const { engine, lock } = await setup({ store });
    failLock = true;
    await assert.rejects(engine.processBatch({ notebook: NB, pages: [sPage([...QUESTION, { text: 'LOCK AI', confidence: 0.5, line: 3 }])] }));
    failLock = false;
    const d = await engine.processBatch({ notebook: NB, pages: [sPage([...QUESTION, { text: 'LOCK AI', confidence: 0.5, line: 3 }])] });
    assert.equal(d.answers.length, 0);
    assert.deepEqual(await lock.read(), SUSPENDED);
  });

  test('an ANSWER being answered when a suspension lands is no longer authorized', async () => {
    const { engine, lock } = await setup();
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(QUESTION)] });
    assert.equal(d.answers.length, 1);
    assert.equal(await engine.authorizedFor(d.answers[0]!.ledgerKey), true);
    await engine.processBatch({ notebook: NB2, pages: [sPage([{ text: 'LOCK AI', confidence: 0.5, line: 3 }])] });
    assert.deepEqual(await lock.read(), SUSPENDED);
    assert.equal(await engine.authorizedFor(d.answers[0]!.ledgerKey), false);
  });
});

/** Keeps NotebookHandle imported for readers of the fixtures (the synthetic handles are typed). */
export type _Handle = NotebookHandle;
