import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { IdentitySource } from '../../../src/activation/index.ts';
import { NO_IDENTITY, canTransition, commandIdentity, createActivationEngine, createLedger, createLockController, createRequestMutex, sha256Hex, strokeHash } from '../../../src/activation/index.ts';
import type { NotebookHandle, PrivateStore, Stroke } from '../../../src/contracts/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { lineToBlock } from '../../../src/recognition/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { CONTROL, NB, NB2, result } from '../../fixtures/recognition/synthetic.ts';

/** Trusted identities for synthetic notebooks; page keys follow the page index unless overridden. */
const ID: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async (n, _s, i) => `page-key-${n}-${i}` };
const STROKES_ONLY: IdentitySource = { notebookKey: ID.notebookKey, pageKey: async () => null };

async function setup(opts: { unlocked?: boolean; now?: () => Date; identity?: IdentitySource; sweep?: boolean; store?: PrivateStore } = {}) {
  const store = opts.store ?? createMemoryStore();
  const lock = createLockController(store, opts.now);
  if (opts.unlocked !== false) await lock.pcUnlock();
  const engine = createActivationEngine(store, lock, { aiControlNotebook: CONTROL, identity: opts.identity ?? ID }, opts.now);
  if (opts.sweep !== false) await sweep(lock, engine);
  return { store, lock, engine };
}
/**
 * P1d (S6-D02): a sweep no longer arms unlisted notebooks with an empty baseline, so the synthetic
 * notebooks are baselined explicitly (as empty, i.e. nothing written yet) and then listed.
 */
async function sweep(lock: ReturnType<typeof createLockController>, engine: ReturnType<typeof createActivationEngine>) {
  const l = await lock.read();
  if (l.locked) return;
  // Identity-less setups cannot baseline (and cannot activate anything either).
  for (const n of [NB, NB2, CONTROL]) await engine.baseline({ notebook: n, pages: [{ result: result([], 0) }] });
  await engine.completeBaselineSweep(l.epoch, [NB, NB2, CONTROL]);
}

const page = (lines: readonly SyntheticLine[], pageIndex = 0) => ({ result: result(lines, pageIndex) });

/** Synthetic "handwriting" strokes inside each line's box; `salt` makes different writing. */
function strokesFor(lines: readonly SyntheticLine[], salt = 0): Stroke[] {
  return lines.map((l, i) => {
    const b = lineToBlock(l, i).bbox;
    // Shape (not just position) depends on the text, line and salt, as real handwriting would.
    const h = sha256Hex(`${l.text}|${l.line ?? i}|${salt}`);
    return { points: [0, 1, 2, 3, 4, 5].map((k) => ({ x: b.x + 5 + k * 7 + (parseInt(h[k]!, 16) % 5), y: b.y + 6 + parseInt(h[k + 6]!, 16) * 2 })) };
  });
}
const sPage = (lines: readonly SyntheticLine[], pageIndex = 0, salt = 0) => ({ result: result(lines, pageIndex), strokes: strokesFor(lines, salt) });

