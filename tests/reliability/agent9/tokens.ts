// R9.6: exact accounting of Agent 2's ledger transition tokens (`cas-<rev>-<sha>-<entry>` in 'activation')
// under each DOCUMENTED retention policy. Each policy gives an exact expected count, so accepting either
// one is not a weaker check:
//   'retain-all'      A2 a7070af (P1e/P1f): one token per recorded transition, never deleted.
//                     tokens = sum of rev over ALL entries.
//   'retire-terminal' Agent 5 TR-1..TR-3 (CONTINUOUS-INTEGRATION.md §3.2, owner decision OD-R1): a terminal
//                     write retires the entry's tokens; open entries keep theirs.
//                     tokens = sum of rev over OPEN entries, and no terminal entry has a token.
//   'terminal-fact'   R9.7: Agent 6's S9-RT2 variant of OD-R1 (S9-SECURITY.md §7): retire-terminal, plus ONE compact
//                     terminal fact per finished request (a later advance of a restored record refuses).
//                     tokens as retire-terminal, and facts = number of terminal entries, none for open entries.
//                     The fact's key prefix is not published by Agent 2 yet: 'fin-' (Agent 9's scratch) and 'done-' (Agent 5's
//                     and Agent 6's scratches) are recognised; update when Agent 2 picks one. Retirement may be immediate
//                     (TR-1 at the terminal write) or deferred to the next full scan (Agent 5's variant, d8b68eb): each
//                     terminal entry holds either none of its tokens or all of them (= its rev), never a part.
// Anything else ('inconsistent') is a leak or a lost token. Which policy is in force is a decision (OD-R1),
// so tests report it and do not choose it.
import { a2 } from './harness.ts';

const TOKEN = /^cas-\d+-[0-9a-f]+-(act-v2-[0-9a-f]+)$/;
export const FACT_PREFIX = 'fin-';
export const FACT_PREFIXES = ['fin-', 'done-'] as const;
const FACT = /^(?:fin|done)-(act-v2-[0-9a-f]+)$/;
/** True for a terminal-fact key under any recognised name. */
export const isFact = (k: string) => FACT.test(k);
export type TokenPolicy = 'retain-all' | 'retire-terminal' | 'terminal-fact' | 'inconsistent';

export interface TokenAccount {
  readonly tokens: number;
  /** Activation keys that are neither transition tokens nor terminal facts (fixed records, open markers, anything left behind). */
  readonly otherActivationKeys: number;
  /** Terminal facts (S9-RT2), and how many of them do not match exactly one terminal entry. */
  readonly facts: number;
  readonly misplacedFacts: number;
  readonly terminalEntries: number;
  readonly revisions: number;
  readonly openRevisions: number;
  readonly terminalWithTokens: number;
  /** Terminal entries still holding ALL their tokens (retirement deferred to the next full scan). */
  readonly deferredTerminal: number;
  /** Terminal entries holding SOME but not all of their tokens (never valid). */
  readonly partialTerminal: number;
  readonly orphanTokens: number;
  readonly policy: TokenPolicy;
}

export async function tokenAccount(store: any): Promise<TokenAccount> {
  const keys: string[] = await store.keys('activation');
  const perEntry = new Map<string, number>();
  let tokens = 0;
  const factKeys = new Set<string>();
  for (const k of keys) {
    const f = FACT.exec(k);
    if (f !== null) { factKeys.add(f[1]!); continue; }
    const m = TOKEN.exec(k);
    if (m === null) continue;
    tokens++;
    perEntry.set(m[1]!, (perEntry.get(m[1]!) ?? 0) + 1);
  }
  let revisions = 0, openRevisions = 0, terminalWithTokens = 0, terminalEntries = 0, misplacedFacts = 0, deferredTerminal = 0, partialTerminal = 0, openTokens = 0;
  const entries = new Set<string>();
  for (const k of await store.keys('ledger')) {
    let e: any;
    try { e = JSON.parse(new TextDecoder().decode(await store.get('ledger', k))); } catch { continue; }
    if (!Number.isSafeInteger(e?.rev) || typeof e?.state !== 'string') continue;
    entries.add(k);
    revisions += e.rev;
    const n = perEntry.get(k) ?? 0;
    if (a2.ACT.TERMINAL_STATES.includes(e.state)) {
      terminalEntries++;
      if (n > 0) terminalWithTokens++;
      if (n > 0 && n === e.rev) deferredTerminal++; else if (n > 0) partialTerminal++;
      if (!factKeys.has(k)) misplacedFacts++;
    } else { openRevisions += e.rev; openTokens += n; if (factKeys.has(k) && e.state !== 'needs-owner') misplacedFacts++; }
  }
  misplacedFacts += [...factKeys].filter((k) => !entries.has(k)).length;
  const orphanTokens = [...perEntry].filter(([k]) => !entries.has(k)).reduce((a, [, n]) => a + n, 0);
  const facts = factKeys.size;
  // A restored record of a finished request is open AND has a fact; S9-RT2 hands it to the owner (needs-owner).
  const retired = tokens === openRevisions && terminalWithTokens === 0;
  // Facts: open entries keep exactly their tokens; each terminal entry keeps none or all (deferred retirement).
  const factExact = openTokens === openRevisions && partialTerminal === 0 && misplacedFacts === 0;
  const policy: TokenPolicy = orphanTokens > 0 ? 'inconsistent'
    : facts > 0 ? (factExact ? 'terminal-fact' : 'inconsistent')
    : tokens === revisions ? 'retain-all'
    : retired ? 'retire-terminal'
    : 'inconsistent';
  if (facts === 0) misplacedFacts = 0; // no fact policy in force: a missing fact is not an error
  return { tokens, otherActivationKeys: keys.length - tokens - facts, facts, misplacedFacts, terminalEntries, revisions, openRevisions, terminalWithTokens, deferredTerminal, partialTerminal, orphanTokens, policy };
}

/** The ledger's own policy, probed on a fresh in-memory store: one entry taken to 'delivered'. */
export async function ledgerPolicy(createMemoryStore: () => any): Promise<TokenPolicy> {
  const store = createMemoryStore();
  const L = a2.ACT.createLedger(store, () => new Date('2026-12-15T12:00:00Z'), async () => 'r9-epoch');
  const key = 'act-v2-' + '7'.repeat(64);
  await L.reserve(key, 'ANSWER');
  for (const s of ['processing', 'composed', 'delivery-pending', 'delivered']) await L.advance(key, s);
  return (await tokenAccount(store)).policy;
}
