// Agent 8 (R8.7): which engine reads which region, and what the writer is asked on the PC (D4). Pure.
//
// Routing (RECOGNITION-FALLBACK-READINESS.md §2):
//   writing → the first available text engine (MyScript, else Windows ink);
//   struck  → the same, marked struck, so a crossed-out command is seen as crossed out (D5, A9);
//   math    → the first available maths engine (MyScript, else the dedicated maths model). NEVER a text engine: it
//             cannot write a power, a fraction or a root, so x² would arrive as x2. With no maths engine the line is
//             delivered unread and the writer is asked;
//   table, graph, diagram → structure only (kind 'diagram', no engine).
// Strokes go to the engine in drawing order (ascending page index; Agent 11). Agent 2's regions list a line's strokes
// sorted by left edge (Agent 5 I9-R1), which an online recognizer reads as a different pen sequence.
import type { BBox, ReadingLine } from './pageReading.ts';
import type { Refusal } from './engines.ts';
import { compareMeaning, intrinsicAmbiguities, type IntrinsicAmbiguity, type MeaningVerdict } from '../lib/mathMeaning.ts';

export type RegionKind = 'writing' | 'math' | 'table' | 'graph' | 'diagram' | 'struck';
/** The fields of Agent 2's Region (src/recognition/regions.ts) that the router reads. */
export interface RegionIn { readonly kind: RegionKind; readonly bbox: BBox; readonly strokes: readonly number[] }
export type EngineId = 'myscript' | 'windows-ink' | 'math-model';
export type Route = 'text' | 'math' | 'structure';
/** Installed engines in preference order. */
export interface Engines { readonly text: readonly EngineId[]; readonly math: readonly EngineId[] }
export const ENGINE_CAN: Readonly<Record<EngineId, { readonly text: boolean; readonly math: boolean }>> = {
  myscript: { text: true, math: true }, 'windows-ink': { text: true, math: false }, 'math-model': { text: false, math: true },
};

export interface PlannedLine {
  readonly region: number;
  readonly route: Route;
  /** Null for structure, or when no installed engine can read the region (it is then delivered unread). */
  readonly engine: EngineId | null;
  readonly kind: ReadingLine['kind'];
  readonly strokes: readonly number[];
  readonly struck: boolean;
  readonly bbox: BBox;
}

export function planPage(regions: readonly RegionIn[], engines: Engines): PlannedLine[] {
  const first = (list: readonly EngineId[], need: 'text' | 'math') => list.find((e) => ENGINE_CAN[e][need]) ?? null;
  return regions.map((r, region): PlannedLine => {
    const strokes = [...new Set(r.strokes)].filter((i) => Number.isInteger(i) && i >= 0).sort((a, b) => a - b);
    const base = { region, strokes, bbox: r.bbox };
    if (r.kind === 'writing' || r.kind === 'struck') return { ...base, route: 'text', engine: first(engines.text, 'text'), kind: 'text', struck: r.kind === 'struck' };
    if (r.kind === 'math') return { ...base, route: 'math', engine: first(engines.math, 'math'), kind: 'math', struck: false };
    return { ...base, route: 'structure', engine: null, kind: 'diagram', struck: false };
  });
}

// ---------------------------------------------------------------------------------------------------------------

export interface AlternativeReview {
  readonly content: string;
  /** Maths: the meaning verdict against the delivered reading. Text: 'wording' (text meaning is not judged). */
  readonly verdict: MeaningVerdict | 'wording';
  readonly categories: readonly string[];
}
export interface LineReview {
  readonly line: number;
  readonly route: Route;
  readonly engine: EngineId | null;
  /** Why nothing was read, in Agent 8's words; never engine or helper text. */
  readonly unread?: string;
  readonly alternatives: readonly AlternativeReview[];
  readonly ambiguities: readonly IntrinsicAmbiguity[];
  /** Commands that some combination of word candidates spells as the whole line (D5: a plausible LOCK AI suspends). */
  readonly plausibleCommands: readonly string[];
  /** A text engine read something that looks like maths: powers, fractions or roots may have been lost. */
  readonly mathInText: boolean;
  readonly refused: readonly Refusal[];
  /** Notation the meaning checks cannot read (kept). */
  readonly unchecked: readonly string[];
  /** What to ask the writer, most specific first. */
  readonly questions: readonly string[];
}

