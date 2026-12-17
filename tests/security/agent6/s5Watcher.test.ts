// Agent 6 S5-J — watcher / change-detection review of Agent 1's pure core (src/pipeline/changeDetection.ts).
// Detection may only ever ask for MORE checking; it must never authorize activation, export or upload.
// S6-B01, S6-B02/B02b and S6-B03 remain in device.test.ts. Synthetic handles only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadOptional, needs, openFinding, repoPath } from './support.ts';

const CD = 'src/pipeline/changeDetection.ts';
const cd: any = await loadOptional(CD);

const meta = (handle: string, modified: string | null, version: number | null) => ({ handle, modified, version });
const strokePage = (pageIndex: number, x: number) => ({ snapshot: 's', notebook: 'n', pageIndex, width: 1, height: 1, strokes: [{ points: [{ x, y: x }] }] });
const imagePage = (pageIndex: number, bytes: number[], strokes?: unknown[]) => ({ snapshot: 's', notebook: 'n', pageIndex, width: 1, height: 1, image: Uint8Array.from(bytes), ...(strokes === undefined ? {} : { strokes }) });

describe('S5-J listing diff: every uncertain case leads to a check, never to "unchanged"', () => {
  test('out-of-order (earlier) timestamps and a decreasing version count as modified', needs(CD), () => {
    const d = cd.diffListings([meta('h1', '2026-05-02T10:00:00Z', null), meta('h2', null, 9)], [meta('h1', '2026-05-01T10:00:00Z', null), meta('h2', null, 4)]);
    assert.deepEqual([...d.modified], ['h1', 'h2']);
    assert.deepEqual([...d.unchanged], []);
  });

  test('rapid edits: an equal timestamp with a changed version is modified (a coarse clock does not hide edits)', needs(CD), () => {
    const d = cd.diffListings([meta('h', '2026-05-01T10:00:00Z', 7)], [meta('h', '2026-05-01T10:00:00Z', 8)]);
    assert.deepEqual([...d.modified], ['h']);
  });

  test('unknown metadata on either side is "unknown" and is scheduled for checking', needs(CD), () => {
    const d = cd.diffListings([meta('a', null, null), meta('b', '', null), meta('c', 'x', null)], [meta('a', 'x', 1), meta('b', 'x', null), meta('c', null, NaN as any)]);
    assert.deepEqual([...d.unknown], ['a', 'b', 'c']);
    assert.deepEqual([...cd.notebooksToCheck(d)], ['a', 'b', 'c']);
  });

  test('moved or copied notebooks (new handle) are checked as added; a deleted one is reported but never checked or exported', needs(CD), () => {
    const d = cd.diffListings([meta('old', 't1', 1), meta('keep', 't1', 1)], [meta('new', 't1', 1), meta('keep', 't1', 1), meta('copy', 't1', 1)]);
    assert.deepEqual([...d.added], ['copy', 'new']);
    assert.deepEqual([...d.removed], ['old']);
    assert.deepEqual([...cd.notebooksToCheck(d)], ['copy', 'new']);
    assert.deepEqual([...d.unchanged], ['keep'], 'control: identical metadata is unchanged');
  });

  test('a malformed listing (duplicate or empty handles, oversized list) is refused rather than partially diffed', needs(CD), () => {
    assert.throws(() => cd.diffListings([], [meta('h', 't', 1), meta('h', 't', 2)]));
    assert.throws(() => cd.diffListings([], [meta('', 't', 1)]));
    assert.throws(() => cd.diffListings([], Array.from({ length: 10_001 }, (_, i) => meta(`h${i}`, 't', 1))));
  });
});

