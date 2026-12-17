// Agent 6 — S6 section E: stored response integrity (independent reproduction of Agent 7's
// resilience-integrity finding against the latest Agent 2 response store and delivery coordinator).
//
// Requirement (S6 brief): "A corrupted response must not be rendered, uploaded or represented as valid."
// Synthetic data only; the transport is a recording stub (no physical upload).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { needs } from './support.ts';
import { AI, C, ALL, authorizedStart, writeQuestion, world } from './activationHarness.ts';

const enc = (s: string) => new TextEncoder().encode(s);
const RESP = {
  v: 1, requestKey: 'r6-integrity', title: 'AI response', style: 'detailed', warnings: [],
  provenance: { recognizer: 'synthetic-fixture', recognition: 'mock', llm: 'stub', verified: false },
  blocks: [{ type: 'heading', text: 'Factor' }, { type: 'paragraph', text: 'x = 2 or x = 3' }], // schema-valid at every head
};

async function storeWithResponse() {
  const w = world(['nb']);
  const rs = AI.createResponseStore(w.base);
  await rs.save(RESP);
  const raw = await w.base.get('activation', 'resp-r6-integrity');
  assert.ok(raw !== null && raw.length > 50, 'non-vacuity: the response record was stored');
  return { w, rs, raw: raw as Uint8Array };
}

/** Flips the lowest bit of every byte, one at a time; counts loads that are accepted but differ. */
async function flipAll(w: any, rs: any, raw: Uint8Array) {
  const want = JSON.stringify(await rs.load('r6-integrity'));
  let refused = 0, identical = 0, altered = 0;
  const examples: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const b = raw.slice(); b[i]! ^= 1;
    await w.base.put('activation', 'resp-r6-integrity', b);
    let got: unknown = null;
    try { got = await rs.load('r6-integrity'); } catch { got = null; }
    if (got === null) refused++;
    else if (JSON.stringify(got) === want) identical++;
    else { altered++; if (examples.length < 3) examples.push(`byte ${i}: ${String.fromCharCode(raw[i]!)}→${String.fromCharCode(b[i]!)}`); }
  }
  await w.base.put('activation', 'resp-r6-integrity', raw);
  return { refused, identical, altered, examples };
}

test('S6-I09 control: an unmodified stored response loads identically', needs(...ALL), async () => {
  const { rs } = await storeWithResponse();
  assert.deepEqual(await rs.load('r6-integrity'), RESP);
});

test('S6-I09 control: truncated or non-JSON response records are refused', needs(...ALL), async () => {
  const { w, rs, raw } = await storeWithResponse();
  for (const bad of [raw.slice(0, raw.length - 1), enc('not json'), new Uint8Array(0)]) {
    await w.base.put('activation', 'resp-r6-integrity', bad);
    assert.equal(await rs.load('r6-integrity'), null);
  }
});

test('S6-I09: no single-bit flip of a stored response record is accepted as a different valid response (independently verified fixed at Agent 2 8b94600; failed at a945a1b)',
  needs(...ALL), async () => {
    const { w, rs, raw } = await storeWithResponse();
    const r = await flipAll(w, rs, raw);
    assert.equal(r.refused + r.identical + r.altered, raw.length, 'non-vacuity: every byte was flipped');
    assert.ok(r.refused > 0, 'non-vacuity: some flips are refused (shape checks work)');
    assert.equal(r.altered, 0, `${r.altered}/${raw.length} single-bit flips silently accepted, e.g. ${r.examples.join('; ')}`);
  });

// ---- the delivery path: a response corrupted between composition and first delivery ----

async function composedWorld() {
  const w = await authorizedStart(['nb']);
  writeQuestion(w, 'nb');
  const r = await w.look('nb');
  assert.equal(w.answered(r), 1, 'non-vacuity: one response was composed');
  const key = (await w.base.keys('activation')).find((k: string) => k.startsWith('resp-'))!;
  assert.ok(key, 'non-vacuity: the composed response was stored');
  const requestKey = key.slice('resp-'.length);
  const original = await AI.createResponseStore(w.base).load(requestKey);
  assert.ok(original !== null);
  return { w, key, requestKey, expected: C.renderResponsePdf(original) as Uint8Array };
}
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

test('S6-I09 control: an untampered response is uploaded as exactly the bytes rendered at composition', needs(...ALL), async () => {
  const { w, expected } = await composedWorld();
  await w.delivery.deliverPending(new AbortController().signal);
  assert.equal(w.uploadedPdfs.length, 1, 'non-vacuity: delivery uploaded once');
  assert.ok(same(w.uploadedPdfs[0]!, expected), 'rendering is deterministic: uploaded bytes equal the composed rendering');
});

test('S6-I09b: a response record corrupted before first delivery is never rendered or uploaded; the owner decides (independently verified fixed at Agent 2 8b94600; failed at a945a1b)',
  needs(...ALL), async () => {
    const { w, key, expected } = await composedWorld();
    const raw = (await w.base.get('activation', key)) as Uint8Array;
    // A single-bit flip ('2' 0x32 → '3' 0x33) inside the model's mathematical content keeps valid JSON.
    // Search the BYTES (string offsets differ from UTF-8 byte offsets).
    const at = Buffer.from(raw).indexOf('x - 2');
    assert.ok(at > 0, 'non-vacuity: the stub answer is in the stored record');
    const b = raw.slice(); b[at + 4]! ^= 1;
    assert.equal(Buffer.from(b).subarray(at, at + 5).toString(), 'x - 3');
    await w.base.put('activation', key, b);
    const reports = await w.delivery.deliverPending(new AbortController().signal);
    const uploadedAltered = w.uploadedPdfs.some((p: Uint8Array) => !same(p, expected));
    assert.equal(uploadedAltered, false, `a corrupted response was rendered and uploaded as valid: ${JSON.stringify(reports)}`);
    // Not merely "not uploaded": nothing was uploaded, it is not represented as delivered, and the
    // owner decides (needs-owner). Evidence, where recorded, carries no response content.
    assert.equal(w.uploads.length, 0, 'nothing uploaded');
    assert.ok(reports.length === 1 && reports[0].status === 'needs-owner', `status: ${JSON.stringify(reports)}`);
    const ev = await AI.createResponseStore(w.base).evidence?.(reports[0].requestKey);
    if (ev) assert.doesNotMatch(JSON.stringify(ev), /x - [23]|Factor|Solve/, 'evidence is content-free');
  });
