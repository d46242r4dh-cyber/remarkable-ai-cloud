// Recognition ensemble (Agent 2, P1c, section A). Routes each region to the region recognizers
// that declare it in their capabilities, compares their candidates, merges agreement, detects
// conflicts and keeps every original candidate. Bounded: region count, candidates per region,
// a per-region timeout, a total deadline and cancellation. It is exposed as an ordinary
// RecognitionProvider, so the existing safe runner (recognizePage) still validates its output.
//
// Nothing here recognizes handwriting by itself, and nothing here measures accuracy. Real
// region recognizers (helper/, Agent 1's local runtime) are future work; tests use mocks.
//
// P1d (section E):
//   - MATERIAL differences never merge: two readings that differ in a digit, a Greek letter, an
//     operator, a sub/superscript marker or a unit token stay separate (a conflict), however
//     similar the rest is ("9.81 m/s²" vs "9.87 m/s²", "μF" vs "mF", "x²" vs "x2").
//   - Per-recognizer confidence CALIBRATION (piecewise-linear maps measured by the benchmark on
//     labelled data; identity by default). Self-reported confidences are not calibrated.
//   - Struck, overlapping and order-uncertain regions are capped below the low-confidence
//     threshold; `selectClarification` picks the ONE most material region to ask about.
import type { BBox, BlockKind, NotebookPage, Stroke } from '../contracts/index.ts';
import type { ProviderBlock, RecognitionProvider, RecognitionProviderInfo } from './provider.ts';
import type { Region, RegionKind, RegionOptions } from './regions.ts';
import { classifyRegions } from './regions.ts';

export interface RegionInput {
  readonly page: Pick<NotebookPage, 'width' | 'height' | 'pageIndex'>;
  readonly region: Region;
  /** Strokes of this region only (page coordinates). */
  readonly strokes: readonly Stroke[];
}

export interface RegionCandidate {
  readonly content: string;
  readonly kind: BlockKind;
  readonly confidence: number;
}

export interface RegionRecognizerInfo extends RecognitionProviderInfo {
  /** Region kinds this recognizer accepts (routing). */
  readonly regionKinds: readonly RegionKind[];
  /** Lower runs first when more candidates are allowed than recognizers exist. */
  readonly priority?: number;
}

export interface RegionRecognizer {
  readonly info: RegionRecognizerInfo;
  recognizeRegion(input: RegionInput, signal: AbortSignal): Promise<readonly RegionCandidate[]>;
}

export interface EnsembleLimits {
  readonly maxRegions: number;
  /** Recognizers consulted per region. */
  readonly maxRecognizersPerRegion: number;
  readonly maxCandidatesPerRecognizer: number;
  readonly regionTimeoutMs: number;
  readonly totalTimeoutMs: number;
  /** Two readings closer than this in confidence, that disagree, are a conflict. */
  readonly conflictMargin: number;
}

/** Calibration of one recognizer: sorted [reported, calibrated] points (piecewise linear, clamped). */
export type CalibrationMap = readonly (readonly [number, number])[];

/** Maps a self-reported confidence through a calibration map (identity when absent or invalid). */
export function calibrate(confidence: number, map: CalibrationMap | undefined): number {
  if (map === undefined || map.length === 0 || !Number.isFinite(confidence)) return confidence;
  const pts = [...map].filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b)).sort((x, y) => x[0] - y[0]);
  if (pts.length === 0) return confidence;
  if (confidence <= pts[0]![0]) return clamp01(pts[0]![1]);
  for (let k = 1; k < pts.length; k++) {
    const [x0, y0] = pts[k - 1]!, [x1, y1] = pts[k]!;
    if (confidence <= x1) return clamp01(x1 === x0 ? y1 : y0 + ((confidence - x0) / (x1 - x0)) * (y1 - y0));
  }
  return clamp01(pts[pts.length - 1]![1]);
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

const GREEK = /[α-ωΑ-Ωϑϕϵµ]|\\(?:alpha|beta|gamma|delta|epsilon|theta|lambda|mu|nu|pi|rho|sigma|tau|phi|omega|Delta|Omega|Sigma|Theta|Lambda|Phi|Pi)\b/g;
const UNIT_TOKEN = /\b(?:[kMGmμunp]?(?:m|g|s|A|K|mol|N|J|W|V|Ω|Pa|Hz|C|F|T|L)|°C?|%)(?:\^?-?\d|[²³])?(?=$|[\s/·*)\],;.])/g;
/**
 * The material content of a reading: digits, Greek letters, operators, script markers and unit
 * tokens (and, for maths, every letter). Readings with different signatures never merge.
 */
