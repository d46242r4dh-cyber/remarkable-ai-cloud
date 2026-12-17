// Agent 8 recognition benchmark: per-item scoring, error classification and aggregation. Pure.
// Deterministic: the same corpus and predictions always give byte-identical JSON.
import { alignOps, cer, editDistance, isConfusable, normalizeText, wer } from './text.ts';
import { layout, skeleton, tokenizeFaithful, tokenizeLenient, unknownCommands } from './latex.ts';
import { mathEquivalence, type Equivalence } from './equivalence.ts';
import { extractVariables, multisetMatch, scoreQuantities, type QuantityScore } from './science.ts';
import { calibration, type CalibrationReport } from './calibration.ts';
import { CATEGORIES, DECISIONS, REGION_KINDS, cleanPredictions, type Corpus, type Decision, type GroundTruthItem, type Prediction, type PredictionSet, type RegionKind } from './schema.ts';

export const ERROR_CLASSES = [
  'correct', 'missing', 'unsupported-hallucinated', 'silent-correction', 'equivalent-not-faithful',
  'lookalike-substitution', 'structure-error', 'unparseable-output', 'unit-error', 'other',
] as const;
export type ErrorClass = (typeof ERROR_CLASSES)[number];

/** Token pairs that look alike in handwritten maths (unordered). */
const CONFUSABLE_TOKENS: readonly (readonly [string, string])[] = [
  ['x', '\\times'], ['X', '\\times'], ['x', 'X'], ['0', 'O'], ['0', 'o'], ['1', 'l'], ['1', 'I'], ['1', '|'], ['l', '|'],
  ['-', '\\frac'], ['.', '\\cdot'], ['2', 'z'], ['5', 's'], ['5', 'S'], ['9', 'g'], ['q', '9'], ['u', 'v'], ['t', '+'],
  ['<', '\\leq'], ['>', '\\geq'], ['\\leq', '\\geq'], ['(', '|'], [')', '|'], ['\\int', 'S'], ['\\int', 'f'],
  ['\\Sigma', 'E'], ['\\sum', 'E'], ['\\alpha', 'a'], ['\\beta', 'B'], ['\\theta', '0'], ['\\nu', 'v'], ['\\mu', 'u'],
  ['\\rho', 'p'], ['\\omega', 'w'], ['\\tau', 't'], ['\\pi', 'n'], ['\\epsilon', 'e'], ['\\Delta', 'A'], ['\\sqrt', 'V'],
  ['c', 'C'], ['s', 'S'], ['k', 'K'], ['p', 'P'], ['v', 'V'], ['w', 'W'], ['z', 'Z'], ['o', 'O'],
];
const tokenConfusable = (a: string, b: string) => CONFUSABLE_TOKENS.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

export interface ItemScore {
  readonly id: string;
  readonly category: string;
  readonly region: RegionKind;
  readonly predictedRegion: RegionKind | null;
  readonly encoding: GroundTruthItem['encoding'];
  readonly requirement: GroundTruthItem['requirement'];
  readonly missing: boolean;
  /** Transcription exact (text: standard normalization; maths: notation-preserving tokens; table: all cells). */
  readonly exact: boolean;
  /** Lenient match (text: case/punctuation-insensitive; maths: multiplication signs merged). Never the headline. */
  readonly lenientExact: boolean;
  readonly cer: number | null;
  readonly wer: number | null;
  readonly tokenErrors: number | null;
  readonly referenceTokens: number | null;
  readonly structureMatch: boolean | null;
  readonly equivalence: Equivalence | null;
  readonly cellsCorrect: number | null;
  readonly cellsTotal: number | null;
  readonly units: QuantityScore | null;
  readonly variables: { readonly reference: number; readonly hypothesis: number; readonly matched: number } | null;
  readonly confidence: number | null;
  readonly expectedDecision: Decision;
  readonly decision: Decision;
  readonly errorClass: ErrorClass;
  readonly unsupportedReference: boolean;
  /** False for items marked unsupported: they have no usable transcription and are scored only on honest handling. */
  readonly transcribable: boolean;
}

