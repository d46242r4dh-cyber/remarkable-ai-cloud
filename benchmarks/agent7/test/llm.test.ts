// Agent 7 P7.2 Part I: tests for the offline LLM-measurement analyzer. The records are constructed here to
// exercise the rules; they are NOT measurements and no model is run.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { analyze, CRITERIA, validate, type RunRecord } from '../llm/analyze.ts';

const run = (over: Partial<RunRecord> & { s?: number; tok?: number; load?: number } = {}): RunRecord => ({
  cell: 'C2', state: 'resident', numCtx: 4096, promptTokensTarget: 1500, numPredict: 512, processor: '100% GPU',
  ollama: { load_duration: (over.load ?? 0.05) * 1e9, prompt_eval_count: 1500, prompt_eval_duration: 0.5e9, eval_count: over.tok ?? 300, eval_duration: (over.s ?? 4) * 1e9, total_duration: ((over.s ?? 4) + 0.6) * 1e9 },
  availMB: { before: 2500, min: 1800, after: 2400 }, vramMB: { before: 300, peak: 1900, after: 1800 }, parse: 'ok', conformance: true,
  ...over,
});

describe('LLM measurement analyzer', () => {
  test('acceptance thresholds unchanged; general policy is the owner 300 MB floor', () => {
    assert.deepEqual({ ...CRITERIA }, { startAvailMB: 300, stopAvailMB: 300, w3IdleWithModelAvailMB: 3000, w4MinAvailMB: 1000, w5PeakVramMB: 3200, w8ColdLoadS: 10, w9WarmMedianS: 8, w9WarmP95S: 12, w10TokensPerS: 50, minRunsPerCell: 5 });
  });
  test('a clean cell has no findings', () => {
    assert.deepEqual(analyze(Array.from({ length: 5 }, () => run())).violations, []);
  });
  test('memory, VRAM, latency, throughput, start-rule and CPU-fallback findings are reported', () => {
    const rs = [
      ...Array.from({ length: 5 }, () => run({ s: 11, tok: 400, availMB: { before: 280, min: 250, after: 900 }, vramMB: { before: 0, peak: 3400, after: 0 } })),
      ...Array.from({ length: 5 }, () => run({ cell: 'C1', state: 'cold', load: 12 })),
      ...Array.from({ length: 2 }, () => run({ cell: 'C9', processor: '45%/55% CPU/GPU' })),
    ];
    const v = analyze(rs).violations.join('\n');
    for (const re of [/W-4: available memory fell to 250 MB.*300 MB stop rule/, /W-5: peak VRAM 3400/, /W-9: warm total 11.6 s/, /W-10: decode 36.36/, /start rule/, /W-8: cold load median 12 s/, /C9.*only 2 runs/, /not fully on the GPU/]) assert.match(v, re);
  });
  test('a declared workload requirement is stricter than the general floor', () => {
    const ok = analyze(Array.from({ length: 5 }, () => run({ availMB: { before: 1500, min: 1200, after: 1500 } }))).violations.join('\n');
    assert.doesNotMatch(ok, /start rule/);
    const v = analyze(Array.from({ length: 5 }, () => ({ ...run({ availMB: { before: 1500, min: 1200, after: 1500 } }), requiredMB: 2000 }))).violations.join('\n');
    assert.match(v, /start rule/);
  });
  test('malformed records are rejected', () => {
    assert.throws(() => validate({ cell: 'x', state: 'hot' }, 1), /cell\/state/);
    assert.throws(() => validate({ ...run(), ollama: { ...run().ollama, eval_count: -1 } }, 2), /eval_count/);
  });
});
