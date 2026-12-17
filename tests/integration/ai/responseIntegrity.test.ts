// P1f section F (Agent 7 S-3): integrity of persisted response records. Agent 7 flipped the lowest
// bit of every byte of a stored record and loaded it back through the owner's public loader; P1e
// accepted 158 of 1,184 altered records. This file repeats that method against the sealed format and
// adds truncation, interrupted writes, identity/kind/version changes, invalid hashes, legacy records,
// schema damage, restart and the delivery outcome. Synthetic data only.
//
// SCOPE: the envelope detects ACCIDENTAL corruption. A writer with store access can recompute the
// hash; the last test documents that limit instead of hiding it.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { IdentitySource } from '../../../src/activation/index.ts';
import { createActivationEngine, createLockController, createRequestMutex, sha256Hex } from '../../../src/activation/index.ts';
import type { NotebookHandle, PrivateStore, Stroke } from '../../../src/contracts/index.ts';
import { createAnswerFlow, createChatbot, createDeliveryCoordinator, createResponseStore } from '../../../src/ai/index.ts';
import { openRecord, sealRecord } from '../../../src/ai/recordIntegrity.ts';
import type { SyntheticLine } from '../../../src/recognition/index.ts';
import { createSyntheticRecognizer, lineToBlock } from '../../../src/recognition/index.ts';
import { renderResponsePdf } from '../../../src/output/compose/index.ts';
import { createMemoryStore } from '../../mocks/memoryStore.ts';
import { createMockDevice } from '../../mocks/mockDevice.ts';
import { createStubLlm } from '../../mocks/stubLlm.ts';
import { JSON_REPLY, QUADRATIC } from '../../fixtures/recognition/synthetic.ts';

const IDENTITY: IdentitySource = { notebookKey: async (n) => `stable-key-${n}`, pageKey: async () => null };
const go = () => new AbortController().signal;
const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

function strokesFor(lines: readonly SyntheticLine[]): Stroke[] {
  return lines.map((l, i) => {
    const b = lineToBlock(l, i).bbox;
    const h = sha256Hex(`${l.text}|${l.line ?? i}`);
    return { points: [0, 1, 2, 3, 4, 5].map((k) => ({ x: b.x + 4 + k * 6 + (parseInt(h[k]!, 16) % 5), y: b.y + 6 + parseInt(h[k + 6]!, 16) * 2 })) };
  });
}

/** One composed (undelivered) response over a memory store, as the answer flow produces it. */
async function composed(store: PrivateStore = createMemoryStore()) {
  const device = createMockDevice([{ name: 'Synthetic Maths', folder: null, pages: [[]] }, { name: 'AI Control', folder: null, pages: [[]] }]);
  const entries = await device.listFolder(null);
  const maths = entries.find((e) => e.displayName === 'Synthetic Maths')!.handle;
  const control = entries.find((e) => e.displayName === 'AI Control')!.handle;
  const text = new Map<NotebookHandle, SyntheticLine[][]>([[maths, [[]]], [control, [[]]]]);
  const recognizer = createSyntheticRecognizer((p) => text.get(p.notebook)?.[p.pageIndex]);
  const lock = createLockController(store);
  const pageCount = { expectedPageCount: async (nb: NotebookHandle) => ({ count: Math.max(1, text.get(nb)?.length ?? 1), source: 'device-metadata' as const }) };
  const engine = createActivationEngine(store, lock, { aiControlNotebook: control, identity: IDENTITY, pageCount });
  const llm = createStubLlm(() => JSON_REPLY);
  const responses = createResponseStore(store);
  const flow = createAnswerFlow({ engine, recognizer, chatbot: createChatbot({ llm, timeoutMs: 2_000 }), llmName: llm.name, mutex: createRequestMutex(), responses, now: () => new Date('2026-12-15T10:00:00Z') });
  await lock.pcUnlock();
  const l = await lock.read();
  for (const nb of [maths, control]) assert.equal(await flow.baseline(nb, await device.exportPages(nb), go()), 'established');
  if (!l.locked) assert.equal(await engine.completeBaselineSweep(l.epoch, [maths, control]), true);
  text.get(maths)![0] = [...QUADRATIC];
  device.write('Synthetic Maths', 0, strokesFor(QUADRATIC));
  let r;
  for (const c of await device.pollChanges(go())) r = await flow.handle(c.notebook, await device.exportPages(c.notebook, go()), go());
  const key = r!.responses[0]!.requestKey;
  const rk = 'resp-' + key;
  const sealed = (await store.get('activation', rk))!;
  const delivery = () => createDeliveryCoordinator({ engine, responses: createResponseStore(store), port: device, render: renderResponsePdf });
  return { store, device, engine, responses, key, rk, sealed, delivery, response: r!.responses[0]! };
}

