// Cloud bridge: the stroke PDF, the encrypted vault, and (when rmapi-js is installed) a full
// round trip against rmapi-js's simulated reMarkable cloud: read a notebook, answer, upload.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inkPdf } from '../../src/cloud/strokesPdf.ts';
import { collectFiles, open, restoreFiles, seal } from '../../src/cloud/vault.ts';

function pageStreams(pdf: Uint8Array): string[] {
  const buf = Buffer.from(pdf);
  const out: string[] = [];
  let at = 0;
  for (;;) {
    const s = buf.indexOf('stream\n', at);
    if (s < 0) break;
    const e = buf.indexOf('\nendstream', s);
    out.push(inflateSync(buf.subarray(s + 7, e)).toString('latin1'));
    at = e + 10;
  }
  return out;
}

test('inkPdf: one page per notebook page, strokes as lines, valid xref offset', () => {
  const pdf = inkPdf([
    { width: 1404, height: 1872, strokes: [{ points: [[100, 100], [200, 150]], width: 4, rgb: 0 }] },
    { width: 1404, height: 1872, strokes: [] },
  ]);
  const text = Buffer.from(pdf).toString('latin1');
  assert.match(text, /^%PDF-1\.4/);
  assert.match(text, /\/Count 2/);
  const xref = Number(/startxref\n(\d+)/.exec(text)![1]);
  assert.equal(text.slice(xref, xref + 4), 'xref');
  const streams = pageStreams(pdf);
  assert.equal(streams.length, 2);
  assert.match(streams[0]!, / m .* l\nS/);
  assert.equal(streams[1], '1 J 1 j');
});

test('vault: seals and opens, refuses a wrong secret, restores only safe file names', () => {
  const vaultKey = 'a-long-enough-synthetic-value';
  const v = { deviceToken: 'tok', files: { 'state.json': Buffer.from('{"v":1}').toString('base64') } };
  const sealed = seal(v, vaultKey);
  assert.ok(!sealed.includes(Buffer.from('tok')));
  assert.deepEqual(open(sealed, vaultKey), v);
  assert.throws(() => open(sealed, 'another-long-secret-value'), /Pair again/);
  const dir = mkdtempSync(join(tmpdir(), 'vault-'));
  try {
    restoreFiles(dir, { ...v.files, '../evil.txt': 'eA==', 'outbox/0123456789abcdef.pdf': 'eA==' });
    assert.deepEqual(Object.keys(collectFiles(dir)).sort(), ['outbox/0123456789abcdef.pdf', 'state.json']);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('cloud round trip against the simulated reMarkable cloud', async (t) => {
  let rm: typeof import('rmapi-js');
  let testing: typeof import('rmapi-js/testing');
  try {
    rm = await import('rmapi-js');
    testing = await import('rmapi-js/testing');
  } catch {
    t.skip('rmapi-js is not installed (npm install --no-save rmapi-js)');
    return;
  }
  const { CloudTablet } = await import('../../src/cloud/cloudTablet.ts');
  const { LiveBridge } = await import('../../src/live/loop.ts');
  const { StateFile } = await import('../../src/live/state.ts');

  const cloud = new testing.FakeCloud();
  const page = rm.Page.blank('RM110');
  const pts = new Float32Array([
    -300, 200, 0, 0, 2, 0.5,
    -100, 260, 0, 0, 2, 0.5,
    100, 220, 0, 0, 2, 0.5,
  ]);
  page.editAs('00000000-0000-4000-8000-000000000011').drawingLayer().addStroke({ pen: rm.Pen.Fineliner, color: 0, points: pts });
  const nbId = cloud.newItemId();
  const pageId = cloud.newPageId();
  cloud.seeding().notebook(nbId, 'Maths', [{ id: pageId, rm: page.toBytes() }]).put();

  const client = new rm.Client(rm.DeviceToken.parse(cloud.deviceToken), { fetch: cloud.fetch, ...testing.testHosts() });
  const tablet = new CloudTablet(client);

  const all = await tablet.listAll();
  const nb = all.find((e) => e.id === nbId);
  assert.equal(nb?.kind, 'notebook');
  assert.equal(nb?.name, 'Maths');

  const pdf = await tablet.downloadPdf(nbId);
  const streams = pageStreams(pdf);
  assert.equal(streams.length, 1);
  const coords = [...streams[0]!.matchAll(/([\d.]+) ([\d.]+) [ml]/g)].map((m) => [Number(m[1]), Number(m[2])]);
  assert.equal(coords.length, 3);
  // x counts from the page's center line in a version 6 page: -300 lands left of the middle.
  assert.ok(coords[0]![0]! < 1404 / 2 * (72 / 226) && coords[0]![0]! > 0);

  // The live bridge, unchanged, on top of the cloud: an ANSWER is found and the reply is uploaded.
  const dir = mkdtempSync(join(tmpdir(), 'cloud-'));
  try {
    let t0 = Date.parse('2026-12-17T10:00:00Z');
    let reads = 0;
    const answer = (blocks: unknown[]) => ({ page: 1, kind: 'ANSWER', mode: 'answer', question: '2+2', title: 'Sums', blocks }) as never;
    let next = answer([{ type: 'paragraph', text: 'Add them.' }, { type: 'math', text: 'x^2 + a_1 = 4' }]);
    const bridge = new LiveBridge({
      tablet, store: new StateFile(dir), log: () => {}, scanExisting: true, settleMs: 1000, minReadGapMs: 0,
      now: () => new Date(t0),
      reader: { name: 'fake', read: async () => { reads++; return [next]; } },
    });
    await bridge.pass(); // baseline
    t0 += 5000;
    const r = await bridge.pass();
    assert.equal(r.answered, 1);
    // The reply is a typed page right after the question's page, not a separate PDF.
    const replies = () => cloud.items().filter((i) => cloud.metadata(i.id)?.name.startsWith('AI reply'));
    assert.equal(replies().length, 0);
    const doc = (await client.listItems()).items;
    const ref = [...doc].find((i) => i.item.id === nbId)!.item as import('rmapi-js').DocumentRef;
    const content = await client.content(ref) as import('rmapi-js').ClientDocumentContent;
    const order = content.pageOrder();
    assert.equal(order.length, 2);
    assert.equal(order[0], pageId);
    const added = await client.page(ref, order[1]!);
    const typed = JSON.stringify(added!.text());
    assert.match(typed, /AI reply/);
    assert.match(typed, /x² \+ a₁ = 4/);
    added![Symbol.dispose]();
    // The handwriting is untouched.
    const first = (await client.page(ref, pageId))!;
    assert.equal(first.layers().flatMap((l) => l.strokes()).length, 1);
    first[Symbol.dispose]();

    // The bridge's own page arriving is not read as new writing.
    t0 += 5000; await bridge.pass();
    t0 += 5000; await bridge.pass();
    assert.equal(reads, 1);

    // A reply with a graph cannot be typed: it goes out as a PDF.
    const bridge2 = new LiveBridge({
      tablet, store: new StateFile(mkdtempSync(join(tmpdir(), 'cloud2-'))), log: () => {}, scanExisting: true, settleMs: 1000, minReadGapMs: 0,
      now: () => new Date(t0),
      reader: { name: 'fake', read: async () => [answer([{ type: 'paragraph', text: 'See the graph.' }, { type: 'graph', text: 'y = x' }])] },
    });
    await bridge2.pass();
    t0 += 5000;
    assert.equal((await bridge2.pass()).answered, 1);
    assert.equal(replies().length, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
