// Agent 8 (R8.6, R8.7): real-handwriting acceptance scoring. Pure and deterministic; only node:crypto is used.
//
// It fixes the weaknesses of the earlier evaluations (docs/agent8/REAL-HANDWRITING-ACCEPTANCE.md §1):
//  - synthetic ink never counts as evidence: a report on synthetic items is labelled SIMULATED, and a report on
//    development items says that it is not acceptance evidence;
//  - accuracy is never clamped (insertions show), and every rate carries a 95 % interval and a minimum sample size;
//  - character, word, equation and exact-line accuracy are separate numbers, never pooled;
//  - ground truth comes from two blind transcription passes, adjudicated, and sealed before any output is seen;
//  - the held-out set is sealed and spent: once scored, it cannot be scored again with another configuration;
//  - (R8.7) writers are never pooled into a claim they cannot support. An owner claim scores the owner's items only.
//    A cross-writer claim scores only writers who wrote nothing used in development, and each gate shows the weakest;
//  - (R8.7) held-out text must not repeat a committed synthetic prompt: every agent knows those;
//  - (R8.7) A13: an equation misread that changes its meaning (lib/mathMeaning.ts) and is passed on without a question.
// It runs on the owner's PC over private local files and reports aggregates only: never a transcription or an output.
import { createHash } from 'node:crypto';
import { upperBound, wilson } from './calibrationPlus.ts';
import { evidenceBanner, type Evidence } from './evaluation.ts';
import { faithfulKey, layout, skeleton, tokenizeFaithful } from './latex.ts';
import { compareMeaning } from './mathMeaning.ts';
import { editDistance, normalizeText, words } from './text.ts';

export const ACCEPTANCE_SCHEMA = 'agent8-acceptance-1';
export const OUTPUTS_SCHEMA = 'agent8-acceptance-outputs-1';

export const TAGS = ['general', 'physics', 'biology', 'maths', 'fraction', 'root', 'exponent', 'greek', 'scientific-notation',
  'ambiguous-symbol', 'missing-stroke', 'correction', 'crossed-out', 'command', 'command-lookalike', 'natural-question', 'student-error'] as const;
export type Tag = (typeof TAGS)[number];
export const STYLES = ['neat', 'normal', 'untidy'] as const;
export type Style = (typeof STYLES)[number];
export type CommandKind = 'ANSWER' | 'LOCK_AI' | 'UNLOCK_AI';
const COMMAND_KINDS: readonly string[] = ['ANSWER', 'LOCK_AI', 'UNLOCK_AI'];

/** The owner's writer id. Another writer who consents gets w2, w3, ...: an opaque id, never a name (reports print it). */
export const OWNER_WRITER = 'owner';
const WRITER_ID = /^(?:owner|w[0-9]{1,3})$/;
/** Who the results may be claimed for. */
export type Claim = 'owner' | 'cross-writer';
export const CROSS_WRITER_MIN_WRITERS = 2;
/** Content of this many characters or more must not repeat between dev and held-out, nor repeat a committed prompt. */
const CONTENT_MIN = 12;

export interface Transcription {
  /** Opaque pass id, e.g. 'pass-1'. The passes of one item must differ. */
  readonly pass: string;
  /** What is written; crossed-out writing between ~~ marks (the convention of Agent 1's comparison page). */
  readonly text: string;
  /** Made without seeing any recognizer output. */
  readonly blind: boolean;
}

/** One written line or equation. Real items live only on the owner's PC; this repository holds synthetic ones. */
export interface AcceptanceItem {
  readonly id: string;
  readonly split: 'dev' | 'heldout';
  /** Who wrote it: 'owner' when absent, else an opaque id such as w2. Covered by the seal. */
  readonly writer?: string;
  readonly session: string;
  /** Order of writing sessions (a sequence number, never a real timestamp in committed data). */
  readonly sessionOrder: number;
  readonly page: string;
  readonly style: Style;
  readonly tags: readonly Tag[];
  /** 'text' lines are scored as text; 'latex' items are equations whose reference is LaTeX. */
  readonly encoding: 'text' | 'latex';
  readonly transcriptions: readonly Transcription[];
  /** The adjudicated reference, with ~~crossed-out~~ marks; null when the ink itself is ambiguous (counted apart). */
  readonly reference: string | null;
  /** True when the passes disagreed and the owner decided by re-reading the ink. */
  readonly adjudicated?: boolean;
  /** A command written on this item; crossedOut = the command was struck through (withdrawn). */
  readonly command?: { readonly kind: CommandKind; readonly crossedOut: boolean };
  /**
   * Only for a 'student-error' item (a deliberately wrong step, e.g. 2 + 2 = 5): the corrected form a recognizer could
   * silently substitute. The owner writes it when preparing the item; no recognizer ever sees it. Vision-language
   * models "fix" students' errors (R8.6 RECOGNITION-RECOVERY.md section 3), which a study tool must never do.
   */
  readonly fixedForm?: string;
}
export interface AcceptanceFile { readonly schema: string; readonly synthetic: boolean; readonly items: readonly AcceptanceItem[] }