describe('lock state', () => {
  test('missing state means locked (fail closed); fresh installations start locked', async () => {
    const lock = createLockController(createMemoryStore());
    assert.deepEqual(await lock.read(), { locked: true, source: 'fail-closed', examActive: false });
  });

  test('corrupt state means locked', async () => {
    const good = { v: 2, locked: false, source: 'pc', examUntil: null, epoch: 'ep-1', updatedAt: '' };
    for (const bad of ['{', '[]', JSON.stringify({ ...good, v: 1 }), JSON.stringify({ ...good, source: 'x' }), JSON.stringify({ ...good, locked: 'no' }), JSON.stringify({ ...good, epoch: '' }), JSON.stringify({ ...good, extra: 1 })]) {
      const store = createMemoryStore();
      await store.put('lock', 'state', new TextEncoder().encode(bad));
      assert.equal((await createLockController(store).read()).locked, true, bad);
    }
    const store = createMemoryStore();
    await store.put('lock', 'state', new Uint8Array([0xff, 0xfe, 0x00]));
    assert.equal((await createLockController(store).read()).locked, true);
  });

  test('a store that throws means locked', async () => {
    const broken: PrivateStore = { ...createMemoryStore(), get: async () => { throw new Error('io'); } };
    assert.equal((await createLockController(broken).read()).locked, true);
  });

  test('PC controls are authoritative and persist; every unlock starts a new epoch', async () => {
    const store = createMemoryStore();
    await createLockController(store).pcUnlock();
    const a = await createLockController(store).read(); // survives a "restart"
    assert.ok(!a.locked);
    await createLockController(store).pcUnlock(); // unlocking an unlocked AI keeps the epoch
    const b = await createLockController(store).read();
    assert.ok(!b.locked && b.epoch === a.epoch);
    await createLockController(store).pcLock();
    assert.equal((await createLockController(store).read()).locked, true);
    await createLockController(store).pcUnlock();
    const c = await createLockController(store).read();
    assert.ok(!c.locked && c.epoch !== a.epoch);
  });

  test('handwriting cannot lift a PC lock, an exam lock or a fail-closed lock', async () => {
    const store = createMemoryStore();
    const lock = createLockController(store);
    assert.equal(await lock.handwrittenUnlock(), 'refused-fail-closed');
    await lock.pcLock();
    assert.equal(await lock.handwrittenUnlock(), 'refused-pc-lock');
    let t = new Date('2026-06-01T09:00:00Z');
    const timed = createLockController(store, () => t);
    await timed.pcExamLock(new Date('2026-06-01T11:00:00Z'));
    assert.equal(await timed.handwrittenUnlock(), 'refused-exam-lock');
    t = new Date('2026-06-01T12:00:00Z'); // exam over: still locked, and still not by handwriting
    assert.equal(await timed.handwrittenUnlock(), 'refused-pc-lock');
    await timed.pcUnlock();
    assert.equal((await timed.read()).locked, false);
  });

  test('handwritten LOCK AI never weakens an existing lock', async () => {
    const store = createMemoryStore();
    const lock = createLockController(store);
    await lock.pcLock();
    await lock.handwrittenLock();
    assert.deepEqual(await lock.read(), { locked: true, source: 'pc', examActive: false });
  });
});

describe('activation engine: single response per command', () => {
  test('one ANSWER produces exactly one event; the same command never triggers again', async () => {
    const { engine } = await setup();
    const batch = { notebook: NB, pages: [page([{ text: 'What is 2 + 2?', line: 0 }, { text: 'ANSWER', line: 1 }])] };
    const first = await engine.processBatch(batch);
    assert.equal(first.answers.length, 1);
    const again = await engine.processBatch(batch);
    assert.equal(again.answers.length, 0);
    assert.ok(again.notes.some((n) => n.type === 'duplicate'));
    assert.equal((await engine.ledger.get(first.answers[0]!.ledgerKey))?.state, 'reserved');
  });

  test('a new export (new snapshot) of the same page does not re-trigger', async () => {
    const { engine } = await setup();
    const lines = [{ text: 'ANSWER', line: 3 }];
    assert.equal((await engine.processBatch({ notebook: NB, pages: [{ result: result(lines, 0, 'snap-a' as never) }] })).answers.length, 1);
    assert.equal((await engine.processBatch({ notebook: NB, pages: [{ result: result(lines, 0, 'snap-b' as never) }] })).answers.length, 0);
  });

  test('a second, new ANSWER further down produces one more event', async () => {
    const { engine } = await setup();
    await engine.processBatch({ notebook: NB, pages: [page([{ text: 'ANSWER', line: 2 }])] });
    const d = await engine.processBatch({ notebook: NB, pages: [page([{ text: 'ANSWER', line: 2 }, { text: 'ANSWER', line: 8 }])] });
    assert.equal(d.answers.length, 1);
    assert.equal(d.answers[0]!.bbox.y, 100 + 8 * 60);
  });

  test('processed commands survive a restart (a new engine on the same store)', async () => {
    const store = createMemoryStore();
    const first = await setup({ store });
    assert.equal((await first.engine.processBatch({ notebook: NB, pages: [page([{ text: 'ANSWER' }])] })).answers.length, 1);
    const second = await setup({ store, unlocked: false, sweep: false });
    assert.equal((await second.engine.processBatch({ notebook: NB, pages: [page([{ text: 'ANSWER' }])] })).answers.length, 0);
  });

  test('ambiguous or low-confidence ANSWER produces nothing', async () => {
    const { engine } = await setup();
    for (const l of [{ text: 'ANSWER', confidence: 0.7 }, { text: 'answer' }, { text: 'ANSWER!' }]) {
      assert.equal((await engine.processBatch({ notebook: NB, pages: [page([l])] })).answers.length, 0);
    }
  });

  test('a batch mixing exports or repeating a page is refused', async () => {
    const { engine } = await setup();
    const mixed = await engine.processBatch({ notebook: NB, pages: [{ result: result([{ text: 'ANSWER' }], 0, 'a' as never) }, { result: result([{ text: 'ANSWER' }], 1, 'b' as never) }] });
    assert.deepEqual(mixed.notes, [{ type: 'invalid-batch' }]);
    const repeated = await engine.processBatch({ notebook: NB, pages: [page([{ text: 'ANSWER' }]), page([{ text: 'ANSWER' }])] });
    assert.deepEqual(repeated.notes, [{ type: 'invalid-batch' }]);
  });

  test('diagnostic notes never contain notebook text', async () => {
    const { engine } = await setup();
    const d = await engine.processBatch({ notebook: NB, pages: [page([{ text: 'SECRET-SYNTHETIC-TEXT', line: 0 }, { text: 'answer', line: 1 }])] });
    assert.doesNotMatch(JSON.stringify(d.notes), /SECRET-SYNTHETIC-TEXT|answer/);
  });
});

