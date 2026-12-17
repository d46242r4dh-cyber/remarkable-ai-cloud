// Agent 3 P2: a sequence question is answered with what it asks for. Before, any ask that was not
// read ("the sum of 2 + 4 + 6 + ... + 20", "how many terms", "the next term", "the common
// difference") was answered with the general term, labelled verified-exact: "Find the sum of the
// arithmetic series 2 + 4 + 6 + ... + 20" gave "aₙ = 2n" (the sum is 110). Synthetic only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createMathSolver } from '../../../../src/subjects/math/solver.ts';
import { request, signal } from '../../../fixtures/subjects/requests.ts';
import type { StudyMode } from '../../../../src/contracts/index.ts';

const m = createMathSolver();
const req = (lines: string[], mode: StudyMode) => request(lines, { subject: 'mathematics', mode, hintsFirst: false });
const analyze = (lines: string[], mode: StudyMode = 'full-explanation') => m.analyze(req(lines, mode), signal());
const ans = async (q: string) => { const r = await analyze([q]); return `${r.answer?.text ?? ''}${r.answer === undefined ? ` [${r.status}: ${r.reason ?? ''}]` : ''}`; };
const verifiedOf = async (lines: string[], mode: StudyMode = 'full-explanation') => (await m.solve(req(lines, mode), signal())).verified;

describe('the sum of a series written with its last term', () => {
  test('is the sum of every term up to the last one', async () => {
    assert.equal(await ans('Find the sum of the arithmetic series 2 + 4 + 6 + ... + 20'), 'S_10 = 110');
    assert.equal(await ans('Evaluate 2 + 4 + 6 + ... + 20'), 'S_10 = 110');
    assert.equal(await ans('Find the sum of 1 + 3 + 5 + ... + 99'), 'S_50 = 2500');
    assert.equal(await ans('Find the sum of the series 5 + 8 + 11 + ... + 50'), 'S_16 = 440');
    assert.equal(await ans('Find the sum of the geometric series 3 + 6 + 12 + ... + 96'), 'S_6 = 189');
    assert.equal(await ans('Find the sum of the sequence 2, 4, 6, ..., 20'), 'S_10 = 110');
    assert.equal(await ans('Calculate 20 + 17 + 14 + ... + 2'), 'S_7 = 77');
  });
  test('shows how many terms there are and is verified by listing them', async () => {
    const r = await analyze(['Find the sum of the arithmetic series 2 + 4 + 6 + ... + 20']);
    assert.ok(r.steps.some((s) => /n = 10/.test(s.math ?? '')), JSON.stringify(r.steps));
    assert.equal(r.verification?.method, 'Direct generation of the terms');
    assert.equal(r.evidence?.label, 'verified-exact');
  });
  test('a last term that is not in the sequence is refused, naming it', async () => {
    for (const q of ['Find the sum of 2 + 4 + 6 + ... + 21', 'Find the sum of the geometric series 3 + 6 + 12 + ... + 100']) {
      const r = await analyze([q]);
      assert.notEqual(r.status, 'solved', `${q}: ${r.answer?.text}`);
      assert.match(r.reason ?? '', /(21|100) is not a term/, q);
      assert.equal(await verifiedOf([q]), false, q);
    }
  });
  test('the student\'s sum is checked', async () => {
    assert.equal((await analyze(['Find the sum of 2 + 4 + 6 + ... + 20', '110'], 'check-my-work')).work?.status, 'correct');
    const wrong = await analyze(['Find the sum of 2 + 4 + 6 + ... + 20', 'S = 100'], 'check-my-work');
    assert.equal(wrong.work?.status, 'incorrect');
    assert.equal(wrong.work?.findings[0]?.correction, 'S_10 = 110');
  });
});

describe('a sum asked with neither the number of terms nor the last term', () => {
  test('a series that converges is summed to infinity, and says so', async () => {
    const r = await analyze(['Find the sum of the series 8 + 4 + 2 + 1 + ...']);
    assert.equal(r.answer?.text, 'S∞ = 16');
    assert.ok(r.notices.some((n) => /infinite/i.test(n)), JSON.stringify(r.notices));
  });
  test('otherwise it is refused, never answered with the general term', async () => {
    for (const q of ['Find the sum of the arithmetic series 2 + 4 + 6 + ...', 'Find the sum of the geometric series 3 + 6 + 12 + ...', 'Find the sum of the sequence 2, 4, 6, ...']) {
      const r = await analyze([q]);
      assert.notEqual(r.status, 'solved', `${q}: ${r.answer?.text}`);
      assert.match(r.reason ?? '', /number of terms/i, q);
      assert.equal(await verifiedOf([q]), false, q);
    }
  });
});

