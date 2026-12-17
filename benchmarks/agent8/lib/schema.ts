// Agent 8 recognition benchmark: data formats and strict validators for ground truth and
// candidate predictions. Pure. All inputs are treated as untrusted and validated before scoring.

export const CATEGORIES = [
  'text-question', 'multi-line', 'algebra', 'fractions', 'functions', 'trigonometry', 'calculus', 'physics',
  'scientific-notation', 'unit-conversion', 'biology', 'punnett', 'graph-labels', 'diagram-labels', 'tables',
  'mixed-page', 'corrections', 'ambiguity', 'unsupported',
] as const;
export type Category = (typeof CATEGORIES)[number];

/** Region classes. A recognizer's region label is compared with this. */
export const REGION_KINDS = ['text', 'math', 'table', 'diagram', 'graph', 'label', 'annotation', 'correction'] as const;
export type RegionKind = (typeof REGION_KINDS)[number];

/** What the pipeline should do with a reading. Proposed policy: UNCERTAINTY-STRATEGY.md. */
export const DECISIONS = ['accept', 'clarify', 'reprocess', 'mark-incomplete', 'suppress'] as const;
export type Decision = (typeof DECISIONS)[number];

/** 'exact': the reading must be character/token exact to be usable (maths, units, commands, variables).
 *  'tolerant': small errors are acceptable if flagged (prose questions, labels used only for context). */
export type Requirement = 'exact' | 'tolerant';

export interface GroundTruthItem {
  readonly id: string;
  readonly page: string;
  readonly category: Category;
  readonly region: RegionKind;
  /** How 'reference' is encoded: plain text, LaTeX, or a table (rows by "\n", cells by " | "). */
  readonly encoding: 'text' | 'latex' | 'table';
  readonly reference: string;
  /** Expected structured representation (free-form but deterministic), for consumers such as Agents 2 and 3. */
  readonly structure?: unknown;
  readonly requirement: Requirement;
  readonly expectedDecision: Decision;
  /** Other readings a careful human would consider plausible for this handwriting (ambiguity cases). */
  readonly alternatives?: readonly string[];
  /** The notation is outside what any candidate is expected to read; the correct behaviour is to say so. */
  readonly unsupported?: boolean;
  readonly scoreUnits?: boolean;
  readonly tags?: readonly string[];
  readonly note?: string;
}

export interface SyntheticPage { readonly id: string; readonly description: string; readonly layout: string }

export interface Corpus {
  readonly meta: { readonly name: string; readonly version: string; readonly synthetic: true; readonly notice: string };
  readonly pages: readonly SyntheticPage[];
  readonly items: readonly GroundTruthItem[];
}

export interface Alternative { readonly content: string; readonly confidence: number }

export interface Prediction {
  readonly id: string;
  readonly hypothesis: string | null;
  readonly confidence: number | null;
  readonly region?: RegionKind;
  readonly alternatives?: readonly Alternative[];
  readonly decision?: Decision;
}

export interface PageStatus { readonly page: string; readonly status: 'complete' | 'partial' }

