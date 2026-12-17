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
  const secret = 'a-long-enough-secret-value';
  const v = { deviceToken: 'tok', files: { 'state.json': Buffer.from('{"v":1}').toString('base64') } };
  const sealed = seal(v, secret);
  assert.ok(!sealed.includes(Buffer.from('tok')));
  assert.deepEqual(open(sealed, secret), v);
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
  page.editAs('6f1c1a8e-3f53-4a2e-9a55-6a8c2e1f0b11').drawingLayer().addStroke({ pen: rm.Pen.Fineliner, color: 0, points: pts });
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
    const bridge = new LiveBridge({
      tablet, store: new StateFile(dir), log: () => {}, scanExisting: true, settleMs: 1000, minReadGapMs: 0,
      now: () => new Date(t0),
      reader: { name: 'fake', read: async () => [{ page: 1, kind: 'ANSWER', mode: 'answer', question: '2+2', title: 'Sums', blocks: [{ type: 'paragraph', text: '4' }] } as never] },
    });
    await bridge.pass(); // baseline
    t0 += 5000;
    const r = await bridge.pass();
    assert.equal(r.answered, 1);
    const pdfs = cloud.items().filter((i) => cloud.metadata(i.id)?.name.startsWith('AI reply'));
    assert.equal(pdfs.length, 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
