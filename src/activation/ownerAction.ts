// Owner actions (Agent 2; owner decisions D4 and D5). An OwnerAction is the in-process proof that the
// OWNER performed one explicit step at the PC: lifting a D5 suspension, or confirming or declining a
// held D4 ANSWER. Rules:
//   - only the issuer can mint one, and the issuer can be claimed ONCE per process: the PC command
//     (Agent 1) claims it at start-up, so no other code (recognition, the chatbot, the model's
//     output, the tablet's content) can mint an action after that;
//   - an action is recognized by object identity, never by its fields: a copy, a parsed JSON
//     object or any text ("CONFIRM", "YES") is not an action;
//   - an action is frozen, temporary (OWNER_ACTION_TTL_MS) and spent the first time it is presented
//     to an operation, whatever the outcome (a misdirected action is used up too).
// Pure: no I/O. Randomness comes from Web Crypto (globalThis.crypto), not a Node built-in.

export type OwnerActionKind = 'lift-suspension' | 'confirm-answer' | 'decline-answer';
export const OWNER_ACTION_KINDS: readonly OwnerActionKind[] = Object.freeze(['lift-suspension', 'confirm-answer', 'decline-answer']);

export interface OwnerAction {
  readonly kind: OwnerActionKind;
  /** Random 128-bit id, stored with the record it authorizes (owner provenance). */
  readonly id: string;
  readonly issuedAt: string;
  readonly via: 'pc';
}

export interface OwnerActionIssuer {
  /** Mints one action for one explicit owner step. The caller must have asked the owner first. */
  issue(kind: OwnerActionKind): OwnerAction;
}

export type OwnerActionCheck = 'ok' | 'not-owner' | 'wrong-kind' | 'spent' | 'expired';

/** An action must be used within this time after it was issued (it is minted when the owner acts). */
export const OWNER_ACTION_TTL_MS = 10 * 60 * 1000;
/** Tolerated clock difference between issuing and spending. */
const CLOCK_SKEW_MS = 60 * 1000;

const genuine = new WeakSet<object>();
const spent = new Set<string>();
let claimed = false;

function randomId(): string {
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += b.toString(16).padStart(2, '0');
  return s;
}

/** Claims the process-wide issuer. A second claim throws. */
export function claimOwnerActionIssuer(now: () => Date = () => new Date()): OwnerActionIssuer {
  if (claimed) throw new Error('the owner action issuer was already claimed in this process');
  claimed = true;
  return Object.freeze({
    issue(kind: OwnerActionKind): OwnerAction {
      if (!OWNER_ACTION_KINDS.includes(kind)) throw new RangeError('unknown owner action kind');
      const action: OwnerAction = Object.freeze({ kind, id: randomId(), issuedAt: now().toISOString(), via: 'pc' as const });
      genuine.add(action);
      return action;
    },
  });
}

/** True only for an action minted by the issuer (not yet necessarily unspent). */
export function isOwnerAction(a: unknown): a is OwnerAction {
  return typeof a === 'object' && a !== null && genuine.has(a);
}

/**
 * Spends `action` for an operation of `kind` at time `at`. 'ok' exactly once per action; every
 * later presentation is 'spent'. A genuine action of another kind or past its lifetime is refused
 * AND used up. Anything not minted by the issuer is 'not-owner' and changes nothing.
 */
export function spendOwnerAction(action: unknown, kind: OwnerActionKind, at: Date): OwnerActionCheck {
  if (!isOwnerAction(action)) return 'not-owner';
  if (spent.has(action.id)) return 'spent';
  spent.add(action.id);
  if (action.kind !== kind) return 'wrong-kind';
  const issued = Date.parse(action.issuedAt);
  const t = at.getTime();
  if (!Number.isFinite(issued) || !Number.isFinite(t) || t - issued > OWNER_ACTION_TTL_MS || issued - t > CLOCK_SKEW_MS) return 'expired';
  return 'ok';
}
