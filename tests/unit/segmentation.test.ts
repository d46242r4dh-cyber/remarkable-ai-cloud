// E3a checkpoint 4: structural segmentation (synthetic only). Measured against SYNTHETIC
// ground truth; these are not recognition results and say nothing about real notebooks.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { BridgeError } from '../../src/errors.ts';
import { openPdf } from '../../src/extraction/pdfDocument.ts';
import { extractPageVectors } from '../../src/extraction/vectorContent.ts';
import { analyzeInk, type InkAnalysis } from '../../src/extraction/strokes.ts';
import { segment, type Segmentation } from '../../src/extraction/segmentation.ts';
import { PageBuilder, buildHandwritingPdf } from '../fixtures/syntheticHandwriting.ts';
import { SIZE, circle, fraction, graph, paragraph, rectangle, script, strikeThrough } from '../fixtures/syntheticLayouts.ts';

function run(build: (b: PageBuilder) => void, extra = ''): { s: Segmentation; ink: InkAnalysis; b: PageBuilder } {
  const b = new PageBuilder();
  build(b);
  const d = openPdf(buildHandwritingPdf([{ builder: b, extraContent: extra }]).pdf);
  const ink = analyzeInk(extractPageVectors(d, d.pages[0]!));
  return { s: segment(ink), ink, b };
}
/** Truth stroke ids of a segmentation element (one stroke per fill, so shapeIndex = truth id). */
const strokesOf = (ink: InkAnalysis, units: readonly number[]) => units.map((u) => ink.units[u]!.shapeIndex).sort((a, c) => a - c);
const wordUnits = (s: Segmentation, w: number) => s.words[w]!.groups.flatMap((g) => [...s.groups[g]!.units]);
const key = (a: readonly number[]) => a.join(',');
function truthWords(b: PageBuilder): Set<string> {
  const m = new Map<number, number[]>();
  for (const t of b.truth.strokes) if (t.word >= 0) (m.get(t.word) ?? m.set(t.word, []).get(t.word)!).push(t.id);
  return new Set([...m.values()].map((v) => key(v.sort((a, c) => a - c))));
}
/** Every unit is in exactly one place; nothing outside the analysed units appears. */
function assertPartition(s: Segmentation, ink: InkAnalysis) {
  const seen: number[] = [];
  for (const g of s.groups) if (g.leaf) seen.push(...g.units);
  for (const st of s.strikes) seen.push(st.unit);
  for (const r of s.regions) seen.push(...r.units);
  assert.deepEqual([...seen].sort((a, c) => a - c), ink.units.map((u) => u.id), 'each unit exactly once');
}

describe('text structure', () => {
  test('paragraph: three lines, every word exactly as written (ground truth), one text region', () => {
    const { s, ink, b } = run((pb) => paragraph(pb, 30, 80, ['lot oz ice', 'zoo 12 tax', 'ox lit']));
    assertPartition(s, ink);
    assert.equal(s.lines.length, 3);
    const got = new Set(s.words.map((w) => key(strokesOf(ink, wordUnits(s, w.id)))));
    assert.deepEqual(got, truthWords(b));
    assert.deepEqual(s.regions.map((r) => r.kind), ['text']);
    assert.ok(s.words.every((w) => w.kind !== 'math-likely' && !w.crossedOut && !w.overwritten));
  });

  test('accent dots join their letter (i): the group holds the stem and the dot', () => {
    const { s, ink } = run((pb) => paragraph(pb, 30, 80, ['ice']));
    const i = s.groups.find((g) => g.leaf && g.units.some((u) => ink.units[u]!.kind === 'dot'))!;
    assert.equal(i.units.length, 2);
  });

  test('two columns: lines never mix columns; words exact', () => {
    const { s, ink, b } = run((pb) => { paragraph(pb, 20, 80, ['lot oz', 'zoo it'], 0); paragraph(pb, 260, 80, ['ice tea', 'ox 12'], 1); });
    assertPartition(s, ink);
    assert.equal(s.columns.length, 2);
    assert.equal(s.lines.length, 4);
    for (const l of s.lines) {
      const cols = new Set(l.words.flatMap((w) => strokesOf(ink, wordUnits(s, w))).map((id) => b.truth.regions[b.truth.strokes[id]!.region]!.column));
      assert.equal(cols.size, 1);
    }
    assert.deepEqual(new Set(s.words.map((w) => key(strokesOf(ink, wordUnits(s, w.id))))), truthWords(b));
    assert.equal(s.regions.filter((r) => r.kind === 'text').length, 2);
  });

  test('word segmentation on slanted, jittered handwriting (5 seeded pages): at least 90% of words exact', () => {
    let total = 0, exact = 0;
    for (let seed = 1; seed <= 5; seed++) {
      const { s, ink, b } = run((pb) => {
        const r = pb.region('text');
        ['lot oz ice tax', 'zoo 12 lit ox', 'tea 7 zest'.replace('s', 'z')].forEach((t, k) => { const line = pb.newLine(); pb.text(t, 30, 80 + k * 50, 22, r, { line, slant: 0.2, jitter: 0.5, seed: seed * 10 + k }); });
      });
      const want = truthWords(b);
      const got = new Set(s.words.map((w) => key(strokesOf(ink, wordUnits(s, w.id)))));
      total += want.size;
      exact += [...want].filter((w) => got.has(w)).length;
      assertPartition(s, ink);
    }
    assert.ok(exact / total >= 0.9, `${exact}/${total}`);
    if (process.env.E3A_REPORT) console.log(`words exact: ${exact}/${total}`);
  });
});

