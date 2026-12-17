// Agent 3: preparation of recognized (transcribed) handwriting for the scientific engines.
// Agent 2 owns recognition; this adapter only consumes its output, shaped here as a local
// proposal (RecognizedInput) until a shared contract exists. It removes crossed-out work,
// collects variable definitions, turns labelled diagram facts into text, links a part to an
// earlier part, and detects uncertainty (low confidence, confusable symbols, lost notation).
// It then decides: proceed, ask for clarification, or reason conditionally on at most two
// readings, each clearly labelled. No recognition is performed here.
import type { ScientificResult } from './result.ts';

export const RECOGNITION_ADAPTER_VERSION = 1;
const MAX_LINES = 60;
const MAX_LINE = 400;
const LOW_CONFIDENCE = 0.6;
const CLOSE_ALTERNATIVE = 0.15;
const MAX_BRANCHES = 2;

export interface RecognizedLine {
  readonly text: string;
  /** Recognition confidence 0–1 for the whole line (optional). */
  readonly confidence?: number;
  /** Other readings with their confidence, best first. */
  readonly alternatives?: readonly { readonly text: string; readonly confidence: number }[];
  /** The student crossed this line out. */
  readonly crossedOut?: boolean;
  readonly region?: 'question' | 'work' | 'answer' | 'margin';
}
export interface DiagramFact { readonly label: string; readonly value?: string; readonly unit?: string; readonly confidence?: number }
export interface RecognizedInput {
  readonly lines: readonly RecognizedLine[];
  /** Facts read from a labelled diagram next to the question (for example "θ = 30°"). */
  readonly diagramFacts?: readonly DiagramFact[];
  /** An earlier part this question refers to ("using your answer to (a)"). */
  readonly relatedPart?: { readonly label: string; readonly lines: readonly string[] };
}

export interface Uncertainty { readonly line: number; readonly kind: 'low-confidence' | 'confusable-symbol' | 'missing-notation' | 'unreadable-diagram' | 'missing-context'; readonly detail: string; readonly readings: readonly string[] }
export interface PreparedInput {
  readonly adapterVersion: typeof RECOGNITION_ADAPTER_VERSION;
  readonly decision: 'proceed' | 'clarify' | 'conditional';
  /** Lines to analyse (crossed-out work removed, context added) when proceeding. */
  readonly lines: readonly string[];
  /** For 'conditional': at most two complete readings, each with the assumption it makes. */
  readonly branches: readonly { readonly assumption: string; readonly lines: readonly string[] }[];
  readonly definitions: readonly { readonly symbol: string; readonly value: string; readonly line: number }[];
  readonly uncertainties: readonly Uncertainty[];
  readonly notices: readonly string[];
  /** For 'clarify': what to ask the student. */
  readonly question?: string;
}

const CROSSED = /~~[^~]*~~|<del>.*?<\/del>|\[(?:crossed[- ]out|struck)\][^\n]*/gi;
const DEFINITION = /^\s*(?:let|where|define|given|with)?\s*([A-Za-zθλμω](?:_?[A-Za-z0-9]{1,3})?)\s*(?:=|:=|is defined as)\s*([^,;=]{1,80}?)\s*(?:[,;]|\.(?:\s|$)|$)/i;
const DEFINITION_CUE = /^\s*(let|where|define|given|with)\b/i;

function cleanText(t: string): string { return t.replace(CROSSED, ' ').replace(/[ \t]{2,}/g, ' ').trim().slice(0, MAX_LINE); }

