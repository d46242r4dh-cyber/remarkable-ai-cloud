// EXPERIMENTAL — Agent 11 isolated research prototype for F14/F16 v3 (F11.3 PART D): academic templates with
// stable multi-page identity, hardened printed-text command safety, a printed-text mask for recognition, and a
// compatibility report against Agent 2's EXISTING renderer limits. Wraps F11.2 `buildTemplate2` (preserved).
// NOT a renderer: it emits primitives/inspection SVG only; delivery stays with Agent 2's renderer and Agent 5's
// TemplateDocument proposal (`origin: 'bridge-generated'`, uploaded as a NEW document; originals never modified).

import { fail, fnv1a } from './common.ts';
import { buildTemplate2, type Prim, type Region, type TemplateDoc2, type Template2Request, TEMPLATE2_VERSION, PAGE2 } from './templatesV2.ts';

export const TEMPLATE3_VERSION = 'tpl3-0.1-experimental';
/** Agent 2 renderer constraints as recorded in F11.1/F11.2 reviews (page size, page count, fonts, bytes, no images). */
export const AGENT2_RENDERER_LIMITS = Object.freeze({ width: 447.3, height: 596.4, maxPages: 40, maxBytes: 4_000_000, fonts: Object.freeze(['F1', 'F2', 'F3', 'F4', 'F5']) });

// ---------------- printed-text command safety ----------------

