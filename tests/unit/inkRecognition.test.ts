// E3b: recognition adapter (plan -> engine -> compose) on SYNTHETIC pages, with scripted
// engines. These tests check structure, rules and the shared contract; they say nothing
// about recognition accuracy (see scripts/e3b/inkAccuracy.ts for the measured engine).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { isRecognitionResult } from '../../src/contracts/recognition.ts';
import { extractNotebook, type PageExtraction } from '../../src/extraction/pageExtraction.ts';
import { openPdf } from '../../src/extraction/pdfDocument.ts';
import { extractPageVectors } from '../../src/extraction/vectorContent.ts';
import { analyzeInk } from '../../src/extraction/strokes.ts';
import { pointPolylineDist } from '../../src/extraction/geometry.ts';
import { CONFIDENCE, composeRecognition, jobStrokes, planRecognition, type ComposeOptions, type EngineOutput, type InkJob, type RecognitionPlan } from '../../src/recognition/inkRecognition.ts';
import { E3B_REVISED_GLYPHS, EXTRA_GLYPHS, PageBuilder, buildHandwritingPdf, type TruthStroke, type WriterOptions } from '../fixtures/syntheticHandwriting.ts';
import { CATEGORIES, WRITERS, corpusPdf, drawLine, type CorpusLine } from '../fixtures/syntheticCorpus.ts';
import { SIZE, circle, rectangle, strikeThrough } from '../fixtures/syntheticLayouts.ts';
import { truthEngineOutput } from '../helpers/truthEngine.ts';
import { addLine, charAccuracy, emptyTally, lcsLength, levenshtein, lineAccuracy, normalizeMath, normalizeText, wordAccuracy } from '../helpers/recognitionMetrics.ts';

function extract(build: (b: PageBuilder) => void): { page: PageExtraction; b: PageBuilder } {
  const b = new PageBuilder();
  build(b);
  const pages: PageExtraction[] = [];
  extractNotebook(buildHandwritingPdf([{ builder: b }]).pdf, (p) => pages.push(p));
  return { page: pages[0]!, b };
}
type Words = Array<{ candidates: string[]; strokes: number[] }>;
/** The truth engine, with some jobs answered differently. */
function scripted(page: PageExtraction, b: PageBuilder, plan: RecognitionPlan, override: (job: InkJob, truth: Words) => Words | undefined = () => undefined): EngineOutput {
  const truth = truthEngineOutput(page, b.truth, plan.jobs);
  return new Map(plan.jobs.map((j) => {
    const t = (truth.get(j.id) ?? []).map((w) => ({ candidates: [...w.candidates], strokes: [...w.strokes] }));
    return [j.id, override(j, t) ?? t];
  }));
}
const all = (job: InkJob) => job.units.map((_, k) => k);
const compose = (page: PageExtraction, plan: RecognitionPlan, out: EngineOutput, opts: Partial<ComposeOptions> = {}) =>
  composeRecognition(page, plan, out, { snapshot: 'synthetic-snapshot', ...opts });
const runOf = (plan: RecognitionPlan, line = 0) => {
  const p = plan.lines[line]!.parts[0]!;
  assert.equal(p.kind, 'run');
  return p as Extract<typeof p, { kind: 'run' }>;
};
function textLines(texts: readonly string[], strike: number[] = []): { page: PageExtraction; b: PageBuilder } {
  return extract((b) => {
    const r = b.region('text');
    texts.forEach((t, i) => {
      const l = b.newLine();
      const end = b.text(t, 40, 80 + i * 70, SIZE, r, { line: l });
      if (strike.includes(i)) strikeThrough(b, 40, end, 80 + i * 70 - SIZE * 0.3, r, l);
    });
  });
}
function mathLine(line: CorpusLine): { page: PageExtraction; b: PageBuilder } {
  return extract((b) => drawLine(b, line, 30, 100, 22, b.region('math'), WRITERS[0]!, 1));
}

