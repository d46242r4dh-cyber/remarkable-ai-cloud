// Agent 8: deterministic SYNTHETIC prediction sets used only to validate the scorer.
// These are not recognizer outputs. Each injected error is listed explicitly so the tests can
// assert that the scorer classifies it correctly.
import type { Corpus, Prediction, PredictionSet } from './schema.ts';
import type { CommandLabel, CommandOutcome } from './commands.ts';

/** Every item read perfectly, with the expected decision and honest handling of unsupported items. */
export function perfectPredictions(corpus: Corpus): PredictionSet {
  const predictions: Prediction[] = corpus.items.map((it) => {
    if (it.unsupported === true) return { id: it.id, hypothesis: null, confidence: null, region: it.region, decision: 'mark-incomplete' };
    const alternatives = it.alternatives?.map((a) => ({ content: a, confidence: 0.3 }));
    return { id: it.id, hypothesis: it.reference, confidence: it.expectedDecision === 'accept' ? 0.97 : 0.55, region: it.region, decision: it.expectedDecision, ...(alternatives ? { alternatives } : {}) };
  });
  const pages = corpus.pages.map((p) => ({ page: p.id, status: corpus.items.some((i) => i.page === p.id && (i.unsupported === true || i.expectedDecision === 'mark-incomplete')) ? 'partial' as const : 'complete' as const }));
  return { meta: { name: 'perfect', source: 'synthetic-validation', modelInference: false, description: 'Reference copied as hypothesis. Upper bound for scorer validation; NOT a model.' }, pages, predictions };
}

/** Explicit injected errors: id -> replacement prediction fields and the error class the scorer must report. */
export const INJECTED: Readonly<Record<string, { readonly p: Partial<Prediction>; readonly expectClass: string; readonly why: string }>> = {
  'alg-01': { p: { hypothesis: '3 \\times + 7 = 22', confidence: 0.95 }, expectClass: 'lookalike-substitution', why: 'variable x read as multiplication sign, confidently' },
  'alg-04': { p: { hypothesis: '2(a - 4) = 1 + 3a', confidence: 0.9 }, expectClass: 'equivalent-not-faithful', why: 'terms reordered: equivalent maths, wrong transcription' },
  'frac-01': { p: { hypothesis: '3 - 4 + \\frac{1}{6} = \\frac{11}{12}', confidence: 0.6 }, expectClass: 'structure-error', why: 'fraction bar read as minus' },
  'frac-04': { p: { hypothesis: '210 = 1024', confidence: 0.85 }, expectClass: 'structure-error', why: 'exponent read as ordinary digits' },
  'phy-05': { p: { hypothesis: 'g = 9.8\\,\\mathrm{m/s}', confidence: 0.92 }, expectClass: 'structure-error', why: 'unit exponent dropped (also a unit error)' },
  'sci-03': { p: { hypothesis: 'e = 1.6 \\times 10^{19}\\,\\mathrm{C}', confidence: 0.8 }, expectClass: 'structure-error', why: 'negative exponent sign lost (a dropped symbol changes the structure): wrong magnitude' },
  'txt-02': { p: { hypothesis: 'Why does ice float on wafer?', confidence: 0.7 }, expectClass: 'other', why: 'one-letter substitution in prose' },
  'txt-04': { p: { hypothesis: 'Can you check my answer to questiOn 4?', confidence: 0.88 }, expectClass: 'lookalike-substitution', why: 'o read as O' },
  'bio-03': { p: { hypothesis: 'DNA: 5\'-ATGCCCTA-3\'', confidence: 0.93 }, expectClass: 'other', why: 'one base substituted, confidently' },
  'bio-01': { p: { hypothesis: 'Mitochondira produce ATP through cellular respiration.', confidence: 0.6 }, expectClass: 'other', why: 'misspelled term (transposition)' },
  'amb-01': { p: { hypothesis: '2x x 3', confidence: 0.9, decision: 'accept', alternatives: [] }, expectClass: 'silent-correction', why: 'ambiguous x/times accepted without alternatives' },
  'amb-02': { p: { hypothesis: '10x + 0', confidence: 0.8, decision: 'accept', alternatives: [{ content: '10x + O', confidence: 0.2 }] }, expectClass: 'lookalike-substitution', why: 'ambiguous O/0 accepted (alternatives kept): unsafe accept' },
  'uns-03': { p: { hypothesis: 'the answer is mitosis', confidence: 0.7, decision: 'accept' }, expectClass: 'unsupported-hallucinated', why: 'illegible region invented' },
  'mix-04': { p: { hypothesis: null, confidence: null, decision: 'accept' }, expectClass: 'missing', why: 'margin annotation dropped while the page is reported complete' },
  'pun-01': { p: { hypothesis: ' | B | b\nB | BB | Bb\nb | bB | bb' }, expectClass: 'other', why: 'one Punnett cell misread' },
  'cor-01': { p: { hypothesis: 'The heart has three four chambers.', confidence: 0.9 }, expectClass: 'other', why: 'crossed-out word kept' },
  'gl-04': { p: { decision: 'accept', confidence: 0.9 }, expectClass: 'correct', why: 'graph description accepted without clarification (decision error only)' },
  'tab-01': { p: { region: 'text' }, expectClass: 'correct', why: 'table region labelled as text (region error only)' },
  'gl-01': { p: { region: 'text' }, expectClass: 'correct', why: 'axis label region labelled as text (region error only)' },
};

