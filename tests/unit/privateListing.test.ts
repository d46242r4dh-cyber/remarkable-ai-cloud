// Stage 1C-4: private notebook metadata model and command context (synthetic data only).

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import {
  FIELD_EVIDENCE,
  MAX_LISTING_ENTRIES,
  matchEntryName,
  parsePrivateListing,
  sameId,
} from '../../src/device/privateListing.ts';
import type { PrivateEntry } from '../../src/device/privateListing.ts';
import { documentIdValue, parseDocumentId } from '../../src/device/identifiers.ts';
import {
  MAX_REQUESTS_PER_COMMAND,
  assertContextActive,
  closeCommandContext,
  commandRequestsRemaining,
  commandRequestsUsed,
  consumeCommandRequest,
  createCommandContext,
  isContextActive,
} from '../../src/device/commandContext.ts';
import type { CommandContext } from '../../src/device/commandContext.ts';
import { validateListing } from '../../src/device/listing.ts';
import { BridgeError } from '../../src/errors.ts';
import { SENTINEL_NAME, syntheticListing } from '../fixtures/synthetic.ts';
import { STAMP, doc, folder, sid } from '../fixtures/syntheticTree.ts';

function one(raw: Record<string, unknown>, includeNames = true): PrivateEntry {
  return parsePrivateListing([raw], { includeNames }).entries[0]!;
}

function throwsCode(fn: () => unknown, code: string, reason?: RegExp): BridgeError {
  let caught: unknown;
  assert.throws(fn, (err: unknown) => {
    caught = err;
    assert.ok(err instanceof BridgeError, `expected BridgeError, got ${String(err)}`);
    assert.equal(err.code, code);
    if (reason) assert.match(err.message, reason);
    return true;
  });
  return caught as BridgeError;
}

describe('private metadata: valid entries', () => {
  test('folders and documents keep ID, kind, parent and ModifiedClient', () => {
    const listing = parsePrivateListing([folder(1, null), doc(2, null), doc(3, 1)]);
    const [f, d, nested] = listing.entries;
    assert.equal(documentIdValue(f!.id!), sid(1));
    assert.equal(f!.kind, 'folder');
    assert.equal(d!.kind, 'document');
    assert.deepEqual(f!.parent, { kind: 'root' });
    assert.equal(nested!.parent.kind, 'folder');
    assert.equal(nested!.parent.kind === 'folder' && documentIdValue(nested!.parent.id), sid(1));
    assert.deepEqual(d!.modifiedClient, { status: 'known', value: STAMP });
    assert.ok(listing.entries.every((e) => e.usable && e.typeValid));
    assert.deepEqual({ ...listing.summary }, {
      entryCount: 3, folders: 1, documents: 2, other: 0, unusable: 0, invalidIds: 0,
      modifiedClientUnknown: 0, nameConflicts: 0, namesRetained: false,
    });
  });

  test('entries and the listing are frozen', () => {
    const listing = parsePrivateListing([doc(2, null)]);
    assert.ok(Object.isFrozen(listing) && Object.isFrozen(listing.entries) && Object.isFrozen(listing.entries[0]));
    assert.ok(Object.isFrozen(listing.entries[0]!.parent) && Object.isFrozen(listing.entries[0]!.modifiedClient));
  });

  test('names are retained only when explicitly requested', () => {
    const without = one(doc(2, null, 'Exact Name'), false);
    assert.equal(without.nameStatus, 'not-retained');
    assert.equal(matchEntryName(without, 'Exact Name'), 'unavailable');
    const withNames = one(doc(2, null, 'Exact Name'), true);
    assert.equal(withNames.nameStatus, 'present');
    assert.equal(matchEntryName(withNames, 'Exact Name'), 'match');
  });

  test('name matching is exact: no trimming, case folding or Unicode normalization', () => {
    const entry = one(doc(2, null, 'Caf\u00e9 Notes'));
    for (const variant of ['caf\u00e9 notes', 'Caf\u00e9 Notes ', ' Caf\u00e9 Notes', 'Cafe\u0301 Notes', 'Caf\u00e9', 'Caf\u00e9 Notes\u0000']) {
      assert.equal(matchEntryName(entry, variant), 'no-match', JSON.stringify(variant));
    }
    assert.equal(matchEntryName(entry, 'Caf\u00e9 Notes'), 'match');
  });

  test('either name spelling alone is accepted', () => {
    assert.equal(one({ ...doc(2, null), VisibleName: undefined, VissibleName: 'Only Vissible' }).nameStatus, 'invalid'); // undefined is not a string
    const onlyVissible = doc(2, null, 'N');
    delete onlyVissible.VisibleName;
    assert.equal(matchEntryName(one(onlyVissible), 'N'), 'match');
    const onlyVisible = doc(2, null, 'N');
    delete onlyVisible.VissibleName;
    assert.equal(matchEntryName(one(onlyVisible), 'N'), 'match');
  });

  test('page count, version, size and tags are not part of the model', () => {
    const entry = one({ ...doc(2, null), pageCount: 3, Version: 4, sizeInBytes: '1', Tags: ['x'] });
    assert.deepEqual(Object.keys(entry).sort(), ['id', 'kind', 'modifiedClient', 'nameStatus', 'parent', 'typeValid', 'usable']);
  });

  test('field evidence distinguishes verified from unverified facts and is frozen', () => {
    assert.ok(Object.isFrozen(FIELD_EVIDENCE));
    for (const field of ['ID', 'Type', 'Parent', 'ModifiedClient', 'VisibleName', 'VissibleName']) {
      assert.match((FIELD_EVIDENCE as Record<string, string>)[field]!, /^V: present/);
      assert.match((FIELD_EVIDENCE as Record<string, string>)[field]!, /unverified/);
    }
    assert.match(FIELD_EVIDENCE.nestedListings, /^U:/);
  });
});