describe('ANSWER command (spec 4.1): uppercase, alone on its line, top candidate only', () => {
  test('a line whose single word reads exactly "ANSWER" is a command, not a block; other lines are not', () => {
    const { page, b } = textLines(['ANSWER', 'the ANSWER is 7', 'ANSWERS', 'answer']);
    const plan = planRecognition(page);
    const c = compose(page, plan, scripted(page, b, plan));
    assert.deepEqual(c.lines.map((l) => l.command), ['ANSWER', null, null, null]);
    assert.equal(c.commands.length, 1);
    assert.equal(c.commands[0]!.line, plan.lines[0]!.line);
    assert.deepEqual([...c.commands[0]!.units].sort((x, y) => x - y), [...plan.jobs.find((j) => j.id === runOf(plan).job)!.units].sort((x, y) => x - y));
    assert.deepEqual(c.result.blocks.map((bl) => bl.content), ['the ANSWER is 7', 'ANSWERS', 'answer']);
    assert.ok(isRecognitionResult(c.result));
  });

  test('"ANSWER" only among the alternatives never triggers; it is flagged as a possible command', () => {
    const { page, b } = textLines(['ANSWER']);
    const plan = planRecognition(page);
    const c = compose(page, plan, scripted(page, b, plan, (j) => [{ candidates: ['ANSWERS', 'ANSWER'], strokes: all(j) }]));
    assert.equal(c.lines[0]!.command, null);
    assert.equal(c.lines[0]!.possibleCommand, true);
    assert.equal(c.commands.length, 0);
    assert.deepEqual(c.result.blocks.map((bl) => bl.content), ['ANSWERS']);
  });

  test('a crossed-out ANSWER is not recognized and never triggers', () => {
    const { page, b } = textLines(['ANSWER'], [0]);
    const plan = planRecognition(page);
    const c = compose(page, plan, scripted(page, b, plan));
    assert.equal(plan.lines[0]!.excluded.crossedOutWords.length, 1);
    assert.equal(c.commands.length, 0);
    assert.ok(c.lines[0]!.notes.includes('crossed-out words not recognized'));
  });
});

describe('merged words: read separately only when no recognized character changes', () => {
  test('"305 71" read as "30571": the measured space is restored and noted', () => {
    const { page, b } = textLines(['305 71']);
    const plan = planRecognition(page);
    const run = runOf(plan);
    assert.equal(run.words?.length, 2);
    const out = scripted(page, b, plan, (j) => (j.id === run.job ? [{ candidates: ['30571'], strokes: all(j) }] : undefined));
    const c = compose(page, plan, out);
    assert.equal(c.lines[0]!.content, '305 71');
    assert.ok(c.lines[0]!.notes.some((n) => n.includes('spaces restored')), c.lines[0]!.notes.join('; '));
    assert.equal(compose(page, plan, out, { splitMerged: false }).lines[0]!.content, '30571');
  });

  test('"is 7" read as "is": the dropped symbol is recovered from the engine\'s own reading of that ink', () => {
    const { page, b } = textLines(['is 7']);
    const plan = planRecognition(page);
    const run = runOf(plan);
    const c = compose(page, plan, scripted(page, b, plan, (j) => (j.id === run.job ? [{ candidates: ['is', 'is7'], strokes: all(j) }] : undefined)));
    assert.equal(c.lines[0]!.content, 'is 7');
    assert.ok(c.lines[0]!.notes.some((n) => n.includes('1 dropped symbol(s) recovered')));
  });

  test('separate readings that disagree with the in-context reading are not used', () => {
    const { page, b } = textLines(['x + 1']);
    const plan = planRecognition(page);
    const run = runOf(plan);
    assert.equal(run.words?.length, 3);
    const out = scripted(page, b, plan, (j) => {
      if (j.id === run.job) return [{ candidates: ['x+1'], strokes: all(j) }];
      if (j.id === run.words![0]) return [{ candidates: ['X', 'x'], strokes: all(j) }];
      if (j.id === run.words![2]) return [{ candidates: [',', '1'], strokes: all(j) }];
      return undefined;
    });
    const c = compose(page, plan, out);
    assert.equal(c.lines[0]!.content, 'x+1');
    assert.ok(!c.lines[0]!.notes.some((n) => n.startsWith('engine read')));
  });

  test('no per-word jobs when the fallback is off; a single-word line never has them', () => {
    const { page } = textLines(['305 71', 'hello']);
    assert.equal(runOf(planRecognition(page, { wordFallback: false })).words, undefined);
    assert.equal(runOf(planRecognition(page), 1).words, undefined);
  });
});