describe('mathematical structure (geometry only; no symbol recognition)', () => {
  test('superscripts and subscripts are attached to their base on the same line', () => {
    const { s, ink, b } = run((pb) => {
      const r = pb.region('math');
      const l = pb.newLine();
      const e = script(pb, 40, 100, 'x', '2', 'superscript', r, l);
      pb.text('+', e + 8, 100, SIZE, r, { line: l });
      script(pb, e + 30, 100, 'a', '1', 'subscript', r, l);
    });
    assertPartition(s, ink);
    assert.equal(s.lines.length, 1);
    for (const role of ['superscript', 'subscript'] as const) {
      const g = s.groups.find((x) => x.role === role)!;
      assert.deepEqual(strokesOf(ink, g.units), b.truth.strokes.filter((t) => t.role === role).map((t) => t.id));
      const base = s.groups[g.attachedTo!]!;
      assert.ok(base.bbox.x1 <= g.bbox.x0 + 1, 'base is to the left');
    }
    assert.equal(s.lines[0]!.kind, 'math');
  });

  test('fractions: bar, numerator and denominator identified; one line; an equals sign is not a fraction', () => {
    const { s, ink, b } = run((pb) => { const r = pb.region('math'); const l = pb.newLine(); const e = fraction(pb, 40, 120, '12', '7', r, l); pb.text('= 3', e, 120, SIZE, r, { line: l }); });
    assertPartition(s, ink);
    const f = s.groups.find((g) => g.structure === 'fraction')!;
    const roleIds = (role: string) => b.truth.strokes.filter((t) => t.role === role).map((t) => t.id);
    assert.deepEqual(strokesOf(ink, f.units), [...roleIds('numerator'), ...roleIds('denominator'), ...roleIds('fraction-bar')].sort((a, c) => a - c));
    for (const role of ['numerator', 'denominator'] as const) {
      assert.deepEqual(s.groups.filter((g) => g.role === role).flatMap((g) => strokesOf(ink, g.units)).sort((a, c) => a - c), roleIds(role));
    }
    assert.equal(s.groups.filter((g) => g.structure === 'equals').length, 1);
    assert.equal(s.groups.filter((g) => g.structure === 'fraction').length, 1);
    assert.equal(s.lines.length, 1);
    assert.equal(s.lines[0]!.kind, 'math');
    assert.ok(s.words.some((w) => w.cues.includes('fraction') && w.confidence === 0.75));
  });

  test('mixed text and mathematics on one line; a plain line stays text', () => {
    const { s, ink } = run((pb) => paragraph(pb, 30, 80, ['lo x = 12', 'ice tea']));
    assertPartition(s, ink);
    assert.deepEqual(s.lines.map((l) => l.kind), ['mixed', 'text']);
    assert.deepEqual(s.words.filter((w) => w.line === 0).map((w) => w.kind), ['text-likely', 'unknown', 'math-likely', 'text-likely']);
    assert.equal(s.regions[0]!.kind, 'mixed');
  });
});