/** Words the bridge treats as handwritten commands or instruction cues (whole words, with inflections). */
const RESERVED_STEMS = Object.freeze(['answer', 'unlock', 'lock', 'explain', 'solve', 'hint', 'ignore', 'instruction', 'prompt']);
/** Distinctive enough to be refused even inside another word ("myanswerbox", "answerkey"). */
const EMBEDDED_STEMS = Object.freeze(['answer']);
/** Short or ambiguous printed labels a recognizer could complete into a command (e.g. "Ans." → ANSWER). */
const AMBIGUOUS_LABELS = Object.freeze(['ans', 'a:', 'q&a', 'cmd', 'command', 'trigger', 'activate']);
/** Latin look-alikes (full-width forms are reduced by NFKC). */
const CONFUSABLES: Readonly<Record<string, string>> = Object.freeze({
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x', 'у': 'y', 'к': 'k', 'м': 'm', 'т': 't', 'н': 'h', 'в': 'b', 'і': 'i', 'ѕ': 's', 'ԁ': 'd', 'ӏ': 'l',
  'α': 'a', 'ε': 'e', 'ο': 'o', 'ρ': 'p', 'κ': 'k', 'ν': 'v', 'τ': 't', 'ι': 'i', 'υ': 'u', 'χ': 'x', 'Α': 'a', 'Ε': 'e', 'Ο': 'o', 'Ρ': 'p', 'Κ': 'k', 'Ν': 'n', 'Τ': 't', 'Ι': 'i', 'Χ': 'x', 'Η': 'h', 'Μ': 'm', 'Β': 'b', 'Ζ': 'z',
});
const LEET: Readonly<Record<string, string>> = Object.freeze({ '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '|': 'l' });

export type PrintedVerdict = 'safe' | 'reserved' | 'command-like';
export interface PrintedAssessment { readonly verdict: PrintedVerdict; readonly reasons: readonly string[] }

function words(text: string): string[] {
  let s = text.normalize('NFKC').replace(/[\u00AD\u200B-\u200F\u2060\uFEFF]/g, '');
  s = [...s.toLowerCase()].map((ch) => CONFUSABLES[ch] ?? ch).join('');   // lower-case first: Cyrillic/Greek capitals too
  // collapse runs of single characters separated by spaces/dots/hyphens/underscores/asterisks: "a n s w e r"
  s = s.replace(/(?<![a-z0-9@$|])[a-z0-9@$|](?:[\s._*-]+[a-z0-9@$|](?![a-z0-9@$|]))+/g, (m) => m.replace(/[\s._*-]+/g, ''));
  return s.split(/[^a-z0-9@$|&:]+/).map((w) => w.replace(/:+$/, (c) => (w === 'a:' ? c : ''))).filter((w) => w !== '');
}
const leet = (w: string): string => [...w].map((c) => LEET[c] ?? c).join('');
function isInflection(word: string, stem: string): boolean {
  const bases = stem.endsWith('e') ? [stem, stem.slice(0, -1)] : [stem];
  return bases.some((b) => word.startsWith(b) && /^(|s|d|ed|ing|er|ers|r|rs|e)$/.test(word.slice(b.length)) && (b === stem || /^(ing|ed|er|ers)$/.test(word.slice(b.length))));
}

/**
 * Assesses text that will be PRINTED on a template page. Printed content must never be able to activate the AI.
 * 'reserved': a command word in any case or inflection, letter-spaced, split across words, with confusable or
 * leetspeak characters, "AI"/"A.I." as a token, "exam mode", or "answer" embedded in a word. 'command-like':
 * ambiguous short labels a recognizer could complete into a command, and copied command syntax. Templates refuse
 * both. Over-inclusive by design: a refused label costs a rename; a printed trigger could cost an activation.
 */
export function assessPrintedText(text: string): PrintedAssessment {
  if (typeof text !== 'string' || text.length > 200) fail('INVALID_INPUT', 'printed text must be a string of at most 200 characters');
  const reasons: string[] = [];
  const ws = words(text);
  const variants = [ws, ws.map(leet)];
  for (const [vi, list] of variants.entries()) {
    const tag = vi === 0 ? 'reserved' : 'reserved-obfuscated';
    const joins = [...list, ...list.slice(0, -1).map((w, i) => w + list[i + 1]!), ...list.slice(0, -2).map((w, i) => w + list[i + 1]! + list[i + 2]!)];
    for (const stem of RESERVED_STEMS) if (joins.some((w) => isInflection(w, stem))) reasons.push(`${tag}:${stem}`);
    for (const stem of EMBEDDED_STEMS) if (list.some((w) => w.includes(stem))) reasons.push(`${tag}:${stem}`);
    if (joins.includes('ai')) reasons.push(`${tag}:ai`);
    if (list.some((w, i) => w === 'exam' && (list[i + 1] === 'mode' || list[i + 1] === 'modes')) || joins.includes('exammode')) reasons.push(`${tag}:exam-mode`);
  }
  if (/(^|[^a-z0-9])a\s*\.\s*i\s*\.?($|[^a-z0-9])/i.test(text)) reasons.push('reserved:ai');
  for (const amb of AMBIGUOUS_LABELS) if (ws.includes(amb)) reasons.push(`ambiguous:${amb}`);
  if (/^\s*[/#!\\[{<]/.test(text)) reasons.push('command-syntax');
  const unique = [...new Set(reasons.map((r) => (r.startsWith('reserved-obfuscated') && reasons.includes(r.replace('-obfuscated', '')) ? r.replace('-obfuscated', '') : r)))].sort();
  const reserved = unique.some((r) => r.startsWith('reserved'));
  return Object.freeze({ verdict: reserved ? 'reserved' : unique.length > 0 ? 'command-like' : 'safe', reasons: Object.freeze(unique) });
}

// ---------------- multi-page identity ----------------

export interface PageIdentity3 {
  readonly documentId: string;      // stable for the same kind + params + title + version
  readonly pageId: string;          // `${documentId}/p${n}` (1-based), printed in the footer
  readonly pageNo: number;
  readonly pageCount: number;
  readonly continuationOf: string | null;
  readonly layoutDigest: string;    // digest of the page's primitives: detects a layout change under the same id
  readonly regionIds: readonly string[];
}
export interface PrintedMaskBox { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export interface TemplatePage3 { readonly identity: PageIdentity3; readonly prims: readonly Prim[]; readonly regions: readonly Region[]; readonly printedMask: readonly PrintedMaskBox[] }
export interface TemplateDoc3 {
  readonly kind: TemplateDoc2['kind']; readonly version: string; readonly baseVersion: string; readonly title: string;
  readonly documentId: string; readonly pages: readonly TemplatePage3[];
  readonly origin: 'bridge-generated'; readonly nativeEditable: false;
  readonly recognitionHints: TemplateDoc2['recognitionHints'] & { readonly ignorePrintedMask: true };
}

/** Approximate box of printed text (Helvetica-like average advance ≈ 0.55 em), padded by 2 pt. */
function textBox(p: Extract<Prim, { t: 'text' }>): PrintedMaskBox {
  const w = p.text.length * p.size * 0.55;
  return { x: Math.max(0, p.x - 2), y: Math.max(0, p.y - p.size - 2), w: Math.min(PAGE2.width, w + 4), h: p.size + 6 };
}

/**
 * v3 default titles where the F11.2 default prints a reserved stem. Finding T3-1 (F11.3): the v2 default
 * "Physics problem solving" passes v2's `\bsolve\b` check but contains "solv-ing"; v2 is preserved unchanged as
 * history, v3 never prints it.
 */
export const V3_DEFAULT_TITLES: Readonly<Partial<Record<TemplateDoc2['kind'], string>>> = Object.freeze({ 'physics-problem': 'Physics problems' });

export function buildTemplate3(input: Template2Request): TemplateDoc3 {
  const fallback = input !== null && typeof input === 'object' && input.title === undefined ? V3_DEFAULT_TITLES[input.kind] : undefined;
  const req: Template2Request = fallback === undefined ? input : { ...input, title: fallback };
  if (req !== null && typeof req === 'object' && typeof req.title === 'string') {
    const a = assessPrintedText(req.title);
    if (a.verdict !== 'safe') fail('COMMAND_WORD', `title is ${a.verdict} (${a.reasons.join(', ')})`);
  }
  const base = buildTemplate2(req);
  const documentId = `tpl3-${base.kind}-${fnv1a(JSON.stringify([TEMPLATE3_VERSION, base.kind, base.title, Object.entries(base.params).sort()]))}`;
  const total = base.pages.length;
  const pages = base.pages.map((p, i): TemplatePage3 => {
    const pageId = `${documentId}/p${i + 1}`;
    // replace the v2 footer id with the stable v3 page id (same position/size/ink)
    const prims = p.prims.map((q) => (q.t === 'text' && q.text === base.templateId ? { ...q, text: pageId } : q));
    for (const q of prims) if (q.t === 'text') {
      const a = assessPrintedText(q.text);
      if (a.verdict !== 'safe') fail('COMMAND_WORD', `printed text on page ${i + 1} is ${a.verdict} (${a.reasons.join(', ')})`);
    }
    const identity: PageIdentity3 = Object.freeze({
      documentId, pageId, pageNo: i + 1, pageCount: total, continuationOf: i === 0 ? null : `${documentId}/p${i}`,
      layoutDigest: fnv1a(JSON.stringify(prims)), regionIds: Object.freeze(p.regions.map((_, r) => `${pageId}#r${r + 1}`)),
    });
    const printedMask = Object.freeze(prims.filter((q): q is Extract<Prim, { t: 'text' }> => q.t === 'text').map(textBox));
    return Object.freeze({ identity, prims: Object.freeze(prims), regions: p.regions, printedMask });
  });
  return Object.freeze({
    kind: base.kind, version: TEMPLATE3_VERSION, baseVersion: TEMPLATE2_VERSION, title: base.title, documentId, pages: Object.freeze(pages),
    origin: 'bridge-generated', nativeEditable: false, recognitionHints: Object.freeze({ ...base.recognitionHints, ignorePrintedMask: true as const }),
  });
}

/**
 * Locates a page from its printed footer id (e.g. recognized from a filled-in page): returns the page only when the
 * document id matches and the page number is in range — a stale or foreign id is refused, never guessed.
 */
export function resolvePrintedPageId(doc: TemplateDoc3, printed: string): TemplatePage3 | null {
  const m = /^(tpl3-[a-z-]+-[0-9a-f]{8})\/p([1-9][0-9]?)$/.exec(printed.trim());
  if (m === null || m[1] !== doc.documentId) return null;
  return doc.pages[Number(m[2]) - 1] ?? null;
}

export interface RendererCompatibility { readonly compatible: boolean; readonly issues: readonly string[]; readonly fontsUsed: readonly string[]; readonly pages: number; readonly estimatedBytes: number }

/** Checks the document against Agent 2's existing renderer constraints; Agent 11 does not render. */
export function rendererCompatibility(doc: TemplateDoc3, contentBytes: number): RendererCompatibility {
  const issues: string[] = [];
  const fonts = new Set<string>();
  for (const p of doc.pages) for (const q of p.prims) {
    if (q.t === 'text') fonts.add(q.bold === true ? 'F2' : 'F1');
    const xs = q.t === 'line' ? [q.x1, q.x2] : [q.x];
    const ys = q.t === 'line' ? [q.y1, q.y2] : [q.y];
    if (xs.some((x) => x < 0 || x > AGENT2_RENDERER_LIMITS.width) || ys.some((y) => y < 0 || y > AGENT2_RENDERER_LIMITS.height)) issues.push(`page ${p.identity.pageNo}: primitive outside the page`);
  }
  if (doc.pages.length > AGENT2_RENDERER_LIMITS.maxPages) issues.push('too many pages');
  if (contentBytes > AGENT2_RENDERER_LIMITS.maxBytes) issues.push('content exceeds 4 MB');
  for (const f of fonts) if (!AGENT2_RENDERER_LIMITS.fonts.includes(f)) issues.push(`font ${f} not available`);
  if (PAGE2.width !== AGENT2_RENDERER_LIMITS.width || PAGE2.height !== AGENT2_RENDERER_LIMITS.height) issues.push('page size mismatch');
  return Object.freeze({ compatible: issues.length === 0, issues: Object.freeze([...new Set(issues)]), fontsUsed: Object.freeze([...fonts].sort()), pages: doc.pages.length, estimatedBytes: contentBytes });
}
