// Agent 11 native notebook route against Agent 1's REAL pipeline (src/extraction, src/recognition at 8c838ea).
// On the Agent 11 branch alone these modules are absent and each test is SKIPPED (reason given). They run in a
// disposable combined tree that is never committed. Synthetic data only; the .rm bytes are built in memory.
// Question answered: can native pen strokes enter Agent 1's EXISTING pipeline unchanged, and what is lost?
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRmV6, nativeToContractStrokes, nativeToPageInk, nativeToPageVectors, restoreNativeDirection, alignNativeToUnits, dotOf, dotRing, type NativeInkPage } from '../../../prototypes/agent11/nativeNotebook.ts';
import { writeRmV6, truthToScreen, type WLine } from '../../fixtures/agent11/rmV6Writer.ts';
import { readNativeDocument } from '../../../prototypes/agent11/nativeDocument.ts';
import { assessNativeDocument } from '../../../prototypes/agent11/nativeActivation.ts';
import { toVariableInput, type NativeLineReading } from '../../../prototypes/agent11/nativeIntegration.ts';
import { buildRmdoc, nodeInflate, SYN_DOC } from '../../fixtures/agent11/rmdocWriter.ts';

async function load(rel: string): Promise<any> {
  try { return await import(new URL(rel, import.meta.url).href); } catch (e) {
    if ((e as { code?: string }).code === 'ERR_MODULE_NOT_FOUND') return null;
    throw e;
  }
}
const A1_EXTRACT = await load('../../../src/extraction/pageExtraction.ts');
const A1_INK = await load('../../../src/extraction/strokes.ts');
const A1_SEG = await load('../../../src/extraction/segmentation.ts');
const A1_REC = await load('../../../src/recognition/inkRecognition.ts');
const A1_HW = await load('../../fixtures/syntheticHandwriting.ts');
const A1_LAYOUT = await load('../../fixtures/syntheticLayouts.ts');
const A2_IDENTITY = await load('../../../src/activation/identity.ts');
const A3_VARS = await load('../../../src/subjects/math/variables.ts');
const need = (...m: unknown[]): false | string => (m.every((x) => x !== null) ? false : 'partner module not in this tree (runs in the combined tree)');
const E2 = { widthPt: 445, heightPt: 594 };

/** A synthetic page: two text lines, a fraction and an equation (Agent 1's own fixtures). */
function builder(): any {
  const { PageBuilder } = A1_HW; const { paragraph, fraction } = A1_LAYOUT;
  const p = new PageBuilder(E2.widthPt, E2.heightPt);
  paragraph(p, 30, 60, ['lot oz ice', 'zoo 12 tax']);
  const r = p.region('math'); const l = p.newLine();
  const x = fraction(p, 30, 220, '12', '7', r, l);
  p.text('= 3', x + 10, 220, 24, r, { line: l });
  return p;
}
/** Truth → tablet .rm bytes (in memory) → Agent 11 reader → page ink. */
function nativeInk(p: any): NativeInkPage {
  const bytes = writeRmV6({ layers: [{ lines: truthToScreen(p.truth.strokes, E2.widthPt) }] });
  return nativeToPageInk(parseRmV6(bytes), E2);
}
const f3 = (n: number) => (Math.round(n * 1000) / 1000).toString();
/** Native strokes as stroked PDF paths (page space, scale 0), to drive Agent 1's full extractNotebook unchanged. */
function strokedPdf(ink: NativeInkPage): Uint8Array {
  let c = '';
  for (const s of ink.strokes) {
    const dot = dotOf(s);
    const pts = dot === null ? Array.from(s.points) : Array.from(dotRing(dot.x, dot.y, dot.r));
    c += dot === null ? `q 0 0 0 RG ${f3(s.widthPt)} w 1 J 1 j\n` : 'q 0 0 0 rg\n';
    for (let i = 0; i < pts.length; i += 2) c += `${f3(pts[i]!)} ${f3(E2.heightPt - pts[i + 1]!)} ${i === 0 ? 'm' : 'l'}\n`;
    c += dot === null ? 'S\nQ\n' : 'h f\nQ\n';
  }
  const { PageBuilder, buildHandwritingPdf } = A1_HW;
  return buildHandwritingPdf([{ builder: new PageBuilder(E2.widthPt, E2.heightPt), extraContent: c }], { scale: 0 }).pdf;
}
function extract(pdf: Uint8Array): any { const pages: any[] = []; A1_EXTRACT.extractNotebook(pdf, (pg: any) => pages.push(pg)); return pages[0]; }