describe('S-3: sealed response records reject every accidental alteration', () => {
  test('Agent 7 method: flipping the lowest bit of EVERY byte is never accepted by the public loader', async () => {
    const w = await composed();
    assert.ok(w.sealed.length > 500, 'a realistic record');
    assert.deepEqual(await w.responses.load(w.key), w.response, 'positive control: the intact record loads');
    let accepted = 0;
    const problems = new Map<string, number>();
    for (let i = 0; i < w.sealed.length; i++) {
      const b = w.sealed.slice(); b[i]! ^= 1;
      await w.store.put('activation', w.rk, b);
      if ((await w.responses.load(w.key)) !== null) accepted++;
      const s = await w.responses.inspect!(w.key);
      assert.equal(s.state, 'corrupt', `byte ${i}`);
      if (s.state === 'corrupt') problems.set(s.problem, (problems.get(s.problem) ?? 0) + 1);
    }
    assert.equal(accepted, 0, `accepted ${accepted} of ${w.sealed.length} altered records`);
    assert.ok((problems.get('checksum') ?? 0) > 0 && (problems.get('header') ?? 0) > 0, JSON.stringify([...problems]));
  });

  test('negative control: the unsealed P1e layout accepts bit flips (the defect Agent 7 reported)', async () => {
    const w = await composed();
    const plain = enc(JSON.stringify(w.response));
    let accepted = 0;
    for (let i = 0; i < plain.length; i++) {
      const b = plain.slice(); b[i]! ^= 1;
      try { const v = JSON.parse(dec(b)); if (JSON.stringify(v) !== JSON.stringify(w.response)) accepted++; } catch { /* rejected */ }
    }
    assert.ok(accepted > 0, 'without a checksum, many flips still parse to a different record');
  });

  test('truncation at every length and an interrupted (partial) write are rejected', async () => {
    const w = await composed();
    for (let n = 0; n < w.sealed.length; n += 7) {
      await w.store.put('activation', w.rk, w.sealed.subarray(0, n));
      assert.equal(await w.responses.load(w.key), null, `length ${n}`);
    }
    await w.store.put('activation', w.rk, w.sealed.subarray(0, w.sealed.length - 1));
    assert.deepEqual(await w.responses.inspect!(w.key), { state: 'corrupt', problem: 'truncated', bytes: w.sealed.length - 1 });
    const padded = new Uint8Array(w.sealed.length + 1); padded.set(w.sealed);
    await w.store.put('activation', w.rk, padded);
    assert.equal(await w.responses.load(w.key), null, 'trailing bytes are as wrong as missing ones');
  });

  test('changed key, kind, envelope version, invalid hash text and changed request identity are each named', async () => {
    const w = await composed();
    const nl = w.sealed.indexOf(0x0a);
    const header = JSON.parse(dec(w.sealed.subarray(0, nl)));
    const body = w.sealed.subarray(nl + 1);
    const withHeader = (h: object) => { const x = enc(JSON.stringify(h) + '\n'); const o = new Uint8Array(x.length + body.length); o.set(x); o.set(body, x.length); return o; };
    const cases: [string, Uint8Array][] = [
      ['identity', withHeader({ ...header, key: 'resp-act-v2-' + '0'.repeat(64) })],
      ['kind', withHeader({ ...header, kind: 'ai-study' })],
      ['unsupported-version', withHeader({ ...header, env: 2 })],
      ['checksum', withHeader({ ...header, sha256: 'Z'.repeat(64) })],
      ['checksum', withHeader({ ...header, sha256: '0'.repeat(64) })],
      ['header', withHeader({ ...header, extra: 1 })],
      ['truncated', withHeader({ ...header, len: header.len + 1 })],
    ];
    for (const [problem, bytes] of cases) {
      await w.store.put('activation', w.rk, bytes);
      const s = await w.responses.inspect!(w.key);
      assert.equal(s.state === 'corrupt' && s.problem, problem, problem);
      assert.equal(await w.responses.load(w.key), null);
    }
    // A record of ANOTHER request copied under this key (correctly sealed for its own key): identity.
    const other = { ...w.response, requestKey: 'act-v2-' + 'f'.repeat(64) };
    await w.store.put('activation', w.rk, sealRecord('ai-response', 'resp-' + other.requestKey, other));
    assert.equal((await w.responses.inspect!(w.key) as { problem?: string }).problem, 'identity');
    // Resealed under THIS key but carrying another request's identity inside: schema.
    await w.store.put('activation', w.rk, sealRecord('ai-response', w.rk, other));
    assert.equal((await w.responses.inspect!(w.key) as { problem?: string }).problem, 'schema');
  });

  test('corrupted provenance, unsupported fields and damaged composition fail the schema even with a valid seal', async () => {
    const w = await composed();
    const r = w.response as unknown as Record<string, any>;
    const variants: Record<string, unknown>[] = [
      { ...r, provenance: { ...r.provenance, recognition: 42 } },
      { ...r, provenance: { ...r.provenance, authorizedBy: 'anyone' } },
      { ...r, schema: 99 },
      { ...r, blocks: [...r.blocks, { type: 'script', text: 'x' }] },
      { ...r, blocks: [{ type: 'heading' }] },
      { ...r, blocks: 'not blocks' },
      { ...r, title: 7 },
    ];
    for (const v of variants) {
      await w.store.put('activation', w.rk, sealRecord('ai-response', w.rk, v));
      assert.equal(await w.responses.load(w.key), null, JSON.stringify(Object.keys(v)));
    }
    await assert.rejects(w.responses.save(variants[0] as never), TypeError, 'an invalid record is never written');
  });

  test('a pre-P1f (unsealed) record is not trusted: legacy-unverified, never rendered', async () => {
    const w = await composed();
    await w.store.put('activation', w.rk, enc(JSON.stringify(w.response)));
    assert.deepEqual(await w.responses.inspect!(w.key), { state: 'corrupt', problem: 'legacy-unverified', bytes: enc(JSON.stringify(w.response)).length });
    assert.equal(openRecord(null, 'ai-response', w.rk).ok, false);
  });
});

