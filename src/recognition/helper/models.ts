// Local recognition model descriptors and the helper-backed region recognizer (Agent 2, P1c, B).
// Descriptors are DESIGN DATA for Agent 1's runtime: what each future local model would read,
// which regions it serves and how it must be run. No model is downloaded, installed or executed
// here, and the figures marked "to be measured" are deliberately unset.
import type { Stroke } from '../../contracts/index.ts';
import type { RegionCandidate, RegionInput, RegionRecognizer, RegionRecognizerInfo } from '../ensemble.ts';
import type { RegionKind } from '../regions.ts';
import { rasterize } from '../strokes.ts';
import type { HelperHints, HelperInput, HelperRequest, ModelId } from './protocol.ts';
import { HELPER_LIMITS, HelperProtocolError, PROTOCOL_VERSION, base64, encodeRequest, parseResponse } from './protocol.ts';

export interface ModelDescriptor {
  readonly id: ModelId;
  /** Human-readable family (for documentation only). */
  readonly family: string;
  readonly input: 'bitmap' | 'strokes';
  readonly regionKinds: readonly RegionKind[];
  /** Bitmap rendering for image models: page units to pixels, and line or block crops. */
  readonly raster?: { readonly scale: number; readonly radius: number; readonly padding: number };
  readonly device: 'cpu' | 'gpu-preferred';
  /** Always true: helpers run offline. Network access is forbidden at the OS level (Agent 1). */
  readonly offline: true;
  /** To be measured by Agent 1 on the owner's PC; unset until then. */
  readonly measured: { readonly diskMb: number | null; readonly peakMemoryMb: number | null; readonly msPerRegion: number | null };
  readonly notes: string;
}

const UNMEASURED = Object.freeze({ diskMb: null, peakMemoryMb: null, msPerRegion: null });

export const MODEL_DESCRIPTORS: Readonly<Record<ModelId, ModelDescriptor>> = Object.freeze({
  'trocr-handwritten': {
    id: 'trocr-handwritten', family: 'TrOCR (handwritten, line-level encoder-decoder)', input: 'bitmap', regionKinds: ['writing'],
    raster: { scale: 0.5, radius: 1, padding: 8 }, device: 'gpu-preferred', offline: true, measured: UNMEASURED,
    notes: 'One text line per request (lines from segmentLines). English handwriting only. No maths.',
  },
  'texteller': {
    id: 'texteller', family: 'TexTeller (image to LaTeX)', input: 'bitmap', regionKinds: ['math'],
    raster: { scale: 0.5, radius: 1, padding: 12 }, device: 'gpu-preferred', offline: true, measured: UNMEASURED,
    notes: 'One formula region per request; output is LaTeX (kind "math").',
  },
  'stroke-native': {
    id: 'stroke-native', family: 'Online (vector stroke) handwriting recognizer', input: 'strokes', regionKinds: ['writing', 'math'],
    device: 'cpu', offline: true, measured: UNMEASURED,
    notes: 'Reads pen trajectories directly; no rasterization loss. Candidate model to be chosen.',
  },
  'local-vlm': {
    id: 'local-vlm', family: 'Small local vision-language model', input: 'bitmap', regionKinds: ['diagram', 'graph', 'table'],
    raster: { scale: 0.35, radius: 1, padding: 8 }, device: 'gpu-preferred', offline: true, measured: UNMEASURED,
    notes: 'Describes structure only (labels, axes, table cells). Must not be trusted for values without confirmation.',
  },
});

/** Transport to the helper, implemented by Agent 1 (process lifecycle, isolation, JSON lines). */
export interface HelperTransport {
  /** Sends one request line and resolves with one response line. Must honour the signal. */
  exchange(requestLine: string, signal: AbortSignal): Promise<string>;
}