export function materialSignature(content: string, kind: BlockKind): string {
  const s = content.normalize('NFKC');
  const digits = (s.match(/\d+(?:[.,]\d+)?/g) ?? []).join('|');
  const greek = (content.match(GREEK) ?? []).join('');
  const ops = (s.replace(/[−–]/g, '-').match(/[=+\-×÷*/^_<>≤≥≠√∫∑]/g) ?? []).join('');
  const scripts = (content.match(/[⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉]/g) ?? []).length;
  const units = (s.match(UNIT_TOKEN) ?? []).join(',');
  const letters = kind === 'math' ? (s.replace(/\\[a-zA-Z]+/g, '').match(/[A-Za-z]/g) ?? []).join('') : '';
  return [digits, greek, ops, String(scripts), units, letters].join('#');
}

export const DEFAULT_ENSEMBLE_LIMITS: EnsembleLimits = Object.freeze({
  maxRegions: 300, maxRecognizersPerRegion: 3, maxCandidatesPerRecognizer: 3, regionTimeoutMs: 20_000, totalTimeoutMs: 120_000, conflictMargin: 0.15,
});

/** Confidence given to a conflicting region: below the low-confidence threshold, so it is flagged and clarified. */
export const CONFLICT_CONFIDENCE = 0.5;
export const UNREADABLE = '[unreadable]';
export const STRUCTURE_PLACEHOLDER: Readonly<Record<'table' | 'graph' | 'diagram', string>> = { table: '[table]', graph: '[graph]', diagram: '[diagram]' };

export interface ScoredReading {
  readonly content: string;
  readonly kind: BlockKind;
  readonly confidence: number;
  /** Recognizers that produced this reading (after normalization). */
  readonly sources: readonly string[];
}

export interface RegionOutcome {
  readonly region: Region;
  /** Every candidate from every recognizer, unmodified (original results are preserved). */
  readonly candidates: readonly { readonly recognizer: string; readonly candidate: RegionCandidate }[];
  readonly chosen: ScoredReading | null;
  readonly alternatives: readonly ScoredReading[];
  readonly conflict: boolean;
  readonly failures: readonly { readonly recognizer: string; readonly reason: 'timeout' | 'error' | 'invalid' }[];
}

export interface EnsembleResult {
  readonly blocks: readonly ProviderBlock[];
  readonly regions: readonly RegionOutcome[];
  /** Regions whose reading is uncertain or conflicting (ask the student, never guess). */
  readonly needsClarification: readonly number[];
}

const SUPERSCRIPT: Readonly<Record<string, string>> = { '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '⁻': '-', '⁺': '+', 'ⁿ': 'n' };
const SUBSCRIPT: Readonly<Record<string, string>> = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '₋': '-', '₊': '+' };
const FUNCTION_NAMES = 'sin|cos|tan|cot|sec|csc|arcsin|arccos|arctan|sinh|cosh|tanh|ln|log|exp|lim|max|min|det';
const ACCENTS = 'vec|hat|bar|dot|ddot|tilde|overline|underline|mathbf|boldsymbol|sqrt';

/**
 * P1f (S8-O1): the maths AGREEMENT key. It removes only presentational differences and KEEPS
 * semantic grouping:
 *   - spacing, \left/\right, thin spaces, \dfrac/\tfrac, multiplication-sign synonyms, minus-sign
 *     synonyms, \lvert/\rvert, the backslash on function names (\sin ≡ sin);
 *   - Unicode scripts become ^{…}/_{…} BEFORE NFKC (NFKC would turn x² into x2);
 *   - a single-token script or accent argument is braced (x^2 ≡ x^{2}, \vec v ≡ \vec{v}, \frac12 ≡ \frac{1}{2}).
 * Every other brace, parenthesis, bar, sign, case and token is kept, so \frac{1}{2}x ≠ \frac{1}{2x},
 * a_{n+1} ≠ a_n+1, \sqrt{x+1} ≠ \sqrt{x}+1, 2^{n+1} ≠ 2^n+1, |x| ≠ x, \vec{v} ≠ v, CO ≠ Co.
 * Two maths readings agree ONLY when their keys are identical; there is no similarity matching.
 */
