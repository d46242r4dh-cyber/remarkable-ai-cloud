// SYNTHETIC orchestration scenarios (Agent 8, R8.3 Part B). Invented pages and mock adapters; no real notebook
// content, no model output. Each adapter's behaviour is scripted by region id so the run is deterministic.

import type { Adapter, Candidate, HPage, HRegion } from '../../../benchmarks/agent8/pipeline/harness.ts';

export const SCENARIO_NOTICE = 'SYNTHETIC orchestration scenarios (Agent 8, R8.3 Part B). Scripted mock adapters.';

const box = (y: number) => ({ x: 100, y, w: 900, h: 90 });
const R = (id: string, kind: HRegion['kind'], y: number, truth?: string): HRegion => ({ id, kind, bbox: box(y), ...(truth !== undefined ? { truth } : {}) });

/** Scripted adapter: per-region outputs; default = echo the truth with a fixed confidence. */
export function scripted(name: string, family: Adapter['family'], kinds: Adapter['kinds'], opts: {
  priority?: number; cost?: number; costs?: Record<string, number>; conf?: number;
  outputs?: Record<string, readonly Candidate[] | 'error' | 'invalid-output'>; calibration?: Adapter['calibration'];
} = {}): Adapter {
  const kindOf = (r: HRegion): Candidate['kind'] => (r.kind === 'math' || r.kind === 'science' ? 'math' : r.kind === 'diagram' || r.kind === 'graph' || r.kind === 'table' ? 'diagram' : 'text');
  return {
    name, family, kinds, priority: opts.priority ?? 1,
    costMs: (r) => opts.costs?.[r.id] ?? opts.cost ?? 1000,
    run: (r) => opts.outputs?.[r.id] ?? (r.truth === undefined ? [] : [{ content: r.truth, kind: kindOf(r), confidence: opts.conf ?? 0.95 }]),
    ...(opts.calibration ? { calibration: opts.calibration } : {}),
  };
}

export const PAGES: readonly HPage[] = [
  { docId: 'synthetic-doc-A', pageId: 'syn-page-1', pageIndex: 0, fingerprint: 'fp-0001', source: 'strokes', regions: [
    R('r0-title', 'writing', 100, 'Kinematics revision'),
    R('r0-eq', 'math', 250, 'v = u + at'),
    R('r0-fbd', 'diagram', 400),
    R('r0-cmd', 'command', 1700, 'ANSWER'),
  ] },
  { docId: 'synthetic-doc-A', pageId: 'syn-page-2', pageIndex: 1, fingerprint: 'fp-0002', source: 'strokes', regions: [
    R('r1-frac', 'math', 120, '\\frac{1}{2}x'),
    R('r1-sub', 'math', 260, 'a_{n+1}'),
    R('r1-root', 'math', 400, '\\sqrt{x+1}'),
    R('r1-sci', 'science', 540, '6.02 \\times 10^{23}'),
    R('r1-note', 'writing', 680, 'the mass is not conserved'),
  ] },
];

export const ADAPTERS = {
  hw: scripted('mock-handwriting', 'handwriting', ['writing', 'struck', 'command']),
  ma: scripted('mock-maths-a', 'maths', ['math', 'science'], { priority: 2 }),
  mb: scripted('mock-maths-b', 'maths', ['math', 'science'], { outputs: {
    // Result-changing alternatives: same characters, different grouping or scope.
    'r1-frac': [{ content: '\\frac{1}{2x}', kind: 'math', confidence: 0.93 }],
    'r1-sub': [{ content: 'a_n + 1', kind: 'math', confidence: 0.93 }],
    'r1-root': [{ content: '\\sqrt{x}+1', kind: 'math', confidence: 0.93 }],
    // Presentational difference only: must agree.
    'r1-sci': [{ content: '6.02 × 10^{23}', kind: 'math', confidence: 0.9 }],
  } }),
  hw2: scripted('mock-handwriting-b', 'handwriting', ['writing'], { outputs: {
    'r1-note': [{ content: 'the mass is now conserved', kind: 'text', confidence: 0.94 }],
    'r0-title': [{ content: 'Kinematics revison', kind: 'text', confidence: 0.9 }],
  } }),
  diag: scripted('mock-diagram-labels', 'diagram', ['diagram', 'graph', 'table'], { outputs: { 'r0-fbd': [{ content: 'F_N, mg', kind: 'text', confidence: 0.8 }] } }),
} as const;