/** Notation that recognition commonly loses: superscripts, bracket pairs, fraction bars. */
function notationIssues(t: string): string[] {
  const out: string[] = [];
  const open = (t.match(/\(/g) ?? []).length; const close = (t.match(/\)/g) ?? []).length;
  if (open !== close) out.push(`the brackets do not pair up (${open} opening, ${close} closing)`);
  const sup = /(?<![A-Za-z_^])([a-zA-Z])([2-9])(?![\d.])/.exec(t);
  // Only when the same letter also appears on its own (x2 + 3x): "m2 = 3 kg, m1 = 2 kg" uses subscripts.
  const alone = sup !== null && new RegExp(`(?<![A-Za-z])${sup[1]}(?![A-Za-z0-9_])`).test(t);
  if (sup !== null && alone && !/\b(log|sin|cos|tan|ln)\d/i.test(t)) out.push(`"${sup[0]}" may be ${sup[1]}^${sup[2]} (a lost superscript) or ${sup[2]}${sup[1]}`);
  if (/\d\s+\d/.test(t.replace(/\d{1,3}(?: \d{3})+/g, ''))) out.push('two numbers are separated only by a space (a lost operator or fraction bar?)');
  return out;
}

/** Symbols that handwriting recognition confuses, compared between two readings. */
const CONFUSABLE: readonly (readonly [string, string])[] = [['x', '×'], ['1', 'l'], ['1', '7'], ['0', 'O'], ['5', 'S'], ['2', 'z'], ['t', '+'], ['g', '9'], ['B', '8'], ['u', 'μ'], ['-', '='], ['v', 'ν'], ['n', 'η']];
function confusableDiff(a: string, b: string): string | null {
  if (a.length !== b.length) return null;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const pair = CONFUSABLE.find(([p, q]) => (a[i] === p && b[i] === q) || (a[i] === q && b[i] === p));
    return pair === undefined ? null : `"${a[i]}" or "${b[i]}" at position ${i + 1}`;
  }
  return null;
}

