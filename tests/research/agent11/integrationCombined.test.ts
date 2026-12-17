// Agent 11 integration-readiness tests against the REAL modules of Agents 1, 2 and 3.
// On the Agent 11 branch alone these modules are absent and each test is SKIPPED (reason given). They run in a
// disposable combined tree (Agent 11 + Agent 1 src/extraction + Agent 2 src + Agent 3 src/subjects) that is
// never committed or pushed. Synthetic data only; nothing activates; ANSWER remains the only trigger.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTemplate3 } from '../../../prototypes/agent11/templatesV3.ts';
import { TEMPLATE2_KINDS } from '../../../prototypes/agent11/templatesV2.ts';
import { planAnnotatedCopyV3 } from '../../../prototypes/agent11/annotatedCopyV3.ts';
import { extractionToSourcePage, planToOverlayPages, questionBoxFromBlocks, templateToWritePdfArgs, withoutTemplateInk, matchTemplatePage, type OverlayPageLike, type PageExtractionLike } from '../../../prototypes/agent11/integrationAdapters.ts';

async function load(rel: string): Promise<any> {
  try { return await import(new URL(rel, import.meta.url).href); } catch (e) {
    if ((e as { code?: string }).code === 'ERR_MODULE_NOT_FOUND') return null;
    throw e;
  }
}
const A2_OVERLAY = await load('../../../src/output/compose/pdf/overlay.ts');
const A2_RENDER = await load('../../../src/output/compose/pdf/render.ts');
const A2_CONTEXT = await load('../../../src/context/extract.ts');
const A1_EXTRACT = await load('../../../src/extraction/pageExtraction.ts');
const A1_HW = await load('../../fixtures/syntheticHandwriting.ts');
const A1_LAYOUT = await load('../../fixtures/syntheticLayouts.ts');
const A3_VARS = await load('../../../src/subjects/math/variables.ts');
const A3_RECALC = await load('../../../src/subjects/math/recalculation.ts');

const need = (...m: unknown[]): false | string => (m.every((x) => x !== null) ? false : 'partner module not in this tree (runs in the combined tree)');
const RM2 = { width: 447.3, height: 596.4 };
const IDS = { notebook: 'nb_syn', pageKey: 'pk_syn_0', revision: 'rev_syn_1' };
const isPdf = (b: Uint8Array) => b.length > 8 && String.fromCharCode(...b.slice(0, 5)) === '%PDF-';
function extractAll(pdf: Uint8Array): { nb: any; pages: PageExtractionLike[] } {
  const pages: PageExtractionLike[] = [];
  const nb = A1_EXTRACT.extractNotebook(pdf, (p: PageExtractionLike) => pages.push(p));
  return { nb, pages };
}
function syntheticHandwritingPdf(): Uint8Array {
  const { PageBuilder, buildHandwritingPdf } = A1_HW; const { SIZE, paragraph, fraction, strikeThrough, rectangle } = A1_LAYOUT;
  const p = new PageBuilder();
  paragraph(p, 30, 60, ['lot oz ice', 'zoo 12 tax']);
  const r = p.region('math'); let l = p.newLine();
  const f = fraction(p, 30, 200, '12', '7', r, l);
  p.text('= 3', f, 200, SIZE, r, { line: l });
  l = p.newLine();
  p.text('12 + 7', 30, 280, SIZE, r, { line: l });
  strikeThrough(p, 30, 120, 280 - SIZE * 0.3, r, l);
  const d = p.region('diagram');
  rectangle(p, 220, 360, 120, 70, d);
  return buildHandwritingPdf([{ builder: p }]).pdf;
}

describe('combined: templates rendered by Agent 2 and read back by Agent 1 (F07)', () => {
  test('all twelve kinds render through Agent 2 writePdf within its byte limit', { skip: need(A2_RENDER) }, () => {
    for (const kind of TEMPLATE2_KINDS) {
      const a = templateToWritePdfArgs(buildTemplate3({ kind }));
      const pdf: Uint8Array = A2_RENDER.writePdf(a.contents, a.title, a.sizes);
      assert.ok(isPdf(pdf) && pdf.length <= A2_RENDER.MAX_PDF_BYTES, kind);
    }
  });
  test('Agent 1 extraction reads every template PDF: page count and page size preserved', { skip: need(A2_RENDER, A1_EXTRACT) }, () => {
    for (const kind of TEMPLATE2_KINDS) {
      const doc = buildTemplate3({ kind });
      const a = templateToWritePdfArgs(doc);
      const { nb, pages } = extractAll(A2_RENDER.writePdf(a.contents, a.title, a.sizes));
      assert.equal(nb.pageCount, doc.pages.length, kind);
      assert.ok(pages.every((p) => Math.abs(p.size.width - RM2.width) < 0.5 && Math.abs(p.size.height - RM2.height) < 0.5 && p.status !== 'unsupported'), kind);
    }
  });
});