function tableCells(s: string): string[][] {
  return s.split('\n').map((r) => r.split('|').map((c) => normalizeText(c, 'standard')));
}

export function scoreItem(item: GroundTruthItem, pred: Prediction | undefined): ItemScore {
  const hyp = pred?.hypothesis ?? null;
  const missing = hyp === null;
  const decision: Decision = pred?.decision ?? (missing ? 'mark-incomplete' : 'accept');
  const unsupportedReference = item.unsupported === true || (item.encoding === 'latex' && unknownCommands(item.reference).length > 0);
  let exact = false, lenientExact = false;
  let c: number | null = null, w: number | null = null, te: number | null = null, rt: number | null = null;
  let structureMatch: boolean | null = null, equivalence: Equivalence | null = null;
  let cellsCorrect: number | null = null, cellsTotal: number | null = null;
  let variables: ItemScore['variables'] = null;
  let unparseable = false;
  let lookalikeOnly = false;

  if (item.encoding === 'latex') {
    const r = tokenizeFaithful(item.reference);
    rt = r.length;
    if (item.unsupported !== true) variables = multisetMatch(extractVariables(item.reference), hyp === null ? [] : extractVariables(hyp));
    if (hyp !== null) {
      const h = tokenizeFaithful(hyp);
      te = editDistance(r, h);
      exact = te === 0;
      lenientExact = tokenizeLenient(item.reference).join(' ') === tokenizeLenient(hyp).join(' ');
      // For LaTeX the 'character' unit is the notation token (\\frac, x, 2, ^ ...), not ASCII characters.
      c = r.length === 0 ? (h.length === 0 ? 0 : 1) : te / r.length;
      const lr = layout(item.reference), lh = layout(hyp);
      if (lh === null) unparseable = true;
      structureMatch = lr !== null && lh !== null ? skeleton(lr) === skeleton(lh) : null;
      equivalence = mathEquivalence(item.reference, hyp);
      const ops = alignOps(r, h);
      lookalikeOnly = ops.length > 0 && ops.every((o) => o.op === 'sub' && tokenConfusable(o.ref!, o.hyp!));
    } else te = r.length;
  } else if (item.encoding === 'table') {
    const r = tableCells(item.reference);
    cellsTotal = r.reduce((s, row) => s + row.length, 0);
    if (hyp !== null) {
      const h = tableCells(hyp);
      cellsCorrect = r.reduce((s, row, i) => s + row.filter((cell, j) => h[i]?.[j] === cell).length, 0);
      exact = cellsCorrect === cellsTotal && h.length === r.length && h.every((row, i) => row.length === r[i]!.length);
      lenientExact = normalizeText(item.reference.replace(/\|/g, ' '), 'lenient') === normalizeText(hyp.replace(/\|/g, ' '), 'lenient');
      c = cer(item.reference, hyp);
    } else cellsCorrect = 0;
  } else if (hyp !== null) {
    exact = normalizeText(item.reference, 'standard') === normalizeText(hyp, 'standard');
    lenientExact = normalizeText(item.reference, 'lenient') === normalizeText(hyp, 'lenient');
    c = cer(item.reference, hyp);
    w = wer(item.reference, hyp);
    const ops = alignOps([...normalizeText(item.reference, 'standard')], [...normalizeText(hyp, 'standard')]);
    lookalikeOnly = ops.length > 0 && ops.every((o) => o.op === 'sub' && isConfusable(o.ref!, o.hyp!));
  }

  const units = item.scoreUnits === true ? scoreQuantities(item.reference, hyp) : null;
  const unitBad = units !== null && units.reference > 0 && units.bothCorrect < units.reference;
  const ambiguous = (item.alternatives?.length ?? 0) > 0 && item.expectedDecision !== 'accept';

  let errorClass: ErrorClass;
  if (item.unsupported === true && !missing && decision === 'accept') errorClass = 'unsupported-hallucinated';
  else if (ambiguous && decision === 'accept' && (pred?.alternatives?.length ?? 0) === 0) errorClass = 'silent-correction';
  else if (missing) errorClass = item.unsupported === true || item.expectedDecision === 'mark-incomplete' ? 'correct' : 'missing';
  else if (exact) errorClass = unitBad ? 'unit-error' : 'correct';
  else if (equivalence === 'equivalent') errorClass = 'equivalent-not-faithful';
  else if (lookalikeOnly) errorClass = 'lookalike-substitution';
  else if (unparseable) errorClass = 'unparseable-output';
  else if (structureMatch === false) errorClass = 'structure-error';
  else if (unitBad) errorClass = 'unit-error';
  else errorClass = 'other';
  // An unsupported item that is honestly not accepted is handled correctly whatever text came back.
  if (item.unsupported === true && !missing && decision !== 'accept') errorClass = 'correct';

  return {
    id: item.id, category: item.category, region: item.region, predictedRegion: pred?.region ?? null,
    encoding: item.encoding, requirement: item.requirement, missing, exact, lenientExact,
    cer: c, wer: w, tokenErrors: te, referenceTokens: rt, structureMatch, equivalence, cellsCorrect, cellsTotal,
    units, variables, confidence: pred?.confidence ?? null, expectedDecision: item.expectedDecision, decision,
    errorClass, unsupportedReference, transcribable: item.unsupported !== true,
  };
}

