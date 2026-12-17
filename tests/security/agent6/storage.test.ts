// Agent 6 S2-D — production storage security acceptance against Agent 5's K-1 versioned-store
// REFERENCE MODEL (tests/agent5/models/versionedStore.ts). Agent 1 owns the real implementation;
// every case here should later run against it through an adapter (see STORAGE-SECURITY.md §5).
// Pure, in-memory simulated filesystem: nothing touches the disk.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { win32 } from 'node:path';
import { loadOptional, needs, openFinding } from './support.ts';

const MODEL = 'tests/agent5/models/versionedStore.ts';
const V: any = await loadOptional(MODEL);
const b = (s: string) => new TextEncoder().encode(s);
const contains = (fs: any, marker: string) => [...fs.files.values()].some((raw: Uint8Array) => new TextDecoder().decode(raw).includes(marker));

describe('S6-D storage invariants (K-1 reference model)', () => {
  test('a stale writer never overwrites a newer revision', needs(MODEL), () => {
    const fs = new V.SimFs(); const a = new V.VersionedStoreModel(fs, 'wa'), c = new V.VersionedStoreModel(fs, 'wc');
    assert.equal(a.compareAndSet('lock-state', 0, b('locked')), true);
    assert.equal(c.compareAndSet('lock-state', 1, b('unlocked')), true);
    assert.equal(a.compareAndSet('lock-state', 1, b('stale write')), false);
    assert.equal(new TextDecoder().decode(a.read('lock-state').value), 'unlocked');
  });

  test('a torn top revision is corrupt, never silently replaced by the older value, and blocks writes', needs(MODEL), () => {
    const fs = new V.SimFs(); const s = new V.VersionedStoreModel(fs, 'w');
    s.compareAndSet('ledger-x', 0, b('reserved'));
    assert.throws(() => s.compareAndSet('ledger-x', 1, b('composed'), { fault: 'torn-publish' }));
    assert.equal(s.read('ledger-x').status, 'corrupt');
    assert.throws(() => s.compareAndSet('ledger-x', 2, b('anything')));
  });

  test('an interrupted temp write is never published and never trusted', needs(MODEL), () => {
    const fs = new V.SimFs(); const s = new V.VersionedStoreModel(fs, 'w');
    s.compareAndSet('k1', 0, b('one'));
    for (const fault of ['crash-after-temp-write', 'crash-mid-temp-write']) assert.throws(() => s.compareAndSet('k1', 1, b('two'), { fault }));
    assert.equal(new TextDecoder().decode(s.read('k1').value), 'one');
    assert.ok(s.leftovers().length >= 1);
  });

  test('whole-key deletion leaves no byte of the deleted value', needs(MODEL), () => {
    const fs = new V.SimFs(); const s = new V.VersionedStoreModel(fs, 'w');
    s.compareAndSet('learning-scope', 0, b('topic A6MARK-one'));
    s.compareAndSet('learning-scope', 1, b('topic A6MARK-one, two'));
    assert.equal(s.delete('learning-scope', 2), true);
    assert.equal(contains(fs, 'A6MARK'), false);
    assert.equal(s.read('learning-scope').status, 'deleted');
  });

  test('a delete racing an update loses rather than silently discarding the update', needs(MODEL), () => {
    const fs = new V.SimFs(); const s = new V.VersionedStoreModel(fs, 'w');
    s.compareAndSet('k2', 0, b('a')); s.compareAndSet('k2', 1, b('b'));
    assert.equal(s.delete('k2', 1), false);
    assert.equal(s.read('k2').status, 'ok');
  });

  test('a stale write after deletion cannot resurrect the deleted record', needs(MODEL), () => {
    const fs = new V.SimFs(); const s = new V.VersionedStoreModel(fs, 'w');
    s.compareAndSet('k3', 0, b('A6MARK-old'));
    s.delete('k3', 1);
    assert.equal(s.compareAndSet('k3', 1, b('A6MARK-old')), false);   // writer that read revision 1 before deletion
    assert.equal(s.compareAndSet('k3', 0, b('A6MARK-old')), false);   // writer that thinks the key is absent
    assert.equal(s.read('k3').status, 'deleted');
  });

  test('oversized values are refused', needs(MODEL), () => {
    const s = new V.VersionedStoreModel(new V.SimFs(), 'w');
    assert.throws(() => s.compareAndSet('k4', 0, new Uint8Array(V.MAX_VALUE_BYTES + 1)));
  });
});

