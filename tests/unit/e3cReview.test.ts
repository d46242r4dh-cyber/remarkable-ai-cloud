// E3c: the private review page and its shared scoring, on SYNTHETIC pages only (no process,
// file or network access), plus the extraction stage timing hook used by the E3c run.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { SCORING_JS, buildComparisonPage, escapeHtml, reviewData, reviewLines, reviewPageView, type ReviewInput } from '../../scripts/e3c/reviewPage.ts';
import { extractNotebook, type PageExtraction } from '../../src/extraction/pageExtraction.ts';
import { openPdf } from '../../src/extraction/pdfDocument.ts';
import { extractPageVectors } from '../../src/extraction/vectorContent.ts';
import { composeRecognition, planRecognition, type EngineWord } from '../../src/recognition/inkRecognition.ts';
import { WRITERS, corpusPdf } from '../fixtures/syntheticCorpus.ts';
import { truthEngineOutput } from '../helpers/truthEngine.ts';
import { addLine, emptyTally } from '../helpers/recognitionMetrics.ts';

const E3C = vm.runInNewContext(`${SCORING_JS}\nE3C`, Object.create(null));

describe('E3c shared scoring (page and scoreTranscription.ts)', () => {
  test('equals the E3b metric for text and for maths without escapes', () => {
    const cases: Array<[string, string, boolean]> = [
      ['the quick brown fox', 'the quick brown fox', false],
      ['the quick brwn fox', 'the quick brown fox', false],
      ['  hello   world ', 'hello world', false],
      ['HELLO world', 'hello world', false],
      ['', 'abc', false],
      ['x+1=7', 'x + 1 = 7', true],
      ['2x-3=S', '2x - 3 = 5', true],
      ['\\frac{3}{4}', '\\frac{3}{4}', true],
      ['y=3x+2', 'y = 3x + 2', true],
    ];
    for (const [rec, truth, math] of cases) {
      const ref = emptyTally();
      const mine = E3C.emptyTally();
      assert.equal(E3C.addLine(mine, rec, truth, math), addLine(ref, rec, truth, math));
      assert.deepEqual({ ...mine }, ref);
    }
  });

  test('maths is compared in one readable form on both sides, without case folding or symbol mapping', () => {
    const same = (a: string, b: string) => E3C.readableMath(a) === E3C.readableMath(b);
    assert.ok(same('x^2+1', 'x^{2} + 1'));
    assert.ok(same('x²', 'x^{2}'));
    assert.ok(same('x_1', 'x_{1}'));
    assert.ok(same('x₁₂', 'x_{12}'));
    assert.ok(same('50\\%', '50%'));
    assert.ok(same('a\\&b', 'a&b'));
    assert.ok(!same('X', 'x'));
    assert.ok(!same('3×4', '3x4'));
    assert.ok(!same('\\frac{1}{2}', '1/2'));
  });

  test('crossed-out writing between ~~ marks is left out and counted', () => {
    assert.equal(E3C.countCrossedOut('my ~~old~~ new ~~x~~'), 2);
    assert.equal(E3C.normalizeText(E3C.stripCrossedOut('my ~~old~~ homework')), 'my homework');
  });

  test('scoreRun: lines, categories, ANSWER and crossed-out counts', () => {
    const r = (content: string, command: 'ANSWER' | null = null, possibleCommand = false) => ({ content, command, possibleCommand });
    const line = (key: string, mode: string, strict: object, recommended: object, crossedOut = 0, guess = 'words') => ({ key, number: 0, mode, guess, crossedOut, strict, recommended });
    const data = {
      lines: [
        line('a', 'text', r('hello world'), r('hello world')),
        line('b', 'math', r('x^{2}+1=5'), r('x^{2}+1=5'), 0, 'script'),
        line('c', 'text', r('ANSWER', 'ANSWER'), r('ANSWER', 'ANSWER')),
        line('d', 'text', r('my homework'), r('my homework'), 1),
        line('e', 'text', r('AN5WER', null, true), r('AN5WER', null, true)),
        line('f', 'text', r('ANSWER', 'ANSWER'), r('is')),
        line('g', 'text', r('zzz'), r('zzz')),
        line('h', 'text', r('q'), r('q')),
      ],
    };
    const tr = {
      lines: {
        a: { truth: 'hello world', category: 'words', box: 'ok' },
        b: { truth: 'x^2 + 1 = 5', category: 'script', box: 'ok' },
        c: { truth: 'ANSWER', category: 'answer', box: 'ok' },
        d: { truth: 'my ~~old~~ homework', category: 'words', box: 'ok' },
        e: { truth: 'ANSWER', category: 'answer', box: 'ok' },
        f: { truth: 'is', category: 'words', box: 'cuts-or-merges' },
        g: { truth: '', category: 'drawing', box: 'ok' },
      },
    };
    const res = E3C.scoreRun(data, tr);
    assert.deepEqual([res.total, res.scored, res.notTranscribed, res.drawings, res.noWriting, res.boxProblems], [8, 6, 1, 1, 0, 1]);
    assert.equal(res.runs.strict.tallies.ALL.linesExact, 4);
    assert.equal(res.runs.recommended.tallies.ALL.linesExact, 5);
    assert.equal(res.runs.strict.tallies.script.linesExact, 1);
    assert.deepEqual({ ...res.runs.strict.answer }, { lines: 2, detected: 1, onlyAmongAlternatives: 1, missed: 0, falseTriggers: 1 });
    assert.deepEqual({ ...res.runs.recommended.answer }, { lines: 2, detected: 1, onlyAmongAlternatives: 1, missed: 0, falseTriggers: 0 });
    assert.deepEqual({ ...res.crossed }, { marked: 1, detected: 1, linesCompared: 6, linesAgree: 6 });
    assert.equal(res.perLine.d.strict.exact, true);
    assert.equal(res.perLine.h, undefined);
  });
});

