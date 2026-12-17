// Agent 7: validation of the benchmark framework itself (not part of `npm test`; run explicitly):
//   node --test --test-concurrency=1 "benchmarks/agent7/test/*.test.ts"
// Synthetic data only. No device, network or model access.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRng } from '../lib/prng.ts';
import * as F from '../lib/fixtures.ts';
import * as W from '../lib/workloads.ts';
import { measure, scalingExponent, sizeOf } from '../lib/measure.ts';
import { MODEL_SCENARIOS } from '../scenarios/model.ts';
import { HEAD_WINDOW, TAIL_WINDOW, XREF_WINDOW, parseStartxref, validatePdfFormat } from '../../../src/export/pdfFormat.ts';
import { scanText } from '../../../scripts/privacyScan.ts';

const HERE = dirname(fileURLToPath(import.meta.url));

describe('determinism', () => {
  test('same seed → same sequence; different seed → different', () => {
    const a = createRng(7), b = createRng(7), c = createRng(8);
    const sa = Array.from({ length: 5 }, () => a.next()), sb = Array.from({ length: 5 }, () => b.next());
    assert.deepEqual(sa, sb);
    assert.notDeepEqual(sa, Array.from({ length: 5 }, () => c.next()));
  });
  test('fixtures are reproducible and within page bounds', () => {
    assert.deepEqual(F.syntheticPage(3, 1, 'typical'), F.syntheticPage(3, 1, 'typical'));
    const p = F.syntheticPage(3, 1, 'dense');
    assert.equal(p.strokes.length, F.DENSITY.dense.strokes);
    for (const s of p.strokes) for (const q of s.points) assert.ok(q.x >= 0 && q.x < F.PAGE_W && q.y >= 0 && q.y < F.PAGE_H);
    assert.deepEqual(F.syntheticHistory(1, 20), F.syntheticHistory(1, 20));
  });
  test('synthetic recognition fixture ends with ANSWER on its own line and passes the contract validator shape', () => {
    const r = F.syntheticRecognition(1, { textLines: 2, mathLines: 1, contextLines: 1 });
    assert.equal(r.blocks.at(-1)!.content, 'ANSWER');
    assert.deepEqual(W.detectCommands(r.blocks, 0.9).map((c) => c.kind), ['ANSWER']);
  });
});

describe('reference workloads are correct (a fast wrong benchmark is worthless)', () => {
  test('heap selection equals full sort', () => {
    const deck = F.syntheticDeck(9, 3000);
    assert.deepEqual(W.dueByHeap(deck, 10, 200).map((c) => c.id), W.dueBySort(deck, 10, 200).map((c) => c.id));
  });
  test('indexed and linear knowledge lookup agree', () => {
    const kb = F.syntheticKnowledgeBase(4, 200);
    const q = 'explain alias150b please';
    assert.equal(W.kbLookup(W.kbIndex(kb), q)!.term, W.kbLinear(kb, q)!.term);
  });
  test('arithmetic, exact rationals and units', () => {
    assert.equal(W.evalArithmetic('(3 * 4 - 2) ^ 2 / 5'), 20);
    assert.equal(W.evalArithmetic('2 ^ 3 ^ 2'), 512);
    assert.throws(() => W.evalArithmetic('('.repeat(100) + '1' + ')'.repeat(100)), /too deep/);
    const h = W.harmonicExact(4);
    assert.equal(`${h.num}/${h.den}`, '25/12');
    const v = W.parseQuantity('36 km / h');
    assert.ok(Math.abs(v.si - 10) < 1e-9);
    assert.deepEqual(v.dim, [1, 0, -1, 0, 0, 0, 0]);
    assert.throws(() => W.parseQuantity('3 parsecs'), /unknown unit/);
  });
  test('digest fingerprint detects a one-page change; string and digest agree on equality', () => {
    const scratch = new Float32Array(1024);
    const a = F.syntheticNotebook(5, 3, 'question');
    const b = [a[0]!, F.syntheticPage(99, 1, 'question'), a[2]!];
    assert.deepEqual(W.changedPages(a.map((p) => W.fingerprintByDigest(p, scratch)), b.map((p) => W.fingerprintByDigest(p, scratch))), [1]);
    assert.deepEqual(W.changedPages(a.map(W.fingerprintByString), b.map(W.fingerprintByString)), [1]);
  });
  test('rasterizer reuses a buffer and stays within bounds', () => {
    const p = F.syntheticPage(6, 0, 'question');
    const buf = new Uint8Array(1404 * 1872);
    const out = W.rasterize(p.strokes, p.width, p.height, 0.5, buf);
    assert.equal(out.buffer, buf.buffer);
    assert.equal(out.length, 702 * 936);
    assert.ok(out.some((x) => x === 0));
  });
  test('reference PDF passes Agent 1 basic PDF format validation', () => {
    const pdf = W.buildPdf([{ lines: W.wrap('synthetic text '.repeat(40), 90), extraOps: W.freeBodyDiagram(4) }, { lines: ['page two (synthetic)'] }]);
    const tail = pdf.subarray(Math.max(0, pdf.length - TAIL_WINDOW));
    const off = parseStartxref(tail, pdf.length);
    assert.notEqual(off, null);
    const r = validatePdfFormat({ size: pdf.length, head: pdf.subarray(0, HEAD_WINDOW), tail, xref: pdf.subarray(off!, off! + XREF_WINDOW), maxBytes: 10_000_000 });
    assert.equal(r.ok, true);
  });
  test('graph sampling splits at discontinuities and decimation bounds output', () => {
    const s = W.sampleFunction(Math.tan, -3, 3, 2001, 50);
    assert.ok(s.length >= 2);
    assert.ok(W.decimate(s[0]!, 100).length <= 100);
  });
  test('whole-blob history respects the cap', () => {
    const kv = W.createKV();
    for (const r of F.syntheticHistory(2, 30)) W.appendWholeBlob(kv, r, 10);
    assert.equal((JSON.parse(new TextDecoder().decode(kv.get('history')!)) as unknown[]).length, 10);
  });
});