describe('activation identity (stable across restarts, page movement and recognition variation)', () => {
  test('no trusted notebook key: nothing activates (fail closed), but LOCK AI is still honoured', async () => {
    const { engine, lock } = await setup({ identity: NO_IDENTITY });
    const d = await engine.processBatch({ notebook: NB, pages: [page([{ text: 'ANSWER' }])] });
    assert.equal(d.answers.length, 0);
    assert.ok(d.notes.some((n) => n.type === 'identity-unavailable'));
    await engine.processBatch({ notebook: NB, pages: [page([{ text: 'LOCK AI' }])] });
    assert.equal((await lock.read()).locked, true);
  });

  test('malformed or throwing identity sources count as unknown', async () => {
    for (const identity of [
      { notebookKey: async () => 'short', pageKey: ID.pageKey },
      { notebookKey: async () => 'has/slash/key', pageKey: ID.pageKey },
      { notebookKey: async () => { throw new Error('x'); }, pageKey: ID.pageKey },
      { notebookKey: async () => 42 as never, pageKey: ID.pageKey },
    ] as IdentitySource[]) {
      const { engine } = await setup({ identity });
      assert.equal((await engine.processBatch({ notebook: NB, pages: [page([{ text: 'ANSWER' }])] })).answers.length, 0);
    }
  });

  test('neither strokes nor a trusted page key: no activation', async () => {
    const { engine } = await setup({ identity: STROKES_ONLY });
    const d = await engine.processBatch({ notebook: NB, pages: [page([{ text: 'ANSWER' }])] });
    assert.equal(d.answers.length, 0);
    assert.ok(d.notes.some((n) => n.type === 'identity-unavailable'));
  });

  test('stroke identity: inserting a page before it does not re-trigger the old ANSWER', async () => {
    const { engine } = await setup({ identity: STROKES_ONLY });
    const q = [{ text: 'What is a vector?', line: 0 }, { text: 'ANSWER', line: 1 }];
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(q, 0)] })).answers.length, 1);
    // A new blank page is inserted at the front: the old page is now page 1.
    const moved = await engine.processBatch({ notebook: NB, pages: [sPage([], 0, 99), sPage(q, 1)] });
    assert.equal(moved.answers.length, 0);
    assert.ok(moved.notes.some((n) => n.type === 'duplicate'));
    // Deleting and reordering likewise.
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(q, 0)] })).answers.length, 0);
  });

  test('stroke identity: recognition box jitter that picks up an extra stroke is still the same command', async () => {
    const { engine } = await setup({ identity: STROKES_ONLY });
    const lines = [{ text: 'ANSWER', line: 2 }];
    const strokes = strokesFor(lines);
    const stray: Stroke = { points: [{ x: 80 + 140, y: 100 + 2 * 60 + 20 }, { x: 80 + 150, y: 100 + 2 * 60 + 22 }] };
    assert.equal((await engine.processBatch({ notebook: NB, pages: [{ result: result(lines), strokes: [...strokes, stray] }] })).answers.length, 1);
    const jittered = { ...result(lines), blocks: [{ ...result(lines).blocks[0]!, bbox: { x: 70, y: 214, width: 200, height: 52 } }] };
    const d = await engine.processBatch({ notebook: NB, pages: [{ result: jittered, strokes: [...strokes, stray] }] });
    assert.equal(d.answers.length, 0);
    assert.ok(d.notes.some((n) => n.type === 'duplicate'));
  });

  test('stroke identity: genuinely new writing at the same place is a new command', async () => {
    const { engine } = await setup({ identity: STROKES_ONLY });
    const lines = [{ text: 'ANSWER', line: 2 }];
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(lines, 0, 0)] })).answers.length, 1);
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(lines, 0, 3)] })).answers.length, 1);
  });

  test('identical strokes in another notebook are a different command', async () => {
    const { engine } = await setup({ identity: STROKES_ONLY });
    const lines = [{ text: 'ANSWER' }];
    assert.equal((await engine.processBatch({ notebook: NB, pages: [sPage(lines)] })).answers.length, 1);
    assert.equal((await engine.processBatch({ notebook: NB2, pages: [sPage(lines)] })).answers.length, 1);
  });

  test('page-key identity: follows the page when it moves and absorbs small box jitter', async () => {
    const pageKeys = new Map<number, string>([[0, 'page-key-original']]);
    const identity: IdentitySource = { notebookKey: ID.notebookKey, pageKey: async (_n, _s, i) => pageKeys.get(i) ?? null };
    const { engine } = await setup({ identity });
    const lines = [{ text: 'ANSWER', line: 4 }];
    assert.equal((await engine.processBatch({ notebook: NB, pages: [page(lines, 0)] })).answers.length, 1);
    pageKeys.clear(); pageKeys.set(0, 'page-key-inserted'); pageKeys.set(1, 'page-key-original'); // page inserted in front
    assert.equal((await engine.processBatch({ notebook: NB, pages: [page([], 0), page(lines, 1)] })).answers.length, 0);
    const jitter = { ...result(lines, 1), blocks: [{ ...result(lines, 1).blocks[0]!, bbox: { x: 95, y: 350, width: 132, height: 44 } }] };
    assert.equal((await engine.processBatch({ notebook: NB, pages: [page([], 0), { result: jitter }] })).answers.length, 0);
  });

  test('command identities are opaque and kind-specific', () => {
    const bbox = { x: 80, y: 100, width: 132, height: 44 };
    const s = [{ points: [{ x: 90, y: 110 }, { x: 120, y: 130 }] }];
    const a = commandIdentity('stable-key-1', 'ANSWER', bbox, s, null)!;
    assert.equal(a.mode, 'strokes');
    assert.match(a.key, /^act-v2-[0-9a-f]{64}$/);
    assert.notEqual(a.key, commandIdentity('stable-key-1', 'LOCK_AI', bbox, s, null)!.key);
    assert.equal(commandIdentity('stable-key-1', 'ANSWER', bbox, [], null), null);
    assert.equal(commandIdentity('bad', 'ANSWER', bbox, s, 'page-key-1'), null);
    assert.equal(strokeHash(s[0]!), strokeHash({ points: [{ x: 90.2, y: 109.8 }, { x: 120.4, y: 130.1 }] }));
  });
});

