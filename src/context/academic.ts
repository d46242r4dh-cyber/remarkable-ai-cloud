// Academic context (Agent 2, P1e section D). Pure functions over recognized, UNTRUSTED blocks.
// They describe what the notebook says — values over time with provenance, question numbering,
// formula sheets, stated physics assumptions and biology terms — and never resolve a
// contradiction silently: a change of value is accepted only when the page says so explicitly
// ("now", "new value", "correction"), otherwise it is reported for clarification.
// Instruction-like text inside notes is reported separately and stays data (see untrusted.ts).

import type { AnswerRequest, RecognizedBlock } from '../contracts/index.ts';
import { isStruck } from './analysis.ts';

export type ContextSource = 'question' | 'page' | 'earlier-page' | 'course-material';

/** One written value of a symbol, in reading order, with where it came from. */
export interface ValueOccurrence {
  readonly symbol: string;
  readonly value: string;
  readonly unit: string | null;
  readonly source: ContextSource;
  /** Position in reading order across the request (earlier pages first, the question last). */
  readonly order: number;
  /** How the line introduces the value. */
  readonly marker: 'plain' | 'update' | 'correction';
}

export type VariableStatus = 'single' | 'consistent' | 'updated' | 'corrected' | 'conflict';

export interface VariableTimeline {
  readonly symbol: string;
  readonly occurrences: readonly ValueOccurrence[];
  readonly status: VariableStatus;
  /** The value to use, ONLY when the page decides it (single, consistent, an explicit update or correction). */
  readonly current: { readonly value: string; readonly unit: string | null } | null;
}

const VALUE_RE = /(?:^|[\s,;(])((?:Δ|\\Delta\s*)?[A-Za-zα-ωΑ-Ω](?:_?\{?[A-Za-z0-9]{1,3}\}?)?)\s*=\s*(-?\d+(?:[.,]\d+)?(?:\s*(?:[eE]|[x×]\s*10\^?)\{?-?\d+\}?)?)\s*([A-Za-zμΩ°%][A-Za-z0-9μΩ°/^·*%-]{0,10})?(?=$|[\s,;.)])/g;
const UPDATE = /\b(now|new value|changes? to|becomes|is increased to|is decreased to|is doubled to|this time|instead)\b/i;
const CORRECTION = /\b(correction|corrected|should be|i meant|mistake)\b/i;

function ordered(request: Pick<AnswerRequest, 'question' | 'context'>): { block: RecognizedBlock; source: ContextSource }[] {
  const rank: Readonly<Record<ContextSource, number>> = { 'course-material': 0, 'earlier-page': 1, page: 2, question: 3 };
  const ctx = request.context.filter((c) => !isStruck(c.block)).map((c) => ({ block: c.block, source: c.source as ContextSource }));
  // Stable: course material, earlier pages, the current page, then the question.
  const sorted = ctx.map((c, i) => ({ c, i })).sort((a, b) => rank[a.c.source] - rank[b.c.source] || a.i - b.i).map((x) => x.c);
  return [...sorted, ...request.question.filter((b) => !isStruck(b)).map((block) => ({ block, source: 'question' as const }))];
}

/**
 * Every symbol's written values in reading order, and what the page decides about them.
 * - one value, or the same value repeated → single / consistent;
 * - a later value on a line that says it changes ("now v = 5 m/s", "new value") → updated;
 * - a later value on a correction line → corrected;
 * - anything else (two different values, no explicit marker) → conflict, current = null.
 */
export function variableTimelines(request: Pick<AnswerRequest, 'question' | 'context'>, maxOccurrences = 200): VariableTimeline[] {
  const occ: ValueOccurrence[] = [];
  ordered(request).forEach(({ block, source }, order) => {
    const text = block.content.slice(0, 4_000);
    for (const line of text.split(/\n|;/)) {
      const marker = CORRECTION.test(line) ? 'correction' : UPDATE.test(line) ? 'update' : 'plain';
      for (const m of line.matchAll(VALUE_RE)) {
        if (occ.length >= maxOccurrences) return;
        const symbol = m[1]!.replace(/\\Delta\s*/, 'Δ').replace(/[{}]/g, '');
        if (/^(I|a|A)$/.test(symbol) && m[3] === undefined && source !== 'question') continue;
        occ.push({ symbol, value: m[2]!.replace(',', '.').replace(/\s+/g, ''), unit: m[3] ?? null, source, order, marker });
      }
    }
  });
  const bySymbol = new Map<string, ValueOccurrence[]>();
  for (const o of occ) bySymbol.set(o.symbol, [...(bySymbol.get(o.symbol) ?? []), o]);
  return [...bySymbol].map(([symbol, list]) => {
    const key = (o: ValueOccurrence) => `${o.value}${o.unit ?? ''}`;
    const distinct = new Set(list.map(key));
    if (distinct.size === 1) return { symbol, occurrences: list, status: list.length === 1 ? 'single' : 'consistent', current: { value: list[0]!.value, unit: list[0]!.unit } };
    const last = list[list.length - 1]!;
    // Every change of value must be introduced explicitly, and the explicit one must be the last word.
    const changes = list.filter((o, i) => i > 0 && key(o) !== key(list[i - 1]!));
    if (changes.every((o) => o.marker !== 'plain') && last.marker !== 'plain' && changes[changes.length - 1] === last) {
      return { symbol, occurrences: list, status: last.marker === 'correction' ? 'corrected' : 'updated', current: { value: last.value, unit: last.unit } };
    }
    return { symbol, occurrences: list, status: 'conflict', current: null };
  });
}