export function mathKey(content: string): string {
  let s = content.slice(0, 4_000);
  s = s.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺ⁿ]+/g, (m) => `^{${[...m].map((c) => SUPERSCRIPT[c]).join('')}}`)
    .replace(/[₀₁₂₃₄₅₆₇₈₉₋₊]+/g, (m) => `_{${[...m].map((c) => SUBSCRIPT[c]).join('')}}`);
  s = s.normalize('NFKC').replace(/[−–‒]/g, '-').replace(/\\times|×/g, '×').replace(/\\cdot|⋅|·|∙/g, '*') // P1f (S8-O1b): a cross product is never a dot product
    .replace(/\\[dt]frac/g, '\\frac').replace(/\\lvert|\\rvert|\\vert/g, '|').replace(/\\left|\\right|\\[,;:! ]|~/g, '')
    .replace(new RegExp(`\\\\(${FUNCTION_NAMES})(?![A-Za-z])`, 'g'), '$1')
    .replace(/\\le(?![a-zA-Z])/g, '\\leq').replace(/\\ge(?![a-zA-Z])/g, '\\geq').replace(/≤/g, '\\leq').replace(/≥/g, '\\geq').replace(/≠/g, '\\neq')
    // A single token after a command is its argument: \frac12 → \frac{1}{2}, \vec v → \vec{v}.
    .replace(/\\frac\s*([A-Za-z0-9])\s*([A-Za-z0-9])/g, '\\frac{$1}{$2}')
    .replace(new RegExp(`\\\\(${ACCENTS})\\s*([A-Za-z0-9])`, 'g'), '\\$1{$2}')
    .replace(/\s+/g, '');
  // A single-token script is braced: x^2 ≡ x^{2}, a_n ≡ a_{n}, x^\alpha ≡ x^{\alpha}.
  s = s.replace(/([_^])(\\[A-Za-z]+|[A-Za-z0-9])/g, '$1{$2}');
  // Only BETWEEN two numbers is × certainly an ordinary product (3 × 4 ≡ 3·4). Anywhere else it may
  // be a cross product (a × 2b, \vec{a}\times 2\vec{b}; Agent 6 S8-O1c) and stays distinct from a dot.
  return s.replace(/(?<=\d)×(?=\d)/g, '*');
}

