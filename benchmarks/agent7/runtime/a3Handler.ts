// Agent 7 runtime: handler module that runs Agent 3's solvers inside a CancellableWorker (measurement only).
// options: { root } = a read-only checkout of Agent 3's branch. payload: { subject, lines, timeLimitMs? }.
// Returns a small summary so no answer text crosses the thread boundary in measurements.
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

type M = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export async function createHandler(o: { root: string }) {
  const imp = (p: string): Promise<M> => import(pathToFileURL(join(o.root, p)).href);
  const [math, phys, bio, fx] = await Promise.all([imp('src/subjects/math/solver.ts'), imp('src/subjects/physics/solver.ts'), imp('src/subjects/biology/solver.ts'), imp('tests/fixtures/subjects/requests.ts')]);
  const make: Record<string, (opts?: M) => M> = { mathematics: math.createMathSolver, physics: phys.createPhysicsSolver, biology: bio.createBiologySolver };
  const cache = new Map<string, M>();
  const solver = (subject: string, limit: number | undefined): M => {
    const k = `${subject}:${limit ?? ''}`;
    let s = cache.get(k);
    if (s === undefined) { s = make[subject]!(limit === undefined ? undefined : { timeLimitMs: limit }); cache.set(k, s); }
    return s;
  };
  return async (p: { subject: string; lines: string[]; timeLimitMs?: number }, signal: AbortSignal) => {
    const r = await solver(p.subject, p.timeLimitMs).solve(fx.request(p.lines, { subject: p.subject, hintsFirst: false }), signal);
    const json = JSON.stringify(r);
    return { verified: r.verified, sections: r.sections.length, warnings: r.warnings.length, bytes: json.length, digest: createHash('sha256').update(json).digest('hex').slice(0, 16), timeLimited: /time allowed/.test(json) };
  };
}
