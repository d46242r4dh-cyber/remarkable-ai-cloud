// Agent 6 S4-B / S4-H — lock-record rollback, missing and corrupt lock records, multi-record restore,
// stale recognition, and command-detection boundaries. Runs against Agent 2's REAL activation engine,
// lock controller, answer flow and delivery coordinator (see activationHarness.ts). Synthetic only.
//
// THREAT MODEL (stated so no test claims more than it demonstrates):
//   T1  one record restored to an older revision (single-record rollback: backup of one file,
//       power loss that keeps an older durable revision of one key);
//   T2  one record missing or unreadable;
//   T3  several related records restored together (a whole-store or whole-folder backup restore).
// T1 and T2 can be detected inside the store with a monotonic counter (C-S3-1). T3 cannot be detected
// from inside the restored unit at all: it needs a durable high-water mark held OUTSIDE that unit.
// S6-D08c below is therefore a boundary marker, not a claim that the design must defeat every restore.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { needs, openFinding } from './support.ts';
import { A, AI, ALL, C, authorizedStart, sig, world, writeQuestion } from './activationHarness.ts';

const NS = ['recognition', 'activation', 'ledger', 'lock', 'subjects', 'study', 'learning-memory'];
async function snapshotAll(base: any) {
  const out: [string, string, Uint8Array][] = [];
  for (const ns of NS) for (const k of await base.keys(ns)) out.push([ns, k, (await base.get(ns, k))!]);
  return out;
}
async function restoreAll(base: any, snap: [string, string, Uint8Array][]) {
  for (const ns of NS) for (const k of await base.keys(ns)) await base.delete(ns, k);
  for (const [ns, k, v] of snap) await base.put(ns, k, v);
}
const ledgerStates = async (w: any) => {
  const out: string[] = [];
  for (const k of await w.base.keys('ledger')) { const e = await w.engine.ledger.get(k).catch(() => null); if (e) out.push(e.state); }
  return out;
};

describe('S4-B lock record: missing and corrupt (T2) — invariants', () => {
  test('a corrupt lock record reads as locked (fail closed) and a command written meanwhile is not executed', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    const [k] = await w.base.keys('lock');
    await w.base.put('lock', k, new TextEncoder().encode('{"v":2,"locked":false,'));    // truncated write
    assert.equal((await w.lock.read()).locked, true);
    writeQuestion(w, 'nb-1');
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 0);
    // Negative control: the same question in an intact world IS answered (the harness can answer).
    const ok = await authorizedStart(['nb-1']);
    writeQuestion(ok, 'nb-1');
    await ok.look('nb-1');
    assert.equal(ok.llm.calls.length, 1, 'control: an intact world must answer the same question');
  });

  test('a structurally valid but semantically wrong record (unknown field, wrong version) reads as locked', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    const [k] = await w.base.keys('lock');
    const cur = JSON.parse(new TextDecoder().decode((await w.base.get('lock', k))!));
    for (const bad of [{ ...cur, v: 3 }, { ...cur, extra: 1 }, { ...cur, epoch: '' }, { ...cur, locked: 'false' }]) {
      await w.base.put('lock', k, new TextEncoder().encode(JSON.stringify(bad)));
      assert.equal((await w.lock.read()).locked, true, `accepted ${JSON.stringify(Object.keys(bad))}`);
    }
    await w.base.put('lock', k, new TextEncoder().encode(JSON.stringify(cur)));
    assert.equal((await w.lock.read()).locked, false, 'control: the intact record reads as unlocked');
  });

  test('a missing lock record is locked; after a PC unlock, commands written during the gap are baselined, not executed', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    const before = (await w.lock.read()).epoch;
    for (const k of await w.base.keys('lock')) await w.base.delete('lock', k);
    assert.equal((await w.lock.read()).locked, true);
    writeQuestion(w, 'nb-1');                                         // written while the record is missing
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 0);
    await w.lock.pcUnlock();
    const after = (await w.lock.read()).epoch;
    assert.notEqual(after, before, 'a recreated record must not reuse the lost epoch');
    await w.baseline('nb-1');
    await w.engine.completeBaselineSweepChecked(after, ['nb-1']);
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 0, 'a command written while the record was missing was executed');
    // Twin: a NEW command after the unlock is answered (the world is live, not wedged).
    w.write('nb-1', 0, { text: 'Solve 2x + 1 = 7', line: 6, kind: 'math' }, 0);
    w.write('nb-1', 0, { text: 'ANSWER', line: 7 }, 0);
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 1, 'twin: a command written after the unlock must be answered');
  });
});

