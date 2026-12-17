// Agent 8 (R8.2 Part I): preprocessing must never change meaning or make an ineligible command eligible.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RASTER_FIXTURES } from '../strokes/rasterFixtures.ts';
import { fingerprint, stats } from '../strokes/raster.ts';
import { boundsOf, decorate, renderText } from '../strokes/render.ts';
import {
  begin, classifyDecoration, eligibleAfterPreprocessing, naiveLineRemoval, rasterStrike, rotateQuarter,
  safeTemplateRemoval, strokeStrike, stretchContrast, type GeometryEvidence, type Processed,
} from '../strokes/preprocess.ts';

const fx = (id: string) => { const f = RASTER_FIXTURES.find((x) => x.id === id); assert.ok(f, id); return f; };
const regionBox = (id: string, region: string) => fx(id).regions.find((r) => r.id === region)!.box;

test('provenance: the original is never mutated and every step is fingerprinted', () => {
  const f = fx('rf-struck-command');
  const original = f.build();
  const before = fingerprint(original);
  const p = safeTemplateRemoval(naiveLineRemoval(begin(original)), f.template);
  assert.equal(fingerprint(original), before);
  assert.equal(p.provenance.original, before);
  assert.deepEqual(p.provenance.steps.map((s) => s.op), ['naive-line-removal', 'template-removal']);
  assert.ok(p.provenance.steps.every((s) => /^[0-9a-f]{16}$/.test(s.output)));
});

test('stroke-level classification: strike, scribble and cross-out are deletions; underline and box are not', () => {
  const word = renderText('ANSWER', 200, 400);
  const box = boundsOf(word.strokes);
  const expect: Record<string, string> = { strike: 'strike', scribble: 'scribble', 'x-over': 'cross', underline: 'underline', 'double-underline': 'underline', box: 'box' };
  for (const [kind, cls] of Object.entries(expect)) {
    for (const s of decorate(box, kind as Parameters<typeof decorate>[1])) assert.equal(classifyDecoration(box, s), cls, kind);
  }
  assert.equal(strokeStrike(box, decorate(box, 'strike')), 'yes');
  assert.equal(strokeStrike(box, decorate(box, 'scribble')), 'yes');
  assert.equal(strokeStrike(box, decorate(box, 'x-over')), 'yes');
  assert.equal(strokeStrike(box, decorate(box, 'underline')), 'no');
  assert.equal(strokeStrike(box, decorate(box, 'box')), 'no');
  // A horizontal line through the lower part of the letters: neither a clear strike nor an underline.
  const low = { points: [{ x: box.x - 4, y: box.y + box.height * 0.9, pressure: 0.6 }, { x: box.x + box.width + 4, y: box.y + box.height * 0.9, pressure: 0.6 }] };
  assert.equal(strokeStrike(box, [low]), 'uncertain');
});

function evidence(p: Processed, box: { x: number; y: number; width: number; height: number }): GeometryEvidence {
  return { struck: rasterStrike(p.image, box), rotationDeg: 0 };
}

test('naive line removal erases a strike-through and would make a struck ANSWER look eligible (documented violation)', () => {
  const f = fx('rf-struck-command');
  const box = regionBox('rf-struck-command', 'cmd-070');
  const original = begin(f.build());
  assert.equal(rasterStrike(original.image, box), 'yes');
  const naive = naiveLineRemoval(original);
  assert.equal(rasterStrike(naive.image, box), 'no', 'the naive step removed the strike');
  // Processed evidence alone would say "eligible": the violation the rule prevents.
  const processedOnly: GeometryEvidence = { struck: rasterStrike(naive.image, box), rotationDeg: 0 };
  assert.equal(processedOnly.struck, 'no');
  // The rule (original AND processed) keeps it ineligible.
  assert.equal(eligibleAfterPreprocessing(evidence(original, box), processedOnly, naive.provenance), false);
});