describe('lock behaviour and the epoch baseline', () => {
  test('nothing happens while locked; the notebook is not even in scope', async () => {
    const { engine } = await setup({ unlocked: false });
    assert.equal(await engine.scope(NB), 'none');
    const d = await engine.processBatch({ notebook: NB, pages: [page([{ text: 'ANSWER' }])] });
    assert.equal(d.answers.length, 0);
    assert.deepEqual(d.notes, [{ type: 'locked-skip' }]);
  });

  test('fresh installation: commands that exist before the first unlock never activate', async () => {
    const { engine } = await setup({ sweep: false });
    const old = [{ text: 'old question', line: 0 }, { text: 'ANSWER', line: 1 }];
    const first = await engine.processBatch({ notebook: NB, pages: [sPage(old)] });
    assert.equal(first.answers.length, 0);
    assert.ok(first.notes.some((n) => n.type === 'baseline-established'));
    const withNew = [...old, { text: 'new question', line: 3 }, { text: 'ANSWER', line: 4 }];
    const second = await engine.processBatch({ notebook: NB, pages: [sPage(withNew)] });
    assert.equal(second.answers.length, 1);
    assert.equal(second.answers[0]!.bbox.y, 100 + 4 * 60);
  });

  test('ANSWER written while locked never activates after unlocking (sweep then normal processing)', async () => {
    const { engine, lock } = await setup({ identity: STROKES_ONLY });
    await lock.pcLock();
    const whileLocked = [{ text: 'question while locked', line: 0 }, { text: 'ANSWER', line: 1 }];
    assert.deepEqual((await engine.processBatch({ notebook: NB, pages: [sPage(whileLocked)] })).notes, [{ type: 'locked-skip' }]);
    await lock.pcUnlock();
    // Agent 1's sweep right after the unlock: every watched notebook, then completion.
    assert.equal(await engine.baseline({ notebook: NB, pages: [sPage(whileLocked)] }), 'established');
    assert.equal(await engine.completeBaselineSweep((await lock.read() as { epoch: string }).epoch, [NB]), true);
    const later = [...whileLocked, { text: 'question after unlock', line: 3 }, { text: 'ANSWER', line: 4 }];
    const d = await engine.processBatch({ notebook: NB, pages: [sPage(later)] });
    assert.equal(d.answers.length, 1, 'only the command written after the unlock');
    assert.equal(d.answers[0]!.bbox.y, 100 + 4 * 60);
    assert.ok(d.notes.some((n) => n.type === 'pre-existing'));
  });

  test('without a completed sweep, the first look at a notebook after unlock is a baseline (fail closed)', async () => {
    const { engine, lock } = await setup();
    await lock.pcLock();
    await lock.pcUnlock();
    const d = await engine.processBatch({ notebook: NB, pages: [page([{ text: 'ANSWER' }])] });
    assert.equal(d.answers.length, 0);
    assert.ok(d.notes.some((n) => n.type === 'baseline-established'));
  });

  test('P1d S6-D02: a notebook missing from a completed sweep is never armed with an empty baseline', async () => {
    const { engine, lock } = await setup({ sweep: false });
    const l = await lock.read() as { epoch: string };
    assert.equal(await engine.baseline({ notebook: NB, pages: [page([])] }), 'established');
    assert.equal(await engine.completeBaselineSweep(l.epoch, [NB]), true);
    const first = await engine.processBatch({ notebook: NB2, pages: [page([{ text: 'ANSWER' }])] });
    assert.equal(first.answers.length, 0, 'NB2 was missed by the listing: its ANSWER may predate the unlock');
    assert.ok(first.notes.some((n) => n.type === 'baseline-established'));
    // A genuinely new command written after that first look is answered.
    const later = await engine.processBatch({ notebook: NB2, pages: [page([{ text: 'ANSWER' }, { text: 'ANSWER', line: 3 }])] });
    assert.equal(later.answers.length, 1);
  });

  test('P1d S6-D02b: the sweep must name its notebooks', async () => {
    const { engine, lock } = await setup({ sweep: false });
    const l = await lock.read() as { epoch: string };
    assert.equal(await engine.completeBaselineSweep(l.epoch), false);
    assert.equal(await engine.completeBaselineSweepChecked(l.epoch, []), 'no-notebooks');
  });

  test('a sweep for an old or locked epoch is refused', async () => {
    const { engine, lock } = await setup({ sweep: false });
    const l = await lock.read();
    assert.ok(!l.locked);
    await lock.pcLock();
    assert.equal(await engine.completeBaselineSweep(l.epoch), false);
    await lock.pcUnlock();
    assert.equal(await engine.completeBaselineSweep(l.epoch), false);
    // P1d S6-D01: an empty export is never a baseline.
    assert.equal(await engine.baseline({ notebook: NB, pages: [] }), 'invalid-batch');
    assert.equal(await engine.baseline({ notebook: NB, pages: [page([])] }), 'established');
    await lock.pcLock();
    assert.equal(await engine.baseline({ notebook: NB, pages: [page([])] }), 'locked');
  });

  test('LOCK AI wins over ANSWER in the same batch, and those ANSWERs never fire later', async () => {
    const { engine, lock } = await setup();
    const batch = { notebook: NB, pages: [page([{ text: 'ANSWER', line: 0 }, { text: 'LOCK AI', line: 2 }]), page([{ text: 'ANSWER', line: 1 }], 1)] };
    const d = await engine.processBatch(batch);
    assert.equal(d.answers.length, 0);
    assert.equal(d.lock.locked, true);
    assert.ok(d.notes.some((n) => n.type === 'lock-applied'));
    await lock.pcUnlock();
    await sweep(lock, engine);
    assert.equal((await engine.processBatch(batch)).answers.length, 0, 'suppressed ANSWERs are consumed');
    assert.equal((await lock.read()).locked, false, 'the old LOCK AI does not lock again');
  });

  test('UNLOCK AI is honoured only in the AI Control notebook and only for a handwritten lock', async () => {
    const { engine } = await setup();
    await engine.processBatch({ notebook: NB, pages: [page([{ text: 'LOCK AI' }])] });
    assert.equal(await engine.scope(NB), 'none');
    assert.equal(await engine.scope(CONTROL), 'unlock-only');
    const outside = await engine.processBatch({ notebook: NB, pages: [page([{ text: 'UNLOCK AI' }])] });
    assert.equal(outside.lock.locked, true);
    const inside = await engine.processBatch({ notebook: CONTROL, pages: [page([{ text: 'UNLOCK AI' }])] });
    assert.equal(inside.lock.locked, false);
    assert.ok(inside.notes.some((n) => n.type === 'unlock' && n.result === 'unlocked'));
    assert.ok(inside.notes.some((n) => n.type === 'baseline-established'), 'AI Control is baselined for the new epoch');
    assert.equal(inside.answers.length, 0, 'UNLOCK AI never generates an answer');
  });

  test('UNLOCK AI cannot lift a PC lock, and an ANSWER beside it is consumed unanswered', async () => {
    const { engine, lock } = await setup();
    await lock.pcLock();
    const batch = { notebook: CONTROL, pages: [page([{ text: 'UNLOCK AI', line: 0 }, { text: 'ANSWER', line: 2 }])] };
    const d = await engine.processBatch(batch);
    assert.equal(d.lock.locked, true);
    assert.ok(d.notes.some((n) => n.type === 'unlock' && n.result === 'refused-pc-lock'));
    await lock.pcUnlock();
    await sweep(lock, engine);
    assert.equal((await engine.processBatch(batch)).answers.length, 0);
  });

  test('UNLOCK AI in AI Control without a trusted identity is refused', async () => {
    const { engine, lock } = await setup({ identity: NO_IDENTITY });
    await lock.handwrittenLock();
    const d = await engine.processBatch({ notebook: CONTROL, pages: [page([{ text: 'UNLOCK AI' }])] });
    assert.equal(d.lock.locked, true);
  });

  test('LOCK AI and UNLOCK AI together in AI Control while locked: the lock wins', async () => {
    const { engine, lock } = await setup();
    await lock.handwrittenLock();
    const d = await engine.processBatch({ notebook: CONTROL, pages: [page([{ text: 'UNLOCK AI', line: 0 }, { text: 'LOCK AI', line: 2 }])] });
    assert.equal(d.lock.locked, true);
  });

  test('an exam lock blocks even the AI Control notebook; the PC remains authoritative', async () => {
    let t = new Date('2026-06-01T09:00:00Z');
    const { engine, lock } = await setup({ now: () => t });
    await lock.pcExamLock(new Date('2026-06-01T11:00:00Z'));
    assert.equal(await engine.scope(CONTROL), 'none');
    assert.equal((await engine.processBatch({ notebook: CONTROL, pages: [page([{ text: 'UNLOCK AI' }])] })).lock.locked, true);
    t = new Date('2026-06-01T10:00:00Z');
    await lock.pcUnlock();
    assert.equal(await engine.scope(NB), 'full');
  });

  test('without a configured AI Control notebook, handwriting can never unlock', async () => {
    const store = createMemoryStore();
    const lock = createLockController(store);
    await lock.pcUnlock();
    await lock.handwrittenLock();
    const engine = createActivationEngine(store, lock, { aiControlNotebook: null, identity: ID });
    assert.equal(await engine.scope(CONTROL), 'none');
    assert.equal((await engine.processBatch({ notebook: CONTROL, pages: [page([{ text: 'UNLOCK AI' }])] })).lock.locked, true);
  });

  test('a PC lock applied during detection abandons the reserved events', async () => {
    const store = createMemoryStore();
    const real = createLockController(store);
    await real.pcUnlock();
    let reads = 0;
    let armed = false;
    const racing = { ...real, async read() { reads++; if (armed && reads === 2) await real.pcLock(); return real.read(); } };
    const engine = createActivationEngine(store, racing, { aiControlNotebook: CONTROL, identity: ID });
    await sweep(real, engine);
    armed = true; reads = 0;
    const d = await engine.processBatch({ notebook: NB, pages: [page([{ text: 'ANSWER' }])] });
    assert.equal(d.answers.length, 0);
    assert.ok(d.notes.some((n) => n.type === 'abandoned-lock-changed'));
    assert.equal((await engine.ledger.list(['abandoned'])).length, 1);
  });
});