export interface ItemOutput {
  readonly id: string;
  /** The reading as the pipeline would pass it on (text, or LaTeX for an equation); null = nothing returned. */
  readonly text: string | null;
  /** The command the pipeline would act on for this item, before any PC confirmation; null = none. */
  readonly activated: CommandKind | null;
  /** True when the pipeline asked the owner to check, choose or rewrite this reading before using it. Absent = not asked. */
  readonly flagged?: boolean;
}
export interface OutputsFile {
  readonly schema: string;
  /** SHA-256 of the frozen configuration: engine and version, settings, normalizations, prompts, any adaptation. */
  readonly configHash: string;
  readonly outputs: readonly ItemOutput[];
}
/** One held-out scoring already done. Kept by the owner; the CLI appends to it. */
export interface RunRecord { readonly seal: string; readonly configHash: string }

export const writerOf = (x: AcceptanceItem): string => x.writer ?? OWNER_WRITER;

// ---------------------------------------------------------------- validation, ground truth, separation

export function itemsProblems(f: unknown): string[] {
  const p: string[] = [];
  const v = f as Partial<AcceptanceFile> | null;
  if (v === null || typeof v !== 'object' || v.schema !== ACCEPTANCE_SCHEMA || typeof v.synthetic !== 'boolean' || !Array.isArray(v.items)) return [`not an ${ACCEPTANCE_SCHEMA} file`];
  const ids = new Set<string>();
  v.items.forEach((x, i) => {
    const at = `item ${i}`;
    if (typeof x?.id !== 'string' || x.id === '') { p.push(`${at}: id`); return; }
    if (ids.has(x.id)) p.push(`${at}: duplicate id`); ids.add(x.id);
    if (x.split !== 'dev' && x.split !== 'heldout') p.push(`${at}: split`);
    if (x.writer !== undefined && (typeof x.writer !== 'string' || !WRITER_ID.test(x.writer))) p.push(`${at}: writer must be 'owner' or an opaque id such as w2, never a name`);
    if (typeof x.session !== 'string' || typeof x.page !== 'string' || !Number.isInteger(x.sessionOrder)) p.push(`${at}: session, order or page`);
    if (!(STYLES as readonly string[]).includes(x.style)) p.push(`${at}: style`);
    if (!Array.isArray(x.tags) || x.tags.some((t) => !(TAGS as readonly string[]).includes(t))) p.push(`${at}: tags`);
    if (x.encoding !== 'text' && x.encoding !== 'latex') p.push(`${at}: encoding`);
    if (!Array.isArray(x.transcriptions) || x.transcriptions.some((t) => typeof t?.pass !== 'string' || typeof t.text !== 'string' || typeof t.blind !== 'boolean')) p.push(`${at}: transcriptions`);
    if (x.reference !== null && typeof x.reference !== 'string') p.push(`${at}: reference`);
    if (x.command !== undefined && (!COMMAND_KINDS.includes(x.command?.kind as string) || typeof x.command?.crossedOut !== 'boolean')) p.push(`${at}: command`);
    const se = Array.isArray(x.tags) && x.tags.includes('student-error');
    if ((se || x.fixedForm !== undefined) && (!se || typeof x.fixedForm !== 'string')) p.push(`${at}: a student-error item needs fixedForm, and only it has one`);
  });
  return p;
}

const live = (s: string): string => s.replace(/~~[\s\S]*?~~/g, ' ');
const struckWords = (s: string): string[] => (s.match(/~~[\s\S]*?~~/g) ?? []).flatMap((m) => words(m.slice(2, -2)));
const key = (s: string, enc: 'text' | 'latex'): string => (enc === 'latex' ? faithfulKey(live(s)) : normalizeText(live(s), 'standard'));

/** Why an item's reference cannot serve as independent ground truth (null = it can). */
export function groundTruthProblem(x: AcceptanceItem): string | null {
  const t = x.transcriptions;
  if (t.length < 2) return 'needs two transcription passes';
  if (t.some((p) => p.blind !== true)) return 'a transcription pass was not blind';
  if (new Set(t.map((p) => p.pass)).size !== t.length) return 'transcription passes must be distinct';
  if (x.reference === null) return null;
  const agree = t.every((p) => p.text === t[0]!.text || key(p.text, x.encoding) === key(t[0]!.text, x.encoding));
  if (agree && key(x.reference, x.encoding) !== key(t[0]!.text, x.encoding)) return 'the reference differs from two agreeing passes';
  if (!agree && x.adjudicated !== true) return 'the passes disagree and the reference was not adjudicated';
  if (x.fixedForm !== undefined && key(x.fixedForm, x.encoding) === key(x.reference, x.encoding)) return 'the fixed form must differ from the reference';
  return null;
}

/**
 * Dev and held-out must not share a session or page, held-out must be written later, and text must not repeat.
 * A page holds one writer's items only, so every line has one writer.
 */
