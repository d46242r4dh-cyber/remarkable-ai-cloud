// Agent 11 F11.3 PART H tests (EXPERIMENTAL prototype; synthetic data only).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, invert, mapBox, pageTransform, planAnnotatedCopyV3, KEEP_OUT, type SourcePageV3, type QuestionV3 } from '../../../prototypes/agent11/annotatedCopyV3.ts';
import type { Box, ResponseItem } from '../../../prototypes/agent11/annotatedCopy.ts';
import { RM2, A4 } from '../../fixtures/agent11/annotatedPages.ts';

const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-9;
const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9;
const SHORT: ResponseItem[] = [{ kind: 'text', text: 'Synthetic response: the acceleration is 3 m/s^2.' }];
// long derivation: many short steps (v2 refuses single equations wider than the page: Agent 2 must break those)
const LONG: ResponseItem[] = [
  { kind: 'text', text: 'Synthetic worked solution. '.repeat(12) },
  ...Array.from({ length: 10 }, (_, i): ResponseItem => ({ kind: 'equation', text: `a_${i} = b_${i} + ${i}` })),
];
const native = (pageKey: string, regions: SourcePageV3['regions'], idx = 0): SourcePageV3 => ({ notebook: 'nb_syn', pageKey, pageIndex: idx, revision: `rev_${pageKey}`, sourceKind: 'native-strokes', geometry: { width: RM2.width, height: RM2.height, units: 'pt', rotation: 0 }, regions });
const q = (id: string, sourcePage: number, box: Box, items = SHORT): QuestionV3 => ({ questionId: id, sourcePage, box, items, ledgerKey: `act-${id}` });

describe('F15 v3: coordinates', () => {
  test('identity geometry maps 1:1; transforms invert exactly', () => {
    const { t, scale } = pageTransform({ width: RM2.width, height: RM2.height, units: 'pt', rotation: 0 }, RM2);
    assert.equal(scale, 1);
    const [x, y] = apply(invert(t), ...apply(t, 100, 200));
    assert.ok(near(x, 100) && near(y, 200));
  });
  test('rotation 90/180/270 maps corners clockwise and preserves aspect (letterbox)', () => {
    const src = { width: 600, height: 400, units: 'pt' as const, rotation: 90 as const };
    const { t, visible, scale } = pageTransform(src, { width: 400, height: 600 });
    assert.equal(scale, 1);
    const tl = apply(t, 0, 0), tr = apply(t, 600, 0);
    assert.ok(near(tl[0], 400) && near(tl[1], 0));                     // top-left → top-right
    assert.ok(near(tr[0], 400) && near(tr[1], 600));                   // top-right → bottom-right
    assert.deepEqual(visible, { x: 0, y: 0, w: 400, h: 600 });
    for (const r of [180, 270] as const) { const g = pageTransform({ ...src, rotation: r }, { width: 600, height: 600 }); assert.ok(g.scale > 0 && g.visible.w <= 600 && g.visible.h <= 600); }
  });
  test('an A4 imported page is scaled to fit the tablet page and centred, never stretched', () => {
    const { scale, visible } = pageTransform({ width: A4.width, height: A4.height, units: 'pt', rotation: 0 }, RM2);
    assert.ok(near(visible.w / visible.h, A4.width / A4.height));
    assert.ok(near(scale, Math.min(RM2.width / A4.width, RM2.height / A4.height)));
    assert.ok(visible.x >= 0 && visible.y >= 0 && visible.x + visible.w <= RM2.width + 1e-9);
  });
  test('crop and clipping: content outside the crop disappears; partial boxes are clipped', () => {
    const g = pageTransform({ width: 600, height: 800, units: 'pt', rotation: 0, crop: { x: 100, y: 100, w: 400, h: 600 } }, { width: 400, height: 600 });
    assert.equal(mapBox(g.t, { x: 0, y: 0, w: 50, h: 50 }, g.visible), null);
    assert.deepEqual(mapBox(g.t, { x: 50, y: 150, w: 100, h: 10 }, g.visible), { x: 0, y: 50, w: 50, h: 10 });
    assert.throws(() => pageTransform({ width: 600, height: 800, units: 'pt', rotation: 0, crop: { x: 500, y: 0, w: 200, h: 10 } }, RM2));
  });
});

