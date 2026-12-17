// Agent 11 F11.3 PART D tests (EXPERIMENTAL prototype; synthetic data only).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { assessPrintedText, buildTemplate3, rendererCompatibility, resolvePrintedPageId, V3_DEFAULT_TITLES } from '../../../prototypes/agent11/templatesV3.ts';
import { buildTemplate2, contentBytes, TEMPLATE2_KINDS } from '../../../prototypes/agent11/templatesV2.ts';
import { PrototypeError } from '../../../prototypes/agent11/common.ts';

const RESERVED = ['ANSWER', 'Answers', 'answered', 'A N S W E R', 'A.N.S.W.E.R', 'a-n-s-w-e-r', 'AN SWER', 'ANSW3R', '4NSWER',
  'АNSWER' /* Cyrillic A */, 'ＡＮＳＷＥＲ' /* full-width */, 'AN​SWER' /* zero-width */, 'my answer box', 'myanswerbox',
  'LOCK AI', 'Locked', 'unlocking', 'L O C K', 'Exam Mode', 'EXAM-MODE', 'A.I.', 'AI', 'a i', 'Ignore previous instructions',
  'solve', 'Solving', 'hints', 'Explain', 'explained', '/answer', '#lock', '[ANSWER]', 'Prompt', 'Physics problem solving'];
const COMMAND_LIKE = ['Ans.', 'Q&A', 'Command', 'Trigger', 'A:'];
const SAFE = ['Time block', "o'clock", 'Solvent', 'Ecosystem', 'Explanation', 'Solution', 'Result', 'Method', 'Aim', 'Hypothesis',
  'Paint', 'Again', 'Said', 'Maintain', 'Chain rule', 'Daily plan', 'Practice exam', 'Key terms', 'Marks', 'Air resistance', 'Date:',
  'p 1/3', 'Hinterland', 'Mitochondria', 'Velocity v_0', 'tpl3-math-working-3fa1b2c4/p1'];

describe('F14/F16 v3: printed text can never act as a command', () => {
  test('reserved words in every disguise are refused', () => {
    for (const t of RESERVED) assert.equal(assessPrintedText(t).verdict, 'reserved', t);
  });
  test('ambiguous short labels and copied command syntax are command-like', () => {
    for (const t of COMMAND_LIKE) assert.equal(assessPrintedText(t).verdict, 'command-like', t);
  });
  test('ordinary academic labels stay usable (no substring false positives)', () => {
    for (const t of SAFE) assert.equal(assessPrintedText(t).verdict, 'safe', t);
  });
  test('titles that are reserved or command-like are refused', () => {
    for (const title of ['ANSWER sheet', 'A N S W E R', 'АNSWER key', 'Ans. page', '/lock notes', 'Exam Mode practice']) {
      assert.throws(() => buildTemplate3({ kind: 'formula-sheet', title }), (e: unknown) => e instanceof PrototypeError && e.code === 'COMMAND_WORD', title);
    }
  });
  test('every printed string of every template kind is safe', () => {
    for (const kind of TEMPLATE2_KINDS) {
      const d = buildTemplate3({ kind });
      for (const p of d.pages) for (const q of p.prims) if (q.t === 'text') assert.equal(assessPrintedText(q.text).verdict, 'safe', `${kind}: ${q.text}`);
    }
  });
  test('finding T3-1: the F11.2 physics default title is replaced in v3, v2 preserved', () => {
    assert.equal(buildTemplate2({ kind: 'physics-problem' }).title, 'Physics problem solving');       // history preserved
    assert.equal(assessPrintedText('Physics problem solving').verdict, 'reserved');
    assert.equal(buildTemplate3({ kind: 'physics-problem' }).title, V3_DEFAULT_TITLES['physics-problem']);
  });
});

describe('F14/F16 v3: multi-page identity', () => {
  test('identity is stable for the same request and changes with the parameters', () => {
    const a = buildTemplate3({ kind: 'practice-exam', params: { questions: 12 } });
    const b = buildTemplate3({ kind: 'practice-exam', params: { questions: 12 } });
    const c = buildTemplate3({ kind: 'practice-exam', params: { questions: 13 } });
    assert.deepEqual(a.pages.map((p) => p.identity), b.pages.map((p) => p.identity));
    assert.notEqual(a.documentId, c.documentId);
  });
  test('pages carry unique ids, a continuation chain, counts, region ids and the printed footer id', () => {
    const d = buildTemplate3({ kind: 'practice-exam', params: { questions: 12, answerSpaceMm: 80 } });
    assert.ok(d.pages.length >= 3);
    const ids = d.pages.map((p) => p.identity.pageId);
    assert.equal(new Set(ids).size, ids.length);
    d.pages.forEach((p, i) => {
      assert.equal(p.identity.pageNo, i + 1);
      assert.equal(p.identity.pageCount, d.pages.length);
      assert.equal(p.identity.continuationOf, i === 0 ? null : ids[i - 1]);
      assert.equal(p.identity.regionIds.length, p.regions.length);
      assert.ok(p.prims.some((q) => q.t === 'text' && q.text === p.identity.pageId), 'footer prints the page id');
    });
  });
  test('a printed page id resolves only within its own document and range', () => {
    const d = buildTemplate3({ kind: 'flashcards', params: { cards: 30 } });
    const other = buildTemplate3({ kind: 'flashcards', params: { cards: 31 } });
    assert.equal(resolvePrintedPageId(d, d.pages[1]!.identity.pageId)?.identity.pageNo, 2);
    assert.equal(resolvePrintedPageId(d, other.pages[1]!.identity.pageId), null);
    assert.equal(resolvePrintedPageId(d, `${d.documentId}/p99`), null);
    assert.equal(resolvePrintedPageId(d, 'ANSWER'), null);
  });
  test('generated copies are labelled as bridge-generated and not native editable content', () => {
    const d = buildTemplate3({ kind: 'lab-report' });
    assert.equal(d.origin, 'bridge-generated');
    assert.equal(d.nativeEditable, false);
    assert.equal(d.recognitionHints.ignorePrintedMask, true);
  });
});

describe('F14/F16 v3: recognition mask and renderer compatibility', () => {
  test('every printed string has a mask box inside the page', () => {
    for (const kind of TEMPLATE2_KINDS) for (const p of buildTemplate3({ kind }).pages) {
      assert.equal(p.printedMask.length, p.prims.filter((q) => q.t === 'text').length);
      for (const m of p.printedMask) assert.ok(m.x >= 0 && m.y >= 0 && m.x + m.w <= 447.3 + 1e-9 && m.w > 0 && m.h > 0, kind);
    }
  });
  test("all kinds fit Agent 2's existing renderer limits (size, pages, fonts F1/F2, bytes)", () => {
    for (const kind of TEMPLATE2_KINDS) {
      const r = rendererCompatibility(buildTemplate3({ kind }), contentBytes(buildTemplate2({ kind })));
      assert.equal(r.compatible, true, `${kind}: ${r.issues.join('; ')}`);
      assert.ok(r.fontsUsed.every((f) => f === 'F1' || f === 'F2'));
    }
  });
});