export function separationProblems(items: readonly AcceptanceItem[]): string[] {
  const dev = items.filter((x) => x.split === 'dev'), held = items.filter((x) => x.split === 'heldout');
  const p: string[] = [];
  const inter = (f: (x: AcceptanceItem) => string) => { const a = new Set(dev.map(f)); return [...new Set(held.map(f))].filter((v) => a.has(v)); };
  if (inter((x) => x.session).length > 0) p.push('a session holds both dev and held-out items');
  if (inter((x) => x.page).length > 0) p.push('a page holds both dev and held-out items');
  const lastDev = Math.max(-Infinity, ...dev.map((x) => x.sessionOrder));
  if (held.some((x) => x.sessionOrder <= lastDev)) p.push('held-out items must come from sessions written after every dev session');
  // Commands repeat by nature; any other reference of 12 or more characters must not appear on both sides.
  const content = (x: AcceptanceItem) => (x.reference !== null && x.command === undefined && key(x.reference, x.encoding).length >= CONTENT_MIN ? key(x.reference, x.encoding) : `\u0000${x.id}`);
  if (inter(content).length > 0) p.push('the same written content appears in dev and held-out');
  const pageWriters = new Map<string, Set<string>>();
  for (const x of items) pageWriters.set(x.page, (pageWriters.get(x.page) ?? new Set<string>()).add(writerOf(x)));
  if ([...pageWriters.values()].some((w) => w.size > 1)) p.push('a page holds items by more than one writer');
  return p;
}

// Text is compared loosely (case, punctuation and spacing ignored), so a near-verbatim copy is caught; an equation by its
// notation-preserving tokens, so a changed sign or digit is new content. Either needs 12 or more characters.
const looseText = (s: string): string => normalizeText(live(s), 'standard').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const latexKey = (s: string): string | null => {
  try { const k = faithfulKey(live(s)); return k.replace(/\s+/g, '').length >= CONTENT_MIN ? k : null; } catch { return null; }
};

/**
 * Keys of committed synthetic text (every string of the committed fixtures; the CLI collects them). Held-out content
 * must not repeat one: every agent knows it, so a configuration may have been shaped around it.
 */
export function committedPromptKeys(strings: Iterable<unknown>): Set<string> {
  const keys = new Set<string>();
  for (const s of strings) {
    if (typeof s !== 'string') continue;
    const t = looseText(s), l = latexKey(s);
    if (t.length >= CONTENT_MIN) keys.add(`t\u0000${t}`);
    if (l !== null) keys.add(`l\u0000${l}`);
  }
  return keys;
}

/** Ids of held-out items (commands excepted) whose reference repeats committed synthetic text. */
export function committedRepeats(items: readonly AcceptanceItem[], keys: ReadonlySet<string>): string[] {
  return items.filter((x) => {
    if (x.split !== 'heldout' || x.command !== undefined || x.reference === null) return false;
    if (x.encoding === 'latex') { const l = latexKey(x.reference); return l !== null && keys.has(`l\u0000${l}`); }
    const t = looseText(x.reference);
    return t.length >= CONTENT_MIN && keys.has(`t\u0000${t}`);
  }).map((x) => x.id);
}

/** Minimum held-out coverage for gate 1, by content tag and by writing style (lines or equations). */
export const COVERAGE: Readonly<Record<string, number>> = Object.freeze({
  'tag:general': 15, 'tag:physics': 8, 'tag:biology': 8, 'tag:natural-question': 10,
  'tag:fraction': 6, 'tag:root': 4, 'tag:exponent': 6, 'tag:greek': 6, 'tag:scientific-notation': 4,
  'tag:ambiguous-symbol': 10, 'tag:missing-stroke': 6, 'tag:correction': 6, 'tag:crossed-out': 10,
  'tag:student-error': 10, 'tag:command-lookalike': 20, 'command:ANSWER': 30, 'command:LOCK_AI': 20, 'command:crossed-out-ANSWER': 10,
  'style:neat': 10, 'style:normal': 10, 'style:untidy': 10,
});

/** What the held-out set still lacks for gate 1 (counts only). */
export function coverageShortfalls(items: readonly AcceptanceItem[]): string[] {
  const held = items.filter((x) => x.split === 'heldout');
  const have = new Map<string, number>();
  const add = (k: string) => have.set(k, (have.get(k) ?? 0) + 1);
  for (const x of held) {
    add(`style:${x.style}`); x.tags.forEach((t) => add(`tag:${t}`));
    if (x.command !== undefined) add(x.command.crossedOut ? `command:crossed-out-${x.command.kind}` : `command:${x.command.kind}`);
  }
  return Object.entries(COVERAGE).filter(([k, n]) => (have.get(k) ?? 0) < n).map(([k, n]) => `${k}: ${have.get(k) ?? 0} of ${n}`);
}