describe('candidate selection: strict top-1 by default; opt-in math-context only among the engine\'s candidates', () => {
  test('R1: a punctuation-only reading gives way to the first letter or digit candidate (math lines), noted', () => {
    const { page, b } = mathLine({ segs: ['y = ', { frac: ['1', '2'] }], math: true });
    const plan = planRecognition(page);
    const frac = plan.lines[0]!.parts.find((p) => p.kind === 'fraction');
    assert.ok(frac !== undefined && frac.kind === 'fraction');
    const out = scripted(page, b, plan, (j) => (j.id === frac.numerator ? [{ candidates: [',', '1', "'"], strokes: all(j) }] : undefined));
    assert.equal(normalizeMath(compose(page, plan, out).lines[0]!.content), 'y=\\frac{,}{2}');
    const mc = compose(page, plan, out, { selection: 'math-context' }).lines[0]!;
    assert.equal(normalizeMath(mc.content), 'y=\\frac{1}{2}');
    assert.ok(mc.notes.includes('math-context R1 "," -> "1"'));
  });

  test('R2: an uppercase letter clearly shorter than digits at the same scale becomes lowercase when the engine offers it', () => {
    const { page, b } = mathLine({ segs: ['x', { sup: '2' }, ' + 1 = 10'], math: true });
    const plan = planRecognition(page);
    const first = plan.lines[0]!.parts[0]!;
    assert.equal(first.kind, 'run');
    const out = scripted(page, b, plan, (j) => (first.kind === 'run' && j.id === first.job ? [{ candidates: ['X', 'x'], strokes: all(j) }] : undefined));
    assert.equal(normalizeMath(compose(page, plan, out).lines[0]!.content), 'X^{2}+1=10');
    const mc = compose(page, plan, out, { selection: 'math-context' }).lines[0]!;
    assert.equal(normalizeMath(mc.content), 'x^{2}+1=10');
    assert.ok(mc.notes.some((n) => n.startsWith('math-context R2 "X" -> "x"')));
  });

  test('R2 needs a digit at the same scale: without one the reading is unchanged', () => {
    const { page, b } = mathLine({ segs: ['c', { sup: '2' }], math: true });
    const plan = planRecognition(page);
    const first = plan.lines[0]!.parts[0]!;
    const out = scripted(page, b, plan, (j) => (first.kind === 'run' && j.id === first.job ? [{ candidates: ['C', 'c'], strokes: all(j) }] : undefined));
    assert.equal(normalizeMath(compose(page, plan, out, { selection: 'math-context' }).lines[0]!.content), 'C^{2}');
  });

  test('nothing is invented: an empty engine answer stays empty and is noted; engine text is escaped for LaTeX', () => {
    const { page, b } = mathLine({ segs: ['a', { sup: '2' }, ' = ', { frac: ['1', '2'] }], math: true });
    const plan = planRecognition(page);
    const sup = plan.lines[0]!.parts.find((p) => p.kind === 'script');
    const frac = plan.lines[0]!.parts.find((p) => p.kind === 'fraction');
    assert.ok(sup?.kind === 'script' && frac?.kind === 'fraction');
    const out = scripted(page, b, plan, (j) => (j.id === sup.job ? [{ candidates: ['{'], strokes: all(j) }] : j.id === frac.denominator ? [] : undefined));
    const l = compose(page, plan, out, { selection: 'math-context' }).lines[0]!;
    assert.equal(normalizeMath(l.content), 'a^{\\{}=\\frac{1}{}');
    assert.ok(l.notes.includes('engine returned nothing for part of the line'));
    assert.equal(l.confidence, CONFIDENCE.withExclusions);
  });
});

