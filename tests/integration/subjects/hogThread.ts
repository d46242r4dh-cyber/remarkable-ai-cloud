// STAND-IN thread for isolation.test.ts: a real worker thread that, asked to solve, allocates
// JavaScript heap without end (ordinary arrays, which the thread's resourceLimits cap; typed-array
// storage is outside the heap and is NOT capped, so it is not used here). Synthetic, no engine.
import { parentPort } from 'node:worker_threads';

if (parentPort === null) throw new Error('hogThread.ts runs only as a worker thread.');
const port = parentPort;
port.on('message', () => {
  const keep: number[][] = [];
  for (;;) keep.push(new Array(1 << 16).fill(1));
});
port.postMessage({ t: 'ready' });
