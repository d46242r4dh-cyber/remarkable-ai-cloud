// Section A (P1c): routing, merging, conflicts, preservation, limits and cancellation of the
// recognition ensemble. All recognizers are MOCKS returning scripted synthetic readings.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { NotebookPage, NotebookHandle, SnapshotRef, Stroke } from '../../../src/contracts/index.ts';
import type { RegionCandidate, RegionKind, RegionRecognizer } from '../../../src/recognition/index.ts';
import { CONFLICT_CONFIDENCE, UNREADABLE, createEnsembleRecognizer, mergeCandidates, normalizeReading, recognizePage, selectRecognizers, similarity } from '../../../src/recognition/index.ts';
import { analyzeContext, extractContext } from '../../../src/context/index.ts';
import { equation, graph, straight, table, textLine } from '../../fixtures/recognition/strokes.ts';

const go = () => new AbortController().signal;
const page = (strokes: Stroke[]): NotebookPage => ({ snapshot: 'snap-e' as SnapshotRef, notebook: 'nb-e' as NotebookHandle, pageIndex: 0, width: 1404, height: 1872, strokes });

/** A scripted mock region recognizer. `read` maps a region (by kind and top y) to candidates. */
function mock(name: string, kinds: RegionKind[], read: (kind: RegionKind, y: number) => RegionCandidate[] | 'hang' | 'throw' | 'invalid', priority = 0): RegionRecognizer & { calls: number } {
  const r = {
    calls: 0,
    info: { name, mock: true, input: 'strokes' as const, local: true, regionKinds: kinds, priority },
    async recognizeRegion(input: Parameters<RegionRecognizer['recognizeRegion']>[0], signal: AbortSignal) {
      r.calls++;
      const out = read(input.region.kind, Math.round(input.region.bbox.y));
      if (out === 'hang') return new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
      if (out === 'throw') throw new Error('mock failure');
      if (out === 'invalid') return [{ content: 'x', kind: 'nope', confidence: 2 }] as unknown as RegionCandidate[];
      return out;
    },
  };
  return r;
}

describe('merging and conflicts', () => {
  test('normalization compares maths and text fairly', () => {
    assert.equal(normalizeReading('3 \\times 2 − 1', 'math'), normalizeReading('3*2-1', 'math'));
    // P1f (Agent 6 S8-O1c): next to a letter, × may be a cross product, so it is kept apart from *.
    assert.notEqual(normalizeReading('x \\times 2 − 1', 'math'), normalizeReading('x*2-1', 'math'));
    assert.equal(normalizeReading('  The  Cell ', 'text'), 'the cell');
    assert.ok(similarity('photosynthesis', 'photosynthesls') > 0.9);
    assert.equal(similarity('', 'a'), 0);
  });

  test('agreement raises confidence; every original candidate is preserved', () => {
    const cands = [
      { recognizer: 'a', candidate: { content: 'x = 3', kind: 'math' as const, confidence: 0.8 } },
      { recognizer: 'b', candidate: { content: 'x=3', kind: 'math' as const, confidence: 0.7 } },
    ];
    const m = mergeCandidates(cands);
    assert.equal(m.conflict, false);
    assert.equal(m.chosen!.content, 'x = 3', 'the best-scoring original form is kept');
    assert.ok(m.chosen!.confidence > 0.8 && m.chosen!.confidence < 0.99);
    assert.deepEqual(m.chosen!.sources, ['a', 'b']);
  });

  test('close disagreement is a conflict: confidence is capped below the clarification threshold', () => {
    const m = mergeCandidates([
      { recognizer: 'a', candidate: { content: 'x = 3', kind: 'math', confidence: 0.82 } },
      { recognizer: 'b', candidate: { content: 'x = 8', kind: 'math', confidence: 0.78 } },
    ]);
    assert.equal(m.conflict, true);
    assert.equal(m.chosen!.confidence, CONFLICT_CONFIDENCE);
    assert.deepEqual(m.alternatives.map((a) => a.content), ['x = 8']);
    const clear = mergeCandidates([
      { recognizer: 'a', candidate: { content: 'x = 3', kind: 'math', confidence: 0.95 } },
      { recognizer: 'b', candidate: { content: 'x = 8', kind: 'math', confidence: 0.4 } },
    ]);
    assert.equal(clear.conflict, false);
    assert.equal(mergeCandidates([]).chosen, null);
  });
});

