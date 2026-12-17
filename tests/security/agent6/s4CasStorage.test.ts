// Agent 6 S4-D / S4-E — cross-process storage protocol and learning-privacy acceptance tests.
//
// Target: Agent 4's compare-and-set PROTOCOL (src/study/casStorage.ts, b9eef59..4e74927). It is
// preparation code that runs against the PROPOSED K-1 VersionedStore interface; Agent 1 has not shipped
// a production VersionedStore at the S4 cutoff. These tests therefore verify the PROTOCOL only, over an
// Agent 6 synthetic store model written independently of Agent 4's own fixture (versionedModel.ts), so a
// shared modelling mistake cannot hide a defect. S6-G11 / G11b stay OPEN until the production-intended
// store itself passes these tests across real processes. Nothing here is a storage implementation.
//
// The synthetic model's guarantees (stated so no test claims more):
//   - compareAndSet is atomic per key (single-threaded JS: no await between check and write);
//   - "processes" are interleaved deterministically by pausing before a chosen compareAndSet;
//   - durability, fsync ordering and file-system crash semantics are NOT modelled.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs, openFinding } from './support.ts';

const CAS = 'src/study/casStorage.ts';
const S: any = await loadOptional(CAS);
// S7: Agent 4 batch 5 (S6-C05d fix) encodes LOGICAL keys ('meta.epoch') at the store boundary
// ('meta-pepoch'). The model's test helpers speak LOGICAL keys and translate with Agent 4's own
// encoder when it exists (identity at earlier heads), so pauses, corruption, loss and rollback
// still target the record the protocol actually uses. The model itself stores what it is given.
const CA: any = await loadOptional('src/study/contractAdapters.ts');
const toStore = (k: string): string => (typeof CA?.encodeStoreKey === 'function' ? CA.encodeStoreKey(k) : k);
const toLogical = (k: string): string => (typeof CA?.decodeStoreKey === 'function' ? (CA.decodeStoreKey(k) ?? k) : k);
const enc = new TextEncoder();
const dec = new TextDecoder();
type Ns = 'study' | 'learning-memory';
type Rec = { status: 'ok'; revision: number; value: Uint8Array } | { status: 'deleted'; revision: number } | { status: 'corrupt'; revision: number };

/** Agent 6 synthetic K-1 model: per-key revisions, tombstones, history, pauses, crash and fault injection. */
function a6Store() {
  const cur = new Map<string, Rec>();
  const history = new Map<string, Rec[]>();                 // every revision ever written (for rollback tests)
  const pauses: { match: (ns: Ns, k: string) => boolean; run: () => Promise<void> }[] = [];
  let down = false; let crashAfter = -1;
  const stats = { cas: 0, ok: 0, conflicts: 0, perKey: new Map<string, number>() };
  const id = (ns: Ns, k: string) => `${ns}/${k}`;
  const s = {
    limits: { maxValueBytes: 262_144, keyPattern: '^[A-Za-z0-9_.-]{1,128}$', retainedRevisions: 4 },
    async read(ns: Ns, k: string) { if (down) throw new Error('stopped'); return cur.get(id(ns, k)) ?? { status: 'absent' as const }; },
    async compareAndSet(ns: Ns, k: string, expected: number, value: Uint8Array | null) {
      const i = pauses.findIndex((p) => p.match(ns, toLogical(k)));
      if (i >= 0) { const [p] = pauses.splice(i, 1); await p!.run(); }
      if (down) throw new Error('stopped');
      if (crashAfter === 0) { down = true; throw new Error('stopped'); }
      if (crashAfter > 0) crashAfter--;
      stats.cas++; stats.perKey.set(id(ns, k), (stats.perKey.get(id(ns, k)) ?? 0) + 1);
      const c = cur.get(id(ns, k));
      const rev = c === undefined ? 0 : c.revision;
      if (rev !== expected) { stats.conflicts++; return false; }
      const next: Rec = value === null ? { status: 'deleted', revision: rev + 1 } : { status: 'ok', revision: rev + 1, value: value.slice() };
      cur.set(id(ns, k), next);
      history.set(id(ns, k), [...(history.get(id(ns, k)) ?? []), next]);
      stats.ok++;
      return true;
    },
    async keys(ns: Ns) { if (down) throw new Error('stopped'); return [...cur.entries()].filter(([k, v]) => k.startsWith(`${ns}/`) && v.status !== 'deleted').map(([k]) => k.slice(ns.length + 1)).sort(); },
  };
  return {
    s, stats, history,
    /** Live (non-tombstoned) bytes as text: what a reader of the store's current files could see. */
    live: () => [...cur.values()].filter((r) => r.status === 'ok').map((r) => dec.decode((r as any).value)).join('\n'),
    pauseBefore(match: (ns: Ns, k: string) => boolean, run: () => Promise<void>) { pauses.push({ match, run }); },
    corrupt(ns: Ns, k: string) { const c = cur.get(id(ns, toStore(k))); if (c) cur.set(id(ns, toStore(k)), { status: 'corrupt', revision: c.revision }); },
    drop(ns: Ns, k: string) { cur.delete(id(ns, toStore(k))); },                 // the key is physically lost
    restore(ns: Ns, k: string, r: Rec) { cur.set(id(ns, toStore(k)), r); },     // an older revision put back
    get: (ns: Ns, k: string) => cur.get(id(ns, toStore(k))),
    crashAfterWrites(n: number) { crashAfter = n; },
    restart() { down = false; crashAfter = -1; },
  };
}
function gate() { let open!: () => void; const p = new Promise<void>((r) => { open = r; }); return { p, open }; }
const card = (id: string, front: string) => ({ id, front, back: 'synthetic back' });
const SID = 's-0123456789abcdef';

