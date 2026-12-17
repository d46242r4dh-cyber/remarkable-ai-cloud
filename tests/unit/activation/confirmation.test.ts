// D4 (owner decision OD-I8-2): a possible ANSWER read below the threshold is held, not discarded and
// not answered. The owner may confirm it once at the PC. The confirmation names the command
// occurrence, the question as recognized (text and region), the reading and the document version. It
// answers nothing by itself: the next pass carries it out only if it reads exactly that again, and
// any difference voids it. The reading's confidence is never raised. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { BatchNote, IdentitySource } from '../../../src/activation/index.ts';
import {
  CONFIRMATION_TTL_MS, HOLD_TTL_MS, MAX_HOLDS, OWNER_ACTION_TTL_MS, POSSIBLE_ANSWER_FLOOR, claimOwnerActionIssuer, createActivationEngine, createLockController, sha256Hex,
} from '../../../src/activation/index.ts';
import type { NotebookHandle, PrivateStore, SnapshotRef, Stroke } from '../../../src/contracts/index.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { lineToBlock } from '../../../src/recognition/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { CONTROL, NB, NB2, result } from '../../fixtures/recognition/synthetic.ts';

let clock = new Date('2026-12-15T10:00:00Z');
const now = () => clock;
const tick = (ms = 1_000) => { clock = new Date(clock.getTime() + ms); };
const owner = claimOwnerActionIssuer(now);
const confirmAction = () => owner.issue('confirm-answer');
const declineAction = () => owner.issue('decline-answer');

const ID: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async (n, _s, i) => `page-key-${n}-${i}` };
const NOTEBOOKS = [NB, NB2, CONTROL];

/** Synthetic pen strokes inside each line's box; the salt keeps equal lines on different pages apart. */
function strokesFor(lines: readonly SyntheticLine[], salt = 0): Stroke[] {
  return lines.map((l, i) => {
    const b = lineToBlock(l, i).bbox;
    const h = sha256Hex(`${l.text}|${l.line ?? i}|${salt}`);
    return { points: [0, 1, 2, 3, 4, 5].map((k) => ({ x: b.x + 5 + k * 7 + (parseInt(h[k]!, 16) % 5), y: b.y + 6 + parseInt(h[k + 6]!, 16) * 2 })) };
  });
}
const snap = (v: number) => `snap-d4-v${v}` as SnapshotRef;
/** One exported page at document version `v`. */
const pg = (lines: readonly SyntheticLine[], pageIndex = 0, v = 1) => ({ result: result(lines, pageIndex, snap(v)), strokes: strokesFor(lines, pageIndex) });
/** A question and the ANSWER under it, read at `confidence`. */
const Q = (question: string, confidence = 0.5): SyntheticLine[] => [{ text: question, line: 0 }, { text: 'ANSWER', line: 1, confidence }];
const SAME = () => [pg(Q('What is 2 + 2?'))];

async function setup(opts: { store?: PrivateStore; pages?: number; identity?: IdentitySource } = {}) {
  const store = opts.store ?? createMemoryStore();
  const config = { aiControlNotebook: CONTROL, identity: opts.identity ?? ID };
  const lock = createLockController(store, now);
  await lock.pcUnlock();
  const engine = createActivationEngine(store, lock, config, now);
  const l = await lock.read();
  const empty = Array.from({ length: opts.pages ?? 1 }, (_, i) => ({ result: result([], i, snap(0)) }));
  for (const n of NOTEBOOKS) await engine.baseline({ notebook: n, pages: empty });
  if (!l.locked) await engine.completeBaselineSweep(l.epoch, NOTEBOOKS);
  /** Another process (or a restart) over the same store. */
  const restart = () => createActivationEngine(store, createLockController(store, now), config, now);
  return { store, lock, engine, restart };
}
type Engine = Awaited<ReturnType<typeof setup>>['engine'];
const batch = (engine: Engine, notebook: NotebookHandle, pages: ReturnType<typeof pg>[], complete = true) => engine.processBatch({ notebook, pages, complete });
const notesOf = (notes: readonly BatchNote[], type: BatchNote['type']) => notes.filter((n) => n.type === type);
async function holdOne(engine: Engine, question = 'What is 2 + 2?', notebook: NotebookHandle = NB) {
  const d = await batch(engine, notebook, [pg(Q(question))]);
  assert.equal(d.answers.length, 0, 'a possible ANSWER is never answered directly');
  const held = (await engine.holds.list()).filter((h) => h.notebook === notebook);
  assert.equal(held.length, 1);
  return held[0]!;
}

