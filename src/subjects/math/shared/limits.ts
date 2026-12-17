// Agent 3: explicit resource limits and typed errors shared by the scientific engines.
// Pure module: no Node built-ins, no I/O. Physics and biology import from here.

/** Hard limits. Every engine checks these before and while working. */
export const LIMITS = Object.freeze({
  /** Characters of recognized input accepted per request (all question blocks joined). */
  maxInputChars: 2_000,
  /** Characters of one expression or equation line. */
  maxExpressionChars: 300,
  /** Lines (steps) of student work examined. */
  maxLines: 24,
  /** Tokens per expression. */
  maxTokens: 250,
  /** Parser nesting depth (parentheses, powers, functions). */
  maxDepth: 24,
  /** Abstract-syntax-tree nodes per expression. */
  maxNodes: 400,
  /** Evaluation / algebra operations per request (shared budget). */
  maxOperations: 200_000,
  /** Decimal digits allowed in any numerator or denominator. */
  maxDigits: 120,
  /** Largest absolute integer exponent evaluated exactly. */
  maxExponent: 64,
  /** Largest polynomial degree handled. */
  maxDegree: 8,
  /** Largest number of distinct terms in a polynomial. */
  maxTerms: 64,
  /** Variables in a system of linear equations. */
  maxSystemSize: 4,
  /** Points in one graph series; series per graph. */
  maxGraphPoints: 201,
  maxGraphSeries: 6,
  /** Absolute coordinate bound for graph data and numerical results. */
  maxMagnitude: 1e12,
  /** Characters of any single output section. */
  maxSectionChars: 6_000,
  /** Steps in one solution. */
  maxSteps: 60,
  /** Physics chained formula applications. */
  maxChainSteps: 5,
  /** Wall-clock bound for one engine run, checked inside Budget.spend (S6-F12). */
  maxMillis: 2_000,
});

/** A request exceeded an explicit resource limit. Mapped to an unsupported result. */
export class LimitError extends Error {
  readonly limit: string;
  constructor(limit: string, message: string) {
    super(message);
    this.name = 'LimitError';
    this.limit = limit;
  }
}

/** A mathematically undefined operation (division by zero, square root of a negative, ...). */
export class ScienceDomainError extends Error {
  readonly reason: string;
  constructor(reason: string, message: string) {
    super(message);
    this.name = 'ScienceDomainError';
    this.reason = reason;
  }
}

/** Input the engine cannot interpret reliably. Never answered with a guess. */
export class UnsupportedError extends Error {
  readonly kind: 'unsupported' | 'ambiguous';
  constructor(kind: 'unsupported' | 'ambiguous', message: string) {
    super(message);
    this.name = 'UnsupportedError';
    this.kind = kind;
  }
}

/**
 * Validate a caller's time limit for one solve (Agent 7 F-1). It may shorten the run, never
 * lengthen it past LIMITS.maxMillis. A malformed value is a wiring error, refused at once.
 */
export function timeLimitOf(ms: unknown): number | undefined {
  if (ms === undefined) return undefined;
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) throw new TypeError('timeLimitMs must be a positive, finite number of milliseconds.');
  return Math.min(ms, LIMITS.maxMillis);
}

/** A per-request operation counter; throws once the budget is spent. Optionally honours an AbortSignal and a caller deadline. */
/** The caller's time limit was reached (Agent 7 F-1); also used when a thread is ended at the limit. */
export const TIME_LIMIT_MESSAGE = 'The calculation did not finish within the time allowed for this answer.';

export class Budget {
  #left: number;
  readonly #signal: AbortSignal | undefined;
  readonly #start = performance.now();
  /** The earlier of the engine's own wall-clock bound and the caller's deadline (performance.now() ms). */
  readonly #until: number;
  readonly #callerFirst: boolean;
  constructor(operations: number = LIMITS.maxOperations, signal?: AbortSignal, deadline?: number) {
    this.#left = operations;
    this.#signal = signal;
    const own = this.#start + LIMITS.maxMillis;
    this.#callerFirst = deadline !== undefined && deadline < own;
    this.#until = this.#callerFirst ? deadline! : own;
  }
  // 255, so the first spend() reads the clock: a deadline already passed stops the run at once.
  #calls = 255;
  spend(n: number = 1): void {
    this.#left -= n;
    if (this.#left < 0) throw new LimitError('maxOperations', 'The calculation needs more steps than the safety limit allows.');
    if (this.#signal?.aborted === true) this.#signal.throwIfAborted();
    // S6-F12 / Agent 7 F-1: the engines are synchronous, so a timer-based AbortSignal cannot fire
    // mid-run. A cheap clock read every 256 calls bounds wall time, by the caller's deadline too.
    if ((++this.#calls & 255) === 0 && performance.now() > this.#until) {
      throw this.#callerFirst
        ? new LimitError('timeLimit', TIME_LIMIT_MESSAGE)
        : new LimitError('maxMillis', 'The calculation took longer than the time limit allows.');
    }
  }
  get remaining(): number { return this.#left; }
}

/** Truncate text to a limit, marking the cut. */
export function clip(text: string, max: number = LIMITS.maxSectionChars): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}