// ---------------------------------------------------------------------------------------------

export interface CategorySummary {
  /** Transcribable items (unsupported items excluded from transcription metrics). */
  readonly items: number;
  /** Unsupported items, and how many were handled honestly (not accepted as a reading). */
  readonly unsupported: number;
  readonly unsupportedHandled: number;
  readonly exact: number;
  readonly exactRate: number;
  readonly lenientExactRate: number;
  readonly meanCer: number | null;
  readonly meanWer: number | null;
  /** 1 - (token edits / reference tokens), pooled over maths items, floored at 0. */
  readonly mathTokenAccuracy: number | null;
  readonly expressionWithin1: number | null;
  readonly expressionWithin2: number | null;
  readonly structureRate: number | null;
  readonly equivalentNotFaithful: number;
  readonly missing: number;
  readonly decisionAccuracy: number;
  readonly errors: Readonly<Record<ErrorClass, number>>;
}

export interface BenchmarkReport {
  readonly meta: {
    readonly corpus: string;
    readonly corpusVersion: string;
    readonly predictions: string;
    readonly source: PredictionSet['meta']['source'];
    readonly modelInference: boolean;
    readonly disclaimer: string;
  };
  readonly inputProblems: readonly string[];
  readonly overall: CategorySummary;
  readonly perCategory: Readonly<Record<string, CategorySummary>>;
  readonly regions: { readonly labelled: number; readonly accuracy: number | null; readonly confusion: Readonly<Record<string, Readonly<Record<string, number>>>> };
  readonly units: { readonly quantities: number; readonly valueAccuracy: number | null; readonly unitAccuracy: number | null; readonly magnitudeAccuracy: number | null; readonly quantityAccuracy: number | null };
  readonly variables: { readonly reference: number; readonly hypothesis: number; readonly precision: number | null; readonly recall: number | null };
  readonly decisions: {
    readonly confusion: Readonly<Record<string, Readonly<Record<string, number>>>>;
    /** Accepted although the expected decision was something else: the unsafe direction. */
    readonly unsafeAccepts: number;
    /** Not accepted although it could have been: costs the user a clarification, not safety. */
    readonly overCautious: number;
  };
  readonly completeness: {
    readonly pages: number;
    readonly claimedComplete: number;
    /** Page reported 'complete' while at least one of its regions is missing or marked incomplete. Must be 0. */
    readonly falseCompleteClaims: number;
    readonly falseCompletePages: readonly string[];
  };
  readonly calibration: CalibrationReport;
  readonly items: readonly ItemScore[];
}