export interface HelperRecognizerOptions {
  readonly transport: HelperTransport;
  readonly model: ModelDescriptor;
  /** True when the transport is a test double: the output is then marked as MOCK. */
  readonly mock: boolean;
  readonly timeoutMs?: number;
  readonly maxCandidates?: number;
  readonly priority?: number;
  /** Request id generator (deterministic in tests). */
  readonly nextId?: () => string;
}

function strokesInput(strokes: readonly Stroke[], origin: { x: number; y: number }): HelperInput {
  return { kind: 'strokes', strokes: strokes.map((s) => s.points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y)).map((p) => [Math.round((p.x - origin.x) * 10) / 10, Math.round((p.y - origin.y) * 10) / 10] as const)) };
}

/** A RegionRecognizer that forwards regions to the offline helper through Agent 1's transport. */
export function createHelperRegionRecognizer(o: HelperRecognizerOptions): RegionRecognizer {
  let counter = 0;
  const nextId = o.nextId ?? (() => `req-${++counter}`);
  const maxCandidates = Math.min(o.maxCandidates ?? 3, HELPER_LIMITS.maxCandidates);
  const timeoutMs = Math.max(HELPER_LIMITS.minTimeoutMs, Math.min(o.timeoutMs ?? 15_000, HELPER_LIMITS.maxTimeoutMs));
  const info: RegionRecognizerInfo = Object.freeze({
    name: `helper:${o.model.id}`, mock: o.mock, input: o.model.input === 'strokes' ? 'strokes' : 'image', local: true,
    regionKinds: o.model.regionKinds, ...(o.priority === undefined ? {} : { priority: o.priority }),
    capabilities: { text: o.model.regionKinds.includes('writing'), math: o.model.regionKinds.includes('math'), diagrams: o.model.regionKinds.some((k) => k === 'diagram' || k === 'graph' || k === 'table') },
  });
  return {
    info,
    async recognizeRegion(input: RegionInput, signal: AbortSignal): Promise<readonly RegionCandidate[]> {
      signal.throwIfAborted();
      const b = input.region.bbox;
      let helperInput: HelperInput;
      if (o.model.input === 'strokes') helperInput = strokesInput(input.strokes, b);
      else {
        const r = o.model.raster ?? { scale: 0.5, radius: 1, padding: 8 };
        const bmp = rasterize(input.strokes, b, { ...r, maxPixels: HELPER_LIMITS.maxImagePixels });
        if (bmp.width > HELPER_LIMITS.maxImageWidth || bmp.height > HELPER_LIMITS.maxImageHeight) throw new HelperProtocolError('too-large');
        helperInput = { kind: 'bitmap', width: bmp.width, height: bmp.height, encoding: 'gray8-base64', data: base64(bmp.pixels, { signal, maxBytes: HELPER_LIMITS.maxImagePixels }) };
      }
      const id = nextId();
      const request: HelperRequest = {
        v: PROTOCOL_VERSION, id, task: 'recognize', model: o.model.id, regionKind: input.region.kind === 'struck' ? 'writing' : input.region.kind, language: 'en',
        input: helperInput, limits: { timeoutMs, maxCandidates, maxContentChars: HELPER_LIMITS.maxContentChars },
        ...(hintsOf(input.region) === null ? {} : { hints: hintsOf(input.region)! }),
      };
      const line = await o.transport.exchange(encodeRequest(request), signal);
      const response = parseResponse(line, id, maxCandidates);
      if (response.status === 'error') throw new Error(`helper error: ${response.error.code}`);
      return response.candidates;
    },
  };
}

/** P1d: geometric cues passed to the helper (optional protocol field). Null when there are none. */
function hintsOf(region: RegionInput['region']): HelperHints | null {
  const d = region.detail;
  const h: { strike?: HelperHints['strike']; scripts?: boolean; overlap?: boolean } = {};
  if (d?.strike !== undefined) h.strike = d.strike;
  if (d?.scripts === true) h.scripts = true;
  if (d?.overlap === true) h.overlap = true;
  return Object.keys(h).length === 0 ? null : h;
}