describe('corrections, diagrams, graphs, highlights', () => {
  for (const zigzag of [false, true]) {
    test(`crossed-out word (${zigzag ? 'scribble' : 'line'}): strike kept separately, word flagged, letters intact`, () => {
      const { s, ink, b } = run((pb) => { const r = pb.region('text'); const l = pb.newLine(); pb.text('lot ice', 40, 100, SIZE, r, { line: l }); strikeThrough(pb, 40, 78, 100 - SIZE * 0.3, r, l, zigzag); });
      assertPartition(s, ink);
      assert.equal(s.strikes.length, 1);
      assert.equal(s.strikes[0]!.kind, zigzag ? 'scribble' : 'line');
      assert.deepEqual(strokesOf(ink, [s.strikes[0]!.unit]), b.truth.strokes.filter((t) => t.role === 'strike').map((t) => t.id));
      assert.deepEqual(s.words.map((w) => w.crossedOut), [true, false]);
      assert.deepEqual(new Set(s.words.map((w) => key(strokesOf(ink, wordUnits(s, w.id))))), truthWords(b), 'words without the strike');
    });
  }

  test('written-over correction: earlier and later ink kept as alternatives, low confidence, nothing discarded', () => {
    const { s, ink, b } = run((pb) => { const r = pb.region('math'); const l = pb.newLine(); pb.text('2', 40, 100, SIZE, r, { line: l }); pb.text('+ 1', 70, 100, SIZE, r, { line: l }); pb.text('3', 40, 100, SIZE, r, { line: l }); });
    assertPartition(s, ink);
    assert.equal(s.corrections.length, 1);
    const c = s.corrections[0]!;
    const ids = (ch: string) => b.truth.strokes.filter((t) => t.char === ch).map((t) => t.id);
    assert.deepEqual(strokesOf(ink, c.earlier), ids('2'));
    assert.deepEqual(strokesOf(ink, c.later), ids('3'));
    assert.deepEqual([c.basis, c.confidence], ['drawing-order-gap-with-overlap', 0.5]);
    assert.ok(s.words.some((w) => w.overwritten));
    assert.ok(s.notes.includes('possible-corrections-flagged'));
  });

  test('a letter whose strokes are drawn in order is never flagged as a correction (x, t, +)', () => {
    const { s } = run((pb) => paragraph(pb, 30, 80, ['tax + t']));
    assert.equal(s.corrections.length, 0);
  });

  test('diagram: shapes, connector and label form one diagram region; text stays separate', () => {
    const { s, ink, b } = run((pb) => {
      paragraph(pb, 30, 60, ['lot oz']);
      const r = pb.region('diagram');
      rectangle(pb, 40, 150, 120, 70, r);
      circle(pb, 260, 185, 35, r);
      pb.free([[160, 185], [225, 185]], 1.7, 'diagram', r);
      pb.text('ox', 70, 195, SIZE, r);
    });
    assertPartition(s, ink);
    const d = s.regions.filter((r) => r.kind === 'diagram');
    assert.equal(d.length, 1);
    assert.deepEqual(strokesOf(ink, d[0]!.units), b.truth.strokes.filter((t) => b.truth.regions[t.region]!.kind === 'diagram').map((t) => t.id));
    assert.equal(s.strikes.length, 0, 'a connector crossing shapes is not a strike');
    assert.equal(s.lines.length, 1);
  });

  test('graph: axes, curve, ticks and tick labels form a graph region; ticks crossing the axis are not strikes', () => {
    const { s, ink, b } = run((pb) => { paragraph(pb, 30, 60, ['tax']); const r = pb.region('graph'); graph(pb, 60, 150, 200, 150, r); pb.text('12', 40, 320, SIZE * 0.6, r); });
    assertPartition(s, ink);
    const g = s.regions.filter((r) => r.kind === 'graph');
    assert.equal(g.length, 1);
    assert.deepEqual(strokesOf(ink, g[0]!.units), b.truth.strokes.filter((t) => b.truth.regions[t.region]!.kind === 'graph').map((t) => t.id));
    assert.equal(s.strikes.length, 0);
  });

  test('a page with only a diagram and a graph (no writing): scale from pen width, both found, no strikes', () => {
    const { s, ink, b } = run((pb) => {
      const d = pb.region('diagram');
      rectangle(pb, 40, 60, 120, 70, d);
      circle(pb, 260, 95, 35, d);
      pb.free([[160, 95], [225, 95]], 1.7, 'diagram', d);
      graph(pb, 60, 220, 200, 150, pb.region('graph'));
    });
    assertPartition(s, ink);
    assert.ok(s.notes.includes('scale-from-pen-width'));
    assert.ok(s.symbolHeight < 20, `scale ${s.symbolHeight}`);
    assert.equal(s.strikes.length, 0);
    for (const kind of ['diagram', 'graph'] as const) {
      const r = s.regions.filter((x) => x.kind === kind);
      assert.equal(r.length, 1);
      assert.deepEqual(strokesOf(ink, r[0]!.units), b.truth.strokes.filter((t) => b.truth.regions[t.region]!.kind === kind).map((t) => t.id));
    }
  });

  test('highlighter over text: a separate highlight region; the words underneath are unchanged', () => {
    const plain = run((pb) => paragraph(pb, 30, 80, ['lot oz']));
    const marked = run((pb) => paragraph(pb, 30, 80, ['lot oz']), '/H gs 1 1 0 rg 80 700 300 60 re f\n');
    // (the extra fill is in tablet units; it lands over the line)
    assertPartition(marked.s, marked.ink);
    assert.equal(marked.s.regions.filter((r) => r.kind === 'highlight').length, 1);
    assert.deepEqual(marked.s.words.map((w) => w.groups.length), plain.s.words.map((w) => w.groups.length));
  });
});