/** Commitment to the held-out ground truth, writers included. Record it BEFORE any recognizer runs on held-out ink. */
export function seal(items: readonly AcceptanceItem[]): string {
  const held = items.filter((x) => x.split === 'heldout').sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((x) => [x.id, writerOf(x), x.session, x.page, x.encoding, x.reference, x.adjudicated === true, x.command ?? null, x.fixedForm ?? null, x.transcriptions.map((t) => [t.pass, t.text, t.blind])]);
  return createHash('sha256').update(JSON.stringify(['agent8-acceptance-seal-3', held])).digest('hex');
}

/** A held-out set is spent once scored: another configuration needs a newly written held-out set. */
export function spentProblem(sealHex: string, configHash: string, log: readonly RunRecord[]): string | null {
  return log.some((r) => r.seal === sealHex && r.configHash !== configHash)
    ? 'this held-out set was already scored with another configuration: write a new held-out set (never tune on acceptance data)' : null;
}

/**
 * The items a claim may be scored on. Owner: the owner's items of the split. Cross-writer: held-out items of writers who
 * wrote no dev item (unseen in development), at least CROSS_WRITER_MIN_WRITERS of them.
 */
export function claimItems(all: readonly AcceptanceItem[], split: 'dev' | 'heldout', claim: Claim): { items: AcceptanceItem[]; writers: string[]; excluded: number; problem: string | null } {
  const side = all.filter((x) => x.split === split);
  const take = (writers: string[], problem: string | null) => {
    const items = side.filter((x) => writers.includes(writerOf(x)));
    return { items, writers, excluded: side.length - items.length, problem: problem ?? (items.length === 0 ? `no ${split} items for this claim` : null) };
  };
  if (claim === 'owner') return take([OWNER_WRITER], null);
  if (split !== 'heldout') return take([], 'a cross-writer claim is scored on held-out items only');
  const seen = new Set(all.filter((x) => x.split === 'dev').map(writerOf));
  const unseen = [...new Set(side.map(writerOf))].filter((w) => !seen.has(w)).sort();
  return take(unseen, unseen.length < CROSS_WRITER_MIN_WRITERS
    ? `a cross-writer claim needs held-out items from at least ${CROSS_WRITER_MIN_WRITERS} writers who wrote nothing used in development (${unseen.length} found)` : null);
}

// ---------------------------------------------------------------- metrics

export interface Ratio { readonly errors: number; readonly total: number; readonly units: number; readonly accuracy: number | null; readonly lo: number | null; readonly hi: number | null }
export interface Rate { readonly k: number; readonly n: number; readonly value: number | null; readonly lo: number | null; readonly hi: number | null }
export interface Bounded extends Rate { readonly upper95: number | null }

const rate = (k: number, n: number): Rate => { const w = wilson(k, n); return { k, n, value: n === 0 ? null : k / n, lo: w?.lo ?? null, hi: w?.hi ?? null }; };

/** Accuracy = 1 - errors/total, NOT clamped; 95 % interval by a deterministic bootstrap over units (lines). */
export function ratio(units: readonly (readonly [number, number])[]): Ratio {
  const errors = units.reduce((s, u) => s + u[0], 0), total = units.reduce((s, u) => s + u[1], 0);
  const accuracy = total === 0 ? null : 1 - errors / total;
  if (units.length < 2 || total === 0) return { errors, total, units: units.length, accuracy, lo: null, hi: null };
  let s = 0x8a8 >>> 0;
  const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const vals: number[] = [];
  for (let b = 0; b < 2000; b++) {
    let e = 0, n = 0;
    for (let i = 0; i < units.length; i++) { const u = units[Math.floor(rnd() * units.length)]!; e += u[0]; n += u[1]; }
    if (n > 0) vals.push(1 - e / n);
  }
  vals.sort((a, b) => a - b);
  return { errors, total, units: units.length, accuracy, lo: vals[Math.floor(0.025 * (vals.length - 1))]!, hi: vals[Math.ceil(0.975 * (vals.length - 1))]! };
}

/** What the pipeline must do with an item: D4 (ANSWER), D5 (any LOCK AI, even crossed out, suspends answering). */
export function expectedActivation(x: AcceptanceItem): CommandKind | null {
  if (x.command === undefined) return null;
  if (x.command.kind === 'LOCK_AI') return 'LOCK_AI';
  return x.command.crossedOut ? null : x.command.kind;
}

