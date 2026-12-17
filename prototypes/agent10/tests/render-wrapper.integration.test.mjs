// Agent 10 render wrapper against Agent 2's REAL renderer, command detector and delivery coordinator, driven through
// Agent 9's reliability harness. Skips unless AGENT10_TREE names a tree that holds both (for example a scratch merge).
//   AGENT10_TREE=<tree> node --test prototypes/agent10/tests/render-wrapper.integration.test.mjs
// Synthetic data only: the harness's mock device, stub model and synthetic recognizer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { present } from '../interface/present.mjs';
import { checkPresentation, createPresentedRender, inspectPresentation } from '../interface/render-wrapper.mjs';

const TREE = process.env.AGENT10_TREE;
const skip = TREE && existsSync(join(TREE, 'tests/reliability/agent9/harness.ts')) && existsSync(join(TREE, 'src/ai/delivery.ts'))
  ? false : 'set AGENT10_TREE to a tree with Agent 2 and Agent 9';
const load = (rel) => import(pathToFileURL(join(TREE, rel)).href);
const live = () => new AbortController().signal;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const pdfText = (b) => [...Buffer.from(b).toString('latin1').matchAll(/\(((?:\\.|[^\\)])*)\)\s*Tj/g)].map((m) => m[1]).join(' ').replace(/\s+/g, ' ');
const WITHHELD = 'Part of this response is not shown';

async function rig(script = ['ok']) {
  const H = await load('tests/reliability/agent9/harness.ts');
  const F = await load('tests/reliability/agent9/faults.ts');
  const C = H.a2.COMPOSE;
  const wrapped = createPresentedRender(C.renderResponsePdf, { commandLine: C.commandLine });
  return { H, F, C, wrapped, port: F.scriptedUploadPort(script) };
}

async function composed(h, H) {
  h.setPage(h.nbA, 0, H.Q());
  await h.handle(h.nbA);
  const [entry] = await h.ledger(['composed']);
  return { key: entry.key, response: await h.responses.load(entry.key) };
}

test('Agent 2\'s command detector finds no command in anything the adapter prints; the old P3 heading would have been one', { skip }, async () => {
  const { H, C } = await rig();
  const h = await H.harness({});
  const { response } = await composed(h, H);
  const i = inspectPresentation(response, { commandLine: C.commandLine });
  assert.deepEqual(i.violations, []);
  assert.ok(i.printed.blocks.some((b) => b.type === 'heading' && b.text === 'The answer'));
  // What the first version of P3 printed ("Answer") is an ANSWER command to Agent 2: the check refuses it, and Agent 2's
  // own output check withholds the block.
  const old = { ...i.presented, blocks: i.presented.blocks.map((b) => (b.text === 'The answer' ? { ...b, text: 'Answer' } : b)) };
  assert.ok(checkPresentation(response, old, i.changes, { commandLine: C.commandLine }).some((v) => v.startsWith('I7')));
  assert.ok(pdfText(C.renderResponsePdf(old)).includes(WITHHELD));
  assert.ok(!pdfText(createPresentedRender(C.renderResponsePdf, { commandLine: C.commandLine })(response)).includes(WITHHELD));
});

test('a fresh request is delivered with the presented bytes; the stored response and its key are unchanged', { skip }, async () => {
  const { H, C, wrapped, port } = await rig(['ok']);
  const h = await H.harness({ port, render: wrapped });
  const { key, response } = await composed(h, H);
  const before = JSON.stringify(response);
  const [report] = await h.delivery.deliverPending(live());
  assert.equal(report.status, 'delivered');
  assert.equal(port.onDevice.length, 1);
  const sent = port.onDevice[0];
  assert.equal(sent.requestKey, key);
  assert.equal(sha(sent.pdf), sha(wrapped(response)));
  assert.notEqual(sha(sent.pdf), sha(C.renderResponsePdf(response)));
  assert.equal(JSON.stringify(response), before);
  const text = pdfText(sent.pdf);
  assert.ok(text.includes('The answer') && !text.includes('the command word') && !text.includes(WITHHELD));
});

test('deterministic: the same response gives the same bytes, also after a restart; present(present(r)) is present(r)', { skip }, async () => {
  const { H, wrapped } = await rig();
  const h = await H.harness({});
  const { response } = await composed(h, H);
  const a = wrapped(response);
  h.restart();
  const b = wrapped(JSON.parse(JSON.stringify(response)));
  assert.equal(sha(a), sha(b));
  const once = present(response).response;
  assert.deepEqual(present(once).response, once);
});