async function ready(retries?: number) {
  const m = a6Store();
  const a = S.createCasLearningStore(m.s, retries === undefined ? {} : { retries });
  const b = S.createCasLearningStore(m.s, retries === undefined ? {} : { retries }); // "process B" over the same store
  await a.enable();
  return { m, a, b };
}

describe('S4-D CAS protocol: atomic writes, conflicts and lost updates (Agent 4 casStorage over an Agent 6 model)', () => {
  test('two processes adding cards concurrently keep both additions (G11b at protocol level)', needs(CAS), async () => {
    const { m, a, b } = await ready();
    const g = gate();
    const ta = await a.begin(); const tb = await b.begin();
    // Process A reads the deck, then pauses before its compare-and-set; B writes in between.
    m.pauseBefore((ns, k) => ns === 'study' && k.startsWith('deck.'), async () => { await g.p; });
    const pa = a.addCards('bio', [card('c1', 'A6-osmosis')], ta);
    await new Promise((r) => setImmediate(r));
    const rb = await b.addCards('bio', [card('c2', 'A6-mitosis')], tb);
    g.open();
    const ra = await pa;
    assert.deepEqual([ra, rb].sort(), ['written', 'written']);
    assert.ok(m.stats.conflicts >= 1, 'non-vacuity: the interleaving must have produced a real CAS conflict');
    assert.deepEqual((await a.readDeck('bio')).map((c: any) => c.id).sort(), ['c1', 'c2']);
  });

  test('negative control: a naive read-modify-write over the same model DOES lose an update', needs(CAS), async () => {
    const m = a6Store();
    const write = async (extra: string, pause?: Promise<void>) => {
      const r: any = await m.s.read('study', 'deck.bio');
      const cur = r.status === 'ok' ? JSON.parse(dec.decode(r.value)) : [];
      if (pause) await pause;
      const now: any = await m.s.read('study', 'deck.bio');                  // ignores the revision it started from
      await m.s.compareAndSet('study', 'deck.bio', now.status === 'absent' ? 0 : now.revision, enc.encode(JSON.stringify([...cur, extra])));
    };
    const g = gate();
    const p = write('x', g.p); await new Promise((r) => setImmediate(r));
    await write('y'); g.open(); await p;
    const r: any = await m.s.read('study', 'deck.bio');
    assert.deepEqual(JSON.parse(dec.decode(r.value)), ['x'], 'control: the naive writer should have lost "y"');
  });

  test('creation never replaces an existing or tombstoned record (putIfAbsent semantics)', needs(CAS), async () => {
    const { a, b } = await ready();
    const t = await a.begin();
    assert.equal(await a.createSession('bio', SID, { n: 1 }, t), 'created');
    assert.equal(await b.createSession('bio', SID, { n: 2 }, await b.begin()), 'exists');
    assert.deepEqual(await a.readSession('bio', SID), { n: 1 });
    await a.enable(); await a.deleteAll(); await a.enable();
    assert.notEqual(await a.createSession('bio', SID, { n: 3 }, await a.begin()), 'created', 'a tombstoned id was re-created');
  });

  test('conflict recovery is bounded: a permanently contended key gives up with "conflict"', needs(CAS), async () => {
    const { m, a } = await ready(2);
    const t = await a.begin();
    let n = 0;
    const real = m.s.compareAndSet;
    m.s.compareAndSet = async (ns: Ns, k: string, e: number, v: Uint8Array | null) => { if (toLogical(k).startsWith('deck.')) { n++; return false; } return real(ns, k, e, v); };
    assert.equal(await a.addCards('bio', [card('c1', 'x')], t), 'conflict');
    assert.equal(n, 3, 'retries must be bounded at retries + 1 attempts');
    m.s.compareAndSet = real;
    assert.equal(await a.addCards('bio', [card('c1', 'x')], t), 'written', 'control: an uncontended write succeeds');
  });

  test('a corrupt record is reported, never overwritten by an update, and still removable by deletion', needs(CAS), async () => {
    const { m, a } = await ready();
    const t = await a.begin();
    await a.createSession('bio', SID, { n: 1 }, t);
    m.corrupt('learning-memory', `session.bio.${SID}`);
    await assert.rejects(a.updateSession('bio', SID, () => ({ n: 2 }), t), (e: any) => e.code === 'STORAGE_CORRUPT');
    assert.equal(m.get('learning-memory', `session.bio.${SID}`)!.status, 'corrupt');
    await a.deleteAll();
    assert.equal(m.get('learning-memory', `session.bio.${SID}`)!.status, 'deleted');
  });

  test('a corrupt epoch record fails closed: no read returns data and no write succeeds', needs(CAS), async () => {
    const { m, a } = await ready();
    await a.deleteAll(); await a.enable();                            // creates the epoch record (epoch 1)
    const t = await a.begin();
    assert.equal(await a.addCards('bio', [card('c1', 'A6-secret-front')], t), 'written');
    assert.equal((await a.readDeck('bio')).length, 1, 'control: readable before the corruption');
    m.corrupt('learning-memory', 'meta.epoch');
    if (m.get('learning-memory', 'meta.epoch') === undefined) return assert.fail('non-vacuity: the epoch record must exist after a write');
    await assert.rejects(a.readDeck('bio'));
    await assert.rejects(a.addCards('bio', [card('c2', 'y')], t));
  });
});