describe('combined: printed template ink never reaches recognition', () => {
  test('Agent 1 reads template rules and grids as ink; after the template mask a blank page of every kind has no ink, regions or words', { skip: need(A2_RENDER, A1_EXTRACT) }, () => {
    let before = 0;
    for (const kind of TEMPLATE2_KINDS) {
      const doc = buildTemplate3({ kind });
      const a = templateToWritePdfArgs(doc);
      const { pages } = extractAll(A2_RENDER.writePdf(a.contents, a.title, a.sizes));
      pages.forEach((p: any, i) => {
        before += p.units.length;
        const m = withoutTemplateInk(p, doc.pages[i]!);
        assert.deepEqual([m.units.length, m.regions.length, m.words.length], [0, 0, 0], `${kind} p${i + 1}`);
      });
    }
    assert.ok(before > 0, 'the finding: unmasked template ink is extracted');
  });
});

describe('combined: template page matching', () => {
  const ALL_PAGES = TEMPLATE2_KINDS.flatMap((k) => buildTemplate3({ kind: k }).pages);
  const ink = (t: { prims: readonly { t: string }[] } | null | undefined) => JSON.stringify(t?.prims.filter((q) => q.t !== "text").map((q) => JSON.stringify(q)).sort() ?? null);   // as a set
  test('every rendered template page matches its own layout (pages with identical printed ink are equivalent)', { skip: need(A2_RENDER, A1_EXTRACT) }, () => {
    for (const kind of TEMPLATE2_KINDS) {
      const doc = buildTemplate3({ kind });
      const a = templateToWritePdfArgs(doc);
      extractAll(A2_RENDER.writePdf(a.contents, a.title, a.sizes)).pages.forEach((p: any, i) => {
        assert.equal(ink(matchTemplatePage(p, ALL_PAGES)), ink(doc.pages[i]), `${kind} p${i + 1}`);
      });
    }
  });
  test('a handwriting page without a template matches nothing (no ink is removed)', { skip: need(A1_EXTRACT, A1_HW, A1_LAYOUT) }, () => {
    const p: any = extractAll(syntheticHandwritingPdf()).pages[0];
    assert.equal(matchTemplatePage(p, ALL_PAGES), null);
  });
});

describe('combined: Agent 1 extraction → Agent 11 plan → Agent 2 overlay PDF (F15 interim)', () => {
  test('a synthetic handwriting page becomes an annotated copy Agent 2 accepts and Agent 1 can read back', { skip: need(A1_EXTRACT, A1_HW, A1_LAYOUT, A2_OVERLAY) }, () => {
    const { pages } = extractAll(syntheticHandwritingPdf());
    assert.equal(pages.length, 1);
    const src = extractionToSourcePage(pages[0]!, IDS);
    assert.ok(src.regions.length >= 2 && src.regions.some((r) => r.kind === 'struck'), src.regions.map((r) => r.kind).join());
    const qb = src.regions.find((r) => r.kind === 'handwriting')!.box;
    const plan = planAnnotatedCopyV3([src], [{ questionId: 'q1', sourcePage: 0, box: qb, ledgerKey: 'lk_syn_1', items: [
      { kind: 'text', text: 'Synthetic response: 12/7 is about 1.71, not 3.' },
      { kind: 'equation', text: '12/7 = 1.714' },
    ] }], RM2);
    const overlay: OverlayPageLike[] = planToOverlayPages(plan, [src], RM2, A2_OVERLAY.measureText);
    for (const p of overlay) assert.deepEqual(A2_OVERLAY.overlayProblems(p), []);
    const pdf: Uint8Array = A2_OVERLAY.renderOverlayPdf(overlay, 'Annotated copy (synthetic)');
    assert.ok(isPdf(pdf));
    assert.equal(extractAll(pdf).nb.pageCount, plan.pages.length);
  });
  test('a long response with continuation pages is accepted by Agent 2 (no text outside the page)', { skip: need(A1_EXTRACT, A1_HW, A1_LAYOUT, A2_OVERLAY) }, () => {
    const src = extractionToSourcePage(extractAll(syntheticHandwritingPdf()).pages[0]!, IDS);
    const items = [{ kind: 'text' as const, text: 'Synthetic worked solution step. '.repeat(30) }, ...Array.from({ length: 12 }, (_, i) => ({ kind: 'equation' as const, text: `x_${i} = x_${i - 1 < 0 ? 0 : i - 1} + ${i}` }))];
    const plan = planAnnotatedCopyV3([src], [{ questionId: 'q1', sourcePage: 0, box: src.regions[0]!.box, ledgerKey: 'lk_syn_2', items }], RM2);
    const overlay = planToOverlayPages(plan, [src], RM2, A2_OVERLAY.measureText);
    assert.ok(overlay.length >= 1);
    for (const p of overlay) assert.deepEqual(A2_OVERLAY.overlayProblems(p), []);
    assert.ok(isPdf(A2_OVERLAY.renderOverlayPdf(overlay, 'Annotated copy (synthetic)')));
  });
  test('the question box comes from Agent 2 extractContext (ANSWER event), never from an equals sign', { skip: need(A2_CONTEXT) }, () => {
    const snap = 'snap_syn';
    const blocks = [
      { kind: 'math', content: 'F = m a, m = 5 kg, a = 3 m/s^2, F = ?', confidence: 0.9, bbox: { x: 30, y: 100, width: 250, height: 24 } },
      { kind: 'text', content: 'ANSWER', confidence: 0.95, bbox: { x: 30, y: 140, width: 80, height: 20 } },
    ];
    const ev = { kind: 'ANSWER', notebook: 'nb_syn', snapshot: snap, pageIndex: 0, bbox: blocks[1]!.bbox, confidence: 0.95, ledgerKey: 'lk_ctx' };
    const ctx = A2_CONTEXT.extractContext(ev, [{ snapshot: snap, pageIndex: 0, blocks }]);
    assert.equal(ctx.status, 'ok');
    assert.deepEqual(questionBoxFromBlocks(ctx.question), { x: 30, y: 100, w: 250, h: 24 });
  });
});