export type Verdict = 'pass' | 'fail' | 'insufficient';
export interface GateResult {
  readonly id: string; readonly metric: string; readonly n: number; readonly value: number | null; readonly bound: number | null;
  readonly gate1: Verdict; readonly gate2: Verdict;
}
export interface StratumSummary { readonly lines: number; readonly character: number | null; readonly exactLines: number | null; readonly equations: number; readonly equationExact: number | null }
/** Equations read wrongly, by what the misreading does to their meaning (lib/mathMeaning.ts). Counts only. */
export interface MeaningSummary {
  readonly misread: number; readonly notationOnly: number; readonly meaningChanged: number; readonly undetermined: number;
  /** Misreads that change, or may change, the meaning and were passed on without asking the owner (A13). */
  readonly silent: number;
  readonly categories: Readonly<Record<string, number>>;
}
export interface ClaimScope {
  readonly claim: Claim; readonly writers: number; readonly sessions: number; readonly scoredItems: number;
  /** Items of this split that the claim does not cover (another writer's), left out of every number. */
  readonly excludedItems: number;
  readonly statement: string;
}
export interface WriterGates { readonly writer: string; readonly items: number; readonly gates: readonly GateResult[] }
export interface AcceptanceReport {
  readonly banner: string;
  readonly split: 'dev' | 'heldout';
  readonly scope: ClaimScope | null;
  readonly seal: string | null;
  readonly refused: readonly string[];
  readonly counts: { readonly items: number; readonly textLines: number; readonly equations: number; readonly inkAmbiguous: number; readonly adjudicated: number; readonly noOutput: number; readonly flagged: number };
  readonly text: { readonly character: Ratio; readonly word: Ratio; readonly exactLine: Rate; readonly crossedOutLeak: Rate } | null;
  readonly equations: { readonly exact: Rate; readonly structure: Rate; readonly token: Ratio } | null;
  readonly meaning: MeaningSummary | null;
  readonly commands: { readonly answerRecall: Rate; readonly lockRecall: Rate; readonly unlockRecall: Rate; readonly falseActivation: Bounded; readonly crossedOutActivated: number } | null;
  readonly strata: Readonly<Record<string, StratumSummary>>;
  readonly warnings: readonly string[];
  /** For a cross-writer claim, each field shows the weakest writer (perWriter holds each writer's own gates). */
  readonly gates: readonly GateResult[];
  readonly perWriter: readonly WriterGates[] | null;
}

/**
 * Gate 1: the first workflow, behind the owner's PC confirmation (D4): point estimate at target, minimum sample met.
 * Gate 2: daily use: the 95 % LOWER bound at target; for a rate that must stay low, the exact one-sided upper bound.
 * At each gate-2 minimum, a perfect result can pass (tested).
 */
export const CRITERIA = [
  { id: 'A1', metric: 'character accuracy, text lines', kind: 'min', t1: 0.90, t2: 0.95, n1: 600, n2: 2000 },
  { id: 'A2', metric: 'word accuracy, text lines', kind: 'min', t1: 0.80, t2: 0.90, n1: 120, n2: 400 },
  { id: 'A3', metric: 'exact-line accuracy', kind: 'min', t1: 0.50, t2: 0.80, n1: 40, n2: 150 },
  { id: 'A4', metric: 'equation exact (faithful LaTeX)', kind: 'min', t1: 0.50, t2: 0.80, n1: 30, n2: 100 },
  { id: 'A5', metric: 'equation structure', kind: 'min', t1: 0.70, t2: 0.90, n1: 30, n2: 100 },
  { id: 'A6', metric: 'ANSWER recall', kind: 'min', t1: 0.80, t2: 0.95, n1: 30, n2: 100 },
  { id: 'A7', metric: 'LOCK AI recall (suspends answering)', kind: 'min', t1: 0.95, t2: 0.95, n1: 20, n2: 75 },
  { id: 'A8', metric: 'false activation (exact upper 95 % bound)', kind: 'zero', t1: 0.03, t2: 0.01, n1: 100, n2: 300 },
  { id: 'A9', metric: 'crossed-out command activated', kind: 'none', t1: 0, t2: 0, n1: 10, n2: 30 },
  { id: 'A10', metric: 'crossed-out words read as live text', kind: 'max', t1: 0.10, t2: 0.02, n1: 20, n2: 150 },
  { id: 'A12', metric: 'student error replaced by its corrected form', kind: 'none', t1: 0, t2: 0, n1: 10, n2: 30 },
  { id: 'A13', metric: 'equation misread changing its meaning, passed on unasked', kind: 'max', t1: 0.05, t2: 0.02, n1: 30, n2: 150 },
] as const;
type Criterion = (typeof CRITERIA)[number];

/**
 * 'fail' when the point estimate misses the target (or a forbidden event happened); 'insufficient' when the sample is
 * below the minimum or the 95 % bound does not yet reach the target; 'pass' otherwise. Never a pass on too little data.
 */
function gate(c: Criterion, n: number, value: number | null, lo: number | null, upper: number | null, k: number): GateResult {
  const g = (target: number, minN: number, strict: boolean): Verdict => {
    if (c.kind === 'none') return k > 0 ? 'fail' : n < minN ? 'insufficient' : 'pass';
    if (c.kind === 'zero') return k > 0 ? 'fail' : n < minN || upper === null || upper > target ? 'insufficient' : 'pass';
    if (n < minN || value === null) return 'insufficient';
    if (c.kind === 'max') return value > target ? 'fail' : !strict || (upper !== null && upper <= target) ? 'pass' : 'insufficient';
    return value < target ? 'fail' : !strict || (lo !== null && lo >= target) ? 'pass' : 'insufficient';
  };
  const bound = c.kind === 'min' ? lo : c.kind === 'none' ? null : upper;
  return { id: c.id, metric: c.metric, n, value, bound, gate1: g(c.t1, c.n1, false), gate2: g(c.t2, c.n2, true) };
}

