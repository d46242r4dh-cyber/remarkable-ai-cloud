# Wider context permissions v3 and external integration delivery v3 (F11.3 Parts I and J)

**EXPERIMENTAL, synthetic only, not enabled anywhere.**
- **Wider context:** production use requires owner approval. Agent 2 owns production context, which is same-export only today.
- **Integrations:** disabled by default (`INTEGRATIONS_ENABLED = false`). There is **no transport and no network**: transports and status probes are injected test functions. No other project repository was accessed.
- Agent 5 records integrations as *outbound read-only file export only* (I6 :26). v3 studies delivery semantics for any future channel; it is not a proposal to widen that decision.

## Part I — `prototypes/agent11/contextGrantsV3.ts`

| Requirement | Implementation | Test |
|---|---|---|
| explicit notebook permissions | each notebook named by opaque key; no wildcard (`*`, `all`, …); owner confirmation required; ≤ 5 extra notebooks | ✔ |
| expiring / limited-use grants | TTL ≤ 30 min; ≤ 5 uses; a use is bound to the ANSWER activation key (`act-…`) and is idempotent for retries | ✔ |
| revocation, lock/unlock, exam lock | revoke one, revoke all, lock and exam refuse; an **activation epoch** change (lock/unlock) invalidates every grant | ✔ |
| restart recovery | `snapshot()`/`restore()` keep grants, use counters, revocations and deletions; **corruption fails closed** (LOCKDOWN, nothing served until the owner re-establishes grants) | ✔ |
| interrupted revocation | revocation applies in memory at once and is then persisted; **if persistence fails the registry is in LOCKDOWN** (no grant served, none issued) until `retryPersist` succeeds, so a crash cannot resurrect a revoked grant | ✔ |
| notebook deletion / movement | deletion revokes every grant naming it and refuses future grants (a digest is kept, **not the key**); a folder move changes nothing; a re-key revokes grants naming the old key (nothing transfers) | ✔ |
| conflicting notes | conflicting `symbol = value` definitions across items are flagged in the section ("do not choose one silently") | ✔ |
| stale indexes | the final gate compares each item's indexed snapshot with the live snapshot; stale items are removed and counted | ✔ |
| concurrent permission changes | the **final gate** `finalizeForSubmission` runs *immediately before submission* and re-checks the grant, lock, epoch, deletion, opt-in and availability per item | ✔ |
| no exposure of unauthorized names/excerpts/metadata | removed items are **counted only**; their notebook keys never appear in the section or citations. Retrieval goes through `SearchServiceV3` with the grant as the permission, so other notebooks are never scored or named | ✔ |
| prompt injection / instruction-like content | quarantined at retrieval and re-checked at the gate. Patterns are F11.1's plus role markers (`SYSTEM:`), chat-template tokens, `[INST]`, "act as / you are now", exfiltration verbs + notebooks/files/keys, and a bare `ANSWER:`/`LOCK AI` line. "Answer key …" and "system of equations" stay usable | ✔ |
| provenance, bounded context | numbered citations (notebook key, page, block, date, source, snapshot); ≤ 12 items | ✔ |
| context-budget exhaustion | the caller passes the tokens left from Agent 5's 3,520-token input budget. The section is a **hard bound** (trailing items dropped); budget ≤ 0, or too small even for the frame → `BUDGET_EXHAUSTED`, with no partial frame | ✔ |

## Part J — `prototypes/agent11/integrationGatewayV3.ts` (AI Command Centre, JARVIS, AI Second Brain)

Preserved from v2:
- disabled by default;
- explicit capability grants;
- per-item owner approval;
- minimal payloads (v1 allowlists);
- revocable permissions;
- content-free audit;
- version negotiation;
- idempotency keys;
- offline backoff;
- expiry;
- lock/exam hold;
- fail-closed restore.

**Ambiguous delivery** (the send outcome is `unknown`: timeout, connection lost after write, crash mid-send):
1. **Never a blind re-send.** Re-send happens only if:
   - (a) the receiver declared idempotent receipt at grant time (`receiverDedupes`, an unverified claim recorded in the grant), and then with the **same idempotency key**; or
   - (b) a **content-free status probe** (key only) answers `not-received`.
2. A probe answering `received` marks the entry delivered without a second send (tested: one send).
3. After 3 inconclusive probes, or on expiry while uncertain, the entry goes to `owner-decision`. The owner chooses `resend` (same key) or `discard`.
4. **Crash recovery:** an entry that was `in-flight` at a crash restores as `unknown`, never as "not sent".

**Interrupted permission revocation:**
1. **Write-ahead intent:** the revocation intent is persisted *before* anything else. If that write fails, the gateway enters **LOCKDOWN**: no outbound, no inbound and no new grants until `retryPersist` succeeds. The in-memory revocation applies at once either way.
2. **On restore**, intents are re-applied first. An intent only affects grants and entries issued **at or before** it, so a later explicit re-grant is not undone (tested).
3. **After revocation nothing is sent to that app**, not even a status probe (tested: zero probes). Its queued entries are dropped. Uncertain or in-flight entries become `uncertain-after-revocation` and are surfaced to the owner.

**Cancellation:**
- A queued entry is removed.
- An entry that may have left (`unknown`, `in-flight`) cannot be unsent. It is marked `cancelRequested` and moved to `owner-decision`; there a later "resend" is overridden by the cancel request.

**Questions for Agent 5 (stable identifiers and delivery semantics):**
1. Should `receiverDedupes` be a negotiated capability flag of the envelope version (e.g. `0.3`) rather than a grant-time claim?
2. Is a content-free status query (`status(idempotencyKey)`) acceptable in the contract? It reveals only the key.
3. Should `uncertain-after-revocation` items produce an owner-visible notice in the bridge UI (Agent 10)?
4. Confirm that idempotency keys remain derived from draft + approved item ids (no content).

## Tests

`tests/research/agent11/contextIntegrationV3.test.ts` contains 19 tests: Part I 10, Part J 9.
