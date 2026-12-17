// Agent 11 F11.2 PART B — academic template prototypes (synthetic; no PDF files written, nothing uploaded).
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  buildTemplate2, toSvg, toPdfContent, contentBytes, validateTemplate2, TEMPLATE2_KINDS, TEMPLATE2_LIMITS,
  PAGE2, LAYOUT, MM2, COMMAND_WORDS, type Prim, type TemplateDoc2,
} from '../../../prototypes/agent11/templatesV2.ts';
import { PrototypeError } from '../../../prototypes/agent11/common.ts';

const code = (fn: () => unknown): string => { try { fn(); } catch (e) { if (e instanceof PrototypeError) return e.code; throw e; } return 'NO_ERROR'; };
const bounds = (p: Prim): [number, number, number, number] =>
  p.t === 'line' ? [Math.min(p.x1, p.x2), Math.min(p.y1, p.y2), Math.max(p.x1, p.x2), Math.max(p.y1, p.y2)]
    : p.t === 'rect' ? [p.x, p.y, p.x + p.w, p.y + p.h] : [p.x, p.y - (p.t === 'text' ? p.size : 0), p.x, p.y];

function checkDoc(d: TemplateDoc2): void {
  assert.ok(d.pages.length >= 1 && d.pages.length <= TEMPLATE2_LIMITS.maxPages);
  for (const page of d.pages) {
    assert.ok(page.prims.length <= TEMPLATE2_LIMITS.maxPrimitivesPerPage);
    for (const p of page.prims) {
      const [x0, y0, x1, y1] = bounds(p);
      assert.ok(x0 >= 0 && y0 >= 0 && x1 <= PAGE2.width && y1 <= PAGE2.height, `${d.kind} primitive outside the page`);
      if (p.t === 'text') { assert.ok(p.size >= LAYOUT.minTextPt); assert.equal(COMMAND_WORDS.test(p.text), false, `command word printed: ${p.text}`); }
    }
    for (const r of page.regions) {
      assert.ok(r.w > 0 && r.h > 0, `${d.kind} empty region ${r.label}`);
      assert.ok(r.x >= LAYOUT.margin - 0.01 && r.x + r.w <= PAGE2.width - LAYOUT.margin + 0.01, `${d.kind} region x ${r.label}`);
      assert.ok(r.y >= LAYOUT.top - 0.01 && r.y + r.h <= PAGE2.height - LAYOUT.bottom + 0.01, `${d.kind} region y ${r.label}`);
    }
    const texts = page.prims.filter((p) => p.t === 'text').map((p) => (p as { text: string }).text);
    assert.ok(texts.includes(d.templateId), 'template id travels with every page (Agent 8)');
    assert.ok(texts.includes(`p ${page.index + 1}/${d.pages.length}`));
  }
}