describe('D4 hold: a possible ANSWER is held for the owner, not answered and not discarded', () => {
  test('held once and reported once, listed exactly as recognized, and kept across passes, a restart and crash recovery', async () => {
    const { engine, restart } = await setup();
    const d = await batch(engine, NB, [pg(Q('What is 2 + 2?'))]);
    assert.equal(d.answers.length, 0);
    assert.deepEqual(notesOf(d.notes, 'answer-held'), [{ type: 'answer-held', pageIndex: 0, reason: 'new' }]);
    const list = await engine.holds.list();
    assert.equal(list.length, 1);
    const h = list[0]!;
    assert.equal(h.notebook, NB);
    assert.equal(h.pageIndex, 0);
    assert.equal(h.confidence, 0.5, 'the confidence is shown exactly as read');
    assert.deepEqual(h.question, [{ text: 'What is 2 + 2?', confidence: 0.98 }]);
    assert.equal(h.state, 'held');
    assert.equal(h.snapshot, snap(1), 'names the document version the reading came from (the PC carries a confirmation out on it)');
    assert.equal(h.readAt, clock.toISOString());
    assert.equal(h.expiresAt, new Date(clock.getTime() + HOLD_TTL_MS).toISOString());
    assert.equal((await engine.ledger.get(h.id))?.state, 'held');
    for (let i = 0; i < 3; i++) {
      const again = await batch(engine, NB, [pg(Q('What is 2 + 2?'))]);
      assert.equal(again.answers.length, 0);
      assert.equal(notesOf(again.notes, 'answer-held').length, 0, 'reported once');
    }
    assert.equal((await engine.ledger.list(['held'])).length, 1, 'repeated passes never multiply it');
    const after = restart();
    assert.deepEqual(await after.holds.list(), [h], 'survives a restart unchanged');
    await after.recover();
    assert.deepEqual(await after.holds.list(), [h], 'crash recovery keeps it');
  });

  test(`the floor is ${POSSIBLE_ANSWER_FLOOR}: an exact, standalone ANSWER read at the floor is held`, async () => {
    const { engine } = await setup();
    await batch(engine, NB, [pg(Q('Floor?', POSSIBLE_ANSWER_FLOOR))]);
    assert.equal((await engine.holds.list())[0]?.confidence, POSSIBLE_ANSWER_FLOOR);
  });

  const NOT_ELIGIBLE: readonly [string, readonly SyntheticLine[]][] = [
    ['read below the floor', [{ text: 'Q?', line: 0 }, { text: 'ANSWER', line: 1, confidence: 0.29 }]],
    ['without a usable confidence', [{ text: 'Q?', line: 0 }, { text: 'ANSWER', line: 1, confidence: Number.NaN }]],
    ['in lower case', [{ text: 'Q?', line: 0 }, { text: 'Answer', line: 1, confidence: 0.6 }]],
    ['crossed out', [{ text: 'Q?', line: 0 }, { text: '~~ANSWER~~', line: 1, confidence: 0.6 }]],
    ['with punctuation', [{ text: 'Q?', line: 0 }, { text: 'ANSWER.', line: 1, confidence: 0.6 }]],
    ['read as maths', [{ text: 'Q?', line: 0 }, { text: 'ANSWER', kind: 'math', line: 1, confidence: 0.6 }]],
    ['inside a multi-line block', [{ text: 'Q?', line: 0 }, { text: 'notes\nANSWER', line: 1, confidence: 0.6 }]],
    ['sharing its line with other writing', [{ text: 'Q?', line: 0 }, { text: 'ANSWER', line: 1, confidence: 0.6 }, { text: 'later', line: 1, x: 700 }]],
  ];
  for (const [name, lines] of NOT_ELIGIBLE) {
    test(`not held: an ANSWER ${name}`, async () => {
      const { engine } = await setup();
      const d = await batch(engine, NB, [pg(lines)]);
      assert.equal(d.answers.length, 0);
      assert.deepEqual(await engine.holds.list(), []);
      assert.equal((await engine.ledger.list(['held'])).length, 0);
      assert.equal(notesOf(d.notes, 'answer-held').length, 0);
    });
  }

  test('not held without a trusted identity (no notebook key, or neither strokes nor a page key)', async () => {
    for (const identity of [
      { notebookKey: async () => null, pageKey: ID.pageKey } as IdentitySource,
      { notebookKey: ID.notebookKey, pageKey: async () => null } as IdentitySource,
    ]) {
      const { engine } = await setup({ identity });
      const d = await engine.processBatch({ notebook: NB, pages: [{ result: result(Q('No identity?'), 0, snap(1)) }] });
      assert.equal(d.answers.length, 0);
      assert.deepEqual(await engine.holds.list(), []);
      assert.equal((await engine.ledger.list(['held'])).length, 0);
    }
  });

  test('not held: a possible ANSWER that was already there at the unlock (written while locked) never activates later', async () => {
    const store = createMemoryStore();
    const lock = createLockController(store, now);
    await lock.pcUnlock();
    const engine = createActivationEngine(store, lock, { aiControlNotebook: CONTROL, identity: ID }, now);
    const l = await lock.read();
    assert.equal(await engine.baseline({ notebook: NB, pages: [pg(Q('Written while locked?'))] }), 'established');
    for (const n of [NB2, CONTROL]) await engine.baseline({ notebook: n, pages: [{ result: result([], 0, snap(0)) }] });
    assert.ok(!l.locked && (await engine.completeBaselineSweep(l.epoch, NOTEBOOKS)));
    const d = await batch(engine, NB, [pg(Q('Written while locked?'), 0, 2)]);
    assert.equal(d.answers.length, 0);
    assert.deepEqual(await engine.holds.list(), []);
    assert.equal(notesOf(d.notes, 'answer-held').length, 0);
  });

  test('a confident ANSWER still activates directly: D4 adds nothing to it', async () => {
    const { engine } = await setup();
    const d = await batch(engine, NB, [pg(Q('Confident?', 0.95))]);
    assert.equal(d.answers.length, 1);
    assert.equal(d.answers[0]!.confidence, 0.95);
    assert.deepEqual(await engine.holds.list(), []);
  });

  test('without a handwritten ANSWER nothing is held, and no note mentions holding or confirming', async () => {
    const { engine } = await setup();
    const d = await batch(engine, NB, [pg([{ text: 'A question with no command?', line: 0 }, { text: 'CONFIRM', line: 2 }, { text: 'YES', line: 3 }])]);
    assert.deepEqual(await engine.holds.list(), []);
    assert.equal((await engine.ledger.list(['held'])).length, 0);
    assert.equal(d.notes.filter((n) => /held|hold|confirm/i.test(JSON.stringify(n))).length, 0);
  });

  test(`at most ${MAX_HOLDS} commands are held at once; the others stay unclaimed and are reported`, async () => {
    const n = MAX_HOLDS + 1;
    const { engine } = await setup({ pages: n });
    const pages = Array.from({ length: n }, (_, i) => pg(Q(`Question ${i}?`), i));
    const d = await batch(engine, NB, pages);
    assert.equal((await engine.holds.list()).length, MAX_HOLDS);
    assert.deepEqual(notesOf(d.notes, 'hold-not-created'), [{ type: 'hold-not-created', pageIndex: MAX_HOLDS, reason: 'limit' }]);
    const first = (await engine.holds.list())[0]!;
    assert.equal(await engine.holds.decline(first.id, declineAction()), 'declined');
    await batch(engine, NB, pages);
    const list = await engine.holds.list();
    assert.equal(list.length, MAX_HOLDS);
    assert.ok(list.some((h) => h.pageIndex === MAX_HOLDS), 'held once there was room');
  });
});

