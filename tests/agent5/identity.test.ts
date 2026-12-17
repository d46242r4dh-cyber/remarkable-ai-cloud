// Agent 5 (I6) reference tests for notebook, page and snapshot identity (I6-CONTRACT-IDENTITY.md).
// Synthetic notebooks only. Positive controls show that an eligible page exists in each scenario family.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IdentityModel, type DeviceNotebook, type DevicePage } from './models/identity.ts';

const INSTALL_SEED = 'synthetic-installation-seed-0001';
const page = (pageId: string | null, content: string, extra: Partial<DevicePage> = {}): DevicePage =>
  ({ pageId, content, coverage: 1, command: null, commandStrokes: null, ...extra });
const nb = (pages: DevicePage[], over: Partial<DeviceNotebook> = {}): DeviceNotebook =>
  ({ notebookId: 'nb-synthetic-1', folder: 'Physics', name: 'Week 1', pages, ...over });
const answer = (pageId: string, strokes: string) => page(pageId, `question + ${strokes}`, { command: 'ANSWER', commandStrokes: strokes });
const statuses = (m: IdentityModel, n: DeviceNotebook) => m.evaluate(n).pages.map((p) => p.status);

function baselined() {
  const m = new IdentityModel(INSTALL_SEED);
  const base = nb([page('p1', 'notes'), page('p2', 'more notes')]);
  assert.equal(m.baseline(base), true);
  return { m, base };
}

test('[I6 identity] positive control: a new ANSWER on a known page of a baselined notebook is eligible', () => {
  const { m } = baselined();
  assert.deepEqual(statuses(m, nb([answer('p1', 'strokes-A'), page('p2', 'more notes')])), ['eligible', 'no-command']);
});

test('[I6 identity] keys are per installation and reveal no device id', () => {
  const n = nb([page('p1', 'x')]);
  const k1 = new IdentityModel(INSTALL_SEED).notebookKey(n)!;
  const k2 = new IdentityModel('another-synthetic-secret-0002').notebookKey(n)!;
  assert.notEqual(k1, k2);
  assert.ok(!k1.includes('nb-synthetic-1'));
  assert.equal(new IdentityModel(INSTALL_SEED).notebookKey(n), k1, 'deterministic for the same installation (restart)');
});

test('[I6 identity] a moved or renamed notebook keeps its identity and stays eligible', () => {
  const { m } = baselined();
  const moved = nb([answer('p1', 'strokes-M'), page('p2', 'more notes')], { folder: 'Archive', name: 'Renamed' });
  assert.deepEqual(statuses(m, moved), ['eligible', 'no-command']);
});

test('[I6 identity] a copied notebook (new device id, same content) needs a baseline; nothing is answered', () => {
  const { m } = baselined();
  m.claim('strokes-C');
  const copy = nb([answer('p1', 'strokes-C'), answer('p2', 'strokes-new')], { notebookId: 'nb-synthetic-copy' });
  assert.deepEqual(statuses(m, copy), ['baseline-required', 'baseline-required']);
  // after its own baseline, the copied commands are claimed and stay suppressed
  assert.equal(m.baseline(copy), true);
  assert.deepEqual(statuses(m, copy), ['suppressed-claimed', 'suppressed-claimed']);
});

test('[I6 identity] a copied page (new page id, already-claimed strokes) is suppressed; new strokes on it are eligible', () => {
  const { m } = baselined();
  m.claim('strokes-P');
  const withCopy = nb([page('p1', 'notes'), page('p2', 'more notes'), answer('p3', 'strokes-P')]);
  assert.deepEqual(statuses(m, withCopy).at(-1), 'suppressed-claimed');
  const fresh = nb([page('p1', 'notes'), page('p2', 'more notes'), answer('p3', 'strokes-fresh')]);
  assert.deepEqual(statuses(m, fresh).at(-1), 'eligible', 'control');
});