describe('S4-D/E CAS protocol: deletion, stale writers, memory-off and crash recovery', () => {
  test('a stale writer (another process) that finishes after delete-all cannot make its data visible (G11 at protocol level)', needs(CAS), async () => {
    const { m, a, b } = await ready();
    const tb = await b.begin();
    const g = gate();
    m.pauseBefore((ns, k) => ns === 'learning-memory' && k.startsWith('session.'), async () => { await g.p; });
    const pb = b.createSession('bio', SID, { note: 'A6-STALE-MARK' }, tb);
    await new Promise((r) => setImmediate(r));
    await a.deleteAll();
    g.open();
    const rb = await pb;
    assert.notEqual(rb, 'created');
    await a.enable();
    assert.equal(await a.readSession('bio', SID), null);
    assert.deepEqual(await a.listSessions('bio'), []);
    await a.recover();
    assert.ok(!m.live().includes('A6-STALE-MARK'), 'stale data is still in a live record after recovery');
  });

  test('a write racing a memory-off switch is compensated: no new live data, earlier data untouched', needs(CAS), async () => {
    const { m, a, b } = await ready();
    await a.addCards('bio', [card('c0', 'A6-KEEP')], await a.begin());
    const tb = await b.begin();
    m.pauseBefore((ns, k) => ns === 'study' && k.startsWith('deck.'), async () => { await a.disable(); });
    const r = await b.addCards('bio', [card('c1', 'A6-RACE')], tb);
    assert.equal(r, 'disabled');
    assert.ok(!m.live().includes('A6-RACE'), 'the racing write is still live');
    assert.ok(m.live().includes('A6-KEEP'), 'compensation destroyed data written earlier');
  });

  test('with memory off, writes report "disabled" and store nothing; delete-all leaves no live content', needs(CAS), async () => {
    const { m, a } = await ready();
    const t = await a.begin();
    await a.addProfilePoints('bio', [{ topicId: 'A6-topic', day: 1, mastery: 0.5 }], t);
    await a.createSession('bio', SID, { note: 'A6-SESSION' }, t);
    assert.ok(m.live().includes('A6-topic') && m.live().includes('A6-SESSION'), 'non-vacuity');
    await a.disable({ deleteRecords: true });
    assert.equal(await a.isEnabled(), false);
    assert.equal(await a.createSession('bio', 's-fedcba9876543210', { note: 'A6-AFTER' }, await a.begin()), 'disabled');
    for (const mark of ['A6-topic', 'A6-SESSION', 'A6-AFTER']) assert.ok(!m.live().includes(mark), `${mark} is still live`);
  });

  test('a crash in the middle of delete-all hides every record at once and recovery removes the rest', needs(CAS), async () => {
    const { m, a } = await ready();
    const t = await a.begin();
    await a.addCards('bio', [card('c1', 'A6-CRASH-1')], t);
    await a.createSession('bio', SID, { note: 'A6-CRASH-2' }, t);
    m.crashAfterWrites(1);                                             // epoch bump succeeds, then the process dies
    await assert.rejects(a.deleteAll());
    m.restart();
    const c = S.createCasLearningStore(m.s);                           // restarted process
    assert.deepEqual(await c.readDeck('bio'), []);
    assert.equal(await c.readSession('bio', SID), null);
    assert.ok(m.live().includes('A6-CRASH-1'), 'non-vacuity: the crash must have left the bytes behind');
    await c.recover();
    for (const mark of ['A6-CRASH-1', 'A6-CRASH-2']) assert.ok(!m.live().includes(mark), `${mark} survived recovery`);
  });

  test('S6-G11c: a deletion epoch that goes MISSING after an interrupted deletion does not resurrect hidden records (independently verified fixed at Agent 4 959f9b6; failed at 47ec426)', needs(CAS), async () => {
    const { m, a } = await ready();
    await a.addCards('bio', [card('c1', 'A6-RESURRECT')], await a.begin());
    m.crashAfterWrites(1);
    await assert.rejects(a.deleteAll());                               // epoch 0 -> 1, deck left behind (hidden)
    m.restart();
    assert.deepEqual(await a.readDeck('bio'), [], 'precondition: hidden after the epoch bump');
    m.drop('learning-memory', 'meta.epoch');                           // T2: the epoch record is lost
    assert.deepEqual(await a.readDeck('bio'), [], 'deleted cards became visible again when the epoch record went missing');
  });

  test('S6-G11c: restoring an OLDER revision of the deletion epoch does not resurrect hidden records (independently verified fixed at Agent 4 959f9b6; failed at 47ec426)', needs(CAS), async () => {
    const { m, a } = await ready();
    await a.deleteAll(); await a.enable();                            // epoch 1 exists as a real record
    await a.addCards('bio', [card('c1', 'A6-ROLLBACK')], await a.begin());
    const older = m.get('learning-memory', 'meta.epoch')!;
    assert.equal(older.status, 'ok', 'non-vacuity: an older epoch revision must exist to roll back to');
    m.crashAfterWrites(1);
    await assert.rejects(a.deleteAll());
    m.restart();
    assert.deepEqual(await a.readDeck('bio'), [], 'precondition: hidden after the epoch bump');
    m.restore('learning-memory', 'meta.epoch', older);                // T1: epoch 2 -> 1
    assert.deepEqual(await a.readDeck('bio'), [], 'deleted cards became visible again after the epoch record was rolled back');
  });
});

