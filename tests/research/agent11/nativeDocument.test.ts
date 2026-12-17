// Agent 11 native document reader and activation gate: branch tests. Synthetic archives built in memory only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { crc32 as zcrc } from 'node:zlib';
import { readNativeDocument, readZipStrict, sha256Hex, crc32, RMDOC_LIMITS } from '../../../prototypes/agent11/nativeDocument.ts';
import { assessNativeDocument, nativeActivationPolicy, gateNativeActivations } from '../../../prototypes/agent11/nativeActivation.ts';
import { PrototypeError } from '../../../prototypes/agent11/common.ts';
import { buildRmdoc, zipEntries, nodeInflate, synPage, SYN_DOC, type ZEntry } from '../../fixtures/agent11/rmdocWriter.ts';
import type { WPage } from '../../fixtures/agent11/rmV6Writer.ts';

const INK: WPage = { layers: [{ lines: [{ points: [{ x: -100, y: 100 }, { x: 0, y: 140 }] }, { points: [{ x: 10, y: 300 }, { x: 10, y: 200 }] }] }] };
const read = (bytes: Uint8Array, documentId = SYN_DOC) => readNativeDocument(bytes, { documentId, inflate: nodeInflate });
const refused = (f: () => unknown) => assert.throws(f, (e: unknown) => e instanceof PrototypeError && !/[0-9a-f]{8}-|\d{4,}/.test(e.message));

describe('hashes (pure)', () => {
  test('SHA-256 and CRC-32 equal Node built-ins across block boundaries', () => {
    for (const n of [0, 1, 55, 56, 63, 64, 65, 119, 120, 4097]) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 31 + 7) & 0xff);
      assert.equal(sha256Hex(b), createHash('sha256').update(b).digest('hex'));
      assert.equal(crc32(b), zcrc(b));
    }
  });
});

describe('readNativeDocument: benign documents', () => {
  test('pages in .content order with ink, templates, PDF pages; empty pages have no .rm; SHA-256 of the archive', () => {
    const d = buildRmdoc({ pages: [{ ink: INK, template: 'Blank' }, { template: 'Lined' }, { ink: INK, sourcePdfPage: 4 }], backgroundPdf: true, extras: true });
    const r = read(d.bytes);
    assert.equal(r.documentId, SYN_DOC);
    assert.equal(r.sha256, createHash('sha256').update(d.bytes).digest('hex'));
    assert.deepEqual(r.pages.map((p) => [p.pageId, p.index, p.template, p.sourcePdfPage, p.rm !== null]), [
      [synPage(0), 0, 'Blank', null, true], [synPage(1), 1, 'Lined', null, false], [synPage(2), 2, null, 4, true]]);
    assert.equal(r.backgroundPdf, true);
    assert.equal(r.content.schema, 'cPages');
    assert.ok(r.otherEntries >= 4);
    assert.equal(JSON.stringify(r).includes('synthetic'), false, 'the visible name in .metadata is never returned');
  });
  test('legacy page list; deleted page with ink is counted and never returned', () => {
    assert.equal(read(buildRmdoc({ legacy: true, pages: [{ ink: INK }, { ink: INK }] }).bytes).content.schema, 'legacy-pages');
    const r = read(buildRmdoc({ pages: [{ ink: INK }, { ink: INK, deleted: true }] }).bytes);
    assert.deepEqual([r.pages.length, r.deletedPagesWithInk], [1, 1]);
  });
});

