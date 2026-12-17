# I5: remaining contract packages P4, P1, P5, P6, P7: deltas and dependencies

Agent 5, 2026-12-15. **Status: PROPOSED, documentation only.**

Each package below lists only what changes against I4-CONTRACT-FINAL. For P3 and P2 see I5-CONTRACT-P3-P2. The order (D1) is unchanged: P3 → P2 → P4 → P1 → P5 → P6 → P7.

**General rule for every package: optional fields never bypass safety.** An absent or invalid optional field always takes the more restrictive path:
- no activation;
- no delivery;
- the section is treated as an answer;
- the item is treated as disclosing;
- the result is unverified;
- the request is refused rather than truncated.

---

## P4: activation and authorization

**Current interface:**
- `ActivationEvent` has 7 exact keys.
- Agent 2 `createLockController`: `pcUnlock`, `pcLock`, `pcExamLock`, `read`.
- `engine.stillUnlocked()` compares `locked` only (S6-I01, still open per A9).
- Two sweep functions exist: `completeBaselineSweep` (unchecked) and `completeBaselineSweepChecked`.

**Proposed interface (I4, unchanged apart from these deltas):**

```ts
export interface LockState { readonly locked: boolean; readonly epoch: number; readonly source: 'pc' | 'exam' | 'handwritten' | 'initial' | 'recovery'; readonly needsOwner?: 'unidentified-lock' }
export interface BatchCompleteness { readonly expectedPages: number; readonly pageIndexes: readonly number[]; readonly recognized: readonly number[] }
// I5 deltas
export interface WatchedNotebooks { list(): Promise<readonly NotebookHandle[] | null> }   // A2 P-6: null ⇒ sweep incomplete ⇒ fail closed
// The unchecked sweep is REMOVED from the contract surface (A6 S6-D01/D02).
// ActivationEvent.firstSeenSnapshot?: SnapshotRef (A1 #4): an ANSWER first seen while locked is suppressed-by-lock forever.
```

**Reconciliation:**

| Topic | Agent proposals | Resolution |
|---|---|---|
| Baseline reset on unlock | A1 #3 `resetBaseline` (device side). A2 per-epoch baseline v2. | A2's per-epoch baseline is authoritative. `resetBaseline` is not needed in the contract: the epoch change already invalidates the old baseline. |
| Unchecked sweep | A9's partial-baseline test (`tests/reliability/agent9/activation.test.ts:49`) calls `completeBaselineSweep`, which A6 asks to remove. | Only the checked sweep stays in the contract. When Agent 2 removes the unchecked one, **Agent 9 must switch that test to the checked sweep**. This is coordination note N-1 for Agent 9, advisory only (I5-COORDINATION-NOTES). |
| Epoch check | A6 I01; A9 confirms it is open. | `stillAuthorized(entry) = !locked && epoch === entry.epoch`, re-read before every transport call (P2 F-rules). |

**Invariants:** I2-CONTRACT-SPEC §4 rules 1–9 and OD-4. Polling-path evidence is required. An explicit-baseline pass is not evidence for the polling path (I5-ACTIVATION-DELIVERY §2).

**Missing or invalid fields:**
- Missing epoch: treated as stale.
- Missing completeness: no baseline.
- Watched-notebook list `null`: no ANSWER.
- Lock record corrupt: locked.

**Acceptance:**
- `a2polling.compat` [D-01 polling] and [D-03 polling] pass.
- `a2.compat` K-7 (1)–(8) and ext D3 pass.
- A6 S6-D01..D04 and I01 are signed off.

**Dependencies:** P3, P2. Agent 1 lock persistence across restart and power loss (Windows).

**Rollback:** revert. The lock stays fail-closed.

## P1: answer structure

**Current interface:** `AnswerSection {heading, text, latex?, plots?, source}`. Agent 2 infers roles from heading prefixes.

**I5 reconciliation of vocabularies:**

| Concept | A2 P-1 | A3 §1 | A4 A5 | A5 I4 | **Proposed** |
|---|---|---|---|---|---|
| Role | answer, hint, step, explanation, check, note, clarify, unsupported | — | final-answer, hint, step, check, explanation | answer, step, explanation, hint, concept, clarification, mistake-type, check, warning, meta | `answer`, `step`, `explanation`, `hint`, `concept`, `check`, `clarification`, `unsupported`, `mistake-type`, `note`, `meta` |
| Provenance | engine, course-material, general-knowledge, standard-hint, study-service | deterministic-engine, curated-knowledge, course-material, llm-generated | — | engine-verified … ai-generated | `deterministic-engine`, `curated-knowledge`, `course-material`, `study-service`, `standard-hint`, `llm-generated` |

**Mapping rules:**
- A4 `final-answer` ↔ `answer`.
- A2 `clarify` ↔ `clarification`.
- A2 `engine` ↔ `deterministic-engine`.
- A2 `general-knowledge` ↔ `llm-generated`.
- A3's `curated-knowledge` is added, as A9 R9-I01 requires (curated content was dropped in the A2+A3 combination).
- `verified` is true only for `deterministic-engine`.

**Safety (A4 rule):** an unknown role fails closed, as `answer`. `clarification` and `unsupported` get **no** exemption from authorization (D-24). Their items are screened like hints.