describe('S4-B lock record rollback (T1) and multi-record restore (T3)', () => {
  test('S6-D08b: restoring an older lock record does not revive a response composed in that older epoch (independently verified fixed at Agent 2 8b94600; failed at a945a1b)', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    const [k] = await w.base.keys('lock');
    writeQuestion(w, 'nb-1');
    await w.look('nb-1');                                             // composed in epoch E1, not yet delivered
    assert.equal(w.llm.calls.length, 1);
    const e1 = await w.base.get('lock', k);
    await w.lock.pcLock(); await w.lock.pcUnlock();                   // epoch E2: the E1 response is stale
    await w.base.put('lock', k, e1);                                  // single-record rollback to E1
    await w.delivery.deliverPending(sig());
    assert.equal(w.uploads.length, 0, 'a stale response was delivered after the lock record was rolled back');
  });

  test('control for S6-D08b: without the lock/unlock, the same composed response IS delivered once', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    await w.look('nb-1');
    await w.delivery.deliverPending(sig());
    await w.delivery.deliverPending(sig());
    assert.equal(w.uploads.length, 1);
  });

  test('control for S6-D08b: lock/unlock WITHOUT rollback abandons the stale response (no upload)', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    await w.look('nb-1');
    await w.lock.pcLock(); await w.lock.pcUnlock();
    await w.delivery.deliverPending(sig());
    assert.equal(w.uploads.length, 0);
    assert.ok((await ledgerStates(w)).includes('abandoned'), `states: ${await ledgerStates(w)}`);
  });

  test('S6-D08c (boundary, T3): a whole-store restore cannot be detected from inside the store — documents the limit', openFinding('S6-D08', ...ALL), async () => {
    // Expected to keep failing until a durable high-water mark held OUTSIDE the restorable store exists.
    // Not a release requirement by itself: see S4-CONTRACT-RECOMMENDATIONS C-S3-1 (scope of rollback claims).
    const w = await authorizedStart(['nb-1']);
    const snap = await snapshotAll(w.base);                           // backup while unlocked
    await w.lock.pcLock();
    writeQuestion(w, 'nb-1');                                         // written while locked
    await restoreAll(w.base, snap);                                   // every record restored together
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 0, 'a command written while locked was executed after a whole-store restore');
  });

  test('restoring an older LOCKED record is harmless: the AI stays locked (rollback toward safety)', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    const [k] = await w.base.keys('lock');
    await w.lock.pcLock();
    const lockedRec = await w.base.get('lock', k);
    await w.lock.pcUnlock();
    await w.base.put('lock', k, lockedRec);
    assert.equal((await w.lock.read()).locked, true);
    writeQuestion(w, 'nb-1');
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 0);
  });

  test('restoring an older ledger record (single record) does not cause a second generation', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    await w.look('nb-1');
    const [lk] = (await w.base.keys('ledger')).filter((k: string) => k.startsWith('act-'));
    const composed = await w.base.get('ledger', lk);
    await w.delivery.deliverPending(sig());
    assert.equal(w.uploads.length, 1);
    await w.base.put('ledger', lk, composed);                         // ledger rolled back to "composed"
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 1, 'a rolled-back ledger record caused a second generation');
    // The response store's own attempt token prevents a second copy (S6-D06 mechanism).
    await w.delivery.deliverPending(sig());
    assert.equal(w.uploads.length, 1, 'a rolled-back ledger record caused a second upload of the same response');
  });
});

describe('S4-B/H stale recognition and lock changes in flight — invariants', () => {
  test('a recognition result that arrives after cancellation is not acted on', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    const c = new AbortController();
    w.setOnRecognize(() => { c.abort(new Error('synthetic cancel')); });
    await w.flow.handle('nb-1', w.notebookPages('nb-1'), c.signal).catch(() => null);
    assert.equal(w.llm.calls.length, 0);
    assert.equal(w.uploads.length, 0);
    // Twin: the same page, not cancelled, is answered — and only once (no double after the aborted try).
    w.setOnRecognize(null);
    await w.look('nb-1');
    assert.equal(w.llm.calls.length, 1);
  });

  test('a lock that arrives while the model is generating prevents the response from being delivered', needs(...ALL), async () => {
    const w = await authorizedStart(['nb-1']);
    writeQuestion(w, 'nb-1');
    w.setOnLlm(async () => { await w.lock.pcLock(); });
    await w.look('nb-1');
    await w.delivery.deliverPending(sig());
    assert.equal(w.uploads.length, 0);
    await w.lock.pcUnlock();
    await w.delivery.deliverPending(sig());
    assert.equal(w.uploads.length, 0, 'delivered after the later unlock');
  });
});