describe('D4 confirmation: explicit, recorded, carried out once by the next pass over the same reading', () => {
  test('a genuine confirmation answers nothing by itself; the next pass over the same reading releases it once, with its original confidence, as owner-confirmed', async () => {
    const { engine } = await setup();
    const h = await holdOne(engine);
    const r = await engine.holds.confirm(h.id, h.binding, confirmAction());
    assert.deepEqual(r, { status: 'confirmed', expiresAt: new Date(clock.getTime() + CONFIRMATION_TTL_MS).toISOString() });
    assert.equal((await engine.ledger.get(h.id))?.state, 'held', 'nothing is released by the confirmation itself');
    assert.deepEqual((await engine.holds.list()).map((x) => [x.id, x.binding, x.state]), [[h.id, h.binding, 'confirmed']]);
    const owner = await engine.holds.provenance(h.id);
    assert.deepEqual(owner && { by: owner.by, at: owner.at, binding: owner.binding, confidence: owner.confidence }, { by: 'owner-pc', at: clock.toISOString(), binding: h.binding, confidence: 0.5 });
    tick();
    const d = await batch(engine, NB, SAME());
    assert.equal(d.answers.length, 1);
    const e = d.answers[0]!;
    assert.deepEqual([e.kind, e.ledgerKey, e.notebook, e.pageIndex, e.snapshot, e.confidence], ['ANSWER', h.id, NB, 0, snap(1), 0.5], 'the original confidence, never raised');
    assert.deepEqual(d.confirmed, [h.id], 'the answer must say the owner confirmed it');
    assert.deepEqual(notesOf(d.notes, 'answer-confirmed'), [{ type: 'answer-confirmed', pageIndex: 0 }]);
    assert.equal((await engine.ledger.get(h.id))?.state, 'reserved');
    assert.equal(await engine.authorizedFor(h.id), true);
    assert.deepEqual(await engine.holds.list(), []);
    assert.equal((await engine.holds.provenance(h.id))?.confidence, 0.5, 'the owner authorization is kept apart from the reading');
    assert.equal((await batch(engine, NB, SAME())).answers.length, 0, 'once');
  });

  test('single use: a replayed action, a second confirmation, later passes, a restart and another process never release it again', async () => {
    const { engine, restart } = await setup();
    const h = await holdOne(engine);
    const a = confirmAction();
    assert.equal((await engine.holds.confirm(h.id, h.binding, a)).status, 'confirmed');
    assert.equal((await engine.holds.confirm(h.id, h.binding, a)).status, 'refused-not-owner', 'a spent action is refused');
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-duplicate', 'already confirmed');
    assert.equal((await batch(engine, NB, SAME())).answers.length, 1);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-duplicate', 'already carried out');
    const other = restart();
    await other.recover();
    for (const e of [engine, other, engine]) {
      const d = await batch(e, NB, SAME());
      assert.equal(d.answers.length, 0);
      assert.equal(notesOf(d.notes, 'answer-held').length, 0);
    }
    assert.deepEqual(await other.holds.list(), []);
  });

  test('forged, wrong-kind and expired owner actions are refused and leave the hold as it was', async () => {
    const { engine } = await setup();
    const h = await holdOne(engine);
    const a = confirmAction();
    for (const fake of [{ ...a }, JSON.parse(JSON.stringify(a)), { kind: 'confirm-answer', id: 'f'.repeat(32), issuedAt: a.issuedAt, via: 'pc' }]) {
      assert.equal((await engine.holds.confirm(h.id, h.binding, fake)).status, 'refused-not-owner');
    }
    assert.equal((await engine.holds.confirm(h.id, h.binding, owner.issue('lift-suspension'))).status, 'refused-not-owner', 'wrong kind');
    assert.equal((await engine.holds.confirm(h.id, h.binding, declineAction())).status, 'refused-not-owner', 'a decline is not a confirmation');
    const late = confirmAction();
    tick(OWNER_ACTION_TTL_MS + 1);
    assert.equal((await engine.holds.confirm(h.id, h.binding, late)).status, 'refused-not-owner', 'expired');
    assert.deepEqual((await engine.holds.list()).map((x) => [x.id, x.binding, x.state]), [[h.id, h.binding, 'held']]);
    assert.equal(await engine.holds.provenance(h.id), null, 'nothing was recorded');
    assert.equal((await batch(engine, NB, SAME())).answers.length, 0);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    assert.equal((await batch(engine, NB, SAME())).answers.length, 1);
  });

  test('tablet content cannot confirm: CONFIRM, YES, OK or the PC reference written on the page release nothing', async () => {
    const { engine } = await setup();
    const h = await holdOne(engine);
    const forged = [...Q('What is 2 + 2?'), { text: 'CONFIRM', line: 2 }, { text: 'YES', line: 3 }, { text: 'OK', line: 4 }, { text: h.binding, line: 5 }, { text: `CONFIRM ${h.id}`, line: 6 }];
    for (const v of [2, 3]) {
      const d = await batch(engine, NB, [pg(forged, 0, v)]);
      assert.equal(d.answers.length, 0);
      assert.equal(d.confirmed, undefined);
    }
    assert.equal((await engine.holds.list())[0]?.state, 'held');
    assert.equal(await engine.holds.provenance(h.id), null);
    assert.equal((await engine.ledger.list(['held'])).length, 1);
  });

  test('two processes: concurrent confirmations record one; concurrent passes release it exactly once', async () => {
    const { engine, restart } = await setup();
    const h = await holdOne(engine);
    const other = restart();
    const results = await Promise.all([engine.holds.confirm(h.id, h.binding, confirmAction()), other.holds.confirm(h.id, h.binding, confirmAction())]);
    assert.deepEqual(results.map((r) => r.status).sort(), ['confirmed', 'refused-duplicate']);
    const passes = await Promise.all([batch(engine, NB, SAME()), batch(other, NB, SAME()), batch(restart(), NB, SAME())]);
    assert.equal(passes.reduce((n, d) => n + d.answers.length, 0), 1);
    assert.equal(passes.reduce((n, d) => n + (d.confirmed?.length ?? 0), 0), 1);
    assert.equal((await engine.ledger.get(h.id))?.state, 'reserved');
  });

  test('two confirmations that both found none recorded yet: the atomic create records exactly one', async () => {
    const base = createMemoryStore();
    // Holds every reader of a confirmation record until both confirmations have read it, so both see none.
    let barrier: { readonly n: number; readonly waiting: (() => void)[] } | null = null;
    const store: PrivateStore = {
      ...base,
      async get(ns, key) {
        const v = await base.get(ns, key);
        const b = barrier;
        if (b !== null && ns === 'activation' && key.startsWith('hcf-')) {
          await new Promise<void>((resolve) => {
            b.waiting.push(resolve);
            if (b.waiting.length === b.n) { barrier = null; for (const r of b.waiting) r(); }
          });
        }
        return v;
      },
    };
    const { engine, restart } = await setup({ store });
    const h = await holdOne(engine);
    barrier = { n: 2, waiting: [] };
    const results = await Promise.all([engine.holds.confirm(h.id, h.binding, confirmAction()), restart().holds.confirm(h.id, h.binding, confirmAction())]);
    assert.equal(barrier, null, 'both confirmations read the record before either wrote it');
    assert.deepEqual(results.map((r) => r.status).sort(), ['confirmed', 'refused-duplicate']);
    assert.equal((await batch(engine, NB, SAME())).answers.length, 1);
  });

  test('a binding from another hold, a made-up binding or a made-up id is refused; a confirmation never releases another command', async () => {
    const { engine } = await setup();
    const a = await holdOne(engine, 'First?', NB);
    const b = await holdOne(engine, 'Second?', NB2);
    for (const [id, binding] of [[a.id, b.binding], [a.id, 'f'.repeat(64)], [a.id, ''], [a.id, `${a.binding}x`], [a.id, a.binding.slice(0, -1)]]) {
      assert.equal((await engine.holds.confirm(id!, binding!, confirmAction())).status, 'refused-mismatch');
    }
    for (const id of ['act-v2-' + '0'.repeat(64), '', ` ${a.id}`, b.binding]) {
      assert.equal((await engine.holds.confirm(id, a.binding, confirmAction())).status, 'refused-unknown');
    }
    assert.equal((await engine.holds.confirm(a.id, a.binding, confirmAction())).status, 'confirmed');
    assert.equal((await batch(engine, NB2, [pg(Q('Second?'))])).answers.length, 0, 'the other hold is not released');
    const d = await batch(engine, NB, [pg(Q('First?'))]);
    assert.deepEqual(d.answers.map((e) => e.ledgerKey), [a.id]);
    assert.deepEqual((await engine.holds.list()).map((x) => [x.id, x.state]), [[b.id, 'held']]);
  });

  test('a confirmation made before a restart is carried out once after it; crash recovery keeps it', async () => {
    const { engine, restart } = await setup();
    const h = await holdOne(engine);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    const after = restart();
    await after.recover();
    assert.deepEqual((await after.holds.list()).map((x) => x.state), ['confirmed']);
    const d = await batch(after, NB, SAME());
    assert.deepEqual([d.answers.length, d.confirmed], [1, [h.id]]);
    const again = restart();
    await again.recover();
    assert.equal((await batch(again, NB, SAME())).answers.length, 0);
  });

  test('a new ANSWER under the same question is a new command: it is held, and the earlier confirmation never answers it', async () => {
    const { engine } = await setup();
    const h = await holdOne(engine);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    assert.equal((await batch(engine, NB, SAME())).answers.length, 1);
    const d = await batch(engine, NB, [pg([...Q('What is 2 + 2?'), { text: 'ANSWER', line: 2, confidence: 0.5 }], 0, 2)]);
    assert.equal(d.answers.length, 0);
    const list = await engine.holds.list();
    assert.equal(list.length, 1);
    assert.notEqual(list[0]!.id, h.id);
    assert.equal(list[0]!.state, 'held');
  });
});