**Additive fields:** `figures` (A2 P-5, at most 6) is aligned with A3 `VisualSpec` (at most 6 specs, 40 labels): one type, `figures?: readonly VisualSpec[]`.

**Missing or invalid fields:**
- Missing role: `answer`.
- Missing provenance: `llm-generated`, so unverified.
- Invalid: `invalid-answer-document`, never truncation.

**Acceptance:**
- A3, A4 and A2 emit roles on 100 % of sections.
- Validator tests pass.
- R9-I01 passes in a combined tree.

**Dependencies:** none (additive), but P6 consumes it.

**Rollback:** revert. The fields are optional.

## P5: scientific results and verification

**I5 delta (Part E): verification semantics.**

| `evidence` (A6 gates item 13) | Meaning | May be called "verified" |
|---|---|---|
| `checked` | An independent check agreed: exact arithmetic or independent symbolic | Yes (`verified-exact` / `verified-symbolic`) |
| `exact` | Computed exactly by the deterministic engine, with no independent second check | Labelled "exact result", not "verified" |
| `approximate` | Rounded or numerical. A3 `numerical-evidence` "must not present as proven". | No |
| `rule` | A rule-based conclusion, e.g. "log(0) is undefined" or a domain violation (A6 S6-F15b) | No, but **never labelled `unverified`**. It is labelled "rule-based". |
| `curated` | Curated scientific knowledge (A3 `curated-knowledge`) | It is authoritative for its content. It is not computed, so not "verified" |
| `unchecked` | No check (for example LLM text) | No |

- A failed check gives `failed`, whatever else agreed.
- `studentWork` stays separate from the engine result. A9 R9-M01 (a wrong final line is skipped) is a P5 acceptance test.
- **Trailing "=" (D-07):** accepted inside an authorized ANSWER request as an evaluation request (`3/4 + 1/6 =` gives 11/12). It **never** activates the AI by itself. Automatic equals activation (A11 EQUALS-DETECTION) is a separate future feature with its own `kind: 'EQUALS'` identity.

**Reconciliation:**
- A3 `Verification.kind` maps to check kinds: `substitution` → `independent-symbolic`; `dimensional` → `units`; `numerical-evidence` → `numerical-consistency`.
- A3 `status: verified-suspected-cause` applies to a student-work finding, not to the engine result, so it lives in `studentWork.findings`.

**Missing or invalid fields:** a missing `verification` gives `unchecked`. `verified: true` without a `checked` evidence is invalid, and the document is rejected.

**Acceptance:**
- `contracts.test.ts` P5.
- `authorization.compat` 4 (D-07) passes at the A3 head.
- A6 S6-F15b passes.

**Dependencies:** P1.

## P6: tutoring and solution authorization

**I5 delta.** OD-5 sets the defaults. The I5 Part D evidence is in I5-HINT-POLICY.

**Reconciliation:**

| Topic | A2 | A3 | A4 | Proposed |
|---|---|---|---|---|
| Level | `Reveal full/hints/feedback/guided` | `Disclosure hints-only/first-step/full` | `level hint-only/hints-first/full` | `level: 'hint-only' \| 'step' \| 'full'`. A3 `first-step` = `step` with exactly one authorized intermediate. A2 `feedback` = `hint-only` plus `check` items without corrected values. |
| Reason | — | — | `mode/explicit-request/attempts/exam-restriction/not-yet` | Adopt A4 `reason`, with `exam-restriction` (A4 term) and `grantedBy: 'policy' \| 'owner-request'`. |
| Answer key | A2 P-13 `answerKey(examId)`; A6 keeps the key out of student-facing objects | — | A6 | Answer key separate, released only on a separate request (A2 P-13, A6 item 6). |
| Correction fields | — | A3 §3 `ErrorFinding.why/correction` | A4 C3: solution-bearing | `disclosure: 'protected'` by contract (P1 items). |

**Missing or invalid fields:**
- A missing `disclosure` counts as `unknown`, and is withheld below `full`.
- A missing protected value gives generic guidance only.
- An empty result is not allowed: a generic hint is always shown.

**Acceptance:**
- D-06, D-19, D-24, D-25 and D-28 closed with independent evidence.
- Agent 6 sign-off (mandatory).

**Dependencies:** P1, P5.

## P7: language-model settings

**I5 delta (OD-6):**
- `num_ctx: 4096` is sent explicitly.
- 512 output tokens, and an input budget of 3,520.
- Over budget: refuse, never truncate (A6 O-21). Compare against `prompt_eval_count`.
- The token estimate must be conservative for non-ASCII text (A6 S6-E05).

**Reconciliation:**
- A2 P-3 `responseFormat: 'json'` conflicts with A6 O-10, which excludes `format` unless approved.
- **Proposed:** `responseFormat` stays out of the contract until the owner and A6 approve. JSON is requested in the prompt and validated on receipt, as Agent 2 already does.

**Other constraints:**
- Abort returns within 150 ms (A7 C-6, failing today at 2.10 s).
- The process exits within 2 s (W-15).

**Missing or invalid fields:** missing `capabilities` means the conservative default from Agent 1's configuration. An invalid one means the provider is refused.

**Dependencies:** Agent 1 Ollama configuration and Agent 7 measurement. **No Ollama execution is authorized.**
