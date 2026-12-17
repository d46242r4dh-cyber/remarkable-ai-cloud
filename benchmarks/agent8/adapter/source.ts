// Agent 8 (R8.7): a ReadingSource (Agent 2, src/recognition/reading.ts) over local helper processes. One page:
// classify regions (Agent 2's classifyRegions in production, injected here), route each region (router.ts), run one
// helper per engine, one engine after another (never two at once), and convert every response strictly
// (engines.ts). The page reading goes to Agent 2's createReadingProvider; the review (alternatives, what they change,
// questions) is for the PC confirmation (D4). Calibrated is false: no engine here has calibrated scores yet.
import { mathLine, uncheckedNotation, type Refusal } from './engines.ts';
import { exchangeV1, strokesRequest, type HelperRequestV1, type HelperResponseV1, type ModelIdV1 } from './helperV1.ts';
import { ENGINE_CAN, planPage, reviewLine, type EngineId, type LineReview, type PlannedLine, type RegionIn } from './router.ts';
import type { PageReading, ReadingLine } from './pageReading.ts';
import type { HelperSpec, Runner } from './processRunner.ts';

export interface StrokeIn { readonly points: readonly { readonly x: number; readonly y: number }[] }
export interface PageIn { readonly width: number; readonly height: number; readonly strokes?: readonly StrokeIn[] }

export interface EngineBinding {
  readonly id: EngineId;
  readonly spec: HelperSpec;
  /** Agent 2's ModelId for the helper: 'stroke-native' for MyScript and Windows ink, e.g. 'texteller' for a maths model. */
  readonly model: ModelIdV1;
  /** True only when the helper's confidence is a real probability. Windows ink's 0.5 placeholder is not. */
  readonly scored: boolean;
  readonly timeoutMs: number;
}
export interface SourceConfig {
  readonly name: string;
  readonly classify: (strokes: readonly StrokeIn[]) => readonly RegionIn[];
  /** Installed engines; their order is the preference order. */
  readonly engines: readonly EngineBinding[];
  readonly runner: Runner;
}
export interface PageResult { readonly reading: PageReading; readonly review: readonly LineReview[] }

const unread = (kind: ReadingLine['kind'], bbox: ReadingLine['bbox'], struck: boolean): ReadingLine =>
  ({ kind, bbox, candidates: [], excluded: { unrecognized: 1 }, ...(struck ? { struck: true } : {}) });

/** One response to one line. Candidates of the wrong kind for the route are refused (a text engine never reads maths). */
export function lineFromResponse(plan: PlannedLine, response: HelperResponseV1, scored: boolean): { line: ReadingLine; refused: Refusal[]; unread?: string } {
  if (response.status === 'error') return { line: unread(plan.kind, plan.bbox, plan.struck), refused: [], unread: `helper error ${response.error.code}` };
  const want = plan.route === 'math' ? 'math' : 'text';
  const refused: Refusal[] = response.candidates.filter((c) => c.kind !== want).map((c) => ({ content: c.content.slice(0, 80), reason: `a ${c.kind} reading for a ${want} region` }));
  const fit = response.candidates.filter((c) => c.kind === want);
  if (want === 'math') {
    const m = mathLine(fit.map((c) => ({ latex: c.content, score: c.confidence })), plan.bbox, { scored });
    return { line: m.line, refused: [...refused, ...m.refused], ...(m.line.candidates.length === 0 ? { unread: 'no usable maths reading' } : {}) };
  }
  const seen = new Set<string>();
  const candidates = fit.map((c) => ({ content: c.content.trim(), confidence: c.confidence }))
    .filter((c) => c.content !== '' && !/[�□]/.test(c.content) && !seen.has(c.content) && (seen.add(c.content), true))
    .map((c) => (scored ? { content: c.content, score: c.confidence } : { content: c.content }));
  if (candidates.length === 0) return { line: unread('text', plan.bbox, plan.struck), refused, unread: 'no usable text reading' };
  return { line: { kind: 'text', bbox: plan.bbox, candidates, ...(plan.struck ? { struck: true } : {}) }, refused };
}

export function createAdapterSource(config: SourceConfig) {
  const textEngines = config.engines.filter((e) => ENGINE_CAN[e.id].text).map((e) => e.id);
  const mathEngines = config.engines.filter((e) => ENGINE_CAN[e.id].math).map((e) => e.id);
  const info = Object.freeze({
    name: config.name, mock: false, input: 'strokes' as const, local: true, calibrated: false,
    capabilities: { text: textEngines.length > 0, math: mathEngines.length > 0, diagrams: false },
  });

  async function readWithReview(page: PageIn, signal: AbortSignal): Promise<PageResult> {
    signal.throwIfAborted();
    const strokes = page.strokes ?? [];
    const plan = planPage(config.classify(strokes), { text: textEngines, math: mathEngines });
    const lines: (ReadingLine | undefined)[] = new Array(plan.length);
    const review: (LineReview | undefined)[] = new Array(plan.length);
    const settle = (p: PlannedLine, line: ReadingLine, refused: readonly Refusal[], why?: string) => {
      lines[p.region] = line;
      const unchecked = line.kind === 'math' && line.candidates[0] !== undefined ? uncheckedNotation(line.candidates[0].content) : [];
      review[p.region] = reviewLine(p.region, p, line, refused, why, unchecked);
    };
    for (const p of plan) {
      if (p.route === 'structure') settle(p, { kind: 'diagram', bbox: p.bbox, candidates: [] }, []);
      else if (p.engine === null) settle(p, unread(p.kind, p.bbox, p.struck), [], p.route === 'math' ? 'no maths engine installed' : 'no text engine installed');
    }
    for (const binding of config.engines) {
      const mine = plan.filter((p) => p.engine === binding.id);
      if (mine.length === 0) continue;
      signal.throwIfAborted();
      const requests: HelperRequestV1[] = [];
      for (const p of mine) {
        const local = p.strokes.map((i) => (strokes[i]?.points ?? []).map((pt) => [pt.x - p.bbox.x, pt.y - p.bbox.y] as const));
        const r = strokesRequest(`r${p.region}`, binding.model, p.route === 'math' ? 'math' : p.struck ? 'struck' : 'writing', local, binding.timeoutMs);
        if (r === null) settle(p, unread(p.kind, p.bbox, p.struck), [], 'region too large for the helper protocol');
        else requests.push(r);
      }
      if (requests.length === 0) continue;
      const result = await exchangeV1(config.runner, binding.spec, requests, binding.timeoutMs, signal);
      signal.throwIfAborted();
      for (const p of mine) {
        if (lines[p.region] !== undefined) continue;
        if (result.status !== 'ok') { settle(p, unread(p.kind, p.bbox, p.struck), [], `helper ${result.status}`); continue; }
        const c = lineFromResponse(p, result.responses.get(`r${p.region}`)!, binding.scored);
        settle(p, c.line, c.refused, c.unread);
      }
    }
    return { reading: { frame: { width: page.width, height: page.height }, lines: lines as ReadingLine[] }, review: review as LineReview[] };
  }

  return {
    info,
    readWithReview,
    /** Agent 2's ReadingSource.read. */
    async read(page: PageIn, signal: AbortSignal): Promise<PageReading> { return (await readWithReview(page, signal)).reading; },
  };
}