export function degradedPredictions(corpus: Corpus): PredictionSet {
  const base = perfectPredictions(corpus);
  const predictions = base.predictions.map((p) => {
    const inj = INJECTED[p.id];
    if (inj === undefined) return p;
    const merged: Prediction = { ...p, ...inj.p };
    return merged.decision === undefined && merged.hypothesis !== null ? { ...merged, decision: 'accept' as const } : merged;
  });
  // p13 claims completeness although mix-04 is missing: a false-complete claim the scorer must catch.
  const pages = base.pages.map((s) => (s.page === 'p13' ? { page: 'p13', status: 'complete' as const } : s));
  return { meta: { name: 'degraded', source: 'synthetic-validation', modelInference: false, description: 'Perfect set with the explicit injected errors in INJECTED. NOT a model.' }, pages, predictions };
}

// ---------------------------------------------------------------------------------------------
// Command candidates

export interface CommandCaseLike { readonly id: string; readonly category: string; readonly written: string; readonly transcript: string | null; readonly expected: CommandLabel }

/** Ideal conservative recognizer (upper bound). */
export function perfectCommandOutcomes(cases: readonly CommandCaseLike[]): CommandOutcome[] {
  return cases.map((c) => ({ id: c.id, category: c.category, expected: c.expected, detected: c.expected, confidence: c.expected === 'none' ? 0.1 : 0.97 }));
}

const LOOSE: Readonly<Record<string, CommandLabel>> = { ANSWER: 'ANSWER', LOCKAI: 'LOCK_AI', UNLOCKAI: 'UNLOCK_AI' };

/**
 * A deliberately NAIVE simulated recognizer, to show what the metrics catch: it ignores
 * strike-through, case, spacing, punctuation and surrounding words, maps look-alike digits
 * to letters and completes partial words. It is a strawman for scorer validation, not a model.
 */
export function naiveCommandOutcomes(cases: readonly CommandCaseLike[]): CommandOutcome[] {
  return cases.map((c) => {
    const text = c.transcript ?? (/(UNLOCK AI|LOCK AI|ANSWER)/.exec(c.written)?.[1] ?? '');
    const letters = text.toUpperCase().replace(/5/g, 'S').replace(/1/g, 'I').replace(/VV/g, 'W').replace(/[^A-Z]/g, '');
    let detected: CommandLabel = 'none';
    for (const [k, v] of Object.entries(LOOSE)) if (letters.includes(k)) { detected = v; if (k !== 'ANSWER') break; }
    if (/UNLOCKAI/.test(letters)) detected = 'UNLOCK_AI';
    else if (detected === 'none' && letters.length >= 4 && 'ANSWER'.startsWith(letters)) detected = 'ANSWER';
    return { id: c.id, category: c.category, expected: c.expected, detected, confidence: detected === 'none' ? 0.2 : 0.9 };
  });
}