describe('S5-J page diff', () => {
  test('no previous export (restart, or the last export failed and was not recorded): every page is changed', needs(CD), () => {
    assert.deepEqual([...cd.diffPages(null, [strokePage(0, 1), strokePage(1, 2)])], [0, 1]);
  });

  test('a page that cannot be compared (no strokes, no image) is changed on both sides', needs(CD), () => {
    const blank = { snapshot: 's', notebook: 'n', pageIndex: 0, width: 1, height: 1 };
    assert.deepEqual([...cd.diffPages([blank], [strokePage(0, 1)])], [0]);
    assert.deepEqual([...cd.diffPages([strokePage(0, 1)], [blank])], [0]);
    assert.deepEqual([...cd.diffPages([strokePage(0, 1)], [strokePage(0, 1)])], [], 'control: identical strokes are unchanged');
  });

  test('an image-only page change is detected (control for S6-B09)', needs(CD), () => {
    assert.deepEqual([...cd.diffPages([imagePage(0, [1, 2, 3])], [imagePage(0, [1, 2, 4])])], [0]);
  });

  test('S6-B09: an EMPTY stroke list does not mask a change in the rendered page image', openFinding('S6-B09', CD), () => {
    // The contract allows "image and/or strokes". pageFingerprint() prefers strokes whenever the field is
    // present, so `strokes: []` with a changed image fingerprints identically ("s:") and the page is
    // reported unchanged — contrary to the module's own "pages that cannot be compared are changed".
    const changed = cd.diffPages([imagePage(0, [1, 2, 3], [])], [imagePage(0, [9, 9, 9, 9], [])]);
    assert.deepEqual([...changed], [0]);
  });

  test('inserting a page shifts the indexes: every following page is re-checked (fails toward checking)', needs(CD), () => {
    const before = [strokePage(0, 1), strokePage(1, 2)];
    const after = [strokePage(0, 1), strokePage(1, 7), strokePage(2, 2)];
    assert.deepEqual([...cd.diffPages(before, after)], [1, 2]);
  });

  test('invalid page indexes are refused', needs(CD), () => {
    for (const i of [-1, 1.5, NaN, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => cd.diffPages(null, [strokePage(i, 1)]), undefined, String(i));
  });

  test('no change produces no event; an event carries only opaque handles and page indexes', needs(CD), () => {
    assert.equal(cd.changeEventFor('h', 's2', 's1', [], new Date(0)), null);
    const ev = cd.changeEventFor('h', 's2', 's1', [3], new Date(0));
    assert.deepEqual(Object.keys(ev).sort(), ['changedPages', 'detectedAt', 'notebook', 'previousSnapshot', 'snapshot']);
    assert.ok(Object.isFrozen(ev) && Object.isFrozen(ev.changedPages));
  });
});

describe('S5-J bounded polling', () => {
  test('repeated failures back off, never fall below the floor, and stop after the limit; a stopped watcher stays stopped', needs(CD), () => {
    let s = cd.INITIAL_POLL_STATE; const delays: (number | null)[] = [];
    for (let i = 0; i < cd.POLL_MAX_CONSECUTIVE_FAILURES; i++) { const r = cd.nextPoll(s, 'failed'); s = r.state; delays.push(r.delayMs); }
    assert.equal(s.stopped, true);
    assert.equal(delays.at(-1), null);
    for (const d of delays.slice(0, -1)) assert.ok(d !== null && d >= cd.POLL_MIN_INTERVAL_MS && d <= cd.POLL_MAX_INTERVAL_MS);
    assert.deepEqual(cd.nextPoll(s, 'ok'), { state: s, delayMs: null }, 'a success after stopping must not silently resume polling');
  });

  test('a success before the limit resets the failure count (control)', needs(CD), () => {
    const one = cd.nextPoll(cd.INITIAL_POLL_STATE, 'failed').state;
    assert.equal(cd.nextPoll(one, 'ok').state.consecutiveFailures, 0);
  });

  test('a huge interval is capped', needs(CD), () => {
    assert.equal(cd.nextPoll(cd.INITIAL_POLL_STATE, 'ok', 1e12).delayMs, cd.POLL_MAX_INTERVAL_MS);
  });
});

describe('S5-J detection cannot bypass activation, export or upload authorization (static)', () => {
  test('changeDetection imports only shared contract types: no device, network, file system, activation or delivery module', needs(CD), () => {
    const src = readFileSync(repoPath(CD), 'utf8');
    const imports = [...src.matchAll(/^\s*import\s[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);
    assert.ok(imports.length > 0, 'non-vacuity: the import scan found the contract import');
    for (const i of imports) assert.match(i, /^\.\.\/contracts\//, `unexpected import ${i}`);
    assert.doesNotMatch(src, /\bfetch\(|\brequire\(|import\(|process\.|Date\.now|new Date\(\)/, 'no I/O, dynamic loading or clock');
  });
});
