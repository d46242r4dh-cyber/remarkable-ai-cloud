// Test handler for CancellableWorker: { spinMs, poll, allocMB } busy-loops for spinMs, polling the signal
// every iteration when poll is true (like Agent 3's Budget), optionally holding allocMB of memory.
export function createHandler() {
  return (p: { spinMs: number; poll: boolean; allocMB?: number; throwAt?: boolean; question?: string; resultChars?: number }, signal: AbortSignal) => {
    const hold = p.allocMB ? new Uint8Array(p.allocMB * 1_048_576).fill(1) : null;
    // A failure that quotes the job's (synthetic) question, as a solver error might (Agent 6 S9-WK1).
    if (p.throwAt) throw Object.assign(new Error(`handler failure on: ${p.question ?? ''}`), { name: 'RangeError' });
    if (p.resultChars) return { text: 'r'.repeat(p.resultChars) };
    const end = performance.now() + p.spinMs;
    let n = 0;
    while (performance.now() < end) { n++; if (p.poll) signal.throwIfAborted(); }
    return { n, held: hold?.length ?? 0 };
  };
}