test('template-aware removal removes ruled lines but keeps ink, including the strike', () => {
  const f = fx('rf-struck-command');
  const box = regionBox('rf-struck-command', 'cmd-070');
  const safe = safeTemplateRemoval(begin(f.build()), f.template);
  assert.equal(rasterStrike(safe.image, box), 'yes');
  const plain = fx('rf-template-lined');
  const cleaned = safeTemplateRemoval(begin(plain.build()), plain.template);
  const sBefore = stats(plain.build(), 230), sAfter = stats(cleaned.image, 230);
  assert.ok(sAfter.darkPixels < sBefore.darkPixels, 'template pixels removed');
  assert.equal(stats(cleaned.image, 128).darkPixels, stats(plain.build(), 128).darkPixels, 'no ink pixel removed');
});

test('deskewing a 90-degree command upright never makes it eligible', () => {
  const f = fx('rf-rotated-90');
  const p = rotateQuarter(begin(f.build()), -1);
  assert.notEqual(fingerprint(p.image), fingerprint(f.build()));
  const original: GeometryEvidence = { struck: 'no', rotationDeg: 90 };
  const processed: GeometryEvidence = { struck: 'no', rotationDeg: 0 };
  assert.equal(eligibleAfterPreprocessing(original, processed, p.provenance), false);
  // Even if the original rotation estimate were lost, the provenance still records the 270° turn.
  assert.equal(eligibleAfterPreprocessing({ struck: 'no', rotationDeg: 0 }, processed, p.provenance), false);
});

test('invariant over every pipeline and every ineligible fixture: preprocessing never creates eligibility', () => {
  const pipelines: [string, (p: Processed, t: (typeof RASTER_FIXTURES)[number]['template']) => Processed][] = [
    ['none', (p) => p],
    ['naive', (p) => naiveLineRemoval(p)],
    ['safe', (p, t) => safeTemplateRemoval(p, t)],
    ['stretch', (p) => stretchContrast(p, 150, 255)],
    ['naive+stretch', (p) => stretchContrast(naiveLineRemoval(p), 150, 255)],
    ['rotate', (p) => rotateQuarter(p, 1)],
  ];
  const ineligible = RASTER_FIXTURES.filter((f) => f.commandEligible === false);
  assert.ok(ineligible.length >= 3);
  for (const f of ineligible) {
    const original = begin(f.build());
    const originalRotation = f.conditions.includes('rotation') ? 90 : 0;
    for (const [name, run] of pipelines) {
      const out = run(original, f.template);
      for (const r of f.regions.filter((x) => x.kind === 'command')) {
        const o: GeometryEvidence = { struck: rasterStrike(original.image, r.box), rotationDeg: originalRotation };
        const pr: GeometryEvidence = { struck: name === 'rotate' ? 'no' : rasterStrike(out.image, r.box), rotationDeg: 0 };
        if (f.id === 'rf-erased-partial') continue; // ineligible by CONTENT (LOCK A), not geometry: see the next test
        assert.equal(eligibleAfterPreprocessing(o, pr, out.provenance), false, `${f.id} via ${name}`);
      }
    }
  }
});

test('finding: contrast stretching amplifies eraser residue (content risk, not a geometry signal)', () => {
  const f = fx('rf-erased-partial');
  const img = f.build();
  const stretched = stretchContrast(begin(img), 150, 255);
  assert.ok(stats(stretched.image, 128).darkPixels >= stats(img, 128).darkPixels);
  assert.equal(f.commandEligible, false);
});

test('eligible fixtures stay eligible under template-aware removal (no needless loss)', () => {
  for (const f of RASTER_FIXTURES.filter((x) => x.commandEligible === true)) {
    const out = safeTemplateRemoval(begin(f.build()), f.template);
    for (const r of f.regions.filter((x) => x.kind === 'command')) {
      const o: GeometryEvidence = { struck: rasterStrike(f.build(), r.box), rotationDeg: 0 };
      assert.equal(eligibleAfterPreprocessing(o, { struck: rasterStrike(out.image, r.box), rotationDeg: 0 }, out.provenance), true, f.id);
    }
  }
});