describe('E3c review page (synthetic pages, truth engine)', () => {
  const { pdf, pages } = corpusPdf(WRITERS[0]!, 0, ['fractions', 'answer-command']);
  const extracted: PageExtraction[] = [];
  extractNotebook(pdf, (p) => extracted.push(p));
  const plans = extracted.map((p) => planRecognition(p, { wordFallback: true }));
  const evil = '</script><img src=x onerror=alert(1)>';
  const outputs = extracted.map((p, i) => new Map(truthEngineOutput(p, pages[i]!.builder.truth, plans[i]!.jobs)));
  const [firstJob, words] = [...outputs[0]!].find(([, w]) => w.length > 0)!;
  outputs[0]!.set(firstJob, [{ candidates: [evil, '"\'&<>'], strokes: [...words[0]!.strokes] }, ...words.slice(1)] as EngineWord[]);
  const strict = extracted.map((p, i) => composeRecognition(p, plans[i]!, outputs[i]!, { snapshot: 'synthetic', selection: 'top1', splitMerged: false }));
  const recommended = extracted.map((p, i) => composeRecognition(p, plans[i]!, outputs[i]!, { snapshot: 'synthetic', selection: 'math-context', splitMerged: true }));
  const doc = openPdf(pdf);
  const input: ReviewInput = {
    run: 'e3c-test', inputSha256: '0'.repeat(64), synthetic: true, pdfHref: null, recognizer: 'test engine',
    pages: extracted.map((p, i) => reviewPageView(p, extractPageVectors(doc, doc.pages[i]!), plans[i]!)),
    lines: reviewLines(extracted, plans, strict, recommended),
  };
  const html = buildComparisonPage(input);

  test('one card per line; recognized text hidden at first; no network access and no external resources', () => {
    const total = plans.reduce((n, p) => n + p.lines.length, 0);
    assert.ok(total >= 16);
    assert.equal(html.match(/<article class="line"/g)?.length, total);
    assert.match(html, /<meta http-equiv="Content-Security-Policy" content="default-src 'none';/);
    assert.match(html, /<input type="checkbox" id="reveal" class="toggle">/);
    for (const bad of [/https?:/i, /<script[^>]*\ssrc=/i, /<link/i, /<iframe/i, /<img/i, /(^|[^A-Za-z])url\(/, /@import/i, /fetch\(/, /XMLHttpRequest/, /WebSocket/, /sendBeacon/, /localStorage/]) assert.doesNotMatch(html, bad);
  });

  test('untrusted engine text is escaped in the page and kept intact in the data block', () => {
    assert.ok(html.includes(escapeHtml(evil)));
    assert.equal(html.includes(evil), false);
    const m = html.match(/<script type="application\/json" id="review-data">([\s\S]*?)<\/script>/);
    assert.ok(m);
    const data = JSON.parse(m[1]!);
    assert.deepEqual(data, JSON.parse(JSON.stringify(reviewData(input))));
    assert.ok(JSON.stringify(data).includes(evil));
    assert.equal(data.knownTruth, null);
  });

  test('the page scripts compile', () => {
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((x) => x[1]!);
    assert.equal(scripts.length, 1);
    assert.doesNotThrow(() => new vm.Script(scripts[0]!));
  });

  test('every line keeps both results, the layout-only category default and its exclusions', () => {
    const lines = input.lines;
    assert.deepEqual(lines.map((l) => l.number), lines.map((_, i) => i + 1));
    assert.ok(lines.some((l) => l.guess === 'fraction' && l.fractions > 0));
    assert.ok(lines.some((l) => l.strict.command === 'ANSWER' && l.recommended.command === 'ANSWER'));
    for (const l of lines) assert.match(l.key, /^p\d+-l\d+$/);
  });
});

test('extractNotebook onStage reports every stage and does not change the output', () => {
  const { pdf } = corpusPdf(WRITERS[0]!, 0, ['equations', 'fractions']);
  const plain: PageExtraction[] = [];
  extractNotebook(pdf, (p) => plain.push(p));
  const timed: PageExtraction[] = [];
  const seen: Array<[string, number | null]> = [];
  extractNotebook(pdf, (p) => timed.push(p), { onStage: (stage, page, ms) => { assert.ok(ms >= 0); seen.push([stage, page]); } });
  assert.deepEqual(timed, plain);
  assert.deepEqual(seen, [['pdf', null], ...[0, 1].flatMap((p) => ['vectors', 'reconstruction', 'segmentation', 'output'].map((s): [string, number] => [s, p]))]);
});