describe('readNativeDocument: refusals (fail closed, content-free errors)', () => {
  const base = buildRmdoc({ pages: [{ ink: INK }, { ink: INK }] });
  const rm0 = base.entries.findIndex((e) => e.name.endsWith('.rm'));
  const swap = (ch: Partial<ZEntry>) => zipEntries(base.entries.map((e, i) => (i === rm0 ? { ...e, ...ch } : e)));
  const add = (...es: ZEntry[]) => zipEntries([...base.entries, ...es]);
  const page = base.entries[rm0]!;
  const cases: [string, Uint8Array][] = [
    ['traversal', swap({ name: `${SYN_DOC}/../${synPage(0)}.rm` })],
    ['absolute', swap({ name: `/${SYN_DOC}/${synPage(0)}.rm` })],
    ['backslash', swap({ name: `${SYN_DOC}\\${synPage(0)}.rm` })],
    ['NUL', swap({ name: `${SYN_DOC}/${synPage(0)}.rm\u0000.txt` })],
    ['stream', swap({ name: `${SYN_DOC}/${synPage(0)}.rm:x` })],
    ['non-ASCII', swap({ name: `${SYN_DOC}/０${synPage(0).slice(1)}.rm` })],
    ['device name', add({ name: `${SYN_DOC}/NUL`, data: new Uint8Array(1) })],
    ['duplicate', add({ ...page })],
    ['case duplicate', add({ ...page, name: page.name.toUpperCase() })],
    ['symlink', swap({ unixMode: 0o120777 })],
    ['directory', add({ name: `${SYN_DOC}/x/`, unixMode: 0o040755, data: new Uint8Array(0) })],
    ['executable', add({ name: `${SYN_DOC}/run.exe`, data: new Uint8Array(2) })],
    ['nested zip', add({ name: `${SYN_DOC}/inner.zip`, data: new Uint8Array(4) })],
    ['other document', add({ ...page, name: `00000000-0000-4000-8000-0000000000ee/${synPage(0)}.rm` })],
    ['unlisted page', add({ ...page, name: `${SYN_DOC}/${synPage(9)}.rm` })],
    ['declared size smaller', swap({ declaredSize: 5 })],
    ['encryption', swap({ flags: 1 })],
    ['method', swap({ method: 12 as 0 })],
    ['local name differs', swap({ localName: `../${synPage(0)}.rm` })],
    ['CRC', swap({ crc: (zcrc(page.data) ^ 1) >>> 0 })],
    ['no content', zipEntries(base.entries.filter((e) => !e.name.endsWith('.content')))],
    ['no metadata', zipEntries(base.entries.filter((e) => !e.name.endsWith('.metadata')))],
    ['deep JSON', zipEntries(base.entries.map((e) => (e.name.endsWith('.content') ? { ...e, data: Buffer.from('['.repeat(40) + ']'.repeat(40)) } : e)))],
    ['bad JSON', zipEntries(base.entries.map((e) => (e.name.endsWith('.content') ? { ...e, data: Buffer.from('{"pages": [') } : e)))],
    ['truncated', base.bytes.subarray(0, base.bytes.length >> 1)],
    ['empty', new Uint8Array(0)],
  ];
  test('every hostile variant is refused; the unchanged re-zip is accepted', () => {
    assert.equal(read(zipEntries(base.entries)).pages.length, 2);
    for (const [name, bytes] of cases) assert.throws(() => read(bytes), (e: unknown) => e instanceof PrototypeError, name);
  });
  test('another document id; an over-size archive is refused before any work', () => {
    refused(() => read(base.bytes, '00000000-0000-4000-8000-0000000000ee'));
    refused(() => read(base.bytes, 'not-a-uuid'));
    let inflated = 0;
    const big = new Uint8Array(RMDOC_LIMITS.maxArchiveBytes + 1);
    assert.throws(() => readNativeDocument(big, { documentId: SYN_DOC, inflate: () => { inflated++; return new Uint8Array(0); } }), (e: unknown) => e instanceof PrototypeError && e.code === 'TOO_LARGE');
    assert.equal(inflated, 0);
  });
  test('zip-bomb shape (huge declared size) is refused before inflating', () => {
    let inflated = 0;
    const bomb = zipEntries([...base.entries, { name: `${SYN_DOC}.pagedata`, data: new Uint8Array(10), declaredSize: RMDOC_LIMITS.maxEntryBytes + 1 }]);
    assert.throws(() => readZipStrict(bomb, (d, m) => { inflated++; return nodeInflate(d, m); }), (e: unknown) => e instanceof PrototypeError && e.code === 'TOO_LARGE');
    assert.equal(inflated, 0);
  });
});

describe('activation gate: incomplete, corrupt or unsupported pages never activate', () => {
  const events = [
    { kind: 'ANSWER' as const, pageIndex: 0, confidence: 0.97 },
    { kind: 'LOCK_AI' as const, pageIndex: 1, confidence: 0.95 },
    { kind: 'UNLOCK_AI' as const, pageIndex: 0, confidence: 0.99 },
    { kind: 'ANSWER' as const, pageIndex: 7, confidence: 0.99 },
  ];
  test('complete document (second page an explicit blank page file): ANSWER and UNLOCK on known pages pass unchanged; unknown page withheld', () => {
    const a = assessNativeDocument(read(buildRmdoc({ pages: [{ ink: INK }, { ink: { layers: [{ lines: [] }] } }] }).bytes));
    assert.equal(a.complete, true);
    const g = gateNativeActivations(events, a);
    assert.deepEqual(g.passed, events.slice(0, 3), 'same objects, confidence untouched');
    assert.deepEqual(g.withheld.map((w) => w.reason), ['unknown-page']);
  });
  const cases: [string, WPage | Uint8Array, string][] = [
    ['typed text', { ...INK, typedText: true }, 'page-1:typed-text'],
    ['unknown block', { ...INK, unknownBlock: true }, 'page-1:block-0x2a'],
    ['anchored group', { ...INK, anchoredLayer: true }, 'page-1:anchored-group'],
    ['ink beyond the frame', { layers: [{ lines: [{ points: [{ x: 0, y: 2500 }, { x: 5, y: 2600 }] }] }] }, 'page-1:outside-default-frame'],
    ['corrupt page', Uint8Array.from([1, 2, 3]), 'page-1:RM_FORMAT'],
  ];
  for (const [name, second, reason] of cases) {
    test(`${name} on ANOTHER page suspends ANSWER and refuses UNLOCK for the whole document; LOCK AI passes`, () => {
      const extra: ZEntry[] = [];
      const pages = second instanceof Uint8Array ? [{ ink: INK }, {}] : [{ ink: INK }, { ink: second }];
      if (second instanceof Uint8Array) extra.push({ name: `${SYN_DOC}/${synPage(1)}.rm`, data: second });
      const a = assessNativeDocument(read(buildRmdoc({ pages, extraEntries: extra }).bytes));
      assert.equal(a.complete, false);
      const pol = nativeActivationPolicy(a);
      assert.deepEqual([pol.answer, pol.unlock, pol.lock], ['suspended', 'refused', 'honoured']);
      assert.ok(pol.reasons.includes(reason), pol.reasons.join(','));
      const g = gateNativeActivations(events, a);
      assert.deepEqual(g.passed.map((e) => e.kind), ['LOCK_AI']);
      assert.equal(g.passed[0]!.confidence, 0.95);
      assert.deepEqual(g.withheld.map((w) => w.reason).sort(), ['answer-suspended:document-incomplete', 'unknown-page', 'unlock-refused:document-incomplete']);
      assert.ok(pol.reasons.every((r) => !/[0-9a-f]{8}-/.test(r)), 'reasons carry no ids');
    });
  }
});