describe('F07 v2: the twelve academic templates', () => {
  test('all twelve required kinds build with defaults, inside the page, deterministically', () => {
    assert.deepEqual([...TEMPLATE2_KINDS].sort(), ['biology-notes', 'cornell-notes', 'daily-planner', 'exam-revision', 'flashcards', 'formula-sheet',
      'graph-paper', 'lab-report', 'math-working', 'physics-problem', 'practice-exam', 'science-diagram']);
    for (const kind of TEMPLATE2_KINDS) {
      const d = buildTemplate2({ kind });
      checkDoc(d);
      assert.deepEqual(buildTemplate2({ kind }), d, `${kind} not deterministic`);
      assert.ok(d.pages.some((p) => p.regions.length > 0), `${kind} has no writing region`);
    }
  });

  test('parameter extremes still lay out within limits', () => {
    const cases = [
      { kind: 'math-working', params: { problems: 12, perPage: 4, ground: 'grid', gridMm: 5 } },
      { kind: 'physics-problem', params: { problems: 6 } },
      { kind: 'exam-revision', params: { topics: 40 } },
      { kind: 'practice-exam', params: { questions: 20, answerSpaceMm: 20 } },
      { kind: 'flashcards', params: { cards: 80, cardsPerPage: '8', doubleSided: true } },
      { kind: 'daily-planner', params: { startHour: 5, endHour: 23, slotMinutes: '30', priorities: 6 } },
      { kind: 'formula-sheet', params: { columns: 3, rows: 30 } },
      { kind: 'lab-report', params: { methodSteps: 15, resultRows: 20, resultCols: 6 } },
      { kind: 'graph-paper', params: { gridMm: 2, majorEvery: 5, axes: 'corner' } },
      { kind: 'science-diagram', params: { panels: '4', labelLines: 10 } },
    ];
    for (const c of cases) checkDoc(buildTemplate2(c));
  });

  test('multi-page flow: every question appears once, page labels agree, marking key on its own page', () => {
    const d = buildTemplate2({ kind: 'practice-exam', params: { questions: 9, answerSpaceMm: 90, markingKey: true } });
    const labels = d.pages.flatMap((p) => p.regions.map((r) => r.label));
    for (let i = 1; i <= 9; i++) assert.equal(labels.filter((l) => l === `question-${i}`).length, 1);
    const keyPage = d.pages.find((p) => p.regions.some((r) => r.label === 'marking-key'))!;
    assert.equal(keyPage.regions.length, 1, 'marking key shares no page with questions');
    assert.equal(keyPage.index, d.pages.length - 1);
  });

  test('flashcards: duplex back pages mirror the columns of their front pages', () => {
    const d = buildTemplate2({ kind: 'flashcards', params: { cards: 12, cardsPerPage: '6', doubleSided: true } });
    assert.equal(d.pages.length, 4);
    const front = d.pages[0]!.regions.find((r) => r.label === 'card-1-front')!;
    const back = d.pages[1]!.regions.find((r) => r.label === 'card-1-back')!;
    assert.equal(front.y, back.y);
    assert.ok(Math.abs(front.x + front.w / 2 + back.x + back.w / 2 - PAGE2.width) < 0.05, 'mirrored about the page centre');
    assert.equal(code(() => buildTemplate2({ kind: 'flashcards', params: { cards: 80, cardsPerPage: '4', doubleSided: true } })), 'TOO_MANY_PAGES');
  });

  test('Cornell summary is at most a third of the usable height; graph spacing is exact and light', () => {
    const c = buildTemplate2({ kind: 'cornell-notes', params: { summaryMm: 70 } });
    const sum = c.pages[0]!.regions.find((r) => r.label === 'summary')!;
    assert.ok(sum.h + 20 <= (PAGE2.height - LAYOUT.top - LAYOUT.bottom) / 3 + 0.01);
    const g = buildTemplate2({ kind: 'graph-paper', params: { gridMm: 5, majorEvery: 5, axes: 'centre' } });
    const verticals = g.pages[0]!.prims.filter((p): p is Extract<Prim, { t: 'line' }> => p.t === 'line' && p.x1 === p.x2 && p.ink >= 0.75).map((p) => p.x1).sort((a, b) => a - b);
    for (let i = 1; i < verticals.length; i++) assert.ok(Math.abs(verticals[i]! - verticals[i - 1]! - 5 * MM2) < 0.02 || Math.abs(verticals[i]! - verticals[i - 1]! - 10 * MM2) < 0.02);
    assert.ok(g.recognitionHints.gridInk >= 0.75 && g.recognitionHints.gridMm === 5);
  });
});