describe('private metadata: missing and invalid fields', () => {
  test('missing ID, Type or Parent make the entry unusable; a missing ModifiedClient does not', () => {
    const noId = doc(2, null); delete noId.ID;
    const noType = doc(2, null); delete noType.Type;
    const noParent = doc(2, null); delete noParent.Parent;
    const noStamp = doc(2, null); delete noStamp.ModifiedClient;
    assert.equal(one(noId).id, null);
    assert.equal(one(noId).usable, false);
    assert.equal(one(noType).typeValid, false);
    assert.equal(one(noType).kind, 'other');
    assert.equal(one(noType).usable, false);
    assert.deepEqual(one(noParent).parent, { kind: 'missing' });
    assert.equal(one(noParent).usable, false);
    assert.deepEqual(one(noStamp).modifiedClient, { status: 'unknown', reason: 'missing' });
    assert.equal(one(noStamp).usable, true);
  });

  test('invalid field types are unknown or unusable, never coerced', () => {
    assert.equal(one({ ...doc(2, null), ID: 2 }).id, null);
    assert.equal(one({ ...doc(2, null), ID: { toString: () => sid(2) } }).id, null);
    assert.equal(one({ ...doc(2, null), Type: 1 }).typeValid, false);
    assert.deepEqual(one({ ...doc(2, null), Parent: 1 }).parent, { kind: 'invalid' });
    assert.deepEqual(one({ ...doc(2, null), Parent: null }).parent, { kind: 'invalid' });
    assert.deepEqual(one({ ...doc(2, null), Parent: 'trash' }).parent, { kind: 'invalid' });
    assert.deepEqual(one({ ...doc(2, null), ModifiedClient: 1767225600000 }).modifiedClient, { status: 'unknown', reason: 'malformed' });
    assert.equal(one({ ...doc(2, null), VisibleName: 7, VissibleName: 7 }).nameStatus, 'invalid');
    assert.equal(one({ ...doc(2, null), VisibleName: '', VissibleName: '' }).nameStatus, 'invalid');
  });

  test('invalid identifiers make the entry unusable and are counted', () => {
    const bad = [sid(0xabc).toUpperCase(), ` ${sid(2)}`, `${sid(2)}/`, '../upload', sid(2).replace(/-/g, ''), `${sid(2)}%00`];
    const listing = parsePrivateListing(bad.map((ID, i) => ({ ...doc(10 + i, null), ID })));
    assert.ok(listing.entries.every((e) => e.id === null && !e.usable));
    assert.equal(listing.summary.invalidIds, bad.length);
    assert.equal(listing.summary.unusable, bad.length);
  });

  test('a Parent that is not a strict UUID is invalid, not root', () => {
    for (const Parent of [sid(0xabc).toUpperCase(), ` ${sid(1)}`, 'root', ' ']) {
      assert.deepEqual(one({ ...doc(2, null), Parent }).parent, { kind: 'invalid' }, Parent);
    }
  });

  test('unknown entry types are kept as "other"', () => {
    const entry = one({ ...doc(2, null), Type: 'TemplateType' });
    assert.equal(entry.kind, 'other');
    assert.equal(entry.typeValid, true);
    assert.equal(parsePrivateListing([{ ...doc(2, null), Type: 'documenttype' }]).summary.other, 1);
  });

  test('non-object entries are unusable', () => {
    const listing = parsePrivateListing([null, 1, 'x', [doc(2, null)]]);
    assert.equal(listing.summary.unusable, 4);
    assert.ok(listing.entries.every((e) => e.id === null));
  });

  test('inherited fields are ignored (own fields only)', () => {
    const polluted = JSON.parse(`{"__proto__": ${JSON.stringify(doc(2, null))}}`);
    const entry = one(polluted);
    assert.equal(entry.id, null);
    assert.deepEqual(entry.parent, { kind: 'missing' });
  });
});

