// Agent 7 probe: Agent 3 subject solvers (mathematics, physics, biology), READ-ONLY.
// Uses Agent 3's own synthetic request fixtures where available. Includes bounded pathological inputs to
// verify that hostile expressions FAIL FAST within the engines' own operation budgets.

import type { Scenario } from '../scenarios/model.ts';
import { importFrom } from './index.ts';

// deno-lint-ignore no-explicit-any
type M = Record<string, any>;

async function solverFrom(root: string, rel: string, factory: string): Promise<M> {
  const mod = await importFrom<M>(root, rel);
  if (typeof mod[factory] !== 'function') throw new Error(`a3 export missing: ${factory}`);
  return mod[factory]() as M;
}

export const A3_CASES: Record<string, { subject: string; lines: string[] }> = {
  'linear': { subject: 'mathematics', lines: ['Solve 3x + 7 = 22'] },
  'quadratic': { subject: 'mathematics', lines: ['Solve x^2 - 5x + 6 = 0'] },
  'multiline': { subject: 'mathematics', lines: ['Simplify (2x + 3)(x - 4) - 2x^2', 'then evaluate at x = 3', 'show steps'] },
  'physics': { subject: 'physics', lines: ['A 2 kg mass accelerates at 3 m/s^2.', 'What net force acts on it?'] },
  'biology': { subject: 'biology', lines: ['Explain the role of mitochondria in cellular respiration'] },
  'hostile-power': { subject: 'mathematics', lines: ['Evaluate 9^9^9^9'] },
  'hostile-expand': { subject: 'mathematics', lines: ['Expand (x + 1)^400'] },
  'hostile-nesting': { subject: 'mathematics', lines: [`Evaluate ${'('.repeat(400)}1${')'.repeat(400)}`] },
  'hostile-long': { subject: 'mathematics', lines: [`Evaluate ${Array.from({ length: 3000 }, (_, i) => String(i)).join(' + ')}`] },
  'hostile-factorial': { subject: 'mathematics', lines: ['Evaluate 100000!'] },
  // From the Agent 7 review of Agent 3 (exact sqrt simplification charged nothing to the budget; rational-root candidates).
  'hostile-sqrt-graph': { subject: 'mathematics', lines: [`Graph y = ${Array.from({ length: 19 }, (_, i) => `sqrt(1+x/7^${40 + i})`).join('+')}`] },
  'hostile-factor-composite': { subject: 'mathematics', lines: ['Factor 735134400x^3 + x + 735134400'] },
};

export async function a3Probes(root: string): Promise<Scenario[]> {
  const solvers: Record<string, M> = {
    mathematics: await solverFrom(root, 'src/subjects/math/solver.ts', 'createMathSolver'),
    physics: await solverFrom(root, 'src/subjects/physics/solver.ts', 'createPhysicsSolver'),
    biology: await solverFrom(root, 'src/subjects/biology/solver.ts', 'createBiologySolver'),
  };
  // Agent 3's own synthetic request builder (each string → one recognized text block).
  const fx = await importFrom<M>(root, 'tests/fixtures/subjects/requests.ts');
  const request = (subject: string, lines: readonly string[]): M => fx.request(lines, { subject, hintsFirst: false });
  const out: Scenario[] = [];
  for (const [name, c] of Object.entries(A3_CASES)) {
    out.push({
      id: `p-a3-${name}`, title: `A3 ${c.subject} solver: ${name}`, kind: 'probe', sizes: [1], sizeUnit: 'request', iterations: name.startsWith('hostile') ? 5 : 15,
      setup() {
        const req = request(c.subject, c.lines);
        const s = solvers[c.subject]!;
        return async () => {
          const score = s.canHandle(req);
          let res: M;
          try { res = await s.solve(req, AbortSignal.timeout(10_000)); } catch (e) { return { bytes: 0, refused: e instanceof Error ? e.name : 'error', score }; }
          return JSON.stringify(res).length;
        };
      },
    });
  }
  out.push({
    id: 'p-a3-cancel-100ms', title: 'A3 cancellation responsiveness: hostile sqrt graph with AbortSignal.timeout(100)', kind: 'probe', sizes: [100], sizeUnit: 'ms abort deadline', iterations: 3,
    setup(ms) {
      const c = A3_CASES['hostile-sqrt-graph']!;
      const req = request(c.subject, c.lines);
      return async () => { try { await solvers['mathematics']!.solve(req, AbortSignal.timeout(ms)); return { bytes: 1 }; } catch { return { bytes: 0 }; } };
    },
  });
  out.push({
    id: 'p-a3-repeat-quadratic', title: 'A3 mathematics solver: 100 sequential quadratic requests (repeat-work cost)', kind: 'probe', sizes: [100], sizeUnit: 'requests', iterations: 3,
    setup(n) {
      const req = request('mathematics', A3_CASES['quadratic']!.lines);
      return async () => { let b = 0; for (let i = 0; i < n; i++) b += JSON.stringify(await solvers['mathematics']!.solve(req, AbortSignal.timeout(10_000))).length; return { bytes: b }; };
    },
  });
  return out;
}