describe('S6-D storage open findings (TODO; specification level)', () => {
  // On NTFS, names are case-insensitive, trailing dots and spaces are stripped, '.' and '..' are
  // directory references and CON/NUL/AUX/PRN/COM1/LPT1 are device names. A key alphabet that admits
  // them lets two logical keys share one directory, or a key escape its namespace directory.
  test('S6-C05: keys that are path references, device names or NTFS aliases are refused (proposal fixture independently verified at Agent 5 3821dcb; failed at 33c3a1f; contract approval pending)', needs(MODEL), () => {
    const s = new V.VersionedStoreModel(new V.SimFs(), 'w');
    for (const k of ['.', '..', '...', 'CON', 'nul', 'aux.txt', 'COM1', 'a.', 'a..', '.hidden']) {
      assert.throws(() => s.read(k), undefined, `${JSON.stringify(k)} accepted; on Windows it maps to ${JSON.stringify(win32.join('v', 'ns', k, '1'))}`);
    }
  });

  test('S6-C05b: two distinct keys never map to the same Windows directory (proposal fixture independently verified at Agent 5 3821dcb; failed at 33c3a1f; contract approval pending)', needs(MODEL), () => {
    const s = new V.VersionedStoreModel(new V.SimFs(), 'w');
    const accepted = (k: string) => { try { s.read(k); return true; } catch { return false; } };
    for (const [x, y] of [['Ledger', 'ledger'], ['a.', 'a'], ['key-A', 'KEY-a']]) {
      assert.ok(!(accepted(x) && accepted(y)), `${x} and ${y} are both accepted but alias on NTFS`);
    }
  });

  test('S6-G10: content removed from a learning record (topic deletion) does not survive in older revisions', openFinding('S6-G10', MODEL), () => {
    const fs = new V.SimFs(); const s = new V.VersionedStoreModel(fs, 'w');
    s.compareAndSet('scope_default', 0, b('{"events":["A6MARK-topic","other"]}'));
    s.compareAndSet('scope_default', 1, b('{"events":["other"]}'));          // deleteTopic rewrites the record
    assert.equal(contains(fs, 'A6MARK'), false, 'deleted topic data is still on disk in a retained revision');
  });
});

// S3-3: further key and history cases against the K-1 reference model (Agent 5 b638432; the key
// pattern is unchanged in I4-CONTRACT-FINAL, so S6-C05 remains awaiting a contract decision).
describe('S6-D storage S3 key and history cases', () => {
  const accepts = (s: any, k: string) => { try { s.read(k); return true; } catch { return false; } };
  test('keys with separators, alternate data streams, whitespace, control or non-ASCII characters are refused', needs(MODEL), () => {
    const s = new V.VersionedStoreModel(new V.SimFs(), 'w');
    for (const k of ['a/b', 'a\\b', 'a:b', 'a:stream:$DATA', 'a ', ' a', 'a\tb', 'a\u0000', 'caf\u00e9', 'cafe\u0301', '\uff41', 'a\u200bb', '']) {
      assert.equal(accepts(s, k), false, JSON.stringify(k));
    }
  });

  test('no two accepted keys collide after Unicode normalization (the alphabet is ASCII)', needs(MODEL), () => {
    const s = new V.VersionedStoreModel(new V.SimFs(), 'w');
    for (const [x, y] of [['caf\u00e9', 'cafe\u0301'], ['\uff21', 'A'], ['\u212a', 'K']]) assert.ok(!(accepts(s, x) && accepts(s, y)), `${x}/${y}`);
  });

  test('S6-C05c: Windows reserved names with any extension, and trailing dot or space forms, are refused (proposal fixture independently verified at Agent 5 3821dcb; failed at 33c3a1f; contract approval pending)', needs(MODEL), () => {
    const s = new V.VersionedStoreModel(new V.SimFs(), 'w');
    for (const k of ['PRN', 'prn.log', 'COM9', 'LPT1.x', 'CONIN$', 'nul.', 'k..', 'k.']) assert.equal(accepts(s, k), false, JSON.stringify(k));
    // Negative control: ordinary lowercase keys, including reserved-name look-alikes that are not reserved, are accepted.
    for (const k of ['ledger', 'act-v2-' + 'a'.repeat(64), 'resp_1', 'console', 'com10', 'lpt', 'nul1']) assert.equal(accepts(s, k), true, JSON.stringify(k));
  });

  test('S6-G10b: after a retention rewrite, no older revision holds the pruned events', openFinding('S6-G10', MODEL), () => {
    const fs = new V.SimFs(); const s = new V.VersionedStoreModel(fs, 'w');
    const b = (x: string) => new TextEncoder().encode(x);
    s.compareAndSet('scope_default', 0, b('{"events":["A6OLD-1","keep"]}'));
    s.compareAndSet('scope_default', 1, b('{"events":["A6OLD-1","keep","new"]}'));
    s.compareAndSet('scope_default', 2, b('{"events":["keep","new"]}'));        // retention pruned A6OLD-1
    assert.equal(contains(fs, 'A6OLD'), false);
  });
});
