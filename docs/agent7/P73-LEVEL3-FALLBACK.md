# P7.3 Part K: Level 3 deterministic fallback, a proposal (pending owner approval)

Agent 7, P7.3 checkpoint 6. **Proposal only. It is not enabled anywhere.** No production code was changed. The reference model and its tests live in Agent 7's benchmark folder and are imported by no agent.

**Coordination:**

| Agent | Role |
|---|---|
| Agent 2 | answer flow, delivery |
| Agent 3 | engine results and evidence labels |
| Agent 4 | learning records |
| Agent 5 | contracts |
| Agent 6 | security, privacy |
| Agent 10 | user-facing wording |
| Owner | approval |

## 1. What Level 3 is

It is rung 3 of the low-memory ladder (`P72-RUNTIME-ARCHITECTURE.md` §6). It applies when **the local model cannot be admitted** under the owner resource policy, **and** Agent 3's deterministic engine has fully solved the question with a verified result.

In that case the bridge **may** deliver the engine's verified result **without** an AI explanation. The result carries an explicit notice that the explanation is unavailable because of low memory.

Otherwise the request is deferred (rung 4), exactly as today.

**It changes what the user receives.** That is why it requires the owner's opt-in and is off by default.

## 2. Rules (reference model: `benchmarks/agent7/fallback/level3.ts`)

Checked in this order. **Level 3 is never more permissive than the normal path.**

1. **Activation, lock epoch and exam restrictions first.** If activation is invalid, the lock epoch is stale, the AI is locked, or exam restrictions are active, the request is **refused**, as on the normal path.
2. **Not applicable** if the model can be admitted: the normal path runs.
3. **Off by default.** Without the owner's opt-in, the request is **deferred** (rung 4).
4. **Engine must have solved it.** Partial, unsupported, needs-clarification or error results are deferred.
5. **Never silently downgrade verification.** Only `verified-exact`, `verified-symbolic` and `verified-checked` are delivered. `numerically-consistent`, `approximate`, `failed` and `unverified` are deferred.
6. **Hint-mode restrictions.** In `hint` or `tutor` mode, or with `hintsFirst`, an engine output that reveals the final answer is deferred. The engine is asked with the same mode and `hintsFirst` as the request.
7. **Delivered document:**
   - the explicit notice comes first (Agent 10 writes the wording; the model uses a placeholder key);
   - `model: null`, so no claim that a model produced anything;
   - the engine's evidence label is copied unchanged;
   - mode and `hintsFirst` are unchanged.
8. **Delivery safeguards.** The document goes through the normal ledger and delivery coordinator: same request key, one response per command, reconciliation unchanged. It never uploads directly.
9. **Learning.** No learning record is created unless learning memory is on **and** the owner separately authorized records from deterministic-only answers. If one is created, it is marked `source: deterministic-fallback` with the evidence label.

## 3. Synthetic tests (`benchmarks/agent7/test/level3.test.ts`)

**Exhaustive check.** All 62,720 combinations of these inputs:
- owner opt-in, activation, lock epoch, exam restriction;
- 7 study modes, `hintsFirst`, model admissibility;
- 5 engine statuses, 7 evidence labels;
- reveals-final-answer, learning authorization.

Results:
- **0 invariant violations.**
- Outcomes: 114 deliver, 54,880 refuse, 3,806 defer, 3,920 not applicable.
- 57 of the 114 deliveries carry an authorized learning record.
- A separate test confirms that nothing is delivered without the owner opt-in.

**The invariants** (a separate restatement of the requirements):
- no delivery without opt-in;
- no bypass of activation, lock epoch, exam restriction or hint mode;
- no replacement of an admissible model answer;
- no unsolved or unverified delivery;
- notice present;
- no model claim;
- evidence label unaltered;
- delivery path unchanged;
- no unauthorized learning record;
- mode unchanged;
- restrictions always refused.

**Mutation checks: each weakened safeguard is caught (7/7).**
- ignores the exam restriction;
- accepts approximate evidence;
- ignores hint mode;
- claims a model;
- always records learning;
- enabled by default;
- ignores the lock epoch.

## 4. What it would cost and save [E]

**Saves:** the time until a verified answer appears, when memory is short. Instead of deferring until the model can be loaded (minutes, or never at typical 0.6–0.9 GB availability; see `P73-LAPTOP-PROCEDURES.md` §1), the engine answer takes milliseconds (Part E: ≤ 25 ms for most cases).

**Costs:**
- no explanation;
- a visible notice;
- the engine's coverage limits.

Most hostile or unusual questions are refused by the engine and stay deferred.

## 5. Decisions needed

| # | Decision | Owner |
|---|---|---|
| K-D1 | Adopt Level 3 at all (opt-in setting) | owner |
| K-D2 | Notice wording; placement in the PDF | Agent 10, Agent 2 |
| K-D3 | Which evidence labels qualify (proposal: the three verified labels only) | Agent 3, owner |
| K-D4 | Learning records from deterministic answers (proposal: off unless separately authorized) | Agent 4, Agent 6, owner |
| K-D5 | Contract field for "no model" (`model: null`) and the notice key | Agent 5, Agent 2 |

Until K-D1 is decided, the ladder stays: rung 2 → rung 4 (defer).