describe('other asks about a sequence', () => {
  test('how many terms', async () => {
    assert.equal(await ans('How many terms are in the sequence 3, 7, 11, ..., 99?'), 'n = 25');
    assert.equal(await ans('Find the number of terms in 2 + 4 + 6 + ... + 20'), 'n = 10');
    assert.equal(await ans('How many terms does the geometric sequence 2, 6, 18, ..., 4374 have?'), 'n = 8');
    assert.equal((await analyze(['How many terms are in the sequence 3, 7, 11, ...?'])).status === 'solved', false);
  });
  test('the next term or terms', async () => {
    assert.equal(await ans('Find the next term of 2, 4, 6, ...'), 'a_4 = 8');
    assert.equal(await ans('What is the next term in the sequence 2, 6, 18, 54, ...?'), 'a_5 = 162');
    assert.equal(await ans('Find the next two terms of 3, 7, 11, 15, ...'), 'a_5 = 19, a_6 = 23');
    assert.equal((await analyze(['Find the next term of 2, 4, 6, ...', '8'], 'check-my-work')).work?.status, 'correct');
    assert.equal((await analyze(['Find the next term of 2, 4, 6, ...', '10'], 'check-my-work')).work?.status, 'incorrect');
  });
  test('the common difference or ratio', async () => {
    assert.equal(await ans('Find the common difference of 3, 7, 11, 15, ...'), 'd = 4');
    assert.equal(await ans('What is the common ratio of the geometric sequence 2, 6, 18, ...?'), 'r = 3');
    assert.equal((await analyze(['Find the common ratio of 3, 7, 11, ...'])).status === 'solved', false);
  });
  test('the sum of the first n terms, as a formula in n', async () => {
    assert.equal(await ans('Find the sum of the first n terms of 2, 4, 6, ...'), 'Sₙ = n² + n');
    assert.equal(await ans('Find an expression for the sum of the first n terms of the geometric series 3 + 6 + 12 + ...'), 'Sₙ = 3 × 2^n - 3');
  });
});

describe('a stated first or last term is not a term number', () => {
  test('"first term 3" and "a1 = 3" give the first term; the term asked for is the one answered', async () => {
    assert.equal(await ans('An arithmetic sequence has first term 3 and common difference 4. Find the 10th term.'), 'a_10 = 39');
    assert.equal(await ans('A geometric sequence has first term 5 and common ratio 2. Find the 6th term.'), 'a_6 = 160');
    assert.equal(await ans('An arithmetic sequence has a1 = 3 and d = 4. Find a10.'), 'a_10 = 39');
    assert.equal(await ans('An arithmetic series has first term 3, common difference 4 and last term 99. Find the sum.'), 'S_25 = 1275');
  });
});

describe('controls', () => {
  test('existing asks are unchanged', async () => {
    assert.equal(await ans('Find the sum of the first 10 terms of 2, 4, 6, ...'), 'S_10 = 110');
    assert.equal(await ans('Find S_10 for the arithmetic sequence 3, 7, 11, ...'), 'S_10 = 210');
    assert.equal(await ans('Find the 10th term of the arithmetic sequence 3, 7, 11, ...'), 'a_10 = 39');
    assert.equal(await ans('Find the nth term of 3, 7, 11, 15, ...'), 'aₙ = 4n - 1');
    assert.equal(await ans('Find the general term of 2, 6, 18, ...'), 'aₙ = 2 × 3^(n - 1)');
    assert.equal(await ans('Find the sum to infinity of 8, 4, 2, 1, ...'), 'S∞ = 16');
    assert.equal(await ans('Which term is 99 in 3, 7, 11, 15, ...'), '99 is term number 25');
    assert.equal(await ans('Find the sum of the first 10 terms of 2 + 4 + 6 + ...'), 'S_10 = 110');
    assert.equal(await ans('3, 7, 11, 15, ...'), 'aₙ = 4n - 1');
    assert.equal((await analyze(['Find the next term of 1, 2, 4, 7, ...'])).status, 'ambiguous');
  });
});