describe('native route into Agent 1 pipeline', () => {
  test('native points equal the written pen points, in writing order, with direction', { skip: need(A1_HW, A1_LAYOUT) }, () => {
    const p = builder(); const ink = nativeInk(p);
    assert.equal(ink.strokes.length, p.truth.strokes.length);
    let worst = 0;
    ink.strokes.forEach((s, i) => {
      const t = p.truth.strokes[i].centreline as [number, number][];
      assert.equal(s.points.length, t.length * 2, 'same point count');
      t.forEach(([x, y], j) => { worst = Math.max(worst, Math.abs(s.points[2 * j]! - x), Math.abs(s.points[2 * j + 1]! - y)); });
    });
    assert.ok(worst < 1e-3, `float32 round trip within 0.001 pt (worst ${worst})`);
    assert.deepEqual(ink.strokes.map((s) => s.order), p.truth.strokes.map((_: unknown, i: number) => i));
  });

  test('Agent 1 analyzeInk + segment run unchanged on native vectors; layout matches the outline route', { skip: need(A1_HW, A1_LAYOUT, A1_INK, A1_SEG, A1_EXTRACT) }, () => {
    const p = builder(); const ink = nativeInk(p);
    const nat = A1_INK.analyzeInk(nativeToPageVectors(ink, 0));
    const seg = A1_SEG.segment(nat);
    assert.ok(nat.units.every((u: any) => (u.method === 'path' || u.kind === 'dot') && u.quality.status === 'reconstructed'), 'every native stroke is an exact centre-line or a dot');
    assert.equal(nat.units.filter((u: any) => u.kind === 'dot').length, p.truth.strokes.filter((t: any) => t.kind === 'dot').length, 'dots stay dots');
    const out = extract(A1_HW.buildHandwritingPdf([{ builder: p }], { scale: 0 }).pdf);
    const shape = (lines: any[]) => lines.map((l: any) => l.words.length);
    const outLines = out.regions.flatMap((r: any) => r.lines);
    assert.deepEqual(shape(seg.lines), shape(outLines), 'same lines and words per line');
    assert.deepEqual(seg.regions.map((r: any) => r.kind).sort(), out.regions.map((r: any) => r.kind).sort(), 'same region kinds');
    assert.equal(seg.groups.filter((g: any) => g.structure === 'fraction').length, out.groups.filter((g: any) => g.structure === 'fraction').length, 'fraction found on both routes');
    // Pen direction: Agent 1 re-orients stroked paths heuristically; restoreNativeDirection puts it back exactly.
    const r = restoreNativeDirection(nat.units, ink);
    assert.equal(r.unmatched, 0);
    assert.ok(r.reversed > 0, `Agent 1 orient() reversed ${r.reversed} of ${nat.units.length} native strokes (minimal Agent 1 change: skip orient for native shapes)`);
  });

  test('full extractNotebook + planRecognition: writing order detected as drawing order, jobs in pen order', { skip: need(A1_HW, A1_LAYOUT, A1_EXTRACT, A1_REC) }, () => {
    const p = builder(); const ink = nativeInk(p);
    const page = extract(strokedPdf(ink));
    assert.equal(page.units.length, ink.strokes.length);
    const outline0 = extract(A1_HW.buildHandwritingPdf([{ builder: p }], { scale: 0 }).pdf);
    assert.deepEqual(page.regions.map((r: any) => r.kind).sort(), outline0.regions.map((r: any) => r.kind).sort(), 'same region kinds through the PDF route');
    const plan = A1_REC.planRecognition(page, { strokeOrder: 'auto' });
    assert.equal(plan.strokeOrder.used, 'drawing', 'native order is writing order (E3c export was newest first, tau -0.90)');
    assert.ok(plan.strokeOrder.tau > 0.3, `tau ${plan.strokeOrder.tau}`);
    const order = new Map(page.units.map((u: any) => [u.id, u.drawingOrder]));
    for (const job of plan.jobs) {
      const d = job.units.map((u: number) => order.get(u));
      assert.deepEqual(d, [...d].sort((a, b) => a - b), 'units of each job in pen order');
    }
    const restored = restoreNativeDirection(page.units, ink);
    assert.equal(restored.unmatched, 0, 'every extracted unit maps back to one native stroke');
    // Paired E3e check (same page as PDF outlines and as native): the frame transform aligns exactly.
    const outline = extract(A1_HW.buildHandwritingPdf([{ builder: p }], { scale: 0 }).pdf);
    const a = alignNativeToUnits(ink.strokes, outline.units);
    assert.ok(a.medianIou > 0.8 && Math.abs(a.medianDx) < 0.5 && Math.abs(a.medianDy) < 0.5, JSON.stringify(a));
  });

  test('E3e paired check flags a wrong frame (e.g. a different export scale)', { skip: need(A1_HW, A1_LAYOUT, A1_EXTRACT) }, () => {
    const p = builder();
    const wrong = nativeToPageInk(parseRmV6(writeRmV6({ layers: [{ lines: truthToScreen(p.truth.strokes, E2.widthPt) }] })), { widthPt: 400, heightPt: 534 });
    const outline = extract(A1_HW.buildHandwritingPdf([{ builder: p }], { scale: 0 }).pdf);
    const a = alignNativeToUnits(wrong.strokes, outline.units);
    assert.ok(a.medianIou < 0.8 || (a.scale !== null && Math.abs(a.scale - 1) > 0.05), JSON.stringify(a));
  });

  test('Agent 2 command identity reads native strokes from the EXISTING NotebookPage.strokes (no contract change)', { skip: need(A1_HW, A1_LAYOUT, A2_IDENTITY) }, () => {
    const p = builder();
    const bytes = writeRmV6({ layers: [{ lines: truthToScreen(p.truth.strokes, E2.widthPt) }] });
    const strokes = nativeToContractStrokes(parseRmV6(bytes));
    // A synthetic command box (page frame 1404 x 1872) over the first text line.
    const k = 1404 / E2.widthPt;
    const box = { x: 25 * k, y: 35 * k, width: 160 * k, height: 35 * k };
    const a = A2_IDENTITY.commandIdentity('nb_synthetic', 'ANSWER', box, strokes, null);
    assert.equal(a?.mode, 'strokes', 'identity from the strokes under the command');
    const again = A2_IDENTITY.commandIdentity('nb_synthetic', 'ANSWER', box, nativeToContractStrokes(parseRmV6(writeRmV6({ layers: [{ lines: truthToScreen(p.truth.strokes, E2.widthPt) }] }))), null);
    assert.equal(again.key, a.key, 'same native ink, same identity (re-export)');
    const far = A2_IDENTITY.commandIdentity('nb_synthetic', 'ANSWER', { x: 1300, y: 1800, width: 50, height: 50 }, strokes, null);
    assert.equal(far, null, 'no ink under the box and no page key: fail closed');
  });

  test('Agent 3 analyzeVariables: native writing order keeps a correction written ABOVE the original as a correction', { skip: need(A3_VARS) }, () => {
    const k = 1404 / E2.widthPt;
    const stroke = (x: number, y: number): WLine => ({ points: [{ x: x * k - 702, y: y * k }, { x: (x + 12) * k - 702, y: y * k }] });
    // Written: m = 5 kg (y 100), a = 2 m/s^2 (y 200), F = m*a (y 300), then the correction squeezed in at the top (y 50).
    const ink = { layers: [{ lines: [stroke(30, 100), stroke(30, 200), stroke(30, 300), stroke(30, 50)] }] };
    const a = assessNativeDocument(readNativeDocument(buildRmdoc({ pages: [{ ink }] }).bytes, { documentId: SYN_DOC, inflate: nodeInflate }), E2);
    const L = (y: number, content: string): NativeLineReading => ({ kind: 'math', bbox: { x: 20, y: y - 10, width: 200, height: 20 }, candidates: [{ content, score: 0.97 }] });
    const lines = [L(100, 'm = 5 kg'), L(200, 'a = 2 m/s^2'), L(300, 'F = m*a'), L(50, 'correction: m = 4 kg')];
    const v = toVariableInput(a, [{ pageIndex: 0, calibrated: true, lines }]);
    assert.equal(v.evaluate, true);
    const native = A3_VARS.analyzeVariables(v.lines);
    const m = native.bindings.find((b: any) => b.symbol === 'm');
    assert.equal(m.value, 4, 'the correction wins because it was written last');
    assert.equal(m.history.length, 2);
    assert.equal(native.bindings.find((b: any) => b.symbol === 'F').value, 8);
    // Top-to-bottom order (what a PDF page gives) puts the correction first.
    const byPosition = [...lines].sort((p, q) => p.bbox.y - q.bbox.y).map((l) => v.lines.find((x) => x.text === l.candidates[0]!.content)!);
    const pdf = A3_VARS.analyzeVariables(byPosition);
    assert.notEqual(pdf.bindings.find((b: any) => b.symbol === 'm').value, 4, `reading order gives another result: ${JSON.stringify(pdf.bindings.find((b: any) => b.symbol === 'm').status)}`);
    // Uncalibrated readings: Agent 3 marks the values uncertain and does not use them.
    const unc = A3_VARS.analyzeVariables(toVariableInput(a, [{ pageIndex: 0, calibrated: false, lines }]).lines);
    assert.ok(unc.bindings.every((b: any) => b.value === undefined || b.status !== 'ok'), 'no value is used from unscored readings');
  });
});
