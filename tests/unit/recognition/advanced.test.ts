// P1d section E: advanced recognition infrastructure on SYNTHETIC strokes and mock candidates.
// Geometry heuristics and merging logic only; no handwriting accuracy is measured or claimed.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { BenchmarkItem, EnsembleResult, HelperRequest, RegionOutcome } from '../../../src/recognition/index.ts';
import { CONFLICT_CONFIDENCE, calibrate, classifyRegions, fitCalibration, materialSignature, mergeCandidates, requestProblem, selectClarification } from '../../../src/recognition/index.ts';
import { equation, letter, scribble, straight, superscript, textLine } from '../../fixtures/recognition/strokes.ts';

describe('crossings-out beyond a horizontal line', () => {
  test('a diagonal stroke across a word strikes it', () => {
    const r = classifyRegions([...textLine(80, 400, [5]), straight(78, 398, 80 + 5 * 18, 420)]);
    assert.deepEqual(r.map((x) => [x.kind, x.detail?.strike]), [['struck', 'diagonal']]);
  });

  test('two crossing diagonals (an X) strike it', () => {
    const r = classifyRegions([...textLine(80, 400, [5]), straight(78, 398, 170, 420), straight(78, 420, 170, 398)]);
    assert.deepEqual(r.map((x) => [x.kind, x.detail?.strike]), [['struck', 'cross']]);
  });

  test('a scribble over a word strikes it; a scribble alone is struck too', () => {
    const over = classifyRegions([...textLine(80, 400, [5]), scribble(80, 400, 90)]);
    assert.deepEqual(over.map((x) => [x.kind, x.detail?.strike]), [['struck', 'scribble']]);
    const alone = classifyRegions([scribble(80, 400, 90)]);
    assert.deepEqual(alone.map((x) => [x.kind, x.detail?.strike]), [['struck', 'scribble']]);
  });

  test('a short slash inside a longer line ("m/s") is writing, not a crossing-out', () => {
    const line = [...textLine(80, 400, [3, 4]), straight(150, 418, 158, 400, 4)];
    assert.ok(classifyRegions(line).every((x) => x.kind !== 'struck'));
  });

  test('a lone diagonal with nothing under it is not a crossing-out', () => {
    assert.ok(classifyRegions([straight(80, 400, 170, 420)]).every((x) => x.kind !== 'struck'));
  });
});

describe('layout cues', () => {
  test('writing over writing is flagged and capped below the clarification threshold', () => {
    const over = classifyRegions([...textLine(80, 400, [6]), ...textLine(86, 408, [6], 3)]);
    assert.equal(over.length, 1);
    assert.equal(over[0]!.detail?.overlap, true);
    assert.ok(over[0]!.confidence <= CONFLICT_CONFIDENCE);
    // Ordinary lines, however close, are not flagged.
    for (const r of classifyRegions([...textLine(80, 400, [6]), ...textLine(80, 440, [6], 3)])) assert.notEqual(r.detail?.overlap, true);
  });

  test('a raised small stroke after a letter is a super/subscript maths cue', () => {
    const r = classifyRegions([letter(100, 400, 1), letter(118, 400, 2), superscript(132, 400)]);
    assert.equal(r.length, 1);
    assert.equal(r[0]!.kind, 'math');
    assert.equal(r[0]!.detail?.scripts, true);
  });

  test('consecutive maths lines in one column form one equation block', () => {
    const r = classifyRegions([...equation(100, 100), ...equation(100, 140), ...equation(100, 180), ...textLine(100, 400, [5])]);
    const maths = r.filter((x) => x.kind === 'math');
    assert.equal(maths.length, 3);
    assert.equal(new Set(maths.map((x) => x.detail?.block)).size, 1);
    assert.equal(typeof maths[0]!.detail?.block, 'number');
    assert.equal(r.find((x) => x.kind === 'writing')!.detail?.block, undefined);
  });

  test('two clear columns are ordered; a narrow, ambiguous gap marks the order uncertain', () => {
    const clear = classifyRegions([...textLine(80, 100, [4]), ...textLine(80, 160, [4]), ...textLine(500, 100, [4]), ...textLine(500, 160, [4])]);
    assert.deepEqual(clear.map((x) => x.column), [0, 0, 1, 1]);
    assert.ok(clear.every((x) => x.orderUncertain !== true));
    const narrow = classifyRegions([...textLine(80, 100, [4]), ...textLine(80, 160, [4]), ...textLine(80 + 4 * 18 + 48, 100, [4]), ...textLine(80 + 4 * 18 + 48, 160, [4])], { segmentGap: 20 });
    assert.ok(narrow.some((x) => x.orderUncertain === true), JSON.stringify(narrow.map((x) => [x.bbox.x, x.column, x.orderUncertain])));
  });
});