describe('private metadata: names', () => {
  test('conflicting VisibleName and VissibleName are reported as a conflict, never silently chosen', () => {
    const entry = one({ ...doc(2, null), VisibleName: 'First', VissibleName: 'Second' });
    assert.equal(entry.nameStatus, 'conflict');
    assert.equal(matchEntryName(entry, 'First'), 'conflict');
    assert.equal(matchEntryName(entry, 'Second'), 'conflict');
    assert.equal(matchEntryName(entry, 'Third'), 'no-match');
    assert.equal(parsePrivateListing([{ ...doc(2, null), VisibleName: 'A', VissibleName: 'B' }], { includeNames: true }).summary.nameConflicts, 1);
  });

  test('one valid and one invalid spelling still blocks a match on the valid one', () => {
    const entry = one({ ...doc(2, null), VisibleName: 'Target', VissibleName: 5 });
    assert.equal(entry.nameStatus, 'invalid');
    assert.equal(matchEntryName(entry, 'Target'), 'conflict');
  });

  test('duplicate names are kept (selection refuses ambiguity)', () => {
    const listing = parsePrivateListing([doc(2, null, 'Same'), doc(3, null, 'Same')], { includeNames: true });
    assert.equal(listing.entries.filter((e) => matchEntryName(e, 'Same') === 'match').length, 2);
  });
});

describe('private metadata: duplicate identifiers and limits', () => {
  test('duplicate identifiers refuse the whole listing', () => {
    throwsCode(() => parsePrivateListing([doc(2, null), folder(2, null)]), 'LISTING_INCONSISTENT', /duplicate identifiers/);
  });

  test('duplicates differing only in case, or among invalid IDs, also refuse', () => {
    throwsCode(() => parsePrivateListing([doc(0xabc, null), { ...doc(3, null), ID: sid(0xabc).toUpperCase() }]), 'LISTING_INCONSISTENT');
    throwsCode(() => parsePrivateListing([{ ...doc(2, null), ID: 'bad' }, { ...doc(3, null), ID: 'BAD' }]), 'LISTING_INCONSISTENT');
  });

  test('more than 10,000 entries is refused; exactly 10,000 is accepted', () => {
    assert.equal(MAX_LISTING_ENTRIES, 10_000);
    const many = Array.from({ length: MAX_LISTING_ENTRIES }, (_, i) => doc(i + 1, null));
    assert.equal(parsePrivateListing(many).summary.entryCount, 10_000);
    throwsCode(() => parsePrivateListing([...many, doc(20_000, null)]), 'TOO_LARGE');
  });

  test('a non-array listing is refused', () => {
    for (const data of [{}, null, 'x', 1]) throwsCode(() => parsePrivateListing(data), 'UNEXPECTED_STRUCTURE');
  });
});

describe('private metadata: ModifiedClient', () => {
  test('well-formed ISO UTC timestamps are known; everything else is unknown (malformed)', () => {
    for (const ok of ['2026-01-01T00:00:00Z', '2026-01-01T00:00:00.123Z', '2026-01-01T00:00:00.123456789Z']) {
      assert.deepEqual(one({ ...doc(2, null), ModifiedClient: ok }).modifiedClient, { status: 'known', value: ok });
    }
    for (const bad of ['', '2026-01-01', '1767225600000', '2026-01-01T00:00:00+01:00', '2026-13-45T99:00:00Z', ' 2026-01-01T00:00:00Z', null, true, {}]) {
      assert.deepEqual(one({ ...doc(2, null), ModifiedClient: bad }).modifiedClient, { status: 'unknown', reason: 'malformed' }, String(bad));
    }
  });

  test('unknown timestamps are counted', () => {
    const noStamp = doc(3, null); delete noStamp.ModifiedClient;
    assert.equal(parsePrivateListing([doc(2, null), noStamp, { ...doc(4, null), ModifiedClient: 'x' }]).summary.modifiedClientUnknown, 2);
  });
});