describe('combined: Agent 3 variable engine meets the Agent 11 F11.3 requirements (compatibility, not replacement)', () => {
  const T = (lines: string[]) => A3_VARS.analyzeVariables(lines);
  const kinds = (t: any) => t.issues.map((i: any) => i.kind);
  test('conflicting definitions are never silently resolved', { skip: need(A3_VARS) }, () => {
    const t = T(['m = 5 kg', 'm = 4 kg', 'a = 3 m/s^2', 'F = m*a']);
    assert.ok(kinds(t).includes('conflict'));
    assert.equal(t.bindings.find((b: any) => b.symbol === 'F')?.value, undefined);
  });
  test('an explicit correction is applied with history kept', { skip: need(A3_VARS) }, () => {
    const t = T(['m = 5 kg', 'correction: m = 4 kg', 'a = 3 m/s^2', 'F = m*a']);
    const F = t.bindings.find((b: any) => b.symbol === 'F');
    assert.ok(Math.abs(F.value - 12) < 1e-9, JSON.stringify(t.issues));
    assert.ok(t.bindings.find((b: any) => b.symbol === 'm').history.length >= 2);
  });
  test('circular and missing definitions block the result; g is not assumed', { skip: need(A3_VARS) }, () => {
    assert.ok(kinds(T(['a = b + 1', 'b = a + 1'])).includes('circular'));
    const t = T(['m = 2 kg', 'W = m*g']);
    assert.ok(kinds(t).includes('missing'));
    assert.equal(t.bindings.find((b: any) => b.symbol === 'W')?.value, undefined);
  });
  test('Greek letters and subscripts are read as variables (ω, v₀)', { skip: need(A3_VARS) }, () => {
    const t = T(['ω = 2 rad/s', 'v₀ = 3 m/s', 't = 2 s', 'x = v₀*t']);
    assert.ok(Math.abs(t.bindings.find((b: any) => b.symbol === 'x').value - 6) < 1e-9);
    assert.ok(t.bindings.some((b: any) => b.display === 'ω'));
  });
  test('a trailing equals sign is a query that is never delivered; nothing activates', { skip: need(A3_VARS) }, () => {
    const t = T(['m = 5 kg', 'a = 3 m/s^2', 'F = m*a =']);
    assert.equal(t.activation, 'none');
    assert.ok(t.queries.length === 1 && t.queries[0].delivered === false);
  });
  test('recalculation is a proposal: never delivered, never activates, never modifies the notebook', { skip: need(A3_RECALC) }, () => {
    const p = A3_RECALC.proposeRecalculation(['m = 5 kg', 'a = 3 m/s^2', 'F = m*a'], { symbol: 'm', text: 'm = 6 kg' });
    assert.deepEqual([p.status, p.delivers, p.activates, p.modifiesNotebook], ['proposed', false, false, false]);
    assert.ok(p.changes.some((c: any) => c.symbol === 'F' && Math.abs(c.to - 18) < 1e-9));
  });
});