export function prepareRecognized(input: RecognizedInput): PreparedInput {
  const notices: string[] = []; const uncertainties: Uncertainty[] = [];
  const raw = (Array.isArray(input?.lines) ? input.lines : []).slice(0, MAX_LINES);
  if ((input?.lines?.length ?? 0) > MAX_LINES) notices.push(`Only the first ${MAX_LINES} lines were used.`);
  const kept: { text: string; src: RecognizedLine; n: number }[] = [];
  raw.forEach((l, i) => {
    if (typeof l?.text !== 'string') return;
    if (l.crossedOut === true) { notices.push(`Line ${i + 1} is crossed out and was ignored.`); return; }
    const t = cleanText(l.text);
    if (t !== l.text.trim().slice(0, MAX_LINE) && /~~|<del>|\[(crossed|struck)/i.test(l.text)) notices.push(`Crossed-out text on line ${i + 1} was ignored.`);
    if (t.length > 0) kept.push({ text: t, src: l, n: i + 1 });
  });
  // Variable definitions ("let v = 3t", "where k = 2.5 N/m").
  const definitions = kept.filter((k) => DEFINITION_CUE.test(k.text) || /^\s*[A-Za-zθλμω](?:_?[A-Za-z0-9]{1,3})?\s*=\s*[^=]+$/.test(k.text) && kept.length > 1)
    .map((k) => { const m = DEFINITION.exec(k.text); return m === null ? null : { symbol: m[1]!, value: m[2]!.trim(), line: k.n }; })
    .filter((x): x is { symbol: string; value: string; line: number } => x !== null).slice(0, 20);
  const dup = definitions.find((d, i) => definitions.findIndex((e) => e.symbol === d.symbol && e.value !== d.value) > i);
  if (dup !== undefined) uncertainties.push({ line: dup.line, kind: 'missing-context', detail: `${dup.symbol} is defined twice with different values.`, readings: definitions.filter((d) => d.symbol === dup.symbol).map((d) => `${d.symbol} = ${d.value}`) });
  // Diagram facts become text lines, labelled as coming from the diagram.
  const diagramLines: string[] = [];
  for (const f of (input?.diagramFacts ?? []).slice(0, 12)) {
    if (typeof f?.label !== 'string' || f.label.length === 0 || f.label.length > 40) continue;
    if (f.confidence !== undefined && f.confidence < LOW_CONFIDENCE) { uncertainties.push({ line: 0, kind: 'unreadable-diagram', detail: `The diagram label "${f.label}" was read with low confidence.`, readings: [f.label] }); continue; }
    if (f.value !== undefined) diagramLines.push(`${f.label} = ${String(f.value).slice(0, 40)}${f.unit === undefined ? '' : ` ${String(f.unit).slice(0, 12)}`}`);
  }
  if (diagramLines.length > 0) notices.push(`Values taken from the labelled diagram: ${diagramLines.join('; ')}.`);
  // A part that depends on an earlier part.
  const text = kept.map((k) => k.text).join('\n');
  const dependsOn = /\b(using|use|from) (your|the) (answer|result) (to|from|in) (part )?\(?([a-z]|\d+)\)?|\bhence\b|\bprevious part\b/i.exec(text);
  const context: string[] = [];
  if (dependsOn !== null) {
    if (input?.relatedPart !== undefined && Array.isArray(input.relatedPart.lines)) {
      context.push(...input.relatedPart.lines.slice(0, 20).map((l) => cleanText(String(l))).filter((l) => l.length > 0));
      notices.push(`This part refers to part ${String(input.relatedPart.label).slice(0, 10)}; its lines were added as context.`);
    } else {
      uncertainties.push({ line: 0, kind: 'missing-context', detail: 'This part uses the answer to an earlier part, which was not provided.', readings: [] });
    }
  }
  // Uncertain lines.
  const ambiguousLines: { n: number; readings: string[] }[] = [];
  for (const k of kept) {
    const l = k.src;
    const alts = (l.alternatives ?? []).filter((a) => typeof a?.text === 'string' && typeof a.confidence === 'number').slice(0, 4);
    const conf = typeof l.confidence === 'number' ? l.confidence : 1;
    const close = alts.filter((a) => conf - a.confidence <= CLOSE_ALTERNATIVE && cleanText(a.text) !== k.text);
    if (close.length > 0) {
      const diff = confusableDiff(k.text, cleanText(close[0]!.text));
      uncertainties.push({ line: k.n, kind: diff === null ? 'low-confidence' : 'confusable-symbol', detail: diff === null ? `Line ${k.n} has more than one likely reading.` : `Line ${k.n} could read ${diff}.`, readings: [k.text, ...close.map((a) => cleanText(a.text))] });
      ambiguousLines.push({ n: k.n, readings: [k.text, ...close.map((a) => cleanText(a.text))] });
    } else if (conf < LOW_CONFIDENCE) {
      uncertainties.push({ line: k.n, kind: 'low-confidence', detail: `Line ${k.n} was read with low confidence (${Math.round(conf * 100)}%).`, readings: [k.text] });
      ambiguousLines.push({ n: k.n, readings: [k.text] });
    }
    for (const issue of notationIssues(k.text)) uncertainties.push({ line: k.n, kind: 'missing-notation', detail: `Line ${k.n}: ${issue}.`, readings: [k.text] });
  }
  const base = [...context, ...kept.map((k) => k.text), ...diagramLines];
  const freeze = (p: Omit<PreparedInput, 'adapterVersion'>): PreparedInput => Object.freeze({ adapterVersion: RECOGNITION_ADAPTER_VERSION, ...p, lines: Object.freeze(p.lines), branches: Object.freeze(p.branches), definitions: Object.freeze(definitions), uncertainties: Object.freeze(uncertainties), notices: Object.freeze(notices) });
  if (kept.length === 0) return freeze({ decision: 'clarify', lines: [], branches: [], definitions, uncertainties, notices, question: 'No readable writing was found. Please rewrite the question clearly.' });
  const blocking = uncertainties.filter((u) => u.kind === 'missing-context' || u.kind === 'missing-notation' || u.kind === 'unreadable-diagram');
  // Exactly one line with exactly two readings, and nothing else unclear: reason conditionally.
  if (blocking.length === 0 && ambiguousLines.length === 1 && ambiguousLines[0]!.readings.length === MAX_BRANCHES) {
    const a = ambiguousLines[0]!;
    const branches = a.readings.map((reading) => ({ assumption: `If line ${a.n} reads "${reading}"`, lines: base.map((t, i) => (i === context.length + kept.findIndex((k) => k.n === a.n) ? reading : t)) }));
    return freeze({ decision: 'conditional', lines: base, branches, definitions, uncertainties, notices: [...notices, `Line ${a.n} can be read in two ways; both readings are worked out below and labelled. Please confirm which one you wrote.`] });
  }
  if (blocking.length > 0 || ambiguousLines.length > 0) {
    const first = blocking[0] ?? uncertainties.find((u) => u.kind === 'low-confidence' || u.kind === 'confusable-symbol')!;
    return freeze({ decision: 'clarify', lines: base, branches: [], definitions, uncertainties, notices, question: `${first.detail}${first.readings.length > 1 ? ` Did you mean ${first.readings.map((r) => `"${r}"`).join(' or ')}?` : ' Please rewrite it clearly.'}` });
  }
  return freeze({ decision: 'proceed', lines: base, branches: [], definitions, uncertainties, notices });
}

export interface ConditionalResult { readonly assumption: string; readonly result: ScientificResult }

/**
 * Analyse prepared input. 'proceed' gives one result; 'conditional' gives one labelled result
 * per reading; 'clarify' gives none (ask the student first).
 */
export async function analyzePrepared(p: PreparedInput, analyze: (lines: readonly string[]) => ScientificResult | Promise<ScientificResult>): Promise<readonly ConditionalResult[]> {
  if (p.decision === 'clarify') return Object.freeze([]);
  if (p.decision === 'proceed') return Object.freeze([Object.freeze({ assumption: 'The transcription is read as written.', result: await analyze(p.lines) })]);
  const out: ConditionalResult[] = [];
  for (const b of p.branches.slice(0, MAX_BRANCHES)) out.push(Object.freeze({ assumption: b.assumption, result: await analyze(b.lines) }));
  return Object.freeze(out);
}

/**
 * Batch 3 (section I): separate uncertainty that changes the answer from uncertainty that does
 * not. Given the conditional results of analyzePrepared:
 *   • 'none'            — every reading gives the same status and the same answer, so one result
 *                         is returned with a notice that the uncertain reading did not matter;
 *   • 'changes-answer'  — the readings disagree, so no result is chosen and a clarification
 *                         question is returned. The question names the readings, never the
 *                         answers, so it reveals nothing that the study mode withholds;
 *   • 'not-analysed'    — clarification was needed before any analysis.
 */
export interface ReadingResolution {
  readonly impact: 'none' | 'changes-answer' | 'not-analysed';
  readonly result?: ScientificResult;
  readonly question?: string;
  readonly notices: readonly string[];
}

const sameAnswer = (a: ScientificResult, b: ScientificResult) =>
  a.status === b.status && (a.answer?.text ?? a.reason ?? '').replace(/\s+/g, ' ').trim() === (b.answer?.text ?? b.reason ?? '').replace(/\s+/g, ' ').trim();

export function resolveReadings(p: PreparedInput, results: readonly ConditionalResult[]): ReadingResolution {
  if (p.decision === 'clarify' || results.length === 0) return Object.freeze({ impact: 'not-analysed', notices: p.notices, ...(p.question === undefined ? {} : { question: p.question }) });
  if (results.length === 1) return Object.freeze({ impact: 'none', result: results[0]!.result, notices: p.notices });
  const first = results[0]!.result;
  if (results.every((x) => sameAnswer(x.result, first))) {
    return Object.freeze({ impact: 'none', result: first, notices: [...p.notices, `Part of the handwriting could be read in ${results.length} ways (${results.map((x) => x.assumption).join('; ')}), but every reading gives the same result, so it does not affect the answer.`] });
  }
  const where = [...new Set(p.uncertainties.map((u) => u.line))].map((l) => `line ${l}`).join(', ');
  return Object.freeze({
    impact: 'changes-answer', notices: p.notices,
    question: `The result depends on how ${where || 'part of your work'} is read: ${results.map((x, i) => `(${String.fromCharCode(97 + i)}) ${x.assumption}`).join(' or ')}. Which did you mean?`,
  });
}