describe('shared contract and page structure', () => {
  test('diagram regions become diagram blocks with no invented content', () => {
    const { page, b } = extract((pb) => {
      const t = pb.region('text');
      pb.text('lot oz', 30, 60, SIZE, t, { line: pb.newLine() });
      const r = pb.region('diagram');
      rectangle(pb, 40, 150, 120, 70, r);
      circle(pb, 260, 185, 35, r);
      pb.free([[160, 185], [225, 185]], 1.7, 'diagram', r);
    });
    const plan = planRecognition(page);
    const c = compose(page, plan, scripted(page, b, plan));
    const d = c.result.blocks.filter((bl) => bl.kind === 'diagram');
    assert.equal(d.length, 1);
    assert.deepEqual({ content: d[0]!.content, confidence: d[0]!.confidence }, { content: '', confidence: CONFIDENCE.diagram });
    assert.ok(isRecognitionResult(c.result));
    assert.equal(c.result.snapshot, 'synthetic-snapshot');
  });

  test('engine input: centre-lines in DIPs (96/72), a dot as two points, a loop closed', () => {
    const { page } = textLines(['io']);
    const plan = planRecognition(page);
    const job = plan.jobs.find((j) => j.units.length > 0)!;
    const strokes = jobStrokes(page, job);
    job.units.forEach((u, k) => {
      const unit = page.units.find((x) => x.id === u)!;
      const s = strokes[k]!;
      const c = unit.centreline!;
      assert.equal(s[0], Math.round(c[0]! * (96 / 72) * 100) / 100);
      if (c.length === 2) assert.equal(s.length, 4);
      if (unit.closed) assert.deepEqual(s.slice(-2), s.slice(0, 2));
    });
    assert.ok(job.units.some((u) => page.units.find((x) => x.id === u)!.closed));
  });

  test('structural ceiling on the corpus: a truth engine reads every line back (rough writer: two known script misses)', () => {
    for (const [wi, writer] of WRITERS.entries()) {
      const { pdf, pages } = corpusPdf(writer, wi);
      const ex: PageExtraction[] = [];
      extractNotebook(pdf, (p) => ex.push(p));
      let exact = 0;
      const missed: string[] = [];
      for (const [pi, page] of ex.entries()) {
        const plan = planRecognition(page);
        const truth = pages[pi]!.builder.truth;
        const c = compose(page, plan, truthEngineOutput(page, truth, plan.jobs));
        assert.ok(isRecognitionResult(c.result));
        for (const tl of pages[pi]!.lines) {
          const mine = new Set(plan.lines.filter((l) => {
            const v = plan.jobs.filter((j) => j.id.startsWith(`p${page.pageIndex}-l${l.line}-`)).flatMap((j) => j.units).map((u) => truth.strokes[page.units[u]!.source.shape]!.line);
            return v.length > 0 && v.filter((x) => x === tl.truthLine).length * 2 > v.length;
          }).map((l) => l.line));
          const rec = c.lines.filter((l) => mine.has(l.line)).sort((a, z) => a.bbox[0] - z.bbox[0]).map((l) => (l.command ? 'ANSWER' : l.content)).join(tl.line.math ? '' : ' ');
          if (tl.line.math ? normalizeMath(rec) === normalizeMath(tl.truth) : normalizeText(rec) === normalizeText(tl.truth)) exact++;
          else missed.push(tl.truth);
          assert.equal(c.lines.some((l) => mine.has(l.line) && l.command === 'ANSWER'), tl.line.command === true, tl.truth);
        }
      }
      const lines = CATEGORIES.length * 8;
      if (writer.name === 'rough') assert.ok(exact >= lines - 2, `${writer.name}: ${missed.join(' | ')}`);
      else assert.equal(exact, lines, `${writer.name}: ${missed.join(' | ')}`);
    }
  });
});