const NEGATION = new Set(['not', 'no', 'never', 'none', 'nor', 'non', 'neither', "isn't", "aren't", "wasn't", "doesn't", "don't", "didn't", "won't", "can't", 'cannot', 'without', 'unless']);
function textWords(content: string): string[] {
  return content.slice(0, 4_000).normalize('NFKC').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").split(/\s+/)
    .map((w) => w.replace(/^["'(\[]+|["')\],;:!?]+$|(?<!\d)\.$/g, '')).filter((w) => w.length > 0);
}
const lowerFirst = (w: string) => w.charAt(0).toLowerCase() + w.slice(1);
/**
 * P1f (S8-O2): do two TEXT readings agree? Word by word, never by overall similarity alone:
 *   - the same number of words;
 *   - a word may differ only by (a) capitalization of its first letter, or (b) a one-edit spelling
 *     slip in a word of at least 6 letters that neither adds nor removes a prefix or suffix, adds no
 *     digit and is not a known confusable pair;
 *   - a negation word on either side, a changed digit or symbol, a changed case beyond the first
 *     letter (CO vs Co, mW vs MW) or an added prefix/suffix (ir-reversible, de-nitrification) never agrees.
 */
export function textAgree(a: string, b: string): boolean {
  const wa = textWords(a), wb = textWords(b);
  if (wa.length !== wb.length || wa.length === 0) return false;
  for (let i = 0; i < wa.length; i++) {
    const x = lowerFirst(wa[i]!), y = lowerFirst(wb[i]!);
    if (x === y) continue;
    const lx = x.toLowerCase(), ly = y.toLowerCase();
    if (NEGATION.has(lx) || NEGATION.has(ly)) return false;
    if (lx === ly) return false; // case changed beyond the first letter: CO vs Co, mW vs MW
    // P1f (Agent 6 S8-O2b): any other difference inside a word separates the readings. A one-letter
    // "slip" cannot be told apart from a different term without a lexicon (afferent/efferent,
    // alkane/alkene, nitrate/nitrite, proton/photon, adduction/abduction, isotonic/isotopic). Not
    // merging is the safe direction: the conflict is shown instead.
    return false;
  }
  return true;
}

/** Normalization used only to compare readings (the chosen content keeps its original form). */
export function normalizeReading(content: string, kind: BlockKind): string {
  if (kind === 'math') return mathKey(content);
  return textWords(content).map((w) => w.toLowerCase()).join(' ');
}

function levenshtein(x: string, y: string): number {
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (x[i - 1] === y[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[y.length]!;
}

/**
 * Normalized similarity in 0..1 (bounded Levenshtein on at most 400 characters). P1f: kept for
 * diagnostics only; agreement never rests on it (S8-O1/S8-O2).
 */
export function similarity(a: string, b: string): number {
  const x = a.slice(0, 400), y = b.slice(0, 400);
  if (x === y) return 1;
  if (x.length === 0 || y.length === 0) return 0;
  return 1 - levenshtein(x, y) / Math.max(x.length, y.length);
}

/** P1f: do two readings of one region agree (same kind, conservative, material content equal)? */
export function readingsAgree(a: RegionCandidate, b: RegionCandidate): boolean {
  if (a.kind !== b.kind) return false;
  if (materialSignature(a.content, a.kind) !== materialSignature(b.content, b.kind) && a.kind !== 'math') return false;
  if (a.kind === 'math') return mathKey(a.content) === mathKey(b.content);
  if (a.kind === 'diagram') return normalizeReading(a.content, 'diagram') === normalizeReading(b.content, 'diagram');
  return textAgree(a.content, b.content);
}

/**
 * Merges candidates for one region. Readings that agree (readingsAgree: identical maths keys, or text
 * that differs only in immaterial ways) are one group: the best-scoring form is kept and its confidence is raised a little per extra agreeing
 * recognizer (never above 0.99). If the two best groups disagree and are within the margin, it is
 * a conflict: the chosen reading's confidence is capped below the low-confidence threshold.
 */
export function mergeCandidates(cands: readonly { recognizer: string; candidate: RegionCandidate }[], margin = DEFAULT_ENSEMBLE_LIMITS.conflictMargin): { chosen: ScoredReading | null; alternatives: ScoredReading[]; conflict: boolean } {
  const groups: { key: string; first: RegionCandidate; best: RegionCandidate; sources: Set<string>; top: number }[] = [];
  for (const { recognizer, candidate } of cands) {
    const key = normalizeReading(candidate.content, candidate.kind);
    if (key.length === 0) continue;
    // P1f (S8-O1/O2): agreement is conservative identity, never similarity. Compared with the group's
    // FIRST reading, so a chain of small slips cannot drift into a different reading.
    const g = groups.find((x) => readingsAgree(x.first, candidate));
    if (g === undefined) { groups.push({ key, first: candidate, best: candidate, sources: new Set([recognizer]), top: candidate.confidence }); continue; }
    g.sources.add(recognizer);
    if (candidate.confidence > g.top) { g.best = candidate; g.top = candidate.confidence; }
  }
  const scored = groups.map((g): ScoredReading => {
    let c = g.top;
    for (let k = 1; k < g.sources.size; k++) c = c + (1 - c) * 0.25;
    return { content: g.best.content, kind: g.best.kind, confidence: Math.min(0.99, c), sources: [...g.sources].sort() };
  }).sort((a, b) => b.confidence - a.confidence || b.sources.length - a.sources.length);
  if (scored.length === 0) return { chosen: null, alternatives: [], conflict: false };
  const [first, second] = scored;
  const conflict = second !== undefined && first!.confidence - second.confidence < margin;
  const chosen = conflict ? { ...first!, confidence: Math.min(first!.confidence, CONFLICT_CONFIDENCE) } : first!;
  return { chosen, alternatives: scored.slice(1), conflict };
}

const VALID_KINDS: readonly BlockKind[] = ['text', 'math', 'diagram'];
function validCandidate(c: unknown): c is RegionCandidate {
  if (typeof c !== 'object' || c === null) return false;
  const { content, kind, confidence } = c as Record<string, unknown>;
  return typeof content === 'string' && content.length <= 4_000 && VALID_KINDS.includes(kind as BlockKind)
    && typeof confidence === 'number' && Number.isFinite(confidence) && confidence >= 0 && confidence <= 1;
}

export interface EnsembleOptions {
  readonly recognizers: readonly RegionRecognizer[];
  /** Calibration per recognizer name (from the benchmark). Absent: confidences used as reported. */
  readonly calibration?: Readonly<Record<string, CalibrationMap>>;
  readonly limits?: Partial<EnsembleLimits>;
  readonly regions?: RegionOptions;
  readonly name?: string;
}

export interface EnsembleRecognizer extends RecognitionProvider {
  recognizeDetailed(page: NotebookPage, signal: AbortSignal): Promise<EnsembleResult>;
}

/** Selects recognizers for a region kind: capable, local, by priority, bounded. */
export function selectRecognizers(kind: RegionKind, recognizers: readonly RegionRecognizer[], max: number): RegionRecognizer[] {
  const routed: RegionKind = kind === 'struck' ? 'writing' : kind;
  return recognizers
    .filter((r) => r.info.local && r.info.regionKinds.includes(routed))
    .sort((a, b) => (a.info.priority ?? 0) - (b.info.priority ?? 0) || a.info.name.localeCompare(b.info.name))
    .slice(0, Math.max(0, max));
}

export function createEnsembleRecognizer(options: EnsembleOptions): EnsembleRecognizer {
  const limits: EnsembleLimits = { ...DEFAULT_ENSEMBLE_LIMITS, ...options.limits };
  const mock = options.recognizers.some((r) => r.info.mock);
  const info: RecognitionProviderInfo = Object.freeze({
    name: options.name ?? 'region-ensemble', mock, input: 'strokes', local: options.recognizers.every((r) => r.info.local),
    capabilities: {
      text: options.recognizers.some((r) => r.info.regionKinds.includes('writing')),
      math: options.recognizers.some((r) => r.info.regionKinds.includes('math')),
      diagrams: options.recognizers.some((r) => r.info.regionKinds.some((k) => k === 'diagram' || k === 'graph' || k === 'table')),
    },
  });

  async function runOne(r: RegionRecognizer, input: RegionInput, signal: AbortSignal, deadline: number): Promise<{ ok: RegionCandidate[] } | { fail: 'timeout' | 'error' | 'invalid' }> {
    const ctl = new AbortController();
    const onAbort = () => ctl.abort();
    signal.addEventListener('abort', onAbort, { once: true });
    const ms = Math.max(0, Math.min(limits.regionTimeoutMs, deadline - Date.now()));
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, ms);
    try {
      const out = await Promise.race([
        r.recognizeRegion(input, ctl.signal),
        new Promise<never>((_, reject) => ctl.signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })),
      ]);
      if (!Array.isArray(out) || !out.every(validCandidate)) return { fail: 'invalid' };
      return { ok: out.slice(0, limits.maxCandidatesPerRecognizer) };
    } catch {
      if (signal.aborted) throw new DOMException('cancelled', 'AbortError');
      return { fail: timedOut ? 'timeout' : 'error' };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    }
  }

  function toBlock(o: RegionOutcome): ProviderBlock {
    const bbox: BBox = o.region.bbox;
    const k = o.region.kind;
    if (o.chosen === null) {
      if (k === 'table' || k === 'graph' || k === 'diagram') return { kind: 'diagram', content: STRUCTURE_PLACEHOLDER[k], confidence: o.region.confidence, bbox };
      return { kind: k === 'math' ? 'math' : 'text', content: UNREADABLE, confidence: 0, bbox };
    }
    const content = k === 'struck' ? `~~${o.chosen.content}~~` : o.chosen.content;
    return { kind: o.chosen.kind, content, confidence: o.chosen.confidence, bbox };
  }

  async function recognizeDetailed(page: NotebookPage, signal: AbortSignal): Promise<EnsembleResult> {
    signal.throwIfAborted();
    const strokes = page.strokes ?? [];
    const regions = classifyRegions(strokes, options.regions);
    // Fail closed rather than skip regions: a skipped region could hide a command or a value.
    if (regions.length > limits.maxRegions) throw new RangeError('too many regions');
    const deadline = Date.now() + limits.totalTimeoutMs;
    const outcomes: RegionOutcome[] = [];
    for (const region of regions) {
      signal.throwIfAborted();
      if (Date.now() > deadline) throw new RangeError('recognition deadline exceeded');
      const input: RegionInput = { page: { width: page.width, height: page.height, pageIndex: page.pageIndex }, region, strokes: region.strokes.map((i) => strokes[i]!) };
      const candidates: { recognizer: string; candidate: RegionCandidate }[] = [];
      const failures: RegionOutcome['failures'][number][] = [];
      for (const r of selectRecognizers(region.kind, options.recognizers, limits.maxRecognizersPerRegion)) {
        const res = await runOne(r, input, signal, deadline);
        if ('ok' in res) for (const c of res.ok) candidates.push({ recognizer: r.info.name, candidate: { ...c, confidence: calibrate(c.confidence, options.calibration?.[r.info.name]) } });
        else failures.push({ recognizer: r.info.name, reason: res.fail });
      }
      const merged = mergeCandidates(candidates, limits.conflictMargin);
      // P1d: overlapping writing and uncertain reading order cap the reading below the threshold.
      const doubtful = region.detail?.overlap === true || region.orderUncertain === true;
      const chosen = merged.chosen !== null && doubtful ? { ...merged.chosen, confidence: Math.min(merged.chosen.confidence, CONFLICT_CONFIDENCE) } : merged.chosen;
      outcomes.push({ region, candidates, chosen, alternatives: merged.alternatives, conflict: merged.conflict, failures });
    }
    const blocks = outcomes.map(toBlock);
    const needsClarification = outcomes.flatMap((o, i) => (o.conflict || o.chosen === null && (o.region.kind === 'writing' || o.region.kind === 'math') || (o.region.kind !== 'struck' && o.chosen !== null && o.chosen.confidence <= CONFLICT_CONFIDENCE && materialSignature(o.chosen.content, o.chosen.kind).replace(/#/g, '').length > 0) ? [i] : []));
    return { blocks, regions: outcomes, needsClarification };
  }

  return {
    info,
    recognizeDetailed,
    async recognize(page, signal) { return (await recognizeDetailed(page, signal)).blocks; },
  };
}

export interface ClarificationTarget {
  /** Index into EnsembleResult.regions. */
  readonly region: number;
  readonly reason: 'conflict' | 'unreadable' | 'low-confidence';
  /** At most two readings to offer the student (never a guess beyond what recognizers produced). */
  readonly options: readonly string[];
}

/**
 * The ONE region worth a clarification (approved: a single short clarification). Order:
 * maths conflicts, then conflicts with material differences, then unreadable maths, then
 * low-confidence material readings, then anything else flagged. Struck regions are never asked about.
 */
export function selectClarification(result: EnsembleResult): ClarificationTarget | null {
  const score = (o: RegionOutcome): number => {
    const material = o.chosen !== null && materialSignature(o.chosen.content, o.chosen.kind).replace(/#|0/g, '').length > 0;
    const maths = o.region.kind === 'math' || o.chosen?.kind === 'math';
    if (o.conflict) return maths ? 100 : material ? 90 : 60;
    if (o.chosen === null) return maths ? 80 : 50;
    return material ? 70 : 40;
  };
  let best: { i: number; s: number } | null = null;
  for (const i of result.needsClarification) {
    const o = result.regions[i];
    if (o === undefined || o.region.kind === 'struck') continue;
    const s = score(o);
    if (best === null || s > best.s || (s === best.s && o.region.bbox.y < result.regions[best.i]!.region.bbox.y)) best = { i, s };
  }
  if (best === null) return null;
  const o = result.regions[best.i]!;
  const options = o.chosen === null ? [] : [o.chosen.content, ...o.alternatives.map((a) => a.content)].slice(0, o.conflict ? 2 : 1);
  return { region: best.i, reason: o.conflict ? 'conflict' : o.chosen === null ? 'unreadable' : 'low-confidence', options: options.map((t) => t.slice(0, 120)) };
}