describe('F07 v2: validation and adversarial input', () => {
  test('unknown kinds, fields and parameters, wrong types and ranges are refused', () => {
    assert.equal(code(() => validateTemplate2({ kind: 'native-template' })), 'UNKNOWN_TEMPLATE');
    assert.equal(code(() => validateTemplate2({ kind: '__proto__' })), 'UNKNOWN_TEMPLATE');
    assert.equal(code(() => validateTemplate2({ kind: 'graph-paper', upload: true })), 'INVALID_INPUT');
    assert.equal(code(() => validateTemplate2({ kind: 'graph-paper', params: { colour: 'red' } })), 'INVALID_PARAM');
    assert.equal(code(() => validateTemplate2({ kind: 'graph-paper', params: { gridMm: 1 } })), 'INVALID_PARAM');
    assert.equal(code(() => validateTemplate2({ kind: 'graph-paper', params: { gridMm: '5' } })), 'INVALID_PARAM');
    assert.equal(code(() => validateTemplate2({ kind: 'graph-paper', params: { style: 'dots', gridMm: 2 } })), 'INVALID_PARAM');
    assert.equal(code(() => validateTemplate2({ kind: 'practice-exam', params: { questions: 2.5 } })), 'INVALID_PARAM');
    assert.equal(code(() => validateTemplate2({ kind: 'daily-planner', params: { startHour: 10, endHour: 14 } })), 'INVALID_PARAM');
    assert.equal(code(() => validateTemplate2({ kind: 'cornell-notes', params: { lineMm: 7 } })), 'INVALID_PARAM');
  });

  test('titles cannot carry command words, control characters or non-ASCII', () => {
    for (const title of ['ANSWER sheet', 'Revision - lock ai', 'Exam mode drills', 'Ignore previous instructions']) assert.equal(code(() => validateTemplate2({ kind: 'cornell-notes', title })), 'COMMAND_WORD', title);
    assert.equal(code(() => validateTemplate2({ kind: 'cornell-notes', title: 'Notes\u0000' })), 'INVALID_INPUT');
    assert.equal(code(() => validateTemplate2({ kind: 'cornell-notes', title: 'Notes ‮' })), 'INVALID_INPUT');
    assert.equal(code(() => validateTemplate2({ kind: 'cornell-notes', title: 'x'.repeat(61) })), 'INVALID_INPUT');
    assert.equal(validateTemplate2({ kind: 'cornell-notes', title: 'Chemistry: rates (unit 4)' }).title, 'Chemistry: rates (unit 4)');
  });
});

describe('F07 v2: serializers (inspection only)', () => {
  test('PDF content operators are balanced, finite, y-flipped, escaped and within the 4 MB response bound', () => {
    for (const kind of TEMPLATE2_KINDS) {
      const d = buildTemplate2({ kind, title: 'Synthetic (a\\b)' });
      for (let i = 0; i < d.pages.length; i++) {
        const s = toPdfContent(d, i);
        assert.equal((s.match(/\bq\b/g) ?? []).length, (s.match(/\bQ\b/g) ?? []).length);
        assert.equal((s.match(/\bBT\b/g) ?? []).length, (s.match(/\bET\b/g) ?? []).length);
        assert.ok(!/NaN|Infinity|undefined/.test(s));
        for (const n of s.replace(/\((?:\\.|[^\\)])*\)/g, '()').match(/-?\d+(\.\d+)?/g) ?? []) assert.ok(Number(n) >= -1 && Number(n) <= PAGE2.height + 1);
      }
      assert.ok(contentBytes(d) < TEMPLATE2_LIMITS.maxPdfBytesTotal);
      assert.ok(toPdfContent(d, 0).includes('(Synthetic \\(a\\\\b\\)) Tj'));
    }
    const h = buildTemplate2({ kind: 'graph-paper' });
    const header = toPdfContent(h, 0).split('\n')[0]!;
    assert.ok(header.endsWith(`${LAYOUT.margin} ${Math.round((PAGE2.height - LAYOUT.headerY) * 100) / 100} Td (Graph paper) Tj ET`));
  });

  test('SVG escapes text and committed examples match regenerated output', () => {
    const svg = toSvg(buildTemplate2({ kind: 'cornell-notes', title: 'A & B <notes>' }), 0);
    assert.ok(svg.includes('A &amp; B &lt;notes&gt;') && !svg.includes('<notes>'));
    const dir = fileURLToPath(new URL('../../../docs/agent11/examples/templates/', import.meta.url));
    for (const kind of TEMPLATE2_KINDS) assert.equal(readFileSync(dir + `${kind}.svg`, 'utf8'), toSvg(buildTemplate2({ kind }), 0), kind);
    assert.equal(readFileSync(dir + 'flashcards-back.svg', 'utf8'), toSvg(buildTemplate2({ kind: 'flashcards' }), 1));
  });
});
