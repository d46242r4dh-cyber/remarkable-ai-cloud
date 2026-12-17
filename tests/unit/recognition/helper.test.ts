// Section B (P1c): offline helper protocol validation, the helper-backed region recognizer
// (with a scripted transport: no process is started) and benchmark scoring.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { HelperRequest, HelperTransport } from '../../../src/recognition/index.ts';
import {
  BENCHMARK_CATEGORIES, HELPER_LIMITS, HelperProtocolError, MODEL_DESCRIPTORS, base64, cer, classifyRegions, createEnsembleRecognizer,
  createHelperRegionRecognizer, encodeRequest, normalizeMath, parseResponse, requestProblem, scoreBenchmark, wer,
} from '../../../src/recognition/index.ts';
import type { NotebookHandle, SnapshotRef } from '../../../src/contracts/index.ts';
import { equation, textLine } from '../../fixtures/recognition/strokes.ts';

const go = () => new AbortController().signal;
const bitmapReq = (over: Partial<HelperRequest> = {}): HelperRequest => ({
  v: 1, id: 'req-1', task: 'recognize', model: 'trocr-handwritten', regionKind: 'writing', language: 'en',
  input: { kind: 'bitmap', width: 2, height: 2, encoding: 'gray8-base64', data: base64(new Uint8Array([0, 255, 255, 0])) },
  limits: { timeoutMs: 5_000, maxCandidates: 3, maxContentChars: 500 }, ...over,
});

describe('helper protocol', () => {
  test('valid requests encode as one JSON line; invalid ones are refused before sending', () => {
    const line = encodeRequest(bitmapReq());
    assert.ok(line.endsWith('\n') && !line.slice(0, -1).includes('\n'));
    const bad: [string, Partial<HelperRequest>][] = [
      ['id', { id: 'bad id!' }],
      ['model', { model: 'cloud-ocr' as never }],
      ['limits', { limits: { timeoutMs: 999_999, maxCandidates: 3, maxContentChars: 500 } }],
      ['image-size', { input: { kind: 'bitmap', width: 3000, height: 10, encoding: 'gray8-base64', data: '' } }],
      ['image-data', { input: { kind: 'bitmap', width: 3, height: 3, encoding: 'gray8-base64', data: base64(new Uint8Array(4)) } }],
      ['strokes', { input: { kind: 'strokes', strokes: [[[0, Number.NaN]]] } }],
    ];
    for (const [why, over] of bad) {
      assert.equal(requestProblem(bitmapReq(over)), why, why);
      assert.throws(() => encodeRequest(bitmapReq(over)), HelperProtocolError);
    }
    assert.equal(requestProblem({ ...bitmapReq(), extra: 1 } as unknown as HelperRequest), 'keys');
    assert.equal(base64(new Uint8Array([1, 2, 3, 4, 5])), Buffer.from([1, 2, 3, 4, 5]).toString('base64'));
  });

  test('responses are parsed strictly', () => {
    const ok = JSON.stringify({ v: 1, id: 'req-1', status: 'ok', candidates: [{ content: 'osmosis', kind: 'text', confidence: 0.8 }], usage: { ms: 120, device: 'cpu' } });
    assert.equal(parseResponse(ok, 'req-1').status, 'ok');
    const err = JSON.stringify({ v: 1, id: 'req-1', status: 'error', error: { code: 'out-of-memory', retryable: false } });
    assert.equal(parseResponse(err, 'req-1').status, 'error');
    const code = (line: string, id = 'req-1') => { try { parseResponse(line, id, 3); return 'ok'; } catch (e) { return (e as HelperProtocolError).code; } };
    assert.equal(code(ok, 'req-2'), 'id-mismatch');
    assert.equal(code('not json'), 'invalid-response');
    assert.equal(code(JSON.stringify({ v: 1, id: 'req-1', status: 'ok', candidates: [], extra: true })), 'invalid-response');
    assert.equal(code(JSON.stringify({ v: 1, id: 'req-1', status: 'ok', candidates: Array(4).fill({ content: 'a', kind: 'text', confidence: 0.5 }) })), 'invalid-response');
    assert.equal(code(JSON.stringify({ v: 1, id: 'req-1', status: 'ok', candidates: [{ content: 'a', kind: 'text', confidence: 1.5 }] })), 'invalid-response');
    assert.equal(code(JSON.stringify({ v: 1, id: 'req-1', status: 'error', error: { code: 'rm -rf', retryable: false } })), 'invalid-response');
    assert.equal(code('x'.repeat(HELPER_LIMITS.maxResponseBytes + 1)), 'too-large');
    assert.equal(code(JSON.stringify({ v: 2, id: 'req-1', status: 'ok', candidates: [] })), 'invalid-response');
  });

  test('model descriptors are offline and carry no unmeasured claims', () => {
    for (const d of Object.values(MODEL_DESCRIPTORS)) {
      assert.equal(d.offline, true);
      assert.deepEqual(d.measured, { diskMb: null, peakMemoryMb: null, msPerRegion: null });
    }
    assert.deepEqual(MODEL_DESCRIPTORS.texteller.regionKinds, ['math']);
  });
});