export interface PredictionSet {
  readonly meta: {
    readonly name: string;
    /** 'synthetic-validation' = hand- or script-made predictions to test the scorer. NEVER a model result. */
    readonly source: 'synthetic-validation' | 'model-output';
    readonly modelInference: boolean;
    readonly description: string;
    readonly model?: string;
  };
  readonly pages: readonly PageStatus[];
  readonly predictions: readonly Prediction[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown, max = 10_000): v is string => typeof v === 'string' && v.length <= max;
const isUnit = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

export function validateCorpus(v: unknown): string[] {
  const errs: string[] = [];
  if (!isRecord(v) || !isRecord(v.meta) || v.meta.synthetic !== true) return ['corpus: meta.synthetic must be true'];
  if (!Array.isArray(v.pages) || !Array.isArray(v.items)) return ['corpus: pages and items must be arrays'];
  const pages = new Set<string>();
  for (const p of v.pages) { if (!isRecord(p) || !isStr(p.id, 64)) errs.push('corpus: bad page'); else pages.add(p.id); }
  const ids = new Set<string>();
  v.items.forEach((it: unknown, i: number) => {
    const at = `item[${i}]`;
    if (!isRecord(it)) { errs.push(`${at}: not an object`); return; }
    if (!isStr(it.id, 64) || it.id.length === 0) errs.push(`${at}: id`);
    else if (ids.has(it.id)) errs.push(`${at}: duplicate id ${it.id}`); else ids.add(it.id);
    if (!isStr(it.page) || !pages.has(it.page)) errs.push(`${at}: unknown page`);
    if (!(CATEGORIES as readonly string[]).includes(it.category as string)) errs.push(`${at}: category`);
    if (!(REGION_KINDS as readonly string[]).includes(it.region as string)) errs.push(`${at}: region`);
    if (!['text', 'latex', 'table'].includes(it.encoding as string)) errs.push(`${at}: encoding`);
    if (!isStr(it.reference) || it.reference.length === 0) errs.push(`${at}: reference`);
    if (!['exact', 'tolerant'].includes(it.requirement as string)) errs.push(`${at}: requirement`);
    if (!(DECISIONS as readonly string[]).includes(it.expectedDecision as string)) errs.push(`${at}: expectedDecision`);
    if (it.alternatives !== undefined && !(Array.isArray(it.alternatives) && it.alternatives.every((a) => isStr(a)))) errs.push(`${at}: alternatives`);
  });
  return errs;
}

export interface CleanPredictions {
  readonly byId: ReadonlyMap<string, Prediction>;
  readonly pageStatus: ReadonlyMap<string, 'complete' | 'partial'>;
  /** Problems with the candidate output itself (reported, never silently fixed). */
  readonly problems: readonly string[];
}

/** Validates a prediction set against a corpus. Invalid entries are dropped AND reported. */
export function cleanPredictions(corpus: Corpus, v: unknown): CleanPredictions {
  const problems: string[] = [];
  const byId = new Map<string, Prediction>();
  const pageStatus = new Map<string, 'complete' | 'partial'>();
  if (!isRecord(v) || !isRecord(v.meta) || !Array.isArray(v.predictions) || !Array.isArray(v.pages)) {
    return { byId, pageStatus, problems: ['prediction set: malformed top level'] };
  }
  const known = new Set(corpus.items.map((i) => i.id));
  for (const p of v.pages) {
    if (isRecord(p) && isStr(p.page) && (p.status === 'complete' || p.status === 'partial')) pageStatus.set(p.page, p.status);
    else problems.push('page status: malformed entry');
  }
  for (const raw of v.predictions) {
    if (!isRecord(raw) || !isStr(raw.id, 64)) { problems.push('prediction: malformed entry'); continue; }
    if (!known.has(raw.id)) { problems.push(`prediction ${raw.id}: unknown id`); continue; }
    if (byId.has(raw.id)) { problems.push(`prediction ${raw.id}: duplicate`); continue; }
    if (!(raw.hypothesis === null || isStr(raw.hypothesis, 100_000))) { problems.push(`prediction ${raw.id}: hypothesis not a string`); continue; }
    let confidence: number | null = null;
    if (raw.confidence !== null && raw.confidence !== undefined) {
      if (isUnit(raw.confidence)) confidence = raw.confidence; else problems.push(`prediction ${raw.id}: confidence outside [0,1] ignored`);
    }
    const region = (REGION_KINDS as readonly string[]).includes(raw.region as string) ? (raw.region as RegionKind) : undefined;
    if (raw.region !== undefined && region === undefined) problems.push(`prediction ${raw.id}: unknown region label`);
    const decision = (DECISIONS as readonly string[]).includes(raw.decision as string) ? (raw.decision as Decision) : undefined;
    if (raw.decision !== undefined && decision === undefined) problems.push(`prediction ${raw.id}: unknown decision`);
    const alternatives = Array.isArray(raw.alternatives)
      ? raw.alternatives.filter((a): a is Alternative => isRecord(a) && isStr(a.content) && isUnit(a.confidence)).slice(0, 10)
      : undefined;
    byId.set(raw.id, { id: raw.id, hypothesis: raw.hypothesis as string | null, confidence, region, alternatives, decision });
  }
  return { byId, pageStatus, problems };
}