test('[I6 identity] reordering pages keeps page keys; the index is not identity', () => {
  const { m, base } = baselined();
  const before = m.evaluate(base).pages.map((p) => p.pageKey);
  const reordered = m.evaluate(nb([base.pages[1]!, base.pages[0]!])).pages.map((p) => p.pageKey);
  assert.deepEqual(reordered, [before[1], before[0]]);
  assert.notEqual(m.snapshotId(base), m.snapshotId(nb([base.pages[1]!, base.pages[0]!])), 'the snapshot still records the order');
});

test('[I6 identity] missing page ids fail closed; a LOCK on an unidentified page still applies', () => {
  const { m } = baselined();
  const ev = m.evaluate(nb([page(null, 'x', { command: 'ANSWER', commandStrokes: 's1' }), page(null, 'y', { command: 'LOCK', commandStrokes: 's2' })]));
  assert.deepEqual(ev.pages.map((p) => p.status), ['unidentified', 'unidentified']);
  assert.equal(ev.lock, true);
});

test('[I6 identity] a missing notebook id fails closed for every page and cannot be baselined', () => {
  const m = new IdentityModel(INSTALL_SEED);
  const n = nb([answer('p1', 's')], { notebookId: null });
  assert.deepEqual(statuses(m, n), ['unidentified']);
  assert.equal(m.baseline(n), false);
});

test('[I6 identity] duplicate page ids in one snapshot make the whole notebook an identity conflict', () => {
  const { m } = baselined();
  const ev = m.evaluate(nb([answer('p1', 'a1'), answer('p1', 'a2'), answer('p2', 'a3')]));
  assert.deepEqual(ev.pages.map((p) => p.status), ['identity-conflict', 'identity-conflict', 'identity-conflict']);
  assert.equal(ev.snapshotId, null);
});

test('[I6 identity] incomplete recognition coverage: not eligible, and an incomplete baseline is not committed', () => {
  const { m } = baselined();
  assert.deepEqual(statuses(m, nb([answer('p1', 'cov'), page('p2', 'more notes')])).at(0), 'eligible', 'control');
  assert.deepEqual(statuses(m, nb([page('p1', 'q', { command: 'ANSWER', commandStrokes: 'cov', coverage: 0.8 }), page('p2', 'more notes')])).at(0), 'incomplete-coverage');
  const fresh = new IdentityModel(INSTALL_SEED);
  assert.equal(fresh.baseline(nb([page('p1', 'a'), page('p2', 'b', { coverage: 0.5 })])), false);
  assert.equal(fresh.baselined.size, 0);
});

test('[I6 identity] fingerprints only suppress: matching content never makes a page of an unbaselined notebook eligible', () => {
  const { m, base } = baselined();
  const sameContentOtherId = nb(base.pages.map((p) => ({ ...p })), { notebookId: 'nb-synthetic-2' });
  sameContentOtherId.pages[0] = answer('p1', 'strokes-Z');
  assert.deepEqual(statuses(m, sameContentOtherId), ['baseline-required', 'baseline-required']);
});

test('[I6 identity] snapshot id changes when content or exporter version changes', () => {
  const m = new IdentityModel(INSTALL_SEED);
  const a = nb([page('p1', 'x')]);
  const b = nb([page('p1', 'x2')]);
  assert.notEqual(m.snapshotId(a), m.snapshotId(b));
  assert.notEqual(m.snapshotId(a), new IdentityModel(INSTALL_SEED, 'export-v2').snapshotId(a));
  assert.equal(m.snapshotId(a), new IdentityModel(INSTALL_SEED).snapshotId(a));
});

test('[I6 identity] restart: same secret keeps keys; a lost secret is a new installation (baseline again)', () => {
  const { m } = baselined();
  const n = nb([answer('p1', 'strokes-R'), page('p2', 'more notes')]);
  const restarted = new IdentityModel(INSTALL_SEED);
  for (const k of m.baselined) restarted.baselined.add(k);        // durable state reloaded
  assert.deepEqual(statuses(restarted, n), ['eligible', 'no-command']);
  const lost = new IdentityModel('replacement-synthetic-secret-03');
  assert.deepEqual(statuses(lost, n), ['baseline-required', 'baseline-required']);
});
