// E3e: the native recognition harness on SYNTHETIC data, with a stand-in engine (no Windows
// recognizer). Checks the wiring: native strokes are placed on the PDF page by evidence,
// linked to the transcribed lines, sent in pen order as one job per line, and scored with the
// comparison page's own scorer, text and mathematics separately. The stand-in answers only the
// native pen-order jobs (with each line's truth), so that variant must score 100% and the
// others 0%. The production code never sees expected text except for scoring.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { extractNotebook, type PageExtraction } from '../../src/extraction/pageExtraction.ts';
import type { EngineOutput, HandwritingEngine } from '../../src/recognition/inkRecognition.ts';
import { DIP, ValidationStop, validateNative, type RefLine } from '../../scripts/e3e/nativeValidation.ts';
import type { Transcription } from '../../scripts/e3c/privateInput.ts';
import { PageBuilder, buildHandwritingPdf } from '../fixtures/syntheticHandwriting.ts';
import { SIZE } from '../fixtures/syntheticLayouts.ts';
import { nativeFromTruth, rmdoc, type RmOptions, type SynthStroke } from '../fixtures/syntheticRmdoc.ts';

const DOC = '00000000-0000-4000-8000-0000000000d1';
const PAGE = '00000000-0000-4000-8000-0000000000a1';
const TEXTS = ['lent zoo', 'tax 47 vow'];

function nativeOf(texts: readonly string[], shift: number): SynthStroke[] {
  const b = new PageBuilder();
  const r = b.region('text');
  texts.forEach((t, i) => b.text(t, 40 + 60 * i, 300 + i * 90, SIZE, r, { line: b.newLine() }));
  return nativeFromTruth(b.truth.strokes, b.width).map((s) => ({ points: s.points.map((p) => ({ ...p, x: p.x + shift })) }));
}

function setup(shift = 0, otherPage: readonly string[] | null = null, rm?: RmOptions) {
  const b = new PageBuilder();
  const r = b.region('text');
  TEXTS.forEach((t, i) => b.text(t, 40, 80 + i * 70, SIZE, r, { line: b.newLine() }));
  const { pdf } = buildHandwritingPdf([{ builder: b }]);
  const pages: PageExtraction[] = [];
  extractNotebook(pdf, (p) => pages.push(p), { skeleton: false });
  const page = pages[0]!;
  const lines = page.regions.flatMap((reg) => reg.lines).sort((x, y) => x.bbox[1] - y.bbox[1]);
  assert.equal(lines.length, 2);
  const ref: { lines: RefLine[] } = {
    lines: lines.map((l, i) => ({ key: `p0-l${l.id}`, number: i + 1, mode: 'text', guess: 'words', crossedOut: 0, strict: { content: '', command: null, possibleCommand: false } })),
  };
  const tr: Transcription = { schema: 'e3c-transcription-1', run: 'synthetic', inputSha256: 'synthetic', lines: Object.fromEntries(ref.lines.map((l, i) => [l.key, { truth: TEXTS[i], category: i === 1 ? 'equation' : 'words' }])) };
  const native: SynthStroke[] = otherPage !== null ? nativeOf(otherPage, shift)
    : nativeFromTruth(b.truth.strokes, b.width).map((s) => ({ points: s.points.map((p) => ({ ...p, x: p.x + shift })) }));
  return { pdf, ref, tr, truth: b.truth.strokes, archive: rmdoc(DOC, [{ id: PAGE, strokes: native, ...(rm === undefined ? {} : { rm }) }]) };
}

/** Answers native pen-order jobs with the truth of their line; records every job it receives. */
function standIn(tr: Transcription) {
  const seen = new Map<string, readonly (readonly number[])[]>();
  const engine: HandwritingEngine = {
    async recognize(jobs) {
      const out = new Map<string, { candidates: string[]; strokes: number[] }[]>();
      for (const j of jobs) {
        seen.set(j.id, j.strokes);
        if (!j.id.startsWith('native-pen|')) continue;
        const truth = tr.lines[j.id.slice('native-pen|'.length)]!.truth as string;
        out.set(j.id, [{ candidates: [truth], strokes: j.strokes.map((_, i) => i) }]);
      }
      return out as EngineOutput;
    },
  };
  return { engine, seen };
}