describe('S4-E learning privacy: intentional flashcards vs automatic memory (C-S3-4)', () => {
  test('S6-G13: with automatic learning memory OFF, a flashcard the user creates on purpose can still be saved', openFinding('S6-G13', CAS), async () => {
    const { a } = await ready();
    await a.disable();
    const r = await a.addCards('bio', [card('c1', 'Deliberate card')], await a.begin());
    assert.equal(r, 'written', `an intentional flashcard was refused because automatic memory is off (${r})`);
  });

  test('S6-G13 opt-in (Agent 4 deckPolicy "intentional-allowed"): with memory OFF an intentional card is saved; an unmarked card and automatic signals are still refused', needs(CAS), async (t) => {
    const m = a6Store();
    try { S.createCasLearningStore(m.s, { deckPolicy: 'not-a-policy' }); t.skip('no deckPolicy option in this tree'); return; } catch { /* the option exists */ }
    const a = S.createCasLearningStore(m.s, { deckPolicy: 'intentional-allowed' });
    await a.enable(); await a.disable();
    assert.equal(await a.addCards('bio', [card('c1', 'Deliberate card')], await a.begin(), { intentional: true }), 'written');
    assert.equal(await a.addCards('bio', [card('c2', 'A6-AUTO-CARD')], await a.begin()), 'disabled', 'an unmarked card was saved while memory is off');
    assert.equal(await a.addProfilePoints('bio', [{ topicId: 't', day: 1, mastery: 0.2 }], await a.begin()), 'disabled');
    assert.equal(await a.createSession('bio', SID, {}, await a.begin()), 'disabled');
    assert.ok(!m.live().includes('A6-AUTO-CARD'));
  });

  test('control for S6-G13: automatic learning signals ARE refused while memory is off', needs(CAS), async () => {
    const { a } = await ready();
    await a.disable();
    assert.equal(await a.addProfilePoints('bio', [{ topicId: 't', day: 1, mastery: 0.2 }], await a.begin()), 'disabled');
    assert.equal(await a.createSession('bio', SID, {}, await a.begin()), 'disabled');
  });

  test('S6-C05d: every key the CAS protocol writes is valid under Agent 5\'s proposed key rule (integration) (independently verified fixed at Agent 4 959f9b6; failed at 47ec426)', needs(CAS), async () => {
    const PROPOSED = /^[a-z0-9][a-z0-9_-]{0,127}$/;                     // Agent 5 3821dcb proposal (C-S3-2)
    const { m, a } = await ready();
    const t = await a.begin();
    await a.addCards('bio', [card('c1', 'x')], t);
    await a.createSession('bio', SID, {}, t);
    await a.addProfilePoints('bio', [{ topicId: 't', day: 1, mastery: 0.1 }], t);
    const keys = [...(await m.s.keys('study')), ...(await m.s.keys('learning-memory'))];
    assert.ok(keys.length >= 4, 'non-vacuity');
    assert.deepEqual(keys.filter((k) => !PROPOSED.test(k)), [], 'keys refused by the proposed contract rule');
  });
});

