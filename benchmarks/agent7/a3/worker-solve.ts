// Agent 7 P7.2 Part F: runs ONE Agent 3 solve inside a worker thread so the parent can TERMINATE it.
// workerData: { root, subject, lines }. Posts { ok, ms } when done. Synthetic input only.
import { parentPort, workerData } from 'node:worker_threads';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { root, subject, lines } = workerData as { root: string; subject: string; lines: string[] };
const rel = subject === 'physics' ? ['src/subjects/physics/solver.ts', 'createPhysicsSolver'] : subject === 'biology' ? ['src/subjects/biology/solver.ts', 'createBiologySolver'] : ['src/subjects/math/solver.ts', 'createMathSolver'];
const mod = await import(pathToFileURL(join(root, rel[0]!)).href);
const fx = await import(pathToFileURL(join(root, 'tests/fixtures/subjects/requests.ts')).href);
parentPort!.postMessage({ ready: true });
const s = performance.now();
await mod[rel[1]!]().solve(fx.request(lines, { subject, hintsFirst: false }), new AbortController().signal);
parentPort!.postMessage({ ok: true, ms: performance.now() - s });