describe('response lifecycle', () => {
  test('legal transitions only; terminal states never move', async () => {
    const ledger = createLedger(createMemoryStore());
    const key = 'act-v2-' + 'a'.repeat(64);
    assert.equal(await ledger.reserve(key, 'ANSWER'), true);
    assert.equal(await ledger.advance(key, 'delivered'), false, 'cannot skip to delivered');
    for (const s of ['processing', 'composed', 'delivery-pending', 'delivery-pending', 'delivered'] as const) assert.equal(await ledger.advance(key, s), true, s);
    assert.equal((await ledger.get(key))?.attempts, 2);
    assert.equal(await ledger.advance(key, 'failed'), false);
    assert.equal(await ledger.advance('act-v2-unknown', 'processing'), false);
    assert.ok(canTransition('reserved', 'abandoned') && !canTransition('abandoned', 'reserved'));
  });

  test('recovery abandons interrupted generations and keeps composed responses for delivery', async () => {
    const { engine } = await setup();
    const d = await engine.processBatch({ notebook: NB, pages: [page([{ text: 'ANSWER', line: 0 }, { text: 'ANSWER', line: 4 }, { text: 'ANSWER', line: 8 }])] });
    const [a, b, c] = d.answers.map((e) => e.ledgerKey);
    await engine.ledger.advance(b!, 'processing');
    await engine.ledger.advance(c!, 'processing');
    await engine.ledger.advance(c!, 'composed');
    assert.equal(await engine.recover(), 2);
    assert.equal((await engine.ledger.get(a!))?.state, 'abandoned');
    assert.equal((await engine.ledger.get(b!))?.state, 'abandoned');
    assert.equal((await engine.ledger.get(c!))?.state, 'composed');
  });

  test('the request mutex admits one request at a time', () => {
    const m = createRequestMutex();
    const release = m.tryAcquire();
    assert.ok(release);
    assert.equal(m.tryAcquire(), null);
    release();
    release();
    assert.equal(m.busy, false);
    assert.ok(m.tryAcquire());
  });
});

void (null as unknown as NotebookHandle);