describe('S5-E learning privacy: deletion across restarts, stale tokens and concurrent deletion', () => {
  test('a token issued before delete-all is refused after memory is re-enabled ("stale"), and its data is never live', needs(CAS), async () => {
    const { m, a, b } = await ready();
    const tb = await b.begin();                                         // process B prepared a write earlier
    await a.deleteAll();
    await a.enable();                                                   // the owner turns memory back on
    assert.equal(await b.addCards('bio', [card('c1', 'A6-PRE-TOKEN')], tb), 'stale');
    assert.equal(await b.createSession('bio', SID, { note: 'A6-PRE-TOKEN-2' }, tb), 'stale');
    assert.ok(!m.live().includes('A6-PRE-TOKEN'));
    assert.equal(await b.addCards('bio', [card('c2', 'A6-FRESH')], await b.begin()), 'written', 'control: a fresh token writes');
  });

  test('restart after a completed delete-all: a new process sees nothing, and new data does not revive the old', needs(CAS), async () => {
    const { m, a } = await ready();
    const t = await a.begin();
    await a.addCards('bio', [card('c1', 'A6-OLD-CARD')], t);
    await a.addProfilePoints('bio', [{ topicId: 'A6-OLD-TOPIC', day: 1, mastery: 0.4 }], t);
    await a.deleteAll(); await a.recover();
    const c = S.createCasLearningStore(m.s);                            // restarted process
    await c.enable();
    await c.addCards('bio', [card('c1', 'A6-NEW-CARD')], await c.begin());   // same card id as before
    assert.deepEqual((await c.readDeck('bio')).map((x: any) => x.front), ['A6-NEW-CARD']);
    assert.deepEqual(await c.readProfile('bio'), []);
    for (const mark of ['A6-OLD-CARD', 'A6-OLD-TOPIC']) assert.ok(!m.live().includes(mark), `${mark} is live again`);
  });

  test('two processes running delete-all at the same time leave no live content and terminate within a bounded number of writes', needs(CAS), async () => {
    const { m, a, b } = await ready();
    const t = await a.begin();
    await a.addCards('bio', [card('c1', 'A6-CONC-1')], t);
    await a.createSession('bio', SID, { note: 'A6-CONC-2' }, t);
    await a.addCards('chem', [card('c1', 'A6-CONC-3')], t);
    const before = m.stats.cas;
    const rs = await Promise.allSettled([a.deleteAll(), b.deleteAll()]);
    assert.ok(rs.some((r) => r.status === 'fulfilled'), `both deletions failed: ${JSON.stringify(rs)}`);
    await a.recover(); await b.recover();
    for (const mark of ['A6-CONC-1', 'A6-CONC-2', 'A6-CONC-3']) assert.ok(!m.live().includes(mark), `${mark} survived`);
    assert.ok(m.stats.cas - before < 60, `unbounded deletion writes: ${m.stats.cas - before}`);
  });
});