describe('private metadata: privacy', () => {
  test('names never appear in JSON, inspection or summaries', () => {
    const listing = parsePrivateListing([doc(2, null, SENTINEL_NAME), { ...doc(3, null), VisibleName: SENTINEL_NAME, VissibleName: 'x' }], { includeNames: true });
    assert.ok(!JSON.stringify(listing).includes(SENTINEL_NAME));
    assert.ok(!inspect(listing, { depth: 10, showHidden: true }).includes(SENTINEL_NAME));
    assert.ok(!JSON.stringify(listing.summary).includes(sid(2)));
  });

  test('listing errors contain no identifiers or names', () => {
    for (const data of [[doc(2, null, SENTINEL_NAME), doc(2, null, SENTINEL_NAME)], { [SENTINEL_NAME]: sid(2) }]) {
      try {
        parsePrivateListing(data);
        assert.fail('expected an error');
      } catch (err) {
        assert.ok(err instanceof BridgeError);
        const text = `${err.message} ${JSON.stringify(err.details)}`;
        assert.ok(!text.includes(SENTINEL_NAME) && !text.includes(sid(2)), text);
      }
    }
  });

  test('the Stage 1B privacy-safe listing is unchanged by the private model', () => {
    const data = syntheticListing();
    const before = JSON.stringify(validateListing(data));
    parsePrivateListing(data, { includeNames: true });
    assert.equal(JSON.stringify(validateListing(data)), before);
    assert.deepEqual(Object.keys(validateListing(data).entries[0]!).sort(), ['id', 'kind']);
  });

  test('sameId compares identifier values and refuses non-tokens', () => {
    assert.equal(sameId(parseDocumentId(sid(2)), parseDocumentId(sid(2))), true);
    assert.equal(sameId(parseDocumentId(sid(2)), parseDocumentId(sid(3))), false);
    assert.equal(sameId(null, parseDocumentId(sid(2))), false);
    assert.equal(sameId({} as never, {} as never), false);
  });
});

describe('command context', () => {
  test('counts requests up to the per-command limit of 10, never more', () => {
    assert.equal(MAX_REQUESTS_PER_COMMAND, 10);
    const ctx = createCommandContext();
    for (let i = 0; i < 10; i++) consumeCommandRequest(ctx);
    assert.equal(commandRequestsUsed(ctx), 10);
    assert.equal(commandRequestsRemaining(ctx), 0);
    throwsCode(() => consumeCommandRequest(ctx), 'DISCOVERY_LIMIT');
    assert.equal(commandRequestsUsed(ctx), 10);
  });

  test('the limit can be lowered but never raised', () => {
    for (const bad of [0, 11, 1.5, -1, Number.NaN]) assert.throws(() => createCommandContext({ maxRequests: bad }), RangeError);
    const ctx = createCommandContext({ maxRequests: 2 });
    consumeCommandRequest(ctx);
    consumeCommandRequest(ctx);
    throwsCode(() => consumeCommandRequest(ctx), 'DISCOVERY_LIMIT');
  });

  test('forged, copied or proxied contexts are refused', () => {
    const real = createCommandContext();
    for (const forged of [{}, { ...real }, Object.create(real as object), new Proxy(real as object, {}), null]) {
      throwsCode(() => consumeCommandRequest(forged as CommandContext), 'SELECTION_REFUSED', /invalid command context/);
      assert.equal(isContextActive(forged), false);
    }
    assert.equal(isContextActive(real), true);
  });

  test('closed contexts refuse further requests', () => {
    const ctx = createCommandContext();
    closeCommandContext(ctx);
    throwsCode(() => consumeCommandRequest(ctx), 'SELECTION_REFUSED', /closed/);
    assert.equal(isContextActive(ctx), false);
  });

  test('a cancelled signal stops the command', () => {
    const controller = new AbortController();
    const ctx = createCommandContext({ signal: controller.signal });
    consumeCommandRequest(ctx);
    controller.abort();
    throwsCode(() => assertContextActive(ctx), 'CANCELLED');
    throwsCode(() => consumeCommandRequest(ctx), 'CANCELLED');
    assert.equal(commandRequestsUsed(ctx), 1);
  });

  test('only a real AbortSignal is accepted', () => {
    assert.throws(() => createCommandContext({ signal: { aborted: false } as AbortSignal }), TypeError);
  });
});
