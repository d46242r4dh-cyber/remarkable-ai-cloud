// Agent 3: the thread entry for isolated solving (src/subjects/math/shared/isolation.ts).
// Production code may not import node:worker_threads (tests/unit/productionSafety.test.ts,
// tests/unit/boundaries.test.ts), so the host that starts the thread owns this file. Until a
// production host module is approved (CONTRACT_PROPOSALS.md §10), it lives here for the tests and
// measurements. It holds no logic: the protocol, the engines and every limit are in threadMain.
import { parentPort } from 'node:worker_threads';
import { threadMain } from '../../../src/subjects/math/shared/isolation.ts';

if (parentPort === null) throw new Error('solverThread.ts runs only as a worker thread.');
threadMain(parentPort);