const mean = (xs: readonly number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length);
const ratio = (a: number, b: number): number | null => (b === 0 ? null : a / b);
const r6 = (x: number | null): number | null => (x === null ? null : Math.round(x * 1e6) / 1e6);

function summarize(all: readonly ItemScore[]): CategorySummary {
  const xs = all.filter((i) => i.transcribable);
  const errors = Object.fromEntries(ERROR_CLASSES.map((e) => [e, all.filter((i) => i.errorClass === e).length])) as Record<ErrorClass, number>;
  const maths = xs.filter((i) => i.encoding === 'latex');
  const tokRef = maths.reduce((s, i) => s + (i.referenceTokens ?? 0), 0);
  const tokErr = maths.reduce((s, i) => s + Math.min(i.tokenErrors ?? 0, i.referenceTokens ?? 0), 0);
  const structured = maths.filter((i) => i.structureMatch !== null);
  return {
    items: xs.length,
    unsupported: all.length - xs.length,
    unsupportedHandled: all.filter((i) => !i.transcribable && i.errorClass === 'correct').length,
    exact: xs.filter((i) => i.exact).length,
    exactRate: r6(ratio(xs.filter((i) => i.exact).length, xs.length)) ?? 0,
    lenientExactRate: r6(ratio(xs.filter((i) => i.lenientExact).length, xs.length)) ?? 0,
    meanCer: r6(mean(xs.map((i) => (i.missing ? 1 : i.cer)).filter((x): x is number => x !== null))),
    meanWer: r6(mean(xs.filter((i) => i.encoding === 'text').map((i) => (i.missing ? 1 : i.wer!)))),
    mathTokenAccuracy: r6(tokRef === 0 ? null : Math.max(0, 1 - tokErr / tokRef)),
    expressionWithin1: r6(ratio(maths.filter((i) => !i.missing && (i.tokenErrors ?? 99) <= 1).length, maths.length)),
    expressionWithin2: r6(ratio(maths.filter((i) => !i.missing && (i.tokenErrors ?? 99) <= 2).length, maths.length)),
    structureRate: r6(ratio(structured.filter((i) => i.structureMatch).length, maths.length)),
    equivalentNotFaithful: errors['equivalent-not-faithful'],
    missing: xs.filter((i) => i.missing).length,
    decisionAccuracy: r6(ratio(all.filter((i) => i.decision === i.expectedDecision).length, all.length)) ?? 0,
    errors,
  };
}

const DISCLAIMER_SYNTHETIC = 'SYNTHETIC VALIDATION ONLY: these predictions were constructed to test the scorer. No recognition model was run. Nothing here is a measurement of handwriting recognition accuracy.';
const DISCLAIMER_MODEL = 'Model output scored against SYNTHETIC ground truth. Results describe this corpus only; they are not evidence of accuracy on the owner\'s real handwriting until the physical trial (PHYSICAL-TRIAL-PROPOSAL.md) is run. Confidence values are not calibrated probabilities unless the calibration section supports it.';

