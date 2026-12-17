// EXPERIMENTAL — Agent 11 isolated research prototype for F07 (intelligent templates).
// NOT production code and NOT a PDF renderer. Validates synthetic template specifications and
// produces an abstract, bounded layout (lines, rectangles, labels in PDF points) that Agent 2's
// composer could one day draw. Visual tokens follow Agent 10's proposed grayscale system.
//
// Delivery assumption: an ordinary generated PDF uploaded as a NEW document (interim, like
// responses). Installing native templates is NOT assumed (official support says custom templates
// cannot be installed; the community method needs SSH and is not authorized).

import { fail, isRecord } from './common.ts';

/** reMarkable 2 page in PDF points (1404 × 1872 px at 226 dpi), as used by Agent 2's renderer. */
export const PAGE = Object.freeze({ width: 447.3, height: 596.4 });
export const MM = 72 / 25.4; // points per millimetre

/** Agent 10 GRAYSCALE-DESIGN-SYSTEM tokens (proposed; not yet adopted by Agent 2). */
export const TOKENS = Object.freeze({ marginOuter: 36, contentTop: 58, contentBottom: 46, minTextPt: 8, inks: [0, 0.35, 0.6, 0.9] as const });

export const TEMPLATE_LIMITS = Object.freeze({ maxPages: 20, maxPrimitivesPerPage: 600, maxLabelChars: 48, maxTitleChars: 60 });

export type TemplateKind =
  | 'math-worksheet' | 'graph-paper' | 'physics-calculation' | 'free-body-diagram' | 'biology-diagram'
  | 'cornell-notes' | 'revision-planner' | 'flashcard-sheet' | 'practice-exam' | 'formula-sheet'
  | 'study-schedule' | 'ai-conversation';

type ParamSpec =
  | { readonly type: 'int'; readonly min: number; readonly max: number; readonly default: number }
  | { readonly type: 'number'; readonly min: number; readonly max: number; readonly default: number }
  | { readonly type: 'enum'; readonly values: readonly string[]; readonly default: string }
  | { readonly type: 'bool'; readonly default: boolean }
  | { readonly type: 'label'; readonly default: string };

/** Parameter schemas per template kind. Unknown parameters are rejected (no silent ignoring). */
export const TEMPLATE_SCHEMAS: Readonly<Record<TemplateKind, Readonly<Record<string, ParamSpec>>>> = Object.freeze({
  'math-worksheet': { problems: { type: 'int', min: 1, max: 12, default: 6 }, workArea: { type: 'enum', values: ['lined', 'grid', 'blank'], default: 'grid' }, gridMm: { type: 'number', min: 4, max: 10, default: 5 } },
  'graph-paper': { gridMm: { type: 'number', min: 2, max: 20, default: 5 }, majorEvery: { type: 'int', min: 0, max: 10, default: 5 }, axes: { type: 'bool', default: false } },
  'physics-calculation': { sections: { type: 'int', min: 1, max: 4, default: 2 }, givenFindSolve: { type: 'bool', default: true }, unitsColumn: { type: 'bool', default: true } },
  'free-body-diagram': { diagrams: { type: 'int', min: 1, max: 4, default: 2 }, axesGuide: { type: 'bool', default: true } },
  'biology-diagram': { panels: { type: 'int', min: 1, max: 4, default: 1 }, labelLines: { type: 'int', min: 0, max: 16, default: 8 } },
  'cornell-notes': { cueColumnMm: { type: 'number', min: 40, max: 70, default: 55 }, summaryMm: { type: 'number', min: 30, max: 70, default: 45 }, lineMm: { type: 'enum', values: ['7', '9'], default: '7' } },
  'revision-planner': { days: { type: 'int', min: 1, max: 14, default: 7 }, slotsPerDay: { type: 'int', min: 1, max: 6, default: 3 } },
  'flashcard-sheet': { cardsPerPage: { type: 'enum', values: ['4', '6', '8'], default: '6' }, pages: { type: 'int', min: 1, max: 10, default: 1 } },
  'practice-exam': { questions: { type: 'int', min: 1, max: 20, default: 5 }, answerSpaceMm: { type: 'number', min: 20, max: 120, default: 50 }, separateAnswerKey: { type: 'bool', default: true } },
  'formula-sheet': { columns: { type: 'int', min: 1, max: 3, default: 2 }, rows: { type: 'int', min: 4, max: 30, default: 16 } },
  'study-schedule': { weeks: { type: 'int', min: 1, max: 4, default: 1 }, subjects: { type: 'int', min: 1, max: 6, default: 3 } },
  'ai-conversation': { reservedAnswerLine: { type: 'bool', default: true }, lineMm: { type: 'enum', values: ['7', '9'], default: '9' } },
});

export interface TemplateRequest {
  readonly kind: TemplateKind;
  readonly title?: string;
  readonly params?: Readonly<Record<string, unknown>>;
}