const NEGATIONS = new Set(['not', 'no', 'never', 'none', 'nor', 'non', 'neither', 'cannot', "can't", "isn't", "don't", "doesn't", 'without', 'unless']);
/** What differs between two text readings, word by word (for the question only; text meaning is not judged). */
export function textChange(a: string, b: string): string[] {
  const wa = a.trim().split(/\s+/), wb = b.trim().split(/\s+/);
  const out = new Set<string>();
  if (wa.length !== wb.length) out.add('words');
  for (let i = 0; i < Math.min(wa.length, wb.length); i++) {
    const x = wa[i]!, y = wb[i]!;
    if (x === y) continue;
    const afterNumber = i > 0 && /\d[.,]?$/.test(wa[i - 1]!) && /\d[.,]?$/.test(wb[i - 1]!);
    if (x.replace(/\D/g, '') !== y.replace(/\D/g, '')) out.add('digit');
    else if (x.replace(/[^+\-−±]/g, '') !== y.replace(/[^+\-−±]/g, '')) out.add('sign');
    else if (afterNumber && /^[A-Za-zμΩ°%]+/.test(x) && /^[A-Za-zμΩ°%]+/.test(y)) out.add('unit');
    else if (NEGATIONS.has(x.toLowerCase()) !== NEGATIONS.has(y.toLowerCase())) out.add('negation');
    else out.add(x.toLowerCase() === y.toLowerCase() ? 'case' : 'word');
  }
  return [...out];
}

const COMMANDS: Readonly<Record<string, string>> = { ANSWER: 'ANSWER', LOCKAI: 'LOCK AI', UNLOCKAI: 'UNLOCK AI' };
const letters = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, '');
/** Commands spelled by the whole line for some choice of word candidates (at most 6 words, 4 candidates each). */
export function plausibleCommands(line: ReadingLine): string[] {
  const found = new Set<string>();
  for (const c of line.candidates) { const k = letters(c.content); if (k in COMMANDS) found.add(COMMANDS[k]!); }
  const words = (line.words ?? []).filter((w) => w.length > 0);
  if (words.length > 0 && words.length <= 6) {
    const walk = (i: number, prefix: string) => {
      if (!Object.keys(COMMANDS).some((k) => k.startsWith(prefix))) return;
      if (i === words.length) { if (prefix in COMMANDS) found.add(COMMANDS[prefix]!); return; }
      for (const c of words[i]!.slice(0, 4)) walk(i + 1, prefix + letters(c));
    };
    walk(0, '');
  }
  return Object.values(COMMANDS).filter((c) => found.has(c));
}

const MATH_IN_TEXT = /[=^√∫∑]|(?<![A-Za-z])[a-z]\d\b|\b\d+[a-z](?![a-z])|\d\s*[×÷*/]\s*\d|\d\s*[+\-−]\s*\d/;

/** The review of one delivered line: alternatives and what they change, ambiguities, plausible commands, questions. */
export function reviewLine(index: number, plan: PlannedLine, line: ReadingLine, refused: readonly Refusal[], unread?: string, unchecked: readonly string[] = []): LineReview {
  const top = line.candidates[0]?.content;
  const alternatives: AlternativeReview[] = top === undefined ? [] : line.candidates.slice(1).map((c) => {
    if (line.kind === 'math') { const m = compareMeaning(top, c.content); return { content: c.content, verdict: m.verdict, categories: m.categories }; }
    return { content: c.content, verdict: 'wording' as const, categories: textChange(top, c.content) };
  });
  const ambiguities = line.kind === 'math' && top !== undefined ? intrinsicAmbiguities(top) : [];
  const commands = line.kind === 'text' ? plausibleCommands(line) : [];
  const mathInText = plan.route === 'text' && top !== undefined && MATH_IN_TEXT.test(top);
  const q: string[] = [];
  if (top === undefined && plan.route !== 'structure') q.push(plan.route === 'math' ? 'This maths could not be read. Please type it or rewrite it.' : 'This line could not be read. Please type it or rewrite it.');
  for (const a of alternatives.slice(0, 2)) {
    const material = a.verdict === 'meaning-changed' || a.verdict === 'undetermined' || a.categories.some((c) => ['digit', 'sign', 'unit', 'negation'].includes(c));
    if (material) q.push(`${(a.categories[0] ?? 'reading').replace(/^./, (x) => x.toUpperCase())}: "${top}" or "${a.content}"?`);
  }
  for (const a of ambiguities) q.push(`${a.question} (${a.text})`);
  if (mathInText) q.push('This line looks like maths read as text: are powers, fractions or roots missing?');
  if (commands.length > 0 && !commands.every((c) => letters(top ?? '') === letters(c))) q.push(`Did you write the command ${commands.join(' or ')}?`);
  return {
    line: index, route: plan.route, engine: plan.engine, ...(unread === undefined ? {} : { unread }),
    alternatives, ambiguities, plausibleCommands: commands, mathInText, refused, unchecked, questions: q,
  };
}