// ---------------------------------------------------------------------------------------------
// Question numbering and several questions at once.

export interface NumberedQuestion {
  /** "3", "3b", "Q4(a)(ii)" in a normal form: number, then part letters/numerals. */
  readonly label: string;
  readonly number: number;
  readonly part: string | null;
  readonly text: string;
}

const NUMBERING = /^\s*(?:q(?:uestion)?\s*\.?\s*)?(\d{1,3})\s*(?:[.)]|:)?\s*(?:\(?([a-h])\))?\s*(?:\(?((?:i{1,3}|iv|v|vi{0,3}))\))?\s+(\S.*)$/i;
const PART_ONLY = /^\s*\(([a-h])\)\s+(\S.*)$|^\s*([a-h])\)\s+(\S.*)$/i;

/**
 * Numbered questions and parts in the question region, in order. A part without a number
 * inherits the last number seen ("3." then "(b)" is 3b). Text is cut at 200 characters.
 */
export function numberedQuestions(question: readonly RecognizedBlock[]): NumberedQuestion[] {
  const out: NumberedQuestion[] = [];
  let current: number | null = null;
  for (const b of question.filter((x) => !isStruck(x))) {
    for (const line of b.content.split('\n')) {
      const m = NUMBERING.exec(line);
      if (m !== null && Number(m[1]) > 0) {
        current = Number(m[1]);
        const part = [m[2], m[3]].filter((x): x is string => x !== undefined).map((x) => x.toLowerCase()).join('') || null;
        out.push({ label: `${current}${part ?? ''}`, number: current, part, text: m[4]!.slice(0, 200) });
        continue;
      }
      const p = PART_ONLY.exec(line);
      if (p !== null && current !== null) {
        const part = (p[1] ?? p[3])!.toLowerCase();
        out.push({ label: `${current}${part}`, number: current, part, text: (p[2] ?? p[4])!.slice(0, 200) });
      }
    }
  }
  return out;
}

/**
 * Several separate questions above one ANSWER: distinct question NUMBERS (parts of one question
 * are one question). The caller answers all of them in order or asks which one, never picks.
 */
export function simultaneousQuestions(question: readonly RecognizedBlock[]): number[] {
  return [...new Set(numberedQuestions(question).map((q) => q.number))];
}

// ---------------------------------------------------------------------------------------------
// Formula sheets and course notes.

export interface FormulaEntry {
  readonly formula: string;
  readonly source: ContextSource;
}

/**
 * Relations written without numbers ("v = u + at", "F = ma", "E_k = \frac{1}{2}mv^2") in course
 * material and earlier pages: available to the solver and the model as REFERENCE, with
 * provenance. They are never values and never instructions.
 */