export interface ValidatedTemplate {
  readonly kind: TemplateKind;
  readonly title: string;
  readonly params: Readonly<Record<string, number | string | boolean>>;
}

export type Primitive =
  | { readonly p: 'line'; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number; readonly ink: number; readonly width: number }
  | { readonly p: 'rect'; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly ink: number; readonly width: number }
  | { readonly p: 'label'; readonly x: number; readonly y: number; readonly text: string; readonly size: number; readonly ink: number };

export interface TemplateLayout {
  readonly template: ValidatedTemplate;
  readonly pages: readonly (readonly Primitive[])[];
  /** Interim delivery note carried into the document; templates are ordinary PDFs, not native templates. */
  readonly delivery: 'new-pdf-document';
}

const SAFE_LABEL = /^[A-Za-z0-9 .,:;()\-+/·'?&]*$/;

export function validateTemplateRequest(req: unknown): ValidatedTemplate {
  if (!isRecord(req)) fail('INVALID_TEMPLATE', 'request must be an object');
  for (const k of Object.keys(req)) if (!['kind', 'title', 'params'].includes(k)) fail('INVALID_TEMPLATE', `unknown field ${k}`);
  const kind = req.kind as TemplateKind;
  const schema = TEMPLATE_SCHEMAS[kind];
  if (typeof req.kind !== 'string' || schema === undefined || !Object.hasOwn(TEMPLATE_SCHEMAS, kind)) fail('INVALID_TEMPLATE', 'unknown template kind');
  const title = req.title === undefined ? defaultTitle(kind) : req.title;
  if (typeof title !== 'string' || title.length === 0 || title.length > TEMPLATE_LIMITS.maxTitleChars || !SAFE_LABEL.test(title)) {
    fail('INVALID_TEMPLATE', `title must be 1..${TEMPLATE_LIMITS.maxTitleChars} plain characters`);
  }
  const given = req.params === undefined ? {} : req.params;
  if (!isRecord(given)) fail('INVALID_TEMPLATE', 'params must be an object');
  for (const k of Object.keys(given)) if (!Object.hasOwn(schema, k)) fail('INVALID_TEMPLATE', `unknown parameter ${k} for ${kind}`);
  const params: Record<string, number | string | boolean> = {};
  for (const [name, spec] of Object.entries(schema)) {
    const v = Object.hasOwn(given, name) ? given[name] : spec.default;
    switch (spec.type) {
      case 'int':
        if (!Number.isSafeInteger(v) || (v as number) < spec.min || (v as number) > spec.max) fail('INVALID_TEMPLATE', `${name} must be an integer ${spec.min}..${spec.max}`);
        params[name] = v as number; break;
      case 'number':
        if (typeof v !== 'number' || !Number.isFinite(v) || v < spec.min || v > spec.max) fail('INVALID_TEMPLATE', `${name} must be a number ${spec.min}..${spec.max}`);
        params[name] = v; break;
      case 'enum':
        if (typeof v !== 'string' || !spec.values.includes(v)) fail('INVALID_TEMPLATE', `${name} must be one of ${spec.values.join(', ')}`);
        params[name] = v; break;
      case 'bool':
        if (typeof v !== 'boolean') fail('INVALID_TEMPLATE', `${name} must be true or false`);
        params[name] = v; break;
      case 'label':
        if (typeof v !== 'string' || v.length > TEMPLATE_LIMITS.maxLabelChars || !SAFE_LABEL.test(v)) fail('INVALID_TEMPLATE', `${name} must be a short plain label`);
        params[name] = v; break;
    }
  }
  // Cross-field constraints.
  if (kind === 'cornell-notes') {
    const usableH = (PAGE.height - TOKENS.contentTop - TOKENS.contentBottom) / MM;
    if ((params.summaryMm as number) > usableH / 3) fail('INVALID_TEMPLATE', 'summary area may not exceed a third of the usable height');
  }
  if (kind === 'practice-exam') {
    const usableH = (PAGE.height - TOKENS.contentTop - TOKENS.contentBottom) / MM;
    const perPage = Math.max(1, Math.floor(usableH / ((params.answerSpaceMm as number) + 12)));
    if (Math.ceil((params.questions as number) / perPage) > TEMPLATE_LIMITS.maxPages) fail('INVALID_TEMPLATE', 'too many pages');
  }
  return { kind, title, params };
}

function defaultTitle(kind: TemplateKind): string {
  return `Template · ${kind.split('-').map((w) => w[0]!.toUpperCase() + w.slice(1)).join(' ')}`;
}

/** Abstract layout for a subset of kinds (enough to show geometry and bounds are checkable). */
export function layoutTemplate(t: ValidatedTemplate): TemplateLayout {
  const L = TOKENS.marginOuter, R = PAGE.width - TOKENS.marginOuter;
  const top = PAGE.height - TOKENS.contentTop, bottom = TOKENS.contentBottom;
  const header = (): Primitive[] => [{ p: 'label', x: L, y: PAGE.height - 36, text: t.title, size: 12, ink: 0 }];
  const pages: Primitive[][] = [];
  const grid = (step: number, majorEvery: number, page: Primitive[]): void => {
    for (let x = L, i = 0; x <= R + 1e-9; x += step, i++) page.push({ p: 'line', x1: x, y1: bottom, x2: x, y2: top, ink: majorEvery > 0 && i % majorEvery === 0 ? 0.6 : 0.9, width: 0.3 });
    for (let y = bottom, i = 0; y <= top + 1e-9; y += step, i++) page.push({ p: 'line', x1: L, y1: y, x2: R, y2: y, ink: majorEvery > 0 && i % majorEvery === 0 ? 0.6 : 0.9, width: 0.3 });
  };
  const ruled = (step: number, x1: number, x2: number, y1: number, y2: number, page: Primitive[]): void => {
    for (let y = y2 - step; y >= y1; y -= step) page.push({ p: 'line', x1, y1: y, x2, y2: y, ink: 0.9, width: 0.4 });
  };
  switch (t.kind) {
    case 'graph-paper': {
      const page = header();
      grid((t.params.gridMm as number) * MM, t.params.majorEvery as number, page);
      if (t.params.axes === true) {
        const cx = (L + R) / 2, cy = (bottom + top) / 2;
        page.push({ p: 'line', x1: L, y1: cy, x2: R, y2: cy, ink: 0.35, width: 0.8 }, { p: 'line', x1: cx, y1: bottom, x2: cx, y2: top, ink: 0.35, width: 0.8 });
      }
      pages.push(page); break;
    }
    case 'cornell-notes': {
      const page = header();
      const cue = L + (t.params.cueColumnMm as number) * MM;
      const summaryTop = bottom + (t.params.summaryMm as number) * MM;
      page.push({ p: 'line', x1: cue, y1: summaryTop, x2: cue, y2: top, ink: 0.35, width: 0.8 });
      page.push({ p: 'line', x1: L, y1: summaryTop, x2: R, y2: summaryTop, ink: 0.35, width: 0.8 });
      page.push({ p: 'label', x: L, y: top - 10, text: 'Cues', size: 9, ink: 0.35 }, { p: 'label', x: L, y: summaryTop - 12, text: 'Summary', size: 9, ink: 0.35 });
      ruled(Number(t.params.lineMm) * MM, cue + 4, R, summaryTop, top, page);
      pages.push(page); break;
    }
    case 'ai-conversation': {
      const page = header();
      ruled(Number(t.params.lineMm) * MM, L, R, bottom + 30, top, page);
      if (t.params.reservedAnswerLine === true) {
        page.push({ p: 'rect', x: L, y: bottom, w: R - L, h: 24, ink: 0.6, width: 0.6 });
        page.push({ p: 'label', x: L + 4, y: bottom + 8, text: 'Write ANSWER on its own line when you want help', size: 8, ink: 0.35 });
      }
      pages.push(page); break;
    }
    default: {
      // Remaining kinds: header plus a bounded ruled/grid body. Detailed layouts belong to Agent 10 (design)
      // and Agent 2 (rendering); this prototype only proves that every kind validates and stays in bounds.
      const page = header();
      if (t.kind === 'math-worksheet' && t.params.workArea === 'grid') grid((t.params.gridMm as number) * MM, 0, page);
      else ruled(7 * MM, L, R, bottom, top - 14, page);
      pages.push(page);
    }
  }
  for (const page of pages) {
    if (page.length > TEMPLATE_LIMITS.maxPrimitivesPerPage) fail('LIMIT_EXCEEDED', 'too many primitives on a page');
    for (const pr of page) assertInPage(pr);
  }
  if (pages.length > TEMPLATE_LIMITS.maxPages) fail('LIMIT_EXCEEDED', 'too many pages');
  return { template: t, pages, delivery: 'new-pdf-document' };
}

function assertInPage(pr: Primitive): void {
  const xs = pr.p === 'line' ? [pr.x1, pr.x2] : pr.p === 'rect' ? [pr.x, pr.x + pr.w] : [pr.x];
  const ys = pr.p === 'line' ? [pr.y1, pr.y2] : pr.p === 'rect' ? [pr.y, pr.y + pr.h] : [pr.y];
  if (xs.some((x) => !(x >= 0 && x <= PAGE.width)) || ys.some((y) => !(y >= 0 && y <= PAGE.height))) fail('LAYOUT_OUT_OF_BOUNDS', 'primitive outside the page');
  if (pr.p === 'label' && pr.size < TOKENS.minTextPt) fail('LAYOUT_INVALID', 'text below the minimum size');
}
