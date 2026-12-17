import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_THRESHOLDS, detectCommands, sha256Hex, validateThresholds } from '../../../src/activation/index.ts';
import { result } from '../../fixtures/recognition/synthetic.ts';

describe('sha256 (pure)', () => {
  test('matches the FIPS 180-4 test vectors', () => {
    assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    assert.equal(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'), '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
  });
});

describe('command detection', () => {
  test('ANSWER, LOCK AI and UNLOCK AI on their own line are recognized', () => {
    const r = detectCommands(result([{ text: 'ANSWER', line: 0 }, { text: 'LOCK AI', line: 2 }, { text: 'UNLOCK AI', line: 4 }]));
    assert.deepEqual(r.commands.map((c) => c.kind), ['ANSWER', 'LOCK_AI', 'UNLOCK_AI']);
    assert.equal(r.rejections.length, 0);
  });

  test('surrounding spaces are tolerated, nothing else is', () => {
    assert.equal(detectCommands(result([{ text: '  ANSWER  ' }])).commands.length, 1);
  });

  for (const [text, reason] of [
    ['answer', 'not-uppercase'], ['Answer', 'not-uppercase'], ['lock ai', 'not-uppercase'],
    ['ANSWER?', 'decorated'], ['ANSWER:', 'decorated'], ['ANS WER', 'decorated'], ['-ANSWER-', 'decorated'],
  ] as const) {
    test(`"${text}" is rejected (${reason})`, () => {
      const r = detectCommands(result([{ text }]));
      assert.equal(r.commands.length, 0);
      assert.equal(r.rejections[0]?.reason, reason);
    });
  }

  test('a command inside a sentence or with other words is not a command', () => {
    for (const text of ['Write ANSWER here', 'ANSWER the question', 'THE ANSWER IS 4', 'LOCK AI NOW']) {
      assert.equal(detectCommands(result([{ text }])).commands.length, 0, text);
    }
  });

  test('look-alike letters from other scripts never match (Cyrillic A)', () => {
    const r = detectCommands(result([{ text: 'АNSWER' }]));
    assert.equal(r.commands.length, 0);
  });

  test('a command sharing its line with other handwriting is rejected as not standalone', () => {
    const r = detectCommands(result([{ text: 'ANSWER', line: 0, x: 80 }, { text: 'x = 4', line: 0, x: 600 }]));
    assert.equal(r.commands.length, 0);
    assert.equal(r.rejections[0]?.reason, 'not-standalone');
  });

  test('a multi-line block reports every command kind it contains, once each (a LOCK AI is never hidden)', () => {
    const r = detectCommands(result([{ text: 'ANSWER\nnotes\nLOCK AI\nANSWER' }]));
    assert.equal(r.commands.length, 0);
    assert.deepEqual(r.rejections.map((x) => [x.kind, x.reason]), [['ANSWER', 'multi-line'], ['LOCK_AI', 'multi-line']]);
  });

  test('a multi-line block containing a command is rejected', () => {
    const r = detectCommands(result([{ text: 'what is 2+2\nANSWER' }]));
    assert.equal(r.commands.length, 0);
    assert.equal(r.rejections[0]?.reason, 'multi-line');
  });

  test('math or diagram blocks never activate', () => {
    const r = detectCommands(result([{ text: 'ANSWER', kind: 'math' }]));
    assert.equal(r.commands.length, 0);
    assert.equal(r.rejections[0]?.reason, 'not-text');
  });

  test('low confidence fails closed; UNLOCK AI needs the strictest threshold', () => {
    assert.equal(detectCommands(result([{ text: 'ANSWER', confidence: 0.89 }])).rejections[0]?.reason, 'low-confidence');
    assert.equal(detectCommands(result([{ text: 'ANSWER', confidence: 0.9 }])).commands.length, 1);
    assert.equal(detectCommands(result([{ text: 'UNLOCK AI', confidence: 0.93 }])).rejections[0]?.reason, 'low-confidence');
    assert.ok(DEFAULT_THRESHOLDS.UNLOCK_AI > DEFAULT_THRESHOLDS.ANSWER);
  });

  test('thresholds can be raised but not lowered below the floor', () => {
    assert.equal(validateThresholds({ ANSWER: 0.97 }).ANSWER, 0.97);
    assert.throws(() => validateThresholds({ ANSWER: 0.5 }), RangeError);
    assert.throws(() => validateThresholds({ UNLOCK_AI: Number.NaN }), RangeError);
    assert.throws(() => validateThresholds({ LOCK_AI: 1.2 }), RangeError);
  });
});
