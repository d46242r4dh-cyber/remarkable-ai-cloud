// Agent 7 fixture: a worker thread that answers 'ready', then, asked anything, allocates JavaScript heap in small
// objects up to a BOUND (192 MB of used heap), so a thread whose resourceLimits are enforced ends with
// ERR_WORKER_OUT_OF_MEMORY first. If the bound is reached, the limit was not enforced: it then waits (the
// supervisor's deadline ends it). Bounded by design: never an unbounded stress test. Synthetic; no engine.
import { parentPort } from 'node:worker_threads';
import { getHeapStatistics } from 'node:v8';

if (parentPort === null) throw new Error('hogThread.ts runs only as a worker thread');
const port = parentPort;
const BOUND_MB = 192;
const keep: unknown[] = [];
port.on('message', () => {
  while (getHeapStatistics().used_heap_size / 1048576 < BOUND_MB) for (let j = 0; j < 4096; j++) keep.push({ a: j, b: [j, j + 1] });
});
port.postMessage({ t: 'ready' });