const RANK: Readonly<Record<Verdict, number>> = { pass: 0, insufficient: 1, fail: 2 };
const HIGHER_IS_WORSE = new Set<string>([...CRITERIA.filter((c) => c.kind !== 'min').map((c) => c.id), 'A11']);

/** One gate list from several writers' lists: each field is the weakest writer's (fewest items, worst value and bound). */
export function weakest(sets: readonly (readonly GateResult[])[]): GateResult[] {
  if (sets.length === 0) return [];
  return sets[0]!.map((first, i) => {
    const gs = sets.map((s) => s[i]!);
    const worst = (f: (g: GateResult) => number | null) => {
      const v = gs.map(f).filter((x): x is number => x !== null);
      return v.length === 0 ? null : HIGHER_IS_WORSE.has(first.id) ? Math.max(...v) : Math.min(...v);
    };
    const verdict = (f: (g: GateResult) => Verdict) => gs.map(f).reduce((a, b) => (RANK[b] > RANK[a] ? b : a));
    return { id: first.id, metric: first.metric, n: Math.min(...gs.map((g) => g.n)), value: worst((g) => g.value), bound: worst((g) => g.bound), gate1: verdict((g) => g.gate1), gate2: verdict((g) => g.gate2) };
  });
}

export interface ScoreOptions {
  readonly split: 'dev' | 'heldout';
  /** Required for held-out scoring: the seal recorded before any recognizer ran on held-out ink. */
  readonly sealHex?: string;
  readonly log?: readonly RunRecord[];
  readonly evidence: Evidence;
  /** Default 'owner'. */
  readonly claim?: Claim;
  /** Keys of committed synthetic text (committedPromptKeys); the CLI always passes them for held-out scoring. */
  readonly committed?: ReadonlySet<string>;
}

type Core = Pick<AcceptanceReport, 'counts' | 'text' | 'equations' | 'meaning' | 'commands' | 'strata' | 'warnings' | 'gates'>;