describe('S-3: delivery routes a corrupt record to the owner, with content-free evidence', () => {
  test('bit-flipped record: needs-owner, nothing rendered or uploaded, record kept, evidence without content', async () => {
    const w = await composed();
    const b = w.sealed.slice(); b[b.length - 20]! ^= 1;
    await w.store.put('activation', w.rk, b);
    let rendered = 0;
    const d = createDeliveryCoordinator({ engine: w.engine, responses: w.responses, port: w.device, render: (x) => { rendered++; return renderResponsePdf(x); } });
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['needs-owner']);
    assert.equal(rendered, 0);
    assert.equal(w.device.uploads.length, 0);
    assert.deepEqual(await w.store.get('activation', w.rk), b, 'the damaged record is kept as evidence, not deleted');
    const ev = await d.evidence(w.key);
    assert.equal(ev?.reason, 'response-corrupt');
    assert.equal(ev?.problem, 'checksum');
    const s = JSON.stringify(ev);
    for (const t of ['Quadratic', 'factor', 'Hint', w.response.title]) assert.ok(!s.includes(t), `evidence must not carry ${t}`);
    // Further passes do not retry and do not upload.
    for (let i = 0; i < 3; i++) await d.deliverPending(go());
    assert.equal(w.device.uploads.length, 0);
  });

  test('missing record: needs-owner (response-missing), not a regeneration', async () => {
    const w = await composed();
    await w.store.delete('activation', w.rk);
    const d = w.delivery();
    assert.deepEqual((await d.deliverPending(go())).map((x) => x.status), ['needs-owner']);
    assert.equal((await d.evidence(w.key))?.reason, 'response-missing');
    assert.equal(w.device.uploads.length, 0);
  });

  test('restart: a new store and coordinator over the same bytes reach the same decision; an intact record still delivers', async () => {
    const w = await composed();
    const b = w.sealed.slice(); b[3]! ^= 1;
    await w.store.put('activation', w.rk, b);
    assert.deepEqual((await w.delivery().deliverPending(go())).map((x) => x.status), ['needs-owner']);
    assert.deepEqual((await w.delivery().deliverPending(go())).map((x) => x.status), ['needs-owner'], 'still parked with the owner after restart (reported, never retried)');
    assert.equal(w.device.uploads.length, 0);

    const ok = await composed();
    assert.deepEqual((await ok.delivery().deliverPending(go())).map((x) => x.status), ['delivered'], 'positive control');
    assert.equal(ok.device.uploads.length, 1);
  });

  test('LIMIT (documented, not hidden): a writer who recomputes the hash passes the seal; the schema is the only further check', async () => {
    const w = await composed();
    const forged = { ...w.response, title: w.response.title + ' (altered)' };
    await w.store.put('activation', w.rk, sealRecord('ai-response', w.rk, forged));
    const loaded = await w.responses.load(w.key);
    assert.ok(loaded !== null && loaded.title.endsWith('(altered)'), 'a checksum is not a signature; tamper resistance needs a key outside the store (owner decision)');
  });
});
