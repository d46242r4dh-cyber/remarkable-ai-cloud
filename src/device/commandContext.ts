// Command context (Stage 1C-4, extended in 1C-5): the scope that binds requests,
// fresh-listing evidence, selections, export authorizations and download grants
// to ONE command run.
//
//   - Request limit: at most MAX_REQUESTS_PER_COMMAND (10) device requests per
//     command, counted before each request is attempted and never refunded.
//     This is separate from, and in addition to, any experiment policy budget.
//   - Cancellation and deadline (1C-5, D-H3): the command signal combines the
//     caller's signal (Ctrl+C) with the overall command deadline (300 s from
//     context creation; can be lowered, never raised). It is passed to route
//     verification, every request and every storage step, and checked before
//     every request and after every response. A deadline stop is TIMEOUT
//     (phase command-deadline), a caller stop is CANCELLED.
//   - Lifetime: closing the context (or its signal firing) invalidates every
//     piece of evidence, selection, authorization and grant issued within it.
//
// Contexts are opaque tokens tracked in a private WeakMap; look-alike objects
// are refused. Nothing here performs I/O.

import { BridgeError, abortError } from '../errors.ts';

export const MAX_REQUESTS_PER_COMMAND = 10;
/** D-H3: overall command deadline. */
export const COMMAND_DEADLINE_MS = 300_000;

/** Opaque command context. Obtain only through createCommandContext(). */
export interface CommandContext {
  readonly __commandContextBrand?: never;
}

export interface CommandContextOptions {
  /** Cancellation signal of the command (Ctrl+C). */
  readonly signal?: AbortSignal;
  /** Lower request limit for this command (1..MAX_REQUESTS_PER_COMMAND). */
  readonly maxRequests?: number;
  /** Lower overall deadline in ms (1..COMMAND_DEADLINE_MS). Default COMMAND_DEADLINE_MS. */
  readonly deadlineMs?: number;
}

interface ContextState {
  /** Caller signal combined with the deadline. */
  readonly signal: AbortSignal;
  readonly maxRequests: number;
  requestsUsed: number;
  closed: boolean;
}

const contexts = new WeakMap<object, ContextState>();

function refused(reason: string): BridgeError {
  return new BridgeError('SELECTION_REFUSED', `Refused: ${reason}`, { reason });
}

export function createCommandContext(options: CommandContextOptions = {}): CommandContext {
  const maxRequests = options.maxRequests ?? MAX_REQUESTS_PER_COMMAND;
  if (!Number.isInteger(maxRequests) || maxRequests < 1 || maxRequests > MAX_REQUESTS_PER_COMMAND) {
    throw new RangeError(`maxRequests must be an integer between 1 and ${MAX_REQUESTS_PER_COMMAND}`);
  }
  const deadlineMs = options.deadlineMs ?? COMMAND_DEADLINE_MS;
  if (!Number.isInteger(deadlineMs) || deadlineMs < 1 || deadlineMs > COMMAND_DEADLINE_MS) {
    throw new RangeError(`deadlineMs must be an integer between 1 and ${COMMAND_DEADLINE_MS}`);
  }
  const callerSignal = options.signal ?? null;
  if (callerSignal !== null && !(callerSignal instanceof AbortSignal)) throw new TypeError('signal must be an AbortSignal');
  // AbortSignal.timeout does not keep the process alive; AbortSignal.any keeps the reason of the first source.
  const deadline = AbortSignal.timeout(deadlineMs);
  const signal = callerSignal === null ? deadline : AbortSignal.any([callerSignal, deadline]);
  const ctx: CommandContext = Object.freeze(Object.create(null) as CommandContext);
  contexts.set(ctx, { signal, maxRequests, requestsUsed: 0, closed: false });
  return ctx;
}

function stateOf(ctx: CommandContext): ContextState {
  const state = typeof ctx === 'object' && ctx !== null ? contexts.get(ctx) : undefined;
  if (state === undefined) throw refused('invalid command context');
  return state;
}

/** Throws unless the context is genuine, open, not cancelled and within its deadline. */
export function assertContextActive(ctx: CommandContext): void {
  const state = stateOf(ctx);
  if (state.closed) throw refused('command context closed');
  if (state.signal.aborted) throw abortError(state.signal);
}

/** The command signal (caller cancellation combined with the deadline), for transport and storage. */
export function commandSignal(ctx: CommandContext): AbortSignal {
  return stateOf(ctx).signal;
}

/** True for a genuine, open, uncancelled context. */
export function isContextActive(ctx: unknown): boolean {
  try {
    assertContextActive(ctx as CommandContext);
    return true;
  } catch {
    return false;
  }
}

/** Counts one device request against the command limit. Call immediately before the request. */
export function consumeCommandRequest(ctx: CommandContext): void {
  assertContextActive(ctx);
  const state = stateOf(ctx);
  if (state.requestsUsed >= state.maxRequests) {
    throw new BridgeError('DISCOVERY_LIMIT', `Discovery limit reached: requests (${state.maxRequests} per command)`, {
      limit: 'requests',
      maxRequests: state.maxRequests,
    });
  }
  state.requestsUsed += 1;
}

export function commandRequestsUsed(ctx: CommandContext): number {
  return stateOf(ctx).requestsUsed;
}

/** Ends the command: all evidence, selections and authorizations from it become invalid. */
export function closeCommandContext(ctx: CommandContext): void {
  stateOf(ctx).closed = true;
}

export function commandRequestsRemaining(ctx: CommandContext): number {
  const state = stateOf(ctx);
  return state.maxRequests - state.requestsUsed;
}
