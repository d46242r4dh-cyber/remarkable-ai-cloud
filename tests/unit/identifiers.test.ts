// Stage 1C-3: strict document identifier validation and provenance (synthetic IDs only).

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from 'node:util';
import { documentIdValue, isDocumentId, parseDocumentId } from '../../src/device/identifiers.ts';
import type { DocumentId } from '../../src/device/identifiers.ts';
import { BridgeError } from '../../src/errors.ts';

// Synthetic identifiers only; none is a real tablet identifier.
const VALID = '00000000-0000-4000-8000-000000000001';
const VALID_2 = 'abcdef01-2345-6789-abcd-ef0123456789';
const SENTINEL_ID_TEXT = 'SYNTHETIC-PRIVATE-ID-TEXT-7f3a';

function refused(input: unknown): void {
  assert.throws(
    () => parseDocumentId(input),
    (err: unknown) => {
      assert.ok(err instanceof BridgeError);
      assert.equal(err.code, 'POLICY_VIOLATION');
      assert.match(err.message, /invalid document identifier/);
      return true;
    },
    `should refuse ${inspect(input)}`,
  );
}

describe('document identifier syntax', () => {
  test('accepts exact lowercase UUIDs and returns the same value', () => {
    for (const value of [VALID, VALID_2, '00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-ffff-ffff-ffffffffffff']) {
      assert.equal(documentIdValue(parseDocumentId(value)), value);
    }
  });

  test('refuses uppercase and mixed case (no case folding)', () => {
    refused(VALID_2.toUpperCase());
    refused('Abcdef01-2345-6789-abcd-ef0123456789');
    refused('abcdef01-2345-6789-abcd-ef012345678F');
  });

  test('refuses surrounding or embedded whitespace (no trimming)', () => {
    for (const s of [` ${VALID}`, `${VALID} `, `${VALID}\n`, `\t${VALID}`, VALID.replace('-', ' '), `${VALID} `]) refused(s);
  });

  test('refuses wrong length, missing or extra characters and wrong group sizes', () => {
    for (const s of [
      '', VALID.slice(1), VALID.slice(0, -1), `${VALID}0`, `0${VALID}`,
      '0000000-00000-4000-8000-000000000001', '00000000-0000-4000-8000-0000000000012',
      '00000000000040008000000000000001', '{00000000-0000-4000-8000-000000000001}',
      '00000000-0000-4000-8000-00000000000g', '00000000_0000_4000_8000_000000000001',
    ]) refused(s);
  });

  test('refuses path separators, traversal, query, fragment and percent-encoding', () => {
    for (const s of [
      '00000000-0000-4000-8000-00000000/001', '00000000-0000-4000-8000-0000000000\\1',
      '../../../../../../../../upload/xxxxx', '00000000-0000-4000-8000-0000000000?1',
      '00000000-0000-4000-8000-0000000000#1', '00000000-0000-4000-8000-00000000%2f1',
      '%30000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-00000000000.',
    ]) refused(s);
  });

  test('refuses control characters and Unicode look-alikes', () => {
    for (const s of [
      VALID.replace('1', '\u0000'), VALID.replace('1', '\u007f'),
      VALID.replace('-', '‐'), // hyphen
      VALID.replace('-', '−'), // minus sign
      VALID.replace('0', '０'), // fullwidth zero
      VALID.replace('a', 'а'), // Cyrillic a (VALID has no 'a': stays valid, so also try VALID_2)
      VALID_2.replace('a', 'а'),
      `${VALID.slice(0, 35)}́`, // combining mark at the same length
    ].filter((s) => s !== VALID)) refused(s);
  });

  test('refuses non-strings, including objects that convert to a valid UUID', () => {
    for (const v of [
      undefined, null, 0, 1n, true, Symbol('x'), [VALID], { value: VALID },
      new String(VALID), { toString: () => VALID }, { valueOf: () => VALID },
      { [Symbol.toPrimitive]: () => VALID }, () => VALID,
    ]) refused(v);
  });
});

describe('document identifier provenance', () => {
  test('issued tokens are recognized; everything else is not', () => {
    const id = parseDocumentId(VALID);
    assert.equal(isDocumentId(id), true);
    for (const v of [VALID, {}, Object.create(null), null, undefined, { ...id }, Object.create(id as object), new Proxy(id as object, {})]) {
      assert.equal(isDocumentId(v), false, inspect(v));
    }
  });

  test('forged, copied, serialized, proxied or structurally similar objects cannot yield a value', () => {
    const id = parseDocumentId(VALID);
    const forgeries: unknown[] = [
      {},
      { ...id },
      Object.assign(Object.create(null), id),
      JSON.parse(JSON.stringify(id)),
      structuredClone(id),
      Object.create(id as object),
      new Proxy(id as object, {}),
      { value: VALID },
      VALID,
    ];
    for (const forged of forgeries) {
      assert.throws(() => documentIdValue(forged as DocumentId), /invalid document identifier/, inspect(forged));
    }
  });

  test('tokens are frozen and cannot be mutated or re-pointed', () => {
    const id = parseDocumentId(VALID);
    assert.ok(Object.isFrozen(id));
    assert.equal(Object.getPrototypeOf(id), null);
    assert.throws(() => { (id as Record<string, unknown>).value = VALID_2; }, TypeError);
    assert.throws(() => Object.setPrototypeOf(id, {}), TypeError);
    assert.equal(documentIdValue(id), VALID);
  });

  test('each parse issues a distinct token', () => {
    const a = parseDocumentId(VALID);
    const b = parseDocumentId(VALID);
    assert.notEqual(a, b);
    assert.equal(documentIdValue(a), documentIdValue(b));
  });
});

describe('document identifier privacy', () => {
  test('tokens do not reveal their value through enumeration, JSON or inspection', () => {
    const id = parseDocumentId(VALID);
    assert.deepEqual(Reflect.ownKeys(id), []);
    assert.equal(JSON.stringify(id), '{}');
    assert.ok(!inspect(id, { showHidden: true, depth: 5 }).includes(VALID));
  });

  test('rejection errors never contain the rejected input', () => {
    for (const input of [SENTINEL_ID_TEXT, `${VALID}${SENTINEL_ID_TEXT}`, { toString: () => SENTINEL_ID_TEXT }]) {
      try {
        parseDocumentId(input);
        assert.fail('expected rejection');
      } catch (err) {
        assert.ok(err instanceof BridgeError);
        const text = `${err.message} ${JSON.stringify(err.details)} ${err.stack ?? ''}`;
        assert.ok(!text.includes(SENTINEL_ID_TEXT));
      }
    }
  });
});