describe('false positives that must not happen', () => {
  test('a long line crossing a single letter is not a strike-through', () => {
    const { s, ink } = run((pb) => { const r = pb.region('text'); const l = pb.newLine(); pb.text('l', 60, 100, SIZE, r, { line: l }); pb.free([[45, 90], [85, 90]], 1.6, 'base', r, l); });
    assertPartition(s, ink);
    assert.equal(s.strikes.length, 0);
  });

  test('a dot added after the whole word (drawing-order gap, no overlap) is not a correction', () => {
    const { s, ink } = run((pb) => { const r = pb.region('text'); const l = pb.newLine(); pb.text('lot', 40, 100, SIZE, r, { line: l }); pb.add([[44.6, 100 - SIZE * 0.95]], SIZE * 0.07, false, null, 'base', -1, -1, l, r, 'dot'); });
    assertPartition(s, ink);
    assert.ok(s.groups.some((g) => g.leaf && g.units.some((u) => ink.units[u]!.kind === 'dot') && g.units.length === 2), 'the dot joins the letter below it');
    assert.equal(s.corrections.length, 0);
  });

  test('an underline (bar with writing above and nothing below) is not a fraction', () => {
    const { s } = run((pb) => { const r = pb.region('text'); const l = pb.newLine(); pb.text('lot', 40, 100, SIZE, r, { line: l }); pb.free([[38, 104], [80, 104]], 1.6, 'base', r, l); });
    assert.equal(s.groups.filter((g) => g.structure === 'fraction').length, 0);
  });

  test('single-symbol words are separated (7 + 1 = 3)', () => {
    const { s } = run((pb) => paragraph(pb, 30, 80, ['7 + 1 = 3']));
    assert.equal(s.words.length, 5);
  });

  test('two paragraphs far apart in one column are two regions', () => {
    const { s } = run((pb) => { paragraph(pb, 30, 80, ['lot oz', 'ice tea']); paragraph(pb, 30, 400, ['zoo 12']); });
    assert.equal(s.regions.filter((r) => r.kind === 'text').length, 2);
  });
});

describe('pages, limits and safety', () => {
  test('an empty page gives an empty segmentation', () => {
    const { s } = run(() => {});
    assert.deepEqual([s.groups.length, s.words.length, s.lines.length, s.regions.length], [0, 0, 0, 0]);
  });

  test('multi-page notebooks are segmented page by page with their page index', () => {
    const pages = ['lot', 'oz ice'].map((t) => { const b = new PageBuilder(); paragraph(b, 30, 80, [t]); return { builder: b }; });
    const d = openPdf(buildHandwritingPdf(pages).pdf);
    const results = d.pages.map((p) => segment(analyzeInk(extractPageVectors(d, p))));
    assert.deepEqual(results.map((r) => [r.pageIndex, r.words.length]), [[0, 1], [1, 2]]);
  });

  test('limits: lowerable only; exceeding refuses with a token', () => {
    const { ink } = run((pb) => paragraph(pb, 30, 80, ['lot oz ice', 'zoo 12 tax']));
    assert.throws(() => segment(ink, { limits: { maxPairChecks: 5 } }), (e: unknown) => e instanceof BridgeError && e.details.limit === 'segmentation-pair-checks');
    assert.throws(() => segment(ink, { limits: { maxGroups: 3 } }), (e: unknown) => e instanceof BridgeError && e.details.limit === 'segmentation-groups');
    assert.throws(() => segment(ink, { limits: { other: 1 } as never }), /unknown limit/);
  });

  test('performance: a dense 20-line synthetic page segments within a few seconds', () => {
    const { ink } = run((pb) => { const r = pb.region('text'); for (let k = 0; k < 20; k++) { const line = pb.newLine(); pb.text('lot 12 + x = 7 ozz', 20, 40 + k * 27, 16, r, { line, seed: k }); } });
    const t0 = performance.now();
    const s = segment(ink);
    assert.ok(performance.now() - t0 < 15_000);
    assert.equal(s.lines.length, 20);
  });
});