describe('D4 a confirmation is void when its source changes before it is carried out', () => {
  async function confirmed() {
    const s = await setup();
    const h = await holdOne(s.engine);
    assert.equal((await s.engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    return { ...s, h };
  }
  const VOID_CASES: readonly [string, () => ReturnType<typeof pg>[]][] = [
    ['the question text was edited (same document version)', () => [pg(Q('What is 2 + 3?'))]],
    ['the question was moved to another region (same text and version)', () => [pg([{ text: 'What is 2 + 2?', line: 0, x: 400 }, { text: 'ANSWER', line: 1, confidence: 0.5 }])]],
    ['the ANSWER was read differently (another confidence)', () => [pg(Q('What is 2 + 2?', 0.6))]],
    ['a newer document version (the question reads the same)', () => [pg(Q('What is 2 + 2?'), 0, 2)]],
  ];
  for (const [what, pages] of VOID_CASES) {
    test(`void when ${what}: nothing is answered, and only a confirmation of the new reading counts`, async () => {
      const { engine, h } = await confirmed();
      const d = await batch(engine, NB, pages());
      assert.equal(d.answers.length, 0);
      assert.deepEqual(notesOf(d.notes, 'confirmation-void'), [{ type: 'confirmation-void', pageIndex: 0, reason: 'changed' }]);
      assert.deepEqual(notesOf(d.notes, 'answer-held'), [{ type: 'answer-held', pageIndex: 0, reason: 'changed' }]);
      assert.equal(await engine.holds.provenance(h.id), null, 'the void confirmation is gone');
      const [renewed, ...rest] = await engine.holds.list();
      assert.equal(rest.length, 0);
      assert.deepEqual([renewed!.id, renewed!.state], [h.id, 'held'], 'the same command, held again');
      assert.notEqual(renewed!.binding, h.binding);
      assert.equal(renewed!.snapshot, pages()[0]!.result.snapshot, 'the renewed hold names the version now read');
      assert.equal((await batch(engine, NB, pages())).answers.length, 0, 'the void confirmation does not come back');
      assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-mismatch');
      assert.equal((await engine.holds.confirm(renewed!.id, renewed!.binding, confirmAction())).status, 'confirmed');
      const done = await batch(engine, NB, pages());
      assert.deepEqual([done.answers.length, done.confirmed], [1, [h.id]]);
    });
  }

  test('an erased ANSWER (a complete export without it) ends the hold and its confirmation', async () => {
    const { engine, h } = await confirmed();
    const d = await batch(engine, NB, [pg([{ text: 'What is 2 + 2?', line: 0 }], 0, 2)]);
    assert.equal(d.answers.length, 0);
    assert.deepEqual(notesOf(d.notes, 'hold-ended'), [{ type: 'hold-ended', pageIndex: 0, reason: 'gone' }]);
    assert.deepEqual(await engine.holds.list(), []);
    assert.equal((await engine.ledger.get(h.id))?.state, 'abandoned');
    assert.equal(await engine.holds.provenance(h.id), null);
    assert.equal((await batch(engine, NB, SAME())).answers.length, 0, 'never answered when it comes back');
  });

  test('a newer version whose page could not be read voids the confirmation; the hold waits until it is read again', async () => {
    const { engine } = await setup({ pages: 2 });
    await batch(engine, NB, [pg(Q('What is 2 + 2?'), 0), pg([], 1)]);
    const [h1] = await engine.holds.list();
    assert.equal((await engine.holds.confirm(h1!.id, h1!.binding, confirmAction())).status, 'confirmed');
    // Version 2: page 0 failed recognition, so the export is incomplete and only page 1 was read.
    const d = await batch(engine, NB, [pg([{ text: 'more notes', line: 0 }], 1, 2)], false);
    assert.equal(d.answers.length, 0);
    assert.deepEqual(notesOf(d.notes, 'confirmation-void'), [{ type: 'confirmation-void', pageIndex: 0, reason: 'changed' }]);
    const [stale] = await engine.holds.list();
    assert.deepEqual([stale!.state, stale!.binding], ['void-changed', '']);
    assert.equal((await engine.holds.confirm(h1!.id, h1!.binding, confirmAction())).status, 'refused-stale');
    assert.equal((await engine.ledger.get(h1!.id))?.state, 'held', 'not ended: absence was not proven');
    const v3 = () => [pg(Q('What is 2 + 2?'), 0, 3), pg([{ text: 'more notes', line: 0 }], 1, 3)];
    assert.equal((await batch(engine, NB, v3())).answers.length, 0);
    const [h3] = await engine.holds.list();
    assert.equal(h3!.state, 'held');
    assert.equal((await engine.holds.confirm(h3!.id, h3!.binding, confirmAction())).status, 'confirmed');
    assert.equal((await batch(engine, NB, v3())).answers.length, 1);
  });

  test('a confident re-reading of a confirmed command activates it as an ordinary command (not as owner-confirmed), once', async () => {
    const { engine, h } = await confirmed();
    const d = await batch(engine, NB, [pg(Q('What is 2 + 2?', 0.95), 0, 2)]);
    assert.equal(d.answers.length, 1);
    assert.deepEqual([d.answers[0]!.ledgerKey, d.answers[0]!.confidence], [h.id, 0.95]);
    assert.equal(d.confirmed, undefined);
    assert.deepEqual(notesOf(d.notes, 'hold-ended'), [{ type: 'hold-ended', pageIndex: 0, reason: 'read-confidently' }]);
    assert.equal(await engine.holds.provenance(h.id), null);
    assert.deepEqual(await engine.holds.list(), []);
    assert.equal((await batch(engine, NB, [pg(Q('What is 2 + 2?', 0.95), 0, 3)])).answers.length, 0, 'once');
  });

  test('a corrupt hold record fails closed: not listed, confirmed or carried out until the command is read again', async () => {
    const { engine, store } = await setup();
    const h = await holdOne(engine);
    const [key] = (await store.keys('activation')).filter((k) => k.startsWith('hold-'));
    assert.ok(key !== undefined);
    const original = (await store.get('activation', key))!;
    await store.put('activation', key, new TextEncoder().encode(new TextDecoder().decode(original).replace('What is 2 + 2?', 'What is 9 + 9?')));
    assert.deepEqual(await engine.holds.list(), []);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-stale');
    await store.put('activation', key, new TextEncoder().encode('{not json'));
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-stale');
    assert.equal((await engine.ledger.get(h.id))?.state, 'held');
    // A confirmation recorded before the record was damaged is not carried out either.
    await store.put('activation', key, original);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    await store.put('activation', key, new TextEncoder().encode('{not json'));
    const d = await batch(engine, NB, SAME());
    assert.equal(d.answers.length, 0);
    assert.deepEqual(notesOf(d.notes, 'confirmation-void'), [{ type: 'confirmation-void', pageIndex: 0, reason: 'changed' }]);
    const [again] = await engine.holds.list();
    assert.deepEqual([again?.binding, again?.state], [h.binding, 'held'], 'the same reading binds the same way');
    assert.equal((await engine.holds.confirm(again!.id, again!.binding, confirmAction())).status, 'confirmed');
    assert.equal((await batch(engine, NB, SAME())).answers.length, 1);
  });

  test('a stored reading edited in place (confidence, stale flag, time) fails closed: the checksum covers every field', async () => {
    const { engine, store } = await setup();
    const h = await holdOne(engine);
    const [key] = (await store.keys('activation')).filter((k) => k.startsWith('hold-'));
    const original = new TextDecoder().decode((await store.get('activation', key!))!);
    for (const [from, to] of [['"confidence":0.5,', '"confidence":0.95,'], ['"stale":false', '"stale":true'], [`"readAt":"${h.readAt}"`, '"readAt":"2026-01-01T00:00:00.000Z"']] as const) {
      assert.ok(original.includes(from), from);
      await store.put('activation', key!, new TextEncoder().encode(original.replace(from, to)));
      assert.deepEqual(await engine.holds.list(), [], `${from}: not listed`);
      assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-stale', `${from}: not confirmable`);
    }
    await store.put('activation', key!, new TextEncoder().encode(original));
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    const d = await batch(engine, NB, SAME());
    assert.equal(d.answers[0]?.confidence, 0.5);
  });

  test('a confirmation record edited or damaged in place is never carried out; a new confirmation is accepted', async () => {
    const { engine, store, h } = await confirmed();
    const [key] = (await store.keys('activation')).filter((k) => k.startsWith('hcf-'));
    assert.ok(key !== undefined);
    const original = new TextDecoder().decode((await store.get('activation', key))!);
    for (const tampered of [original.replace('"confidence":0.5', '"confidence":0.95'), original.replace(/"at":"[^"]+"/, '"at":"2030-01-01T00:00:00.000Z"'), '{"v":1', '']) {
      assert.notEqual(tampered, original);
      await store.put('activation', key, new TextEncoder().encode(tampered));
      assert.notEqual((await engine.holds.list())[0]?.state, 'confirmed');
      assert.equal(await engine.holds.provenance(h.id), null);
      const d = await batch(engine, NB, SAME());
      assert.equal(d.answers.length, 0, 'not carried out');
      assert.equal(await store.get('activation', key), null, 'removed by the pass');
      await store.put('activation', key, new TextEncoder().encode(original));
    }
    await store.delete('activation', key);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    assert.equal((await batch(engine, NB, SAME())).answers.length, 1);
  });
});

describe('D4 respects decline, cancellation, lock, exam, suspension and time', () => {
  test('declining at the PC ends the hold, also after a confirmation: nothing is answered and it can no longer be confirmed', async () => {
    const { engine } = await setup();
    const h = await holdOne(engine);
    const a = declineAction();
    assert.equal(await engine.holds.decline(h.id, { ...a }), 'refused-not-owner');
    assert.equal(await engine.holds.decline(h.id, confirmAction()), 'refused-not-owner', 'a confirmation is not a decline');
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    assert.equal(await engine.holds.decline(h.id, a), 'declined', 'the owner may withdraw a confirmation before it is carried out');
    assert.equal(await engine.holds.decline(h.id, declineAction()), 'refused-duplicate');
    assert.equal(await engine.holds.decline('act-v2-' + '0'.repeat(64), declineAction()), 'refused-unknown');
    assert.deepEqual(await engine.holds.list(), []);
    assert.equal(await engine.holds.provenance(h.id), null);
    assert.equal((await engine.ledger.get(h.id))?.state, 'abandoned');
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-cancelled');
    for (const v of [1, 2]) assert.equal((await batch(engine, NB, [pg(Q('What is 2 + 2?'), 0, v)])).answers.length, 0);
    assert.deepEqual(await engine.holds.list(), [], 'never held again');
  });

  test('a cancelled hold (OD-1 cancel) is never answered, also after a confirmation, and can no longer be confirmed', async () => {
    const { engine } = await setup();
    const h = await holdOne(engine);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    assert.equal(await engine.holds.cancel(h.id), true);
    assert.equal(await engine.holds.cancel(h.id), false);
    assert.equal((await batch(engine, NB, SAME())).answers.length, 0);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-cancelled');
    assert.deepEqual(await engine.holds.list(), []);
  });

  test('a cancellation interrupted after its marker (before the transition) still wins over a recorded confirmation', async () => {
    const { engine, store } = await setup();
    const h = await holdOne(engine);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    await store.putIfAbsent('activation', `cxl-${h.id}`, new TextEncoder().encode('requested'));
    const d = await batch(engine, NB, SAME());
    assert.equal(d.answers.length, 0);
    assert.deepEqual(notesOf(d.notes, 'hold-ended'), [{ type: 'hold-ended', pageIndex: 0, reason: 'cancelled' }]);
    assert.equal((await engine.ledger.get(h.id))?.state, 'abandoned');
    assert.equal(await engine.holds.provenance(h.id), null);
  });

  test('locked: nothing is listed or confirmed; a lock after the confirmation wins, and after an unlock the hold is stale', async () => {
    const { engine, lock } = await setup();
    const h = await holdOne(engine);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    await lock.pcLock();
    assert.deepEqual(await engine.holds.list(), []);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-locked');
    assert.equal((await batch(engine, NB, SAME())).answers.length, 0);
    await lock.pcUnlock();
    const d = await batch(engine, NB, SAME());
    assert.equal(d.answers.length, 0, 'a confirmation from before the lock is never carried out');
    assert.deepEqual(await engine.holds.list(), []);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-stale');
    assert.equal((await engine.ledger.get(h.id))?.state, 'abandoned');
  });

  test('a handwritten LOCK AI wins over a confirmation: in another notebook, or on the page in the very pass that would carry it out', async () => {
    const elsewhere = await setup();
    const h1 = await holdOne(elsewhere.engine);
    await batch(elsewhere.engine, NB2, [pg([{ text: 'LOCK AI', line: 3 }])]);
    assert.equal((await elsewhere.engine.holds.confirm(h1.id, h1.binding, confirmAction())).status, 'refused-locked');
    const { engine, h } = await (async () => { const s = await setup(); const x = await holdOne(s.engine); return { ...s, h: x }; })();
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    const d = await batch(engine, NB, [pg([...Q('What is 2 + 2?'), { text: 'LOCK AI', line: 3 }], 0, 2)]);
    assert.deepEqual([d.answers.length, d.lock.locked], [0, true]);
    assert.equal((await engine.ledger.get(h.id))?.state, 'held', 'not released');
  });

  test('a corrupt or missing lock state refuses every confirmation (fail closed), and the repaired state makes the hold stale', async () => {
    const { engine, store, lock } = await setup();
    const h = await holdOne(engine);
    await store.put('lock', 'state', new TextEncoder().encode('{"v":2'));
    assert.deepEqual(await engine.holds.list(), []);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-locked');
    await store.delete('lock', 'state');
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-locked');
    assert.equal((await batch(engine, NB, SAME())).answers.length, 0);
    assert.equal((await engine.ledger.get(h.id))?.state, 'held', 'nothing was released');
    assert.equal(await lock.pcUnlock(), 'unlocked');
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-stale');
  });

  test('during an exam a confirmation is refused, and one made before the exam is never carried out', async () => {
    const { engine, lock } = await setup();
    const h = await holdOne(engine);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    await lock.pcExamLock(new Date(clock.getTime() + 3_600_000));
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-exam');
    assert.equal((await batch(engine, NB, SAME())).answers.length, 0);
    assert.equal((await engine.ledger.get(h.id))?.state, 'held');
  });

  test('D5 wins over a confirmation: refused while suspended, never carried out, and stale after the owner lift', async () => {
    const { engine, lock } = await setup();
    const h = await holdOne(engine);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    const d = await batch(engine, NB2, [pg([{ text: 'LOCK AI', line: 3, confidence: 0.6 }])]);
    assert.equal(notesOf(d.notes, 'lock-unresolved').length, 1);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-suspended');
    assert.deepEqual(await engine.holds.list(), []);
    assert.equal((await batch(engine, NB, SAME())).answers.length, 0);
    assert.equal(await lock.pcLiftSuspension(owner.issue('lift-suspension')), 'lifted');
    assert.equal((await batch(engine, NB, SAME())).answers.length, 0, 'a lift never carries out an earlier confirmation');
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-stale');
    assert.equal(await engine.authorizedFor(h.id), false);
  });

  test('D5 wins in the same batch: a possible ANSWER beside an unresolved LOCK AI is never held', async () => {
    const { engine, lock } = await setup();
    const d = await batch(engine, NB, [pg([...Q('Next to an uncertain lock?'), { text: 'LOCK AI', line: 3, confidence: 0.6 }])]);
    assert.equal(d.answers.length, 0);
    assert.equal(notesOf(d.notes, 'lock-unresolved').length, 1);
    assert.equal((await engine.ledger.list(['held'])).length, 0);
    assert.equal(await lock.pcLiftSuspension(owner.issue('lift-suspension')), 'lifted');
    for (const n of NOTEBOOKS) await engine.baseline({ notebook: n, pages: [pg([], 0, 5)] });
    const again = await batch(engine, NB, [pg([...Q('Next to an uncertain lock?'), { text: 'LOCK AI', line: 3, confidence: 0.6 }], 0, 6)]);
    assert.equal(again.answers.length, 0);
    assert.deepEqual(await engine.holds.list(), [], 'consumed, never held later');
  });

  test('a clean LOCK AI in the same batch wins too: the possible ANSWER is not held', async () => {
    const { engine } = await setup();
    const d = await batch(engine, NB, [pg([...Q('Next to a lock?'), { text: 'LOCK AI', line: 3 }])]);
    assert.equal(d.lock.locked, true);
    assert.equal((await engine.ledger.list(['held'])).length, 0);
  });

  test('a hold is temporary: after HOLD_TTL_MS it can no longer be confirmed, and the next pass ends it', async () => {
    const { engine } = await setup();
    const h = await holdOne(engine);
    tick(HOLD_TTL_MS + 1);
    assert.deepEqual(await engine.holds.list(), []);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'refused-stale');
    assert.equal((await engine.ledger.get(h.id))?.state, 'abandoned');
    const second = await holdOne(engine, 'Another question?', NB2);
    tick(HOLD_TTL_MS + 1);
    const d = await batch(engine, NB2, [pg(Q('Another question?'))]);
    assert.deepEqual(notesOf(d.notes, 'hold-ended'), [{ type: 'hold-ended', pageIndex: 0, reason: 'expired' }]);
    assert.equal((await engine.ledger.get(second.id))?.state, 'abandoned');
    assert.deepEqual(await engine.holds.list(), []);
  });

  test(`a confirmation is temporary: not carried out after CONFIRMATION_TTL_MS, also after a restart, and moving the clock back does not revive it`, async () => {
    const { engine, restart } = await setup();
    const h = await holdOne(engine);
    const t0 = clock;
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    tick(CONFIRMATION_TTL_MS + 1);
    assert.equal((await engine.holds.list())[0]?.state, 'held', 'shown as no longer confirmed');
    const d = await batch(restart(), NB, SAME());
    assert.equal(d.answers.length, 0);
    assert.deepEqual(notesOf(d.notes, 'confirmation-void'), [{ type: 'confirmation-void', pageIndex: 0, reason: 'expired' }]);
    clock = t0;
    assert.equal((await batch(engine, NB, SAME())).answers.length, 0, 'not revived');
    assert.equal((await engine.ledger.get(h.id))?.state, 'held', 'the hold itself remains');
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    assert.equal((await batch(engine, NB, SAME())).answers.length, 1);
  });

  test('a clock set back before the confirmation was made fails closed: it is never carried out', async () => {
    const { engine } = await setup();
    const h = await holdOne(engine);
    const t0 = clock;
    tick(60_000);
    assert.equal((await engine.holds.confirm(h.id, h.binding, confirmAction())).status, 'confirmed');
    clock = t0;
    const d = await batch(engine, NB, SAME());
    assert.equal(d.answers.length, 0);
    assert.deepEqual(notesOf(d.notes, 'confirmation-void'), [{ type: 'confirmation-void', pageIndex: 0, reason: 'expired' }]);
  });

  test('crash recovery ends a hold whose record is missing; a valid hold (confirmed or not) is kept', async () => {
    const { engine, store, restart } = await setup();
    const a = await holdOne(engine, 'Kept?', NB);
    const b = await holdOne(engine, 'Lost record?', NB2);
    const c = await holdOne(engine, 'Confirmed?', CONTROL);
    assert.equal((await engine.holds.confirm(c.id, c.binding, confirmAction())).status, 'confirmed');
    const keys = (await store.keys('activation')).filter((k) => k.startsWith('hold-') && k.includes(b.id));
    assert.equal(keys.length, 1);
    await store.delete('activation', keys[0]!);
    const after = restart();
    await after.recover();
    assert.equal((await after.ledger.get(a.id))?.state, 'held');
    assert.equal((await after.ledger.get(b.id))?.state, 'abandoned');
    assert.deepEqual((await after.holds.list()).map((h) => [h.id, h.state]).sort(), [[a.id, 'held'], [c.id, 'confirmed']].sort());
  });
});