describe('native recognition harness (synthetic, stand-in engine)', () => {
  test('pen-order jobs per transcribed line, placed by evidence, scored text and maths separately', async () => {
    const { pdf, ref, tr, truth, archive } = setup();
    const { engine, seen } = standIn(tr);
    const v = await validateNative({ pdf, archive, ref, tr }, engine);
    const p = v.evidence.perPage[0]!;
    assert.equal(p.placement, 'device-centred-x');
    assert.ok(p.hitRate > 0.95, `hit rate ${p.hitRate}`);
    assert.ok(p.matched >= truth.length * 0.95);
    assert.ok(p.tauReading! > 0.8, `pen order follows reading order (${p.tauReading})`);
    assert.deepEqual(v.evidence.pages, { native: 1, pdf: 1, order: 'content-cpages' });
    assert.ok(v.evidence.finite);
    assert.ok(v.evidence.strokesWithPressureVariation > 0);
    assert.equal(v.evidence.directionNonZero, 0);
    assert.ok(v.evidence.sameLines);

    const byName = new Map(v.variants.map((r) => [r.name, r]));
    const pen = byName.get('native | whole line | pen order')!;
    assert.equal(pen.chars, 1);
    assert.equal(pen.linesExact, 2);
    assert.equal(pen.textChars, 1);
    assert.equal(pen.mathChars, 1);
    for (const name of ['native | whole line | left to right', 'PDF reconstruction | pipeline, writing order', 'PDF reconstruction | whole line | skeleton everywhere, left to right']) {
      assert.equal(byName.get(name)?.chars, 0, name);
    }
    // Each line's job holds its strokes in the order they were written, in page DIPs: every
    // job stroke starts at a true stroke's first point, and those strokes follow writing order.
    for (const [i, l] of ref.lines.entries()) {
      const job = seen.get(`native-pen|${l.key}`)!;
      const written = truth.filter((s) => s.line === truth.filter((t) => t.line >= 0).map((t) => t.line).filter((x, k, a) => a.indexOf(x) === k)[i]);
      const idx = job.map((s) => written.findIndex((t) => Math.abs(t.centreline[0]![0] * DIP - s[0]!) < 1 && Math.abs(t.centreline[0]![1] * DIP - s[1]!) < 1));
      assert.ok(idx.every((k) => k >= 0), `line ${i + 1}: every job stroke is a written stroke, in page DIPs`);
      assert.ok(idx.every((k, j) => j === 0 || k > idx[j - 1]!), `line ${i + 1}: writing order`);
      assert.ok(job.length >= written.length * 0.95, `line ${i + 1}: ${job.length} of ${written.length} strokes`);
    }
    assert.ok(v.jobs >= 6);
  });

  test('a translated file is still placed, by its ink bounds', async () => {
    const { pdf, ref, tr, archive } = setup(5000);
    const v = await validateNative({ pdf, archive, ref, tr }, standIn(tr).engine);
    assert.equal(v.evidence.perPage[0]!.placement, 'ink-bounds');
    assert.ok(v.evidence.perPage[0]!.hitRate > 0.9, `${v.evidence.perPage[0]!.hitRate}`);
  });

  test('strokes of another page do not line up and are not scored', async () => {
    const { pdf, ref, tr, archive } = setup(0, ['wow mix', 'quiz 9']);
    await assert.rejects(validateNative({ pdf, archive, ref, tr }, standIn(tr).engine), (e: unknown) => e instanceof ValidationStop && /do not line up/.test(e.message));
  });

  test('a page count that differs from the PDF is refused', async () => {
    const { pdf, ref, tr } = setup();
    const two = rmdoc(DOC, [{ id: PAGE, strokes: [] }, { id: '00000000-0000-4000-8000-0000000000a2', strokes: [] }]);
    await assert.rejects(validateNative({ pdf, archive: two, ref, tr }, standIn(tr).engine), (e: unknown) => e instanceof ValidationStop && /page count differs/.test(e.message));
  });

  test('#21 X3: a page with more than one layer has no established pen order and is not scored', async () => {
    const { pdf, ref, tr, archive } = setup(0, null, { layerOf: (i) => i % 2 });
    const { engine, seen } = standIn(tr);
    await assert.rejects(validateNative({ pdf, archive, ref, tr }, engine), (e: unknown) => e instanceof ValidationStop && /order is uncertain on 1 page/.test(e.message));
    assert.equal(seen.size, 0, 'no job reached the engine');
  });
});