describe('measurement core', () => {
  test('measure reports iterations, budget stop and output size', async () => {
    const m = await measure(() => 'abc', { warmup: 1, iterations: 5, budgetMs: 10_000 });
    assert.equal(m.iterations, 5);
    assert.equal(m.outputBytes, 3);
    const slow = await measure(() => { const t = Date.now(); while (Date.now() - t < 15); }, { warmup: 0, iterations: 50, budgetMs: 40 });
    assert.ok(slow.stoppedByBudget && slow.iterations < 50);
  });
  test('sizeOf and scaling exponent', () => {
    assert.equal(sizeOf(new Uint8Array(7)), 7);
    assert.equal(sizeOf({ bytes: 9 }), 9);
    assert.equal(scalingExponent([{ size: 10, ms: 1 }, { size: 100, ms: 10 }]), 1);
    assert.equal(scalingExponent([{ size: 10, ms: 1 }, { size: 100, ms: 100 }]), 2);
    assert.equal(scalingExponent([{ size: 10, ms: 1 }]), null);
  });
  test('scenario ids are unique and every scenario has sizes', () => {
    const ids = MODEL_SCENARIOS.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length);
    assert.ok(MODEL_SCENARIOS.every((s) => s.sizes.length > 0));
  });
});

describe('runner (end to end, one tiny scenario, child process)', () => {
  test('runs sequentially with limits and reports zero failures', () => {
    const r = spawnSync(process.execPath, [join(HERE, '..', 'run.ts'), '--quick', '--only=m07'], { encoding: 'utf8', timeout: 60_000 });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /m07-diagram-spec/);
    assert.match(r.stdout, /0 failures/);
  });
  test('unknown probe roots are reported as unavailable, not crashes', () => {
    const r = spawnSync(process.execPath, [join(HERE, '..', 'run.ts'), '--quick', '--suite=probe', '--a3=/nonexistent-agent7-root'], { encoding: 'utf8', timeout: 60_000 });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /unavailable: a3/);
  });
});

describe('privacy of framework sources', () => {
  test('fixture and workload sources contain no privacy-scan findings', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    const root = join(HERE, '..');
    for (const p of readdirSync(root, { recursive: true }) as string[]) {
      if (!/\.(ts|md|json)$/.test(p)) continue;
      assert.deepEqual(scanText(p, readFileSync(join(root, p), 'utf8')), [], p);
    }
  });
});

describe('result comparison (P7.2)', () => {
  test('noise rule, error transitions and output digests', async () => {
    const { compare } = await import('../compare.ts');
    const row = (id: string, ms: number | null, digest = 'aa', bytes = 1) => ms === null
      ? { id, size: 1, sizeUnit: 'u', error: 'heap limit exceeded' }
      : { id, size: 1, sizeUnit: 'u', wallMs: { median: ms, p95: ms }, maxRssPeakMB: 100, outputBytes: bytes, outputDigest: digest };
    const a = { generatedAt: '', env: {}, rows: [row('fast', 100), row('noise', 1.0), row('fixed', null), row('broke', 5), row('wrong', 5)] };
    const b = { generatedAt: '', env: {}, rows: [row('fast', 10), row('noise', 1.5), row('fixed', 3), row('broke', null), row('wrong', 5, 'bb')] };
    const d = Object.fromEntries(compare(a, b).map((x) => [x.id, x]));
    assert.equal(d.fast!.verdict, 'faster');
    assert.equal(d.noise!.verdict, 'same');            // 50 % but only 0.5 ms
    assert.equal(d.fixed!.verdict, 'fixed-error');
    assert.equal(d.broke!.verdict, 'new-error');
    assert.equal(d.wrong!.output, 'digest-changed');
  });
  test('digestOf is stable and distinguishes outputs', async () => {
    const { digestOf } = await import('../lib/measure.ts');
    assert.equal(digestOf({ a: 1 }), digestOf({ a: 1 }));
    assert.notEqual(digestOf({ a: 1 }), digestOf({ a: 2 }));
    assert.equal(digestOf(new Uint8Array([1, 2])), digestOf(new Uint8Array([1, 2])));
    assert.equal(typeof digestOf(10n), 'string');
  });
});