describe('helper-backed region recognizer (scripted transport)', () => {
  test('image models receive a rendered bitmap of the region; replies become candidates', async () => {
    const seen: HelperRequest[] = [];
    const transport: HelperTransport = {
      async exchange(line) {
        const req = JSON.parse(line) as HelperRequest;
        seen.push(req);
        return JSON.stringify({ v: 1, id: req.id, status: 'ok', candidates: [{ content: req.model === 'texteller' ? 'x = 3' : 'hello', kind: req.model === 'texteller' ? 'math' : 'text', confidence: 0.9 }] });
      },
    };
    const trocr = createHelperRegionRecognizer({ transport, model: MODEL_DESCRIPTORS['trocr-handwritten'], mock: true });
    const tex = createHelperRegionRecognizer({ transport, model: MODEL_DESCRIPTORS.texteller, mock: true });
    const strokes = [...textLine(80, 100, [3]), ...equation(80, 200)];
    const e = createEnsembleRecognizer({ recognizers: [trocr, tex] });
    const r = await e.recognizeDetailed({ snapshot: 's' as SnapshotRef, notebook: 'n' as NotebookHandle, pageIndex: 0, width: 1404, height: 1872, strokes }, go());
    assert.deepEqual(r.blocks.map((b) => b.content), ['hello', 'x = 3']);
    assert.deepEqual(seen.map((s) => [s.model, s.input.kind, s.regionKind]), [['trocr-handwritten', 'bitmap', 'writing'], ['texteller', 'bitmap', 'math']]);
    for (const s of seen) assert.equal(requestProblem(s), null);
    assert.equal(e.info.mock, true);
  });

  test('stroke models receive region-relative strokes; helper errors and bad replies fail the region only', async () => {
    let reply = '';
    const transport: HelperTransport = { async exchange(line) { const req = JSON.parse(line) as HelperRequest; reply = reply.replace('ID', req.id); return reply; } };
    const native = createHelperRegionRecognizer({ transport, model: MODEL_DESCRIPTORS['stroke-native'], mock: true, nextId: () => 'fixed-id' });
    const strokes = textLine(500, 700, [2]);
    const region = classifyRegions(strokes)[0]!;
    let sent: HelperRequest | null = null;
    const spy: HelperTransport = { async exchange(line) { sent = JSON.parse(line) as HelperRequest; return JSON.stringify({ v: 1, id: 'fixed-id', status: 'ok', candidates: [] }); } };
    await createHelperRegionRecognizer({ transport: spy, model: MODEL_DESCRIPTORS['stroke-native'], mock: true, nextId: () => 'fixed-id' }).recognizeRegion({ page: { width: 1404, height: 1872, pageIndex: 0 }, region, strokes }, go());
    const first = (sent as unknown as HelperRequest).input;
    assert.equal(first.kind, 'strokes');
    if (first.kind === 'strokes') assert.ok(first.strokes[0]![0]![0] < 20 && first.strokes[0]![0]![1] < 20, 'coordinates are relative to the region');
    reply = JSON.stringify({ v: 1, id: 'ID', status: 'error', error: { code: 'model-missing', retryable: false } });
    await assert.rejects(native.recognizeRegion({ page: { width: 1404, height: 1872, pageIndex: 0 }, region, strokes }, go()));
    reply = JSON.stringify({ v: 1, id: 'other', status: 'ok', candidates: [] });
    await assert.rejects(native.recognizeRegion({ page: { width: 1404, height: 1872, pageIndex: 0 }, region, strokes }, go()), HelperProtocolError);
  });
});

describe('benchmark scoring (methodology only; no results exist)', () => {
  test('character and word error rates; LaTeX normalization', () => {
    assert.equal(cer('osmosis', 'osmosis'), 0);
    assert.ok(Math.abs(cer('osmosis', 'osmasis') - 1 / 7) < 1e-9);
    assert.equal(wer('the cell membrane', 'the cell membrane'), 0);
    assert.ok(Math.abs(wer('the cell membrane', 'the ceil membrane') - 1 / 3) < 1e-9);
    assert.equal(normalizeMath('\\dfrac{a}{b} \\times 2'), normalizeMath('\\frac a b*2'));
    assert.equal(normalizeMath('x \\le 3'), normalizeMath('x\\leq3'));
  });

  test('scores are per category, with confident errors and missing items counted', () => {
    const s = scoreBenchmark([
      { page: 'p1', category: 'maths', kind: 'math', reference: '\\frac{1}{2}', hypothesis: '\\frac12', confidence: 0.8 },
      { page: 'p1', category: 'maths', kind: 'math', reference: 'x^2', hypothesis: 'x^3', confidence: 0.95 },
      { page: 'p2', category: 'biology', kind: 'text', reference: 'mitochondria', hypothesis: null, confidence: 0 },
      { page: 'p3', category: 'handwriting', kind: 'text', reference: 'hello world', hypothesis: 'Hello  world', confidence: 0.7 },
    ]);
    assert.deepEqual(Object.keys(s), [...BENCHMARK_CATEGORIES]);
    assert.equal(s.maths.items, 2);
    assert.equal(s.maths.exactMatch, 0.5);
    assert.equal(s.maths.confidentErrors, 1);
    assert.equal(s.biology.missing, 1);
    assert.equal(s.biology.meanCer, 1);
    assert.equal(s.handwriting.exactMatch, 1);
    assert.equal(s.diagrams.items, 0);
  });
});