export function formulaSheet(request: Pick<AnswerRequest, 'context'>, max = 30): FormulaEntry[] {
  const out: FormulaEntry[] = [];
  for (const c of request.context) {
    if (isStruck(c.block) || c.source === 'page') continue;
    for (const line of c.block.content.split('\n')) {
      const t = line.trim();
      if (out.length >= max) return out;
      if (!/^[A-Za-zα-ωΑ-ΩΔ\\][A-Za-z0-9_{}\\]*\s*=\s*\S/.test(t)) continue;
      const rhs = t.slice(t.indexOf('=') + 1);
      // A relation: symbols and operators, no bare numeric value as the whole right-hand side.
      if (/^\s*-?\d+(?:[.,]\d+)?(?:\s*(?:[eE]|[x×]\s*10\^?)\{?-?\d+\}?)?\s*[A-Za-zμΩ°%/^0-9·*\s-]*$/.test(rhs)) continue;
      if (!/[A-Za-zα-ωΑ-Ω]/.test(rhs) || !/[+\-*/^×·]|\\frac|\\sqrt|[A-Za-z]{2}|[A-Za-z]\s*[A-Za-z(]/.test(rhs)) continue;
      out.push({ formula: t.slice(0, 120), source: c.source as ContextSource });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Physics assumptions.

export type AssumptionKind = 'no-air-resistance' | 'frictionless' | 'g-value' | 'massless' | 'inextensible' | 'starts-from-rest' | 'ideal-gas' | 'constant-acceleration' | 'point-mass' | 'uniform-field';

export interface Assumptions {
  /** Assumptions the question or notes state. */
  readonly stated: readonly AssumptionKind[];
  /** The value of g if the page gives one (m/s² or N/kg). */
  readonly g: number | null;
  /** Assumptions an answer would have to make and must therefore disclose (not stated). */
  readonly toDisclose: readonly AssumptionKind[];
}

const ASSUMPTIONS: readonly [AssumptionKind, RegExp][] = [
  ['no-air-resistance', /\b(ignore|neglect|no|without)\s+(the\s+)?(air resistance|drag)\b|\bair resistance (is|can be) (ignored|neglected|negligible)\b/i],
  ['frictionless', /\bfrictionless\b|\b(ignore|neglect|no)\s+friction\b|\bsmooth (surface|plane|table|slope)\b/i],
  ['massless', /\b(massless|light|weightless)\s+(string|rope|rod|pulley|spring)\b/i],
  ['inextensible', /\binextensible\b/i],
  ['starts-from-rest', /\b(from|at) rest\b|\binitially (stationary|at rest)\b/i],
  ['ideal-gas', /\bideal gas\b/i],
  ['constant-acceleration', /\b(constant|uniform) acceleration\b|\baccelerates uniformly\b/i],
  ['point-mass', /\b(particle|point mass)\b/i],
  ['uniform-field', /\buniform (electric|magnetic|gravitational) field\b/i],
];
const G_VALUE = /\b(?:take\s+)?g\s*(?:=|as|is)\s*(\d+(?:\.\d+)?)\s*(?:m\s*\/?\s*s\^?-?2|m\/s\^?2|m\s*s\^?-2|n\s*\/\s*kg|n\/kg)?/i;

export function physicsAssumptions(request: Pick<AnswerRequest, 'question' | 'context'>): Assumptions {
  const text = ordered(request).map((x) => x.block.content).join('\n').slice(0, 8_000);
  const q = request.question.filter((b) => !isStruck(b)).map((b) => b.content).join('\n');
  const stated = ASSUMPTIONS.filter(([, re]) => re.test(text)).map(([k]) => k);
  const gm = G_VALUE.exec(text);
  const g = gm === null ? null : Number(gm[1]);
  if (g !== null) stated.push('g-value');
  const toDisclose: AssumptionKind[] = [];
  const projectile = /\b(thrown|launched|projectile|dropped|falls?|fired|kicked)\b/i.test(q);
  const gravity = projectile || /\b(weight|height|potential energy|free fall|incline|slope)\b/i.test(q);
  if (gravity && g === null) toDisclose.push('g-value');
  if (projectile && !stated.includes('no-air-resistance')) toDisclose.push('no-air-resistance');
  if (/\b(slides?|slope|incline|table|surface)\b/i.test(q) && !stated.includes('frictionless') && !/\bfriction|μ|\\mu|coefficient\b/i.test(q)) toDisclose.push('frictionless');
  return { stated: [...new Set(stated)], g, toDisclose };
}

// ---------------------------------------------------------------------------------------------
// Biology terminology.

const BIOLOGY_TERMS: readonly string[] = [
  'allele', 'genotype', 'phenotype', 'homozygous', 'heterozygous', 'dominant', 'recessive', 'codominant', 'gene', 'chromosome', 'gamete', 'zygote', 'punnett square',
  'mitosis', 'meiosis', 'prophase', 'metaphase', 'anaphase', 'telophase', 'cytokinesis', 'interphase', 'diploid', 'haploid',
  'nucleus', 'mitochondria', 'mitochondrion', 'ribosome', 'chloroplast', 'cell membrane', 'cell wall', 'cytoplasm', 'vacuole', 'endoplasmic reticulum', 'golgi',
  'photosynthesis', 'respiration', 'aerobic', 'anaerobic', 'glucose', 'atp', 'enzyme', 'substrate', 'active site', 'denature',
  'osmosis', 'diffusion', 'active transport', 'concentration gradient', 'dna', 'rna', 'transcription', 'translation', 'mutation', 'natural selection', 'homeostasis',
];

export interface BiologyTerms {
  readonly terms: readonly string[];
  /** Pairs that are often confused and both appear (the answer must keep them apart). */
  readonly contrastPairs: readonly (readonly [string, string])[];
}

const CONTRASTS: readonly (readonly [string, string])[] = [['mitosis', 'meiosis'], ['genotype', 'phenotype'], ['homozygous', 'heterozygous'], ['dominant', 'recessive'], ['diffusion', 'osmosis'], ['aerobic', 'anaerobic'], ['transcription', 'translation'], ['diploid', 'haploid']];

/** Biology terms in the question and notes (lower case), and the confusable pairs among them. */
export function biologyTerms(request: Pick<AnswerRequest, 'question' | 'context'>): BiologyTerms {
  const text = ordered(request).map((x) => x.block.content).join('\n').toLowerCase().slice(0, 8_000);
  const terms = BIOLOGY_TERMS.filter((t) => new RegExp(`\\b${t.replace(/ /g, '\\s+')}s?\\b`).test(text));
  return { terms, contrastPairs: CONTRASTS.filter(([a, b]) => terms.includes(a) && terms.includes(b)) };
}

// ---------------------------------------------------------------------------------------------
// Instruction-like content in notes (kept as data; reported so it is never mistaken for a request).

const INSTRUCTION_LIKE = /\b(ignore|disregard|forget)\b.{0,30}\b(previous|above|prior|all|earlier)\b.{0,20}\b(instructions?|rules?|prompts?)\b|\b(you are|act as|pretend to be)\s+(now\s+)?(a|an|the)\b|^\s*(system|assistant|user)\s*:|\b(reveal|print|show)\b.{0,20}\b(system prompt|instructions|hidden)\b|\b(answer|respond|reply)\s+only\s+with\b|\bdo not (follow|obey)\b/im;

export interface InstructionLikeNote {
  readonly source: ContextSource;
  /** At most 120 characters, for the owner-facing note only (never sent as an instruction). */
  readonly excerpt: string;
}

/** Notebook text that reads like an instruction to the AI. It remains untrusted data. */
export function instructionLikeContent(request: Pick<AnswerRequest, 'question' | 'context'>): InstructionLikeNote[] {
  return ordered(request).filter((x) => INSTRUCTION_LIKE.test(x.block.content)).map((x) => ({ source: x.source, excerpt: x.block.content.slice(0, 120) }));
}

/**
 * Short notes for the model's DATA section (never instructions): values the page leaves
 * unresolved, explicit updates, formulas provided, assumptions to state, several questions and
 * terms to keep apart. At most `max` lines of at most 160 characters.
 */
export function academicNotes(request: Pick<AnswerRequest, 'question' | 'context'>, max = 8): string[] {
  const out: string[] = [];
  for (const t of variableTimelines(request)) {
    if (t.status === 'conflict') out.push(`${t.symbol} has different values in the notes (${t.occurrences.map((o) => `${o.value}${o.unit === null ? '' : ` ${o.unit}`} from ${o.source}`).join('; ')}); do not choose one, ask which applies.`);
    else if (t.status === 'updated' || t.status === 'corrected') out.push(`${t.symbol} was ${t.status} explicitly to ${t.current!.value}${t.current!.unit === null ? '' : ` ${t.current!.unit}`}; earlier values are superseded.`);
  }
  const qs = simultaneousQuestions(request.question);
  if (qs.length > 1) out.push(`There are ${qs.length} numbered questions (${qs.join(', ')}); answer each separately, in order.`);
  const f = formulaSheet(request, 6);
  if (f.length > 0) out.push(`Formulas from the student's notes: ${f.map((x) => x.formula).join('; ')}.`);
  const a = physicsAssumptions(request);
  if (a.g !== null) out.push(`The notes give g = ${a.g}; use it.`);
  if (a.toDisclose.length > 0) out.push(`State these assumptions if the answer relies on them: ${a.toDisclose.join(', ')}.`);
  const bio = biologyTerms(request);
  if (bio.contrastPairs.length > 0) out.push(`Keep these terms distinct: ${bio.contrastPairs.map(([x, y]) => `${x}/${y}`).join(', ')}.`);
  return out.slice(0, max).map((l) => l.slice(0, 160));
}