describe('material differences never merge', () => {
  const c = (recognizer: string, content: string, confidence: number, kind: 'text' | 'math' = 'text') => ({ recognizer, candidate: { content, kind, confidence } });

  test('a one-digit difference in a long reading is a conflict, not a merge', () => {
    const m = mergeCandidates([c('a', 'The acceleration due to gravity is 9.81 m/s^2', 0.9), c('b', 'The acceleration due to gravity is 9.87 m/s^2', 0.88)]);
    assert.equal(m.conflict, true);
    assert.ok(m.chosen!.confidence <= CONFLICT_CONFIDENCE);
    assert.equal(m.alternatives.length, 1);
  });

  test('units, Greek letters and scripts are material', () => {
    for (const [x, y] of [['C = 47 μF in the circuit', 'C = 47 mF in the circuit'], ['angle θ is measured from the axis', 'angle φ is measured from the axis'], ['the area is x² metres square', 'the area is x2 metres square']]) {
      assert.notEqual(materialSignature(x, 'text'), materialSignature(y, 'text'), `${x} | ${y}`);
      assert.equal(mergeCandidates([c('a', x, 0.9), c('b', y, 0.89)]).conflict, true, x);
    }
  });

  test('immaterial differences (case, spacing, punctuation) still merge and raise confidence', () => {
    const m = mergeCandidates([c('a', 'Photosynthesis happens in chloroplasts', 0.8), c('b', 'photosynthesis  happens in chloroplasts.', 0.75)]);
    assert.equal(m.conflict, false);
    assert.ok(m.chosen!.confidence > 0.8);
    assert.deepEqual(m.chosen!.sources, ['a', 'b']);
  });

  test('every original candidate is kept as an alternative or the chosen reading', () => {
    const m = mergeCandidates([c('a', 'x = 2', 0.9, 'math'), c('b', 'x = 7', 0.6, 'math'), c('c', 'x=2', 0.85, 'math')]);
    assert.equal(m.chosen!.content.replace(/\s/g, ''), 'x=2');
    assert.deepEqual(m.alternatives.map((a) => a.content), ['x = 7']);
  });
});

describe('confidence calibration', () => {
  test('calibrate() interpolates a map and is the identity without one', () => {
    assert.equal(calibrate(0.7, undefined), 0.7);
    const map = [[0.5, 0.2], [0.9, 0.6], [1, 0.8]] as const;
    assert.equal(calibrate(0.3, map), 0.2);
    assert.ok(Math.abs(calibrate(0.7, map) - 0.4) < 1e-9);
    assert.equal(calibrate(1, map), 0.8);
  });

  test('fitCalibration learns an overconfident synthetic recognizer and lowers its calibration error', () => {
    const items: BenchmarkItem[] = [];
    // Synthetic: always reports 0.95, but is right only 60% of the time; reports 0.6 and is right 50%.
    for (let i = 0; i < 100; i++) items.push({ page: `p${i}`, category: 'maths', kind: 'math', reference: 'x=2', hypothesis: i % 10 < 6 ? 'x=2' : 'x=7', confidence: 0.95 });
    for (let i = 0; i < 40; i++) items.push({ page: `q${i}`, category: 'handwriting', kind: 'text', reference: 'cell', hypothesis: i % 2 === 0 ? 'cell' : 'call', confidence: 0.6 });
    const r = fitCalibration(items);
    assert.equal(r.items, 140);
    assert.ok(r.eceBefore > 0.25);
    assert.ok(r.eceAfter < r.eceBefore);
    for (let k = 1; k < r.map.length; k++) assert.ok(r.map[k]![1] >= r.map[k - 1]![1], 'monotone');
    assert.ok(calibrate(0.95, r.map) < 0.7);
  });
});

describe('clarification selection: one question, the most material one', () => {
  const outcome = (kind: 'writing' | 'math' | 'struck', y: number, chosen: string | null, conf: number, conflict = false, alt: string[] = []): RegionOutcome => ({
    region: { kind, bbox: { x: 0, y, width: 100, height: 20 }, strokes: [], column: 0, confidence: 0.6 },
    candidates: [], chosen: chosen === null ? null : { content: chosen, kind: kind === 'math' ? 'math' : 'text', confidence: conf, sources: ['a'] },
    alternatives: alt.map((a) => ({ content: a, kind: kind === 'math' ? 'math' : 'text', confidence: conf, sources: ['b'] })), conflict, failures: [],
  });
  test('a maths conflict wins over a low-confidence word, and offers the two readings', () => {
    const result: EnsembleResult = { blocks: [], needsClarification: [0, 1, 2], regions: [
      outcome('writing', 10, 'helo', 0.4), outcome('math', 50, 'v = 12 m/s', 0.5, true, ['v = 17 m/s']), outcome('struck', 90, 'old', 0.3),
    ] };
    assert.deepEqual(selectClarification(result), { region: 1, reason: 'conflict', options: ['v = 12 m/s', 'v = 17 m/s'] });
  });
  test('struck regions are never asked about; nothing flagged gives null', () => {
    assert.equal(selectClarification({ blocks: [], needsClarification: [0], regions: [outcome('struck', 0, 'x', 0.1)] }), null);
    assert.equal(selectClarification({ blocks: [], needsClarification: [], regions: [] }), null);
  });
});

describe('helper protocol hints (optional, backward compatible)', () => {
  const base: HelperRequest = { v: 1, id: 'r1', task: 'recognize', model: 'stroke-native', regionKind: 'math', language: 'en', input: { kind: 'strokes', strokes: [[[0, 0], [1, 1]]] }, limits: { timeoutMs: 5000, maxCandidates: 3, maxContentChars: 500 } };
  test('requests without hints stay valid; valid hints pass; malformed hints are refused', () => {
    assert.equal(requestProblem(base), null);
    assert.equal(requestProblem({ ...base, hints: { strike: 'scribble', scripts: true, blockLine: 1, blockLines: 3, overlap: false } }), null);
    for (const hints of [{ strike: 'zigzag' }, { scripts: 'yes' }, { blockLine: -1 }, { blockLines: 500 }, { extra: 1 }, null]) {
      assert.equal(requestProblem({ ...base, hints } as unknown as HelperRequest), 'hints', JSON.stringify(hints));
    }
  });
});
