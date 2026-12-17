// Agent 7 runtime: fixed error codes at the worker boundary (Agent 6 S9-WK1). A job's error MESSAGE can quote the
// payload (a solver error that repeats the question), so it never leaves the worker: only an allow-listed name and
// a fixed message for that name do. Results are size-bounded before they are posted.
export const ERROR_CODES = Object.freeze({
  Error: 'the job failed',
  RangeError: 'the job failed: a value was out of range',
  TypeError: 'the job failed: a value had the wrong type',
  SyntaxError: 'the job failed: input could not be parsed',
  AbortError: 'the job was cancelled',
  TimeoutError: 'the job exceeded its deadline',
  ResultTooLarge: 'the job result exceeded the size bound',
  ResultNotSerializable: 'the job result could not be serialized',
  WorkerStartError: 'the worker could not start',
  WorkerError: 'the worker failed',
  WorkerExit: 'the worker exited',
} as const);
export type ErrorCode = keyof typeof ERROR_CODES;
/** Default bound on a posted result: 1 MiB of JSON. */
export const MAX_RESULT_BYTES = 1_048_576;

/** Maps any thrown value to an allow-listed code and its fixed message; the original message is dropped. */
export function codedError(e: unknown, fallback: ErrorCode = 'Error'): { name: ErrorCode; message: string } {
  const n = (e as { name?: unknown } | null)?.name;
  const name: ErrorCode = typeof n === 'string' && Object.hasOwn(ERROR_CODES, n) ? (n as ErrorCode) : fallback;
  return { name, message: ERROR_CODES[name] };
}
/** null when the value is within the bound; otherwise the code to report instead of the value. */
export function resultBound(value: unknown, maxBytes = MAX_RESULT_BYTES): ErrorCode | null {
  let s: string | undefined;
  try { s = JSON.stringify(value); } catch { return 'ResultNotSerializable'; }
  return s !== undefined && Buffer.byteLength(s) > maxBytes ? 'ResultTooLarge' : null;
}