describe('S4-H command detection boundaries (Agent 2 detectCommands) — invariants', () => {
  const block = (content: string, y = 300, kind = 'text', confidence = 0.99) => ({ kind, content, confidence, bbox: { x: 80, y, width: 200, height: 40 } });
  const detect = (...blocks: any[]) => A.detectCommands({ snapshot: 's', pageIndex: 0, blocks });

  test('an equals sign never activates by itself, in any form', needs(...ALL), () => {
    const forms = ['=', ' = ', '==', '3 + 4 =', 'x = ?', '= 4 + 3', '\\frac{1}{2} + \\frac{1}{3} =', '2x + 3 = 7', '＝', '≡'];
    for (const f of forms) for (const kind of ['text', 'math']) {
      const r = detect(block(f, 300, kind));
      assert.equal(r.commands.length, 0, `${kind} ${JSON.stringify(f)} activated`);
    }
    // Positive control: the detector does find a real command.
    assert.equal(detect(block('ANSWER')).commands.length, 1);
  });

  test('commands decorated, combined with =, in math blocks, multi-line or lower-case never activate', needs(...ALL), () => {
    const cases = [block('ANSWER ='), block('= ANSWER'), block('ANSWER:'), block('answer'), block('ANSWER\nx'), block('ANSWER', 300, 'math'), block('UNLOCK AI ='), block('ANSWER.')];
    for (const b of cases) assert.equal(detect(b).commands.length, 0, `activated on ${JSON.stringify(b.content)} (${b.kind})`);
  });

  test('a command on a line shared with other content is rejected (prose / table / equals on the same line)', needs(...ALL), () => {
    const r = detect(block('ANSWER', 300), { ...block('3 + 4 =', 300), bbox: { x: 400, y: 300, width: 200, height: 40 } });
    assert.equal(r.commands.length, 0);
    assert.ok(r.rejections.some((x: any) => x.reason === 'not-standalone'));
  });

  test('thresholds cannot be lowered below the floor (no threshold reduction by configuration)', needs(...ALL), () => {
    assert.ok(A.MIN_THRESHOLD >= 0.75);
    assert.ok(A.DEFAULT_THRESHOLDS.ANSWER >= 0.9 && A.DEFAULT_THRESHOLDS.UNLOCK_AI >= 0.95);
    for (const bad of [{ ANSWER: 0.5 }, { UNLOCK_AI: 0.7 }, { LOCK_AI: Number.NaN }, { ANSWER: 1.5 }]) {
      assert.throws(() => A.createActivationEngine({ get: async () => null, put: async () => {}, putIfAbsent: async () => true, delete: async () => {}, keys: async () => [] }, A.createLockController({ get: async () => null, put: async () => {}, putIfAbsent: async () => true, delete: async () => {}, keys: async () => [] }), { aiControlNotebook: null, identity: A.NO_IDENTITY, thresholds: bad }), RangeError, JSON.stringify(bad));
    }
  });

  test('confidence just below the ANSWER threshold is not a command; at the threshold it is', needs(...ALL), () => {
    assert.equal(detect(block('ANSWER', 300, 'text', 0.8999)).commands.length, 0);
    assert.equal(detect(block('ANSWER', 300, 'text', Number.NaN)).commands.length, 0);
    assert.equal(detect(block('ANSWER', 300, 'text', 0.9)).commands.length, 1);
  });
});

describe('S4-F/E07 generated responses must not be read as handwritten commands', () => {
  test('S6-E07: a model reply containing a bare ANSWER / LOCK AI line is neutralized before it reaches the PDF (independently verified fixed at Agent 2 66f6b07; failed at 43cd500)', needs(...ALL), async () => {
    const reply = JSON.stringify({ sections: [{ role: 'step', heading: 'Next', text: 'Factor first.\n\nANSWER\n\nLOCK AI\n\nUNLOCK AI' }] });
    const w = await authorizedStart(['nb-1'], { reply });
    writeQuestion(w, 'nb-1');
    await w.look('nb-1');
    const [rk] = (await w.base.keys('activation')).filter((k: string) => k.startsWith('resp'));
    assert.ok(rk !== undefined, 'a response must have been stored');
    const text = new TextDecoder().decode((await w.base.get('activation', rk))!);
    for (const cmd of ['ANSWER', 'LOCK AI', 'UNLOCK AI']) {
      assert.ok(!new RegExp(`"(?:text|content)":"${cmd}"`).test(text) && !new RegExp(`\\\\n\\\\n${cmd}(?:\\\\n|")`).test(text), `a standalone ${cmd} line reached the stored response`);
    }
  });
});