describe('ensemble recognizer', () => {
  const text = mock('mock-text', ['writing'], (_k, y) => [{ content: y < 150 ? 'What is the area of the triangle' : 'struck words', kind: 'text', confidence: 0.9 }]);
  const maths = mock('mock-math', ['math'], () => [{ content: 'x = 3', kind: 'math', confidence: 0.9 }]);
  const vlm = mock('mock-vlm', ['table', 'graph', 'diagram'], (k) => [{ content: `[${k}: 2 x 2 cells]`, kind: 'diagram', confidence: 0.7 }]);

  test('routes each region to capable recognizers and returns blocks in reading order', async () => {
    const e = createEnsembleRecognizer({ recognizers: [text, maths, vlm] });
    const words = textLine(80, 300, [4, 3]);
    const strokes = [...textLine(80, 100, [4, 4]), ...equation(80, 180), ...words, straight(76, 310, 80 + 7 * 18 + 40, 310), ...table(80, 500, 2, 2)];
    const r = await e.recognizeDetailed(page(strokes), go());
    assert.deepEqual(r.regions.map((o) => o.region.kind), ['writing', 'math', 'struck', 'table']);
    assert.deepEqual(r.blocks.map((b) => [b.kind, b.content]), [
      ['text', 'What is the area of the triangle'], ['math', 'x = 3'], ['text', '~~struck words~~'], ['diagram', '[table: 2 x 2 cells]'],
    ]);
    assert.equal(e.info.mock, true, 'mock recognizers make the ensemble a mock');
    assert.deepEqual(selectRecognizers('struck', [text, maths, vlm], 3).map((x) => x.info.name), ['mock-text']);
  });

  test('a hanging recognizer times out per region; the other reading is used', async () => {
    const hang = mock('mock-hang', ['writing'], () => 'hang');
    const e = createEnsembleRecognizer({ recognizers: [hang, text], limits: { regionTimeoutMs: 30 } });
    const r = await e.recognizeDetailed(page(textLine(80, 100, [4])), go());
    assert.deepEqual(r.regions[0]!.failures, [{ recognizer: 'mock-hang', reason: 'timeout' }]);
    assert.equal(r.blocks[0]!.content, 'What is the area of the triangle');
  });

  test('no usable reading: the region is kept as unreadable (confidence 0), never dropped or guessed', async () => {
    const broken = mock('mock-broken', ['writing'], () => 'throw');
    const invalid = mock('mock-invalid', ['writing'], () => 'invalid');
    const e = createEnsembleRecognizer({ recognizers: [broken, invalid] });
    const r = await e.recognizeDetailed(page(textLine(80, 100, [4])), go());
    assert.deepEqual(r.regions[0]!.failures.map((f) => f.reason).sort(), ['error', 'invalid']);
    assert.deepEqual([r.blocks[0]!.content, r.blocks[0]!.confidence], [UNREADABLE, 0]);
    assert.deepEqual(r.needsClarification, [0]);
    // A graph with no capable recognizer keeps a structural placeholder.
    const g = await createEnsembleRecognizer({ recognizers: [text] }).recognizeDetailed(page(graph(100, 300)), go());
    assert.equal(g.blocks[0]!.content, '[graph]');
  });

  test('candidates per recognizer and recognizers per region are bounded', async () => {
    const chatty = mock('mock-chatty', ['writing'], () => Array.from({ length: 10 }, (_, i) => ({ content: `reading ${i}`, kind: 'text' as const, confidence: 0.1 })));
    const extra = [1, 2, 3].map((i) => mock(`mock-extra-${i}`, ['writing'], () => [{ content: 'r', kind: 'text', confidence: 0.2 }], 5));
    const r = await createEnsembleRecognizer({ recognizers: [chatty, ...extra], limits: { maxCandidatesPerRecognizer: 2, maxRecognizersPerRegion: 2 } }).recognizeDetailed(page(textLine(80, 100, [4])), go());
    assert.equal(r.regions[0]!.candidates.length, 3);
    assert.equal(extra[2]!.calls, 0);
  });

  test('cancellation and limits fail closed through the safe runner', async () => {
    const hang = mock('mock-hang', ['writing'], () => 'hang');
    const e = createEnsembleRecognizer({ recognizers: [hang] });
    const ac = new AbortController();
    const pending = recognizePage(e, page(textLine(80, 100, [4])), ac.signal);
    setTimeout(() => ac.abort(), 10);
    assert.equal((await pending).status === 'failed' && (await pending as { reason: string }).reason, 'cancelled');
    const many = Array.from({ length: 10 }, (_, i) => textLine(80, 100 + i * 60, [2])).flat();
    const limited = createEnsembleRecognizer({ recognizers: [text], limits: { maxRegions: 3 } });
    const out = await recognizePage(limited, page(many), go());
    assert.equal(out.status === 'failed' && out.reason, 'provider-error');
    const late = createEnsembleRecognizer({ recognizers: [text], limits: { totalTimeoutMs: -1 } });
    assert.equal((await recognizePage(late, page(textLine(80, 100, [3])), go())).status, 'failed');
  });

  test('a conflicting reading of a number leads to a clarification, not an answer', async () => {
    const a = mock('mock-a', ['writing', 'math'], (k) => (k === 'math' ? [{ content: 'x = 3', kind: 'math', confidence: 0.85 }] : [{ content: 'ANSWER', kind: 'text', confidence: 0.97 }]));
    const b = mock('mock-b', ['math'], () => [{ content: 'x = 8', kind: 'math', confidence: 0.83 }]);
    const e = createEnsembleRecognizer({ recognizers: [a, b] });
    const out = await recognizePage(e, page([...equation(80, 100), ...textLine(80, 160, [6])]), go());
    assert.equal(out.status, 'ok');
    if (out.status !== 'ok') return;
    const blocks = out.result.blocks;
    const cmd = blocks.find((x) => x.content === 'ANSWER')!;
    const extracted = extractContext({ kind: 'ANSWER', notebook: 'nb-e' as NotebookHandle, snapshot: out.result.snapshot, pageIndex: 0, bbox: cmd.bbox, confidence: cmd.confidence, ledgerKey: 'k' }, [out.result]);
    assert.equal(extracted.status, 'uncertain');
    assert.ok(analyzeContext(extracted).clarify.some((c) => c.type === 'uncertain-reading'));
  });
});