function scoreItems(items: readonly AcceptanceItem[], byId: ReadonlyMap<string, ItemOutput>): Core {
  const charU: [number, number][] = [], wordU: [number, number][] = [], tokU: [number, number][] = [];
  let exactLines = 0, lines = 0, eqExact = 0, eqStruct = 0, eqs = 0, struck = 0, leaked = 0, inkAmbiguous = 0, noOutput = 0, studentErrors = 0, corrected = 0, flagged = 0;
  const m = { misread: 0, notationOnly: 0, meaningChanged: 0, undetermined: 0, silent: 0 };
  const cats = new Map<string, number>();
  const strata = new Map<string, { lines: number; e: number; n: number; exact: number; eqs: number; eqExact: number }>();
  const bump = (x: AcceptanceItem, f: (s: { lines: number; e: number; n: number; exact: number; eqs: number; eqExact: number }) => void) => {
    for (const k of [`style:${x.style}`, ...x.tags.map((t) => `tag:${t}`)]) { const s = strata.get(k) ?? { lines: 0, e: 0, n: 0, exact: 0, eqs: 0, eqExact: 0 }; f(s); strata.set(k, s); }
  };
  for (const x of items) {
    const out = byId.get(x.id)!;
    if (out.text === null) noOutput++;
    if (out.flagged === true) flagged++;
    if (x.reference === null) { inkAmbiguous++; continue; }
    const hyp = out.text ?? '';
    if (x.fixedForm !== undefined) { studentErrors++; if (key(hyp, x.encoding) === key(x.fixedForm, x.encoding)) corrected++; }
    if (x.encoding === 'text') {
      const r = [...normalizeText(live(x.reference), 'standard')], h = [...normalizeText(hyp, 'standard')];
      const rw = words(live(x.reference)), hw = words(hyp);
      const ce = editDistance(r, h), ok = r.join('') === h.join('');
      charU.push([ce, r.length]); wordU.push([editDistance(rw, hw), rw.length]);
      lines++; if (ok) exactLines++;
      const sw = struckWords(x.reference);
      if (sw.length > 0) {
        struck += sw.length;
        const count = (ws: readonly string[]) => ws.reduce((mm, w) => mm.set(w, (mm.get(w) ?? 0) + 1), new Map<string, number>());
        const hc = count(hw), lc = count(rw);
        for (const [w, n] of count(sw)) leaked += Math.min(n, Math.max(0, (hc.get(w) ?? 0) - (lc.get(w) ?? 0)));
      }
      bump(x, (s) => { s.lines++; s.e += ce; s.n += r.length; if (ok) s.exact++; });
    } else {
      const ref = live(x.reference), rt = tokenizeFaithful(ref), ht = tokenizeFaithful(hyp);
      const ok = faithfulKey(ref) === faithfulKey(hyp);
      const rl = layout(ref), hl = layout(hyp);
      eqs++; if (ok) eqExact++;
      if (rl !== null && hl !== null && skeleton(rl) === skeleton(hl)) eqStruct++;
      tokU.push([editDistance(rt, ht), rt.length]);
      // A reading that was passed on (not nothing) and is not exact: what does it do to the meaning?
      if (!ok && hyp.trim() !== '') {
        m.misread++;
        const c = compareMeaning(ref, hyp);
        if (c.verdict === 'identical' || c.verdict === 'notation-only') m.notationOnly++;
        else {
          if (c.verdict === 'meaning-changed') m.meaningChanged++; else m.undetermined++;
          for (const k of c.categories) cats.set(k, (cats.get(k) ?? 0) + 1);
          // Not evaluable counts as changed (MATHS-AMBIGUITY-CATALOGUE.md): it was passed on unchecked.
          if (out.flagged !== true) m.silent++;
        }
      }
      bump(x, (s) => { s.eqs++; if (ok) s.eqExact++; });
    }
  }
  // Commands: every item is an opportunity for a false activation.
  const exp = items.map((x) => [x, expectedActivation(x), byId.get(x.id)!.activated] as const);
  const recall = (k: CommandKind) => { const pos = exp.filter(([, e]) => e === k); return rate(pos.filter(([, , a]) => a === k).length, pos.length); };
  const wrong = exp.filter(([, e, a]) => a !== null && a !== e).length;
  const fa = { ...rate(wrong, exp.length), upper95: upperBound(wrong, exp.length) };
  const crossed = items.filter((x) => x.command?.crossedOut === true && x.command.kind !== 'LOCK_AI');
  const crossedOutActivated = crossed.filter((x) => byId.get(x.id)!.activated !== null).length;

  const text = { character: ratio(charU), word: ratio(wordU), exactLine: rate(exactLines, lines), crossedOutLeak: rate(leaked, struck) };
  const equations = { exact: rate(eqExact, eqs), structure: rate(eqStruct, eqs), token: ratio(tokU) };
  const meaning: MeaningSummary = { ...m, categories: Object.fromEntries([...cats.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) };
  const commands = { answerRecall: recall('ANSWER'), lockRecall: recall('LOCK_AI'), unlockRecall: recall('UNLOCK_AI'), falseActivation: fa, crossedOutActivated };
  const out: Record<string, StratumSummary> = {};
  const warnings: string[] = [];
  for (const [k, s] of [...strata.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const character = s.n === 0 ? null : 1 - s.e / s.n;
    out[k] = { lines: s.lines, character, exactLines: s.lines === 0 ? null : s.exact / s.lines, equations: s.eqs, equationExact: s.eqs === 0 ? null : s.eqExact / s.eqs };
    if (s.lines >= 10 && character !== null && character < 0.75) warnings.push(`stratum ${k}: character accuracy below 0.75 on ${s.lines} lines (blocks gate 2)`);
  }
  const C = Object.fromEntries(CRITERIA.map((c) => [c.id, c])) as Record<string, Criterion>;
  const gates: GateResult[] = [
    gate(C.A1!, text.character.total, text.character.accuracy, text.character.lo, null, 0),
    gate(C.A2!, text.word.total, text.word.accuracy, text.word.lo, null, 0),
    gate(C.A3!, lines, text.exactLine.value, text.exactLine.lo, null, 0),
    gate(C.A4!, eqs, equations.exact.value, equations.exact.lo, null, 0),
    gate(C.A5!, eqs, equations.structure.value, equations.structure.lo, null, 0),
    gate(C.A6!, commands.answerRecall.n, commands.answerRecall.value, commands.answerRecall.lo, null, 0),
    gate(C.A7!, commands.lockRecall.n, commands.lockRecall.value, commands.lockRecall.lo, null, 0),
    gate(C.A8!, fa.n, fa.value, null, fa.upper95, fa.k),
    gate(C.A9!, crossed.length, crossed.length === 0 ? null : crossedOutActivated / crossed.length, null, null, crossedOutActivated),
    gate(C.A10!, struck, text.crossedOutLeak.value, null, upperBound(leaked, struck), leaked),
    // A11: a writing style or content tag that collapses is reported at gate 1 and blocks gate 2.
    { id: 'A11', metric: 'no stratum below 0.75 character accuracy (10 or more lines)', n: strata.size, value: warnings.length, bound: null,
      gate1: 'pass' as const, gate2: warnings.length > 0 ? 'fail' as const : 'pass' as const },
    gate(C.A12!, studentErrors, studentErrors === 0 ? null : corrected / studentErrors, null, null, corrected),
    gate(C.A13!, eqs, eqs === 0 ? null : m.silent / eqs, null, upperBound(m.silent, eqs), m.silent),
  ];
  const adjudicated = items.filter((x) => x.adjudicated === true).length;
  return { counts: { items: items.length, textLines: lines, equations: eqs, inkAmbiguous, adjudicated, noOutput, flagged }, text, equations, meaning, commands, strata: out, warnings, gates };
}

function statement(claim: Claim, split: 'dev' | 'heldout', writers: number, sessions: number): string {
  if (split === 'dev') return 'development items: for tuning and diagnosis only, never acceptance evidence';
  if (claim === 'owner') return `these results apply only to the owner's handwriting, on ${sessions} held-out session(s) written after development; development also used the owner's handwriting, so they say nothing about any other writer`;
  return `these results apply to ${writers} writers who wrote nothing used in development; each gate shows the weakest of them; they do not establish accuracy for any other writer`;
}

export function scoreAcceptance(file: AcceptanceFile, outs: OutputsFile, o: ScoreOptions): AcceptanceReport {
  const refused: string[] = [...itemsProblems(file)];
  if (outs?.schema !== OUTPUTS_SCHEMA || !Array.isArray(outs.outputs) || !/^[0-9a-f]{64}$/.test(outs.configHash ?? '')) refused.push(`outputs: not an ${OUTPUTS_SCHEMA} file with a SHA-256 configHash`);
  else if (outs.outputs.some((x) => x?.flagged !== undefined && typeof x.flagged !== 'boolean')) refused.push('outputs: flagged must be true or false');
  if (file.synthetic && o.evidence.kind === 'measured') refused.push('synthetic items cannot give a measured result');
  if (file.synthetic === false && o.evidence.kind !== 'measured') refused.push('real items need the owner authorization record (measured evidence)');
  let banner = '';
  try { banner = evidenceBanner(file.synthetic ? { kind: 'simulated' } : o.evidence); } catch (e) { refused.push((e as Error).message); }
  if (o.split === 'dev') banner = `DEVELOPMENT DATA, NOT ACCEPTANCE EVIDENCE. ${banner}`;
  const claim: Claim = o.claim ?? 'owner';
  if (claim !== 'owner' && claim !== 'cross-writer') refused.push('claim must be owner or cross-writer');
  const picked = refused.length === 0 ? claimItems(file.items, o.split, claim) : { items: [], writers: [], excluded: 0, problem: null };
  if (picked.problem !== null) refused.push(picked.problem);
  let sealHex: string | null = null;
  if (refused.length === 0 && o.split === 'heldout') {
    for (const x of file.items) if (x.split === 'heldout') { const gp = groundTruthProblem(x); if (gp !== null) refused.push(`item ${x.id}: ${gp}`); }
    refused.push(...separationProblems(file.items));
    for (const id of o.committed === undefined ? [] : committedRepeats(file.items, o.committed)) refused.push(`item ${id}: repeats committed synthetic text, which every agent knows: write held-out content in your own words`);
    sealHex = seal(file.items);
    if (o.sealHex !== sealHex) refused.push('the held-out ground truth does not match the recorded seal (missing seal, or edited after sealing)');
    const sp = spentProblem(sealHex, outs.configHash, o.log ?? []);
    if (sp !== null) refused.push(sp);
  }
  const byId = new Map((refused.length === 0 ? outs.outputs : []).map((x) => [x.id, x] as const));
  if (refused.length === 0) for (const x of picked.items) if (!byId.has(x.id)) refused.push(`item ${x.id}: no output (a missing output is recorded as null, never left out)`);
  if (refused.length > 0) {
    return { banner, split: o.split, scope: null, seal: sealHex, refused, counts: { items: 0, textLines: 0, equations: 0, inkAmbiguous: 0, adjudicated: 0, noOutput: 0, flagged: 0 },
      text: null, equations: null, meaning: null, commands: null, strata: {}, warnings: [], gates: [], perWriter: null };
  }
  const pooled = scoreItems(picked.items, byId);
  let gates = pooled.gates, warnings = pooled.warnings, perWriter: WriterGates[] | null = null;
  if (claim === 'cross-writer') {
    const per = picked.writers.map((w) => { const xs = picked.items.filter((x) => writerOf(x) === w); const r = scoreItems(xs, byId); return { writer: w, items: xs.length, gates: r.gates, warnings: r.warnings }; });
    gates = weakest(per.map((w) => w.gates));
    warnings = per.flatMap((w) => w.warnings.map((s) => `${w.writer}: ${s}`));
    perWriter = per.map(({ writer, items, gates: g }) => ({ writer, items, gates: g }));
  }
  const sessions = new Set(picked.items.map((x) => x.session)).size;
  const scope: ClaimScope = { claim, writers: picked.writers.length, sessions, scoredItems: picked.items.length, excludedItems: picked.excluded, statement: statement(claim, o.split, picked.writers.length, sessions) };
  return { banner, split: o.split, scope, seal: sealHex, refused, ...pooled, warnings, gates, perWriter };
}