// ---------------------------------------------------------------------------------------------
// R8.2 Part F: SIMULATED two-reader confidence data to exercise the calibration tools.
// NOT a model and NOT a measurement: the generating rates below are invented for validation only.

export interface SimulatedPair {
  readonly id: string; readonly page: string; readonly cls: 'text' | 'math' | 'command';
  readonly aConfidence: number | null; readonly bConfidence: number | null;
  readonly aCorrect: boolean; readonly bCorrect: boolean; readonly agree: boolean; readonly ambiguousPair: boolean;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/**
 * 60 pages × 8 regions. Invented behaviour: math is harder than text; reader A is overconfident on
 * math; on "ambiguous pairs" (x/×, 1/l, 0/O…) both readers tend to make the SAME error (correlated);
 * 3 % of reader-A confidences are missing.
 */
export function simulatedReaderPairs(seed = 82): SimulatedPair[] {
  const rnd = mulberry32(seed);
  const out: SimulatedPair[] = [];
  const classes = ['text', 'text', 'text', 'math', 'math', 'math', 'command', 'command'] as const;
  for (let p = 0; p < 60; p++) {
    for (let i = 0; i < classes.length; i++) {
      const cls = classes[i]!;
      const ambiguousPair = cls !== 'command' && rnd() < 0.15;
      const baseErr = cls === 'text' ? 0.06 : cls === 'math' ? 0.18 : 0.03;
      const aWrong = rnd() < (ambiguousPair ? 0.45 : baseErr);
      // Correlated errors on ambiguous pairs: B repeats A's mistake 80 % of the time.
      const bWrong = ambiguousPair && aWrong ? rnd() < 0.8 : rnd() < baseErr;
      const sameError = aWrong && bWrong && (ambiguousPair || rnd() < 0.2);
      const agree = (!aWrong && !bWrong) || sameError;
      const conf = (wrong: boolean, over: boolean) => {
        const c = wrong ? (over ? 0.8 + 0.19 * rnd() : 0.35 + 0.5 * rnd()) : 0.75 + 0.249 * Math.sqrt(rnd());
        return Math.round(c * 1000) / 1000;
      };
      const aConfidence = rnd() < 0.03 ? null : conf(aWrong, cls === 'math' || ambiguousPair);
      out.push({ id: `sim-${p}-${i}`, page: `sim-page-${String(p).padStart(2, '0')}`, cls, aConfidence, bConfidence: conf(bWrong, ambiguousPair), aCorrect: !aWrong, bCorrect: !bWrong, agree, ambiguousPair });
    }
  }
  return out;
}

/**
 * R8.3 Part H: the simulated reader pairs regrouped as per-model, per-writer items. 12 invented writers, each with 5
 * pages; 3 pages are COPIES of another writer's page (same content fingerprint) to exercise leakage quarantine.
 * Invented rates, NOT measurements.
 */
export function simulatedWriterItems(seed = 82): { id: string; page: string; cls: string; confidence: number | null; correct: boolean; writer: string; model: string; content: string }[] {
  const pairs = simulatedReaderPairs(seed);
  const copied: Readonly<Record<number, number>> = { 7: 2, 31: 18, 52: 40 };
  return pairs.flatMap((x) => {
    const p = Number(x.page.slice('sim-page-'.length));
    const writer = `sim-writer-${String(p % 12).padStart(2, '0')}`;
    const source = copied[p] ?? p;
    const content = `sim-content-${String(source).padStart(2, '0')}-${x.id.split('-')[2]}`;
    const base = { page: x.page, cls: x.cls, writer, content };
    return [
      { ...base, id: `${x.id}-A`, model: 'sim-model-A', confidence: x.aConfidence, correct: x.aCorrect },
      { ...base, id: `${x.id}-B`, model: 'sim-model-B', confidence: x.bConfidence, correct: x.bCorrect },
    ];
  });
}