describe('F15 v3: planning around typed content', () => {
  test('diagrams, graphs, tables and uncertain regions are never covered (with extra keep-out)', () => {
    const regions: SourcePageV3['regions'] = [
      { id: 'r_hw', kind: 'handwriting', box: { x: 40, y: 60, w: 360, h: 80 } },
      { id: 'r_dg', kind: 'diagram', box: { x: 40, y: 160, w: 180, h: 140 } },
      { id: 'r_gr', kind: 'graph', box: { x: 240, y: 160, w: 170, h: 140 } },
      { id: 'r_tb', kind: 'table', box: { x: 40, y: 320, w: 360, h: 80 } },
      { id: 'r_un', kind: 'uncertain', box: { x: 300, y: 420, w: 100, h: 30 } },
    ];
    const plan = planAnnotatedCopyV3([native('pg_a', regions)], [q('q1', 0, { x: 40, y: 60, w: 360, h: 80 }, LONG)], RM2);
    for (const pl of plan.questions[0]!.placements) if (pl.outIndex === 0) for (const r of regions) {
      const k = KEEP_OUT[r.kind];
      assert.ok(!overlaps(pl.box, { x: r.box.x - k, y: r.box.y - k, w: r.box.w + 2 * k, h: r.box.h + 2 * k }), `${r.kind} covered`);
    }
    assert.deepEqual(plan.unreadRegions, [{ pageKey: 'pg_a', regionId: 'r_un' }]);
    assert.ok(plan.pages[0]!.overlay.some((p) => p.t === 'text' && p.text === 'Generated: not read'));
  });
  test('crowded page overflows into continuation pages; the original is never modified', () => {
    const full = native('pg_full', [{ id: 'r_all', kind: 'handwriting', box: { x: 30, y: 40, w: 387, h: 520 } }]);
    const plan = planAnnotatedCopyV3([full], [q('q1', 0, { x: 30, y: 40, w: 387, h: 60 }, LONG)], RM2);
    assert.ok(plan.questions[0]!.continuationPages >= 1);
    assert.equal(plan.pages.filter((p) => p.kind === 'continuation').length, plan.questions[0]!.continuationPages);
    assert.equal(plan.originalModified, false);
    assert.equal(plan.nativeEditable, false);
    assert.equal(plan.origin, 'bridge-generated');
  });
  test('multi-column notes: the response stays in the question\'s column', () => {
    const cols: SourcePageV3['regions'] = [
      { id: 'c_l', kind: 'column', box: { x: 24, y: 40, w: 190, h: 520 } }, { id: 'c_r', kind: 'column', box: { x: 230, y: 40, w: 190, h: 520 } },
      { id: 'h_l', kind: 'handwriting', box: { x: 30, y: 50, w: 170, h: 100 } }, { id: 'h_r', kind: 'handwriting', box: { x: 236, y: 50, w: 170, h: 300 } },
    ];
    const plan = planAnnotatedCopyV3([native('pg_cols', cols)], [q('q1', 0, { x: 30, y: 50, w: 170, h: 100 })], RM2);
    for (const pl of plan.questions[0]!.placements) if (pl.outIndex === 0) assert.ok(!overlaps(pl.box, cols[1]!.box), 'placed in the other column');
  });
  test('multiple questions on one page never overlap each other', () => {
    const page = native('pg_multi', [{ id: 'h1', kind: 'handwriting', box: { x: 30, y: 50, w: 380, h: 60 } }, { id: 'h2', kind: 'handwriting', box: { x: 30, y: 250, w: 380, h: 60 } }]);
    const plan = planAnnotatedCopyV3([page], [q('q1', 0, { x: 30, y: 50, w: 380, h: 60 }, LONG.slice(0, 3)), q('q2', 0, { x: 30, y: 250, w: 380, h: 60 }, LONG.slice(0, 3))], RM2);
    const a = plan.questions[0]!.placements.filter((p) => p.outIndex === 0), b = plan.questions[1]!.placements.filter((p) => p.outIndex === 0);
    for (const x of a) for (const y of b) assert.ok(!overlaps(x.box, y.box));
    assert.notEqual(plan.questions[0]!.requestId, plan.questions[1]!.requestId);
  });
  test('a question on a continuation source page: every source page is reproduced by reference', () => {
    const p1 = native('pg_1', [{ id: 'h1', kind: 'handwriting', box: { x: 30, y: 50, w: 380, h: 400 } }], 4);
    const p2 = native('pg_2', [{ id: 'h2', kind: 'handwriting', box: { x: 30, y: 50, w: 380, h: 80 } }], 5);
    const plan = planAnnotatedCopyV3([p1, p2], [q('q1', 1, { x: 30, y: 50, w: 380, h: 80 })], RM2);
    assert.deepEqual(plan.pages.filter((p) => p.kind === 'annotated-source').map((p) => p.source!.pageKey), ['pg_1', 'pg_2']);
    assert.ok(plan.questions[0]!.placements.every((p) => p.outIndex !== 0));
    assert.match(plan.fallback.citation, /page\(s\) 6/);
  });
  test('existing imported PDF page (A4, rotated): content mapped through the transform, background request proposed', () => {
    const imported: SourcePageV3 = { notebook: 'nb_syn', pageKey: 'pg_pdf', pageIndex: 0, revision: 'rev_pdf', sourceKind: 'imported-pdf',
      geometry: { width: A4.height, height: A4.width, units: 'pt', rotation: 90 }, regions: [{ id: 'pdf_text', kind: 'imported-content', box: { x: 50, y: 50, w: 700, h: 300 } }] };
    const plan = planAnnotatedCopyV3([imported], [q('q1', 0, { x: 50, y: 360, w: 300, h: 40 })], RM2);
    const bg = plan.pages[0]!.background!;
    assert.equal(bg.version, 'bg-import-0.1-proposal');
    assert.equal(bg.source.kind, 'imported-pdf');
    assert.equal(bg.mustFailClosedIfRevisionDiffers, true);
    assert.ok(bg.clip.w <= RM2.width + 1e-9 && bg.clip.h <= RM2.height + 1e-9);
    const pdfOut = mapBox(bg.transform, imported.regions[0]!.box, bg.clip)!;
    for (const pl of plan.questions[0]!.placements) if (pl.outIndex === 0) assert.ok(!overlaps(pl.box, pdfOut));
    assert.equal(plan.rendererStatus, 'needs-background-support');
  });
  test('plans are deterministic and identities are stable', () => {
    const mk = () => planAnnotatedCopyV3([native('pg_d', [{ id: 'h', kind: 'handwriting', box: { x: 30, y: 50, w: 380, h: 80 } }])], [q('q1', 0, { x: 30, y: 50, w: 380, h: 80 })], RM2);
    assert.deepEqual(mk(), mk());
    assert.match(mk().pages[0]!.pageId, /^ac3-[0-9a-f]{8}\/o1$/);
  });
});