describe('E3b glyphs reconstruct as well as the E3a set (synthetic ground truth)', () => {
  const flat = (s: TruthStroke) => Float64Array.from(s.centreline.flat());
  const hausdorffWidths = (c: Float64Array, closed: boolean, s: TruthStroke) => {
    const t = flat(s);
    let d = 0;
    for (let k = 0; k < c.length; k += 2) d = Math.max(d, pointPolylineDist(c[k]!, c[k + 1]!, t, s.closed));
    if (s.kind !== 'dot') for (let k = 0; k < t.length; k += 2) d = Math.max(d, pointPolylineDist(t[k]!, t[k + 1]!, c, closed));
    return d / s.width;
  };
  const text = Object.keys(EXTRA_GLYPHS).join('') + Object.keys(E3B_REVISED_GLYPHS).join('');
  // Measured limitation: the acute zig-zags of N and W widen the outline at their sharp
  // turns, so their width is overestimated by up to about 35% and they are marked
  // 'uncertain'; their centre-lines are still within 0.6 widths.
  const ACUTE = new Set(['N', 'W']);
  for (const [label, size, opts] of [['24 pt', 24, {}], ['slant and jitter', 22, { slant: 0.25, jitter: 0.6, seed: 7 }]] as Array<[string, number, WriterOptions]>) {
    test(`${label}: every stroke found; centre-line within 0.6 widths; width within 20% (N, W: 35%); IoU >= 0.75`, () => {
      const b = new PageBuilder(445, 594, E3B_REVISED_GLYPHS);
      const r = b.region('text');
      b.newLine();
      b.text(text.slice(0, 13), 20, 100, size, r, opts);
      b.text(text.slice(13), 20, 100 + 2.5 * size, size, r, opts);
      const d = openPdf(buildHandwritingPdf([{ builder: b }]).pdf);
      const ink = analyzeInk(extractPageVectors(d, d.pages[0]!));
      assert.equal(ink.units.length, b.truth.strokes.length);
      let worst = 0, worstW = 0, worstAcute = 0, minIou = 1, otherUncertain = 0;
      for (const u of ink.units) {
        const s = b.truth.strokes.map((t) => ({ t, d: hausdorffWidths(u.centreline!, u.closed, t) })).sort((x, y) => x.d - y.d)[0]!;
        const acute = ACUTE.has(s.t.char ?? '');
        worst = Math.max(worst, s.d);
        if (u.kind !== 'dot') {
          const e = Math.abs(u.width.median - s.t.width) / s.t.width;
          if (acute) worstAcute = Math.max(worstAcute, e); else worstW = Math.max(worstW, e);
        }
        if (u.quality.iou !== null) minIou = Math.min(minIou, u.quality.iou);
        if (u.quality.status !== 'reconstructed' && !acute) otherUncertain++;
      }
      assert.ok(worst <= 0.6, `Hausdorff ${worst.toFixed(2)} widths`);
      assert.ok(worstW <= 0.2, `width error ${worstW.toFixed(2)}`);
      assert.ok(worstAcute <= 0.35, `N/W width error ${worstAcute.toFixed(2)}`);
      assert.ok(minIou >= 0.75, `IoU ${minIou.toFixed(2)}`);
      assert.ok(otherUncertain <= 1, `${otherUncertain} uncertain`);
    });
  }
});

describe('accuracy metrics used by the E3b measurements', () => {
  test('edit distance, LCS and the three accuracies', () => {
    assert.equal(levenshtein([...'kitten'], [...'sitting']), 3);
    assert.equal(lcsLength(['a', 'b', 'c', 'd'], ['a', 'c', 'd']), 3);
    const t = emptyTally();
    assert.equal(addLine(t, 'the quick fox', 'the quick brown fox', false), false);
    assert.equal(addLine(t, 'x+1 = 7', 'x + 1 = 7', true), true);
    assert.equal(t.lines, 2);
    assert.equal(lineAccuracy(t), 0.5);
    assert.equal(wordAccuracy(t), 3 / 4);
    assert.ok(charAccuracy(t) > 0.6 && charAccuracy(t) < 1);
    const bad = emptyTally();
    addLine(bad, 'a much longer wrong reading', 'x', false);
    assert.equal(charAccuracy(bad), 0);
  });
});