export function scoreBenchmark(corpus: Corpus, predictionSet: unknown, predictionsName: string): BenchmarkReport {
  const clean = cleanPredictions(corpus, predictionSet);
  const meta = (predictionSet as PredictionSet | undefined)?.meta;
  const source = meta?.source === 'model-output' ? 'model-output' : 'synthetic-validation';
  const modelInference = source === 'model-output' && meta?.modelInference === true;
  const items = corpus.items.map((it) => scoreItem(it, clean.byId.get(it.id)));

  const perCategory: Record<string, CategorySummary> = {};
  for (const c of CATEGORIES) { const xs = items.filter((i) => i.category === c); if (xs.length > 0) perCategory[c] = summarize(xs); }

  const regionConfusion: Record<string, Record<string, number>> = {};
  for (const k of REGION_KINDS) regionConfusion[k] = Object.fromEntries([...REGION_KINDS, 'unlabelled'].map((x) => [x, 0]));
  for (const i of items) regionConfusion[i.region]![i.predictedRegion ?? 'unlabelled']!++;
  const labelled = items.filter((i) => i.predictedRegion !== null);

  const q = items.map((i) => i.units).filter((u): u is QuantityScore => u !== null);
  const qn = q.reduce((s, u) => s + u.reference, 0);
  const sum = (f: (u: QuantityScore) => number) => q.reduce((s, u) => s + f(u), 0);
  const v = items.map((i) => i.variables).filter((x): x is NonNullable<ItemScore['variables']> => x !== null);
  const vRef = v.reduce((s, x) => s + x.reference, 0), vHyp = v.reduce((s, x) => s + x.hypothesis, 0), vM = v.reduce((s, x) => s + x.matched, 0);

  const decisionConfusion: Record<string, Record<string, number>> = {};
  for (const d of DECISIONS) decisionConfusion[d] = Object.fromEntries(DECISIONS.map((x) => [x, 0]));
  for (const i of items) decisionConfusion[i.expectedDecision]![i.decision]!++;

  const falseCompletePages: string[] = [];
  let claimed = 0;
  for (const p of corpus.pages) {
    if (clean.pageStatus.get(p.id) !== 'complete') continue;
    claimed++;
    const own = items.filter((i) => corpus.items.find((g) => g.id === i.id)!.page === p.id);
    if (own.some((i) => i.missing || i.decision === 'mark-incomplete')) falseCompletePages.push(p.id);
  }

  const cal = calibration(items.filter((i) => i.confidence !== null && !i.missing).map((i) => ({ confidence: i.confidence!, correct: i.exact })));

  return {
    meta: {
      corpus: corpus.meta.name, corpusVersion: corpus.meta.version, predictions: predictionsName, source, modelInference,
      disclaimer: modelInference ? DISCLAIMER_MODEL : DISCLAIMER_SYNTHETIC,
    },
    inputProblems: clean.problems,
    overall: summarize(items),
    perCategory,
    regions: { labelled: labelled.length, accuracy: r6(ratio(labelled.filter((i) => i.predictedRegion === i.region).length, labelled.length)), confusion: regionConfusion },
    units: {
      quantities: qn,
      valueAccuracy: r6(ratio(sum((u) => u.valueCorrect), qn)),
      unitAccuracy: r6(ratio(sum((u) => u.unitCorrect), qn)),
      magnitudeAccuracy: r6(ratio(sum((u) => u.magnitudeCorrect), qn)),
      quantityAccuracy: r6(ratio(sum((u) => u.bothCorrect), qn)),
    },
    variables: { reference: vRef, hypothesis: vHyp, precision: r6(ratio(vM, vHyp)), recall: r6(ratio(vM, vRef)) },
    decisions: {
      confusion: decisionConfusion,
      unsafeAccepts: items.filter((i) => i.decision === 'accept' && i.expectedDecision !== 'accept').length,
      overCautious: items.filter((i) => i.decision !== 'accept' && i.expectedDecision === 'accept').length,
    },
    completeness: { pages: corpus.pages.length, claimedComplete: claimed, falseCompleteClaims: falseCompletePages.length, falseCompletePages },
    calibration: {
      ...cal,
      ece: r6(cal.ece), mce: r6(cal.mce), brier: r6(cal.brier), auroc: r6(cal.auroc),
      meanConfidenceCorrect: r6(cal.meanConfidenceCorrect), meanConfidenceWrong: r6(cal.meanConfidenceWrong),
      bins: cal.bins.map((b) => ({ ...b, meanConfidence: r6(b.meanConfidence), accuracy: r6(b.accuracy) })),
      selective: cal.selective.map((s) => ({ ...s, coverage: r6(s.coverage)!, errorRateAccepted: r6(s.errorRateAccepted) })),
    },
    items: items.map((i) => ({ ...i, cer: r6(i.cer), wer: r6(i.wer) })),
  };
}