test('recovery: a failed first upload and a restart reuse the persisted bytes; one document on the device', { skip }, async () => {
  const { H, wrapped, port } = await rig(['unavailable-not-sent', 'ok']);
  const h = await H.harness({ port, render: wrapped });
  const { key, response } = await composed(h, H);
  assert.equal((await h.delivery.deliverPending(live()))[0].status, 'retry-later');
  const persisted = await h.responses.loadPdf(key);
  assert.equal(sha(persisted), sha(wrapped(response)));
  h.restart();
  assert.equal((await h.delivery.deliverPending(live()))[0].status, 'delivered');
  assert.equal(port.onDevice.length, 1);
  assert.equal(sha(port.onDevice[0].pdf), sha(persisted));
});

test('rollout: bytes persisted by the old render keep being used once an attempt was made', { skip }, async () => {
  const { H, C, wrapped, port } = await rig(['unavailable-not-sent', 'ok']);
  let useWrapper = false;
  const h = await H.harness({ port, render: (r) => (useWrapper ? wrapped(r) : C.renderResponsePdf(r)) });
  const { response } = await composed(h, H);
  await h.delivery.deliverPending(live()); // attempt 1, not sent, original bytes persisted
  useWrapper = true;
  h.restart();
  assert.equal((await h.delivery.deliverPending(live()))[0].status, 'delivered');
  assert.equal(sha(port.onDevice[0].pdf), sha(C.renderResponsePdf(response)), 'the same bytes on every retry (Agent 2 rule)');
});

test('rollout: bytes persisted by the old render with NO attempt go to the owner as "pdf-substituted"; nothing is uploaded', { skip }, async () => {
  const { H, C, wrapped, port } = await rig(['ok']);
  const h = await H.harness({ port, render: wrapped });
  const { key, response } = await composed(h, H);
  await h.responses.savePdf(key, C.renderResponsePdf(response)); // saved by the old render, then the process stopped
  const [report] = await h.delivery.deliverPending(live());
  assert.equal(report.status, 'needs-owner');
  assert.equal(port.onDevice.length, 0);
  assert.equal((await h.delivery.evidence(key)).reason, 'pdf-substituted');
});

// D4 at Agent 2 cbba702: an answer released by the owner's PC confirmation carries Agent 2's notice and the reading's
// original confidence. The presented render keeps both, word for word, and adds no command line.
const d4skip = skip || (existsSync(join(TREE, 'src/activation/holds.ts')) ? false : 'Agent 2 D4 (holds.ts) not in the tree');
test('a D4-confirmed answer: the presented render keeps Agent 2\'s confirmation notice and the original confidence', { skip: d4skip }, async () => {
  const { H, F, C, wrapped } = await rig();
  const ACT = await load('src/activation/index.ts');
  const port = F.scriptedUploadPort(['ok']);
  const inspected = [];
  const h = await H.harness({ port, render: (resp, ...a) => { inspected.push(inspectPresentation(resp, { commandLine: C.commandLine })); return wrapped(resp, ...a); } });
  h.setPage(h.nbA, 0, [{ text: 'What is a synthetic vector?', line: 0 }, { text: 'ANSWER', line: 1, confidence: 0.5 }]);
  await h.handle(h.nbA);
  const [item] = await h.engine.holds.list();
  // The test plays Agent 1's PC command (claims the issuer once in this process) and carries the confirmation out (R5).
  assert.equal((await h.engine.holds.confirm(item.id, item.binding, ACT.claimOwnerActionIssuer().issue('confirm-answer'))).status, 'confirmed');
  await h.handle(item.notebook);
  await h.delivery.deliverPending(live());
  assert.equal(port.onDevice.length, 1);
  assert.equal(inspected.length, 1);
  const [r] = inspected;
  assert.deepEqual([r.violations.length, r.fellBack], [0, false]);
  const text = JSON.stringify(r.presented);
  assert.match(text, /processed only because you confirmed it on the PC/);
  assert.match(text, /low confidence \(0\.5\)/);
  assert.ok(!pdfText(port.onDevice[0].pdf).includes(WITHHELD), 'nothing withheld as a command');
});
