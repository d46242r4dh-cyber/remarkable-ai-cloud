import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { RECOGNIZED_FIELD_NAMES, parseListingBody, validateListing } from '../../src/device/listing.ts';
import { BridgeError } from '../../src/errors.ts';
import { SENTINEL_FIELD, SENTINEL_NAME, syntheticListing } from '../fixtures/synthetic.ts';

const encode = (text: string) => new TextEncoder().encode(text);

function expectCode(fn: () => unknown, code: string): BridgeError {
  let caught: unknown;
  assert.throws(fn, (err: unknown) => {
    caught = err;
    return err instanceof BridgeError && err.code === code;
  });
  return caught as BridgeError;
}

describe('validateListing: valid responses', () => {
  test('counts folders and documents in a synthetic listing', () => {
    const { summary, entries } = validateListing(syntheticListing());
    assert.deepEqual(
      { entryCount: summary.entryCount, folders: summary.folders, documents: summary.documents, other: summary.other },
      { entryCount: 3, folders: 1, documents: 2, other: 0 },
    );
    assert.equal(entries.length, 3);
    assert.deepEqual(Object.keys(entries[0]!).sort(), ['id', 'kind']);
  });

  test('keeps no document names or other values', () => {
    const serialized = JSON.stringify(validateListing(syntheticListing()));
    assert.ok(!serialized.includes(SENTINEL_NAME));
    assert.ok(!serialized.includes('Synthetic PDF'));
  });

  test('reports recognized field names only and counts the rest', () => {
    const data = syntheticListing();
    data[0]!['My Private Notes'] = 'x';
    data[1]![SENTINEL_FIELD] = 'x'; // identifier-like, but not recognized
    data[2]![SENTINEL_FIELD] = 'y'; // same name again: counted once
    const { summary } = validateListing(data);
    assert.ok(summary.fieldNames.includes('VissibleName'));
    assert.ok(!summary.fieldNames.includes('My Private Notes'));
    assert.ok(!summary.fieldNames.includes(SENTINEL_FIELD));
    assert.equal(summary.unknownFieldCount, 2);
    assert.ok(!JSON.stringify(summary).includes(SENTINEL_FIELD));
  });

  test('the synthetic listing uses recognized fields only', () => {
    assert.equal(validateListing(syntheticListing()).summary.unknownFieldCount, 0);
  });

  test('every reported field name comes from the fixed recognized list', () => {
    const data = syntheticListing();
    data[0]!['futureField'] = 1;
    for (const name of validateListing(data).summary.fieldNames) {
      assert.ok(RECOGNIZED_FIELD_NAMES.includes(name), name);
    }
  });

  test('the recognized list cannot be extended at runtime', () => {
    assert.ok(Object.isFrozen(RECOGNIZED_FIELD_NAMES));
    assert.throws(() => { (RECOGNIZED_FIELD_NAMES as string[]).push(SENTINEL_FIELD); }, TypeError);
  });

  test('accepts an empty listing', () => {
    assert.equal(validateListing([]).summary.entryCount, 0);
  });

  test('accepts lowercase id/type and tolerates unknown fields and types', () => {
    const { summary } = validateListing([
      { id: 'a', type: 'DocumentType', futureField: { nested: true } },
      { ID: 'b', Type: 'SomeFutureType' },
    ]);
    assert.equal(summary.documents, 1);
    assert.equal(summary.other, 1);
  });
});

describe('validateListing: unexpected structures', () => {
  test('rejects non-array top-level values', () => {
    for (const value of [{ documents: [] }, null, 42, 'text', true]) {
      expectCode(() => validateListing(value), 'UNEXPECTED_STRUCTURE');
    }
  });

  test('top-level object errors report a field count, not field names', () => {
    const err = expectCode(() => validateListing({ [SENTINEL_NAME]: 1 }), 'UNEXPECTED_STRUCTURE');
    assert.equal(err.details.topLevelFieldCount, 1);
    assert.ok(!JSON.stringify(err.details).includes(SENTINEL_NAME));
  });

  test('rejects entries without a usable ID or type', () => {
    for (const bad of [
      { Type: 'DocumentType', VissibleName: SENTINEL_NAME },
      { ID: '', Type: 'DocumentType' },
      { ID: '   ', Type: 'DocumentType' },
      { ID: 7, Type: 'DocumentType' },
      { ID: 'x' },
      { ID: 'x', Type: 3 },
      'string-entry',
      null,
      ['nested-array'],
    ]) {
      const err = expectCode(() => validateListing([...syntheticListing(), bad]), 'UNEXPECTED_STRUCTURE');
      assert.equal(err.details.invalidEntries, 1);
      assert.equal(err.details.entryCount, 4);
      assert.equal(typeof err.details.unknownFieldCount, 'number');
      assert.ok(!err.message.includes(SENTINEL_NAME));
      assert.ok(!JSON.stringify(err.details).includes(SENTINEL_NAME));
    }
  });
});

describe('parseListingBody', () => {
  test('parses UTF-8 JSON and tolerates a byte-order mark', () => {
    assert.deepEqual(parseListingBody(encode('[1]')), [1]);
    assert.deepEqual(parseListingBody(encode('﻿[]')), []);
  });

  test('rejects malformed JSON without echoing the body', () => {
    for (const body of [`[{"VissibleName":"${SENTINEL_NAME}"`, '', 'not json', '{"a":}']) {
      const err = expectCode(() => parseListingBody(encode(body)), 'MALFORMED_JSON');
      assert.ok(!err.message.includes(SENTINEL_NAME));
      assert.ok(!JSON.stringify(err.details).includes(SENTINEL_NAME));
    }
  });

  test('rejects invalid UTF-8', () => {
    expectCode(() => parseListingBody(new Uint8Array([0x5b, 0xff, 0xfe, 0x5d])), 'MALFORMED_JSON');
  });
});
