// Agent 7 RH: recognition feasibility model invariants (pure; no model runs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CANDIDATES, LAPTOP, assess, coResident, upgradeAvailable } from '../recognition/feasibility.ts';

const byId = (id: string) => CANDIDATES.find((c) => c.id === id)!;

test('every candidate has ordered ranges; file size is never used as runtime memory', () => {
  for (const c of CANDIDATES) {
    for (const k of ['hostPeakMB', 'vramPeakMB', 'perUnitMs', 'startMs'] as const) assert.ok(c[k].lo <= c[k].hi, `${c.id} ${k}`);
    if (c.fileMB !== null && c.mode === 'cpu') assert.ok(c.hostPeakMB.lo > c.fileMB.lo, `${c.id}: CPU host peak must exceed the weights file`);
    if (c.mode === 'cpu') assert.equal(c.vramPeakMB.hi, 0, c.id);
  }
});

test('admission = 300 MB floor + declared host peak + bridge transient, at the lowest reading', () => {
  const ink = byId('win-ink');
  assert.equal(assess(ink, LAPTOP.availableMB.lo).verdict, 'fits');
  assert.equal(assess(ink, 300 + 187 + LAPTOP.bridgeTransientMB).verdict, 'fits');
  assert.equal(assess(ink, 300 + 187 + LAPTOP.bridgeTransientMB - 1).verdict, 'marginal');
  assert.equal(assess(ink, 300 + 182 + LAPTOP.bridgeTransientMB - 1).verdict, 'exceeds');
  assert.equal(assess(ink, 300).verdict, 'exceeds', 'passing the general floor alone never admits a workload');
});

test('current laptop at typical availability: native strokes fit, CPU VLMs and the CPU chat model do not', () => {
  for (const a of [700, 950, 1_200]) {
    assert.equal(assess(byId('win-ink'), a).verdict, 'fits');
    assert.equal(assess(byId('vlm-2b-ollama-cpu'), a).verdict, 'exceeds');
    assert.equal(assess(byId('qwen25-15b-cpu'), a).verdict, 'exceeds');
    assert.notEqual(assess(byId('vlm-4b-ollama-gpu'), a).verdict, 'fits');
  }
  assert.equal(assess(byId('vlm-2b-ollama-gpu'), 700).verdict, 'exceeds');
});

test('GPU path can need more host RAM than the CPU path (PyTorch CUDA vs ONNX int8)', () => {
  assert.ok(byId('trocr-small-torch-gpu').hostPeakMB.lo > byId('trocr-small-onnx-int8').hostPeakMB.hi);
});

test('one model at a time: a VLM and the chat model never co-reside on the current laptop', () => {
  for (const a of [700, 950, 1_200]) assert.equal(coResident(byId('vlm-2b-ollama-gpu'), byId('qwen25-15b-gpu'), a), false);
});

test('RAM upgrades add host memory, never VRAM', () => {
  const u16 = upgradeAvailable(16);
  assert.ok(u16.lo > 8_000 && u16.hi < 10_000);
  assert.ok(upgradeAvailable(32).lo > u16.hi);
  assert.equal(assess(byId('vlm-4b-ollama-gpu'), upgradeAvailable(64).lo).vram, 'marginal');
});
