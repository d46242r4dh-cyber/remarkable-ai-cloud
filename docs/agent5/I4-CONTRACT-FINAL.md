# I4: final P1–P7 contract proposals (Part B)

Agent 5, 2026-12-15.

This document supersedes I3-CONTRACT-PACKAGES wherever the two differ. It applies owner decisions D1–D8, which are approved in principle for specification and testing only.

The proposed changes below are **documentation**. No file under `src/contracts/` was modified. Each package has a test-only reference fixture in `tests/fixtures/agent5/contracts/`, tested by `tests/agent5/contracts.test.ts`.

**Order (D1):** P3 identity → P2 storage and journal → P4 activation → P1 answer structure → P5 scientific results → P6 tutoring → P7 language-model settings. A package is merged only after every package it depends on has met its acceptance criteria.

| Package | Depends on | Contract owner | Implementer(s) | Security approval | Windows verification | Reference fixture or model |
|---|---|---|---|---|---|---|
| P3 | Agent 1 B1/B2 evidence | A1 | A1, A2 | A6 | export ids on Windows | `contracts/identity.ts` |
| P2 | P3 | A1 (store), A2 (journal) | A1, A2 | A6 | **required**: all 13 storage scenarios | `models/versionedStore.ts`, `models/lifecycle.ts` |
| P4 | P3, P2 | A2 | A2, A1 | A6 | lock persistence across restart | `models/activation.ts`, `contracts/operations.ts` (recovery) |
| P1 | — (additive) | A2 | A2, A3, A4 | A6 | no | `models/authorization` tests |
| P5 | P1 | A3 | A3, A2 | A6 (provenance) | no | `contracts/verification.ts` |
| P6 | P1, P5 | A4 | A4, A3, A2 | **A6 sign-off mandatory** | no | `contracts/structuredAuthorization.ts` |
| P7 | — | A2 (contract), A1 (configuration) | A1, A2 | A6 | Ollama configuration on the target laptop (Agent 1) | `contracts/operations.ts` (planPrompt) |

Common rollback rule: each package lands as its own commit or PR on the integration branch. Rollback means reverting that merge commit there; `main` is never touched. Every package is additive, or keeps its old form as a compatibility alias for one version, so a revert never strands stored data, except P2 (see below).

---

## P3 — Stable identity

- **Affected interfaces:** `src/contracts/device.ts` (`NotebookSummary`, export result), `src/contracts/recognition.ts` (`ActivationEvent`), Agent 2 `src/activation/*` (ledger key derivation), and the response title.
- **Proposed change (documentation):**
  ```diff
  // device.ts
  + export interface NotebookIdentity { readonly documentId: string | null; readonly idProvenStable: boolean }
  + export interface PageIdentity { readonly pageId: string | null; readonly pageIndex: number }
    export interface ExportResult { …
  +   readonly identity: NotebookIdentity;
  +   readonly pages: readonly (… & { readonly identity: PageIdentity })[];
  +   readonly expectedPages: number;
    }
  // recognition.ts — ActivationEvent
  +   readonly commandId: string | null;   // null = unidentified (P4 rules)
  +   readonly epoch: number;
  ```
- **Expected behaviour:**
  - `commandId = sha256('cmd-v1|documentId|p:pageId|strokeDigest')`, but only when the document id is proven stable **and** a page id exists. Otherwise the command is unidentified.
  - `ledgerKey = 'act-' + sha256('ledger-v1|COMMAND|commandId')[0..32]`.
  - `responseId = 'rsp_' + sha256('response-v1|ledgerKey')[0..32]`. This is also the upload request key.
- **D3, copied notebooks:** a new `documentId` is a new notebook. It gets a complete fresh baseline, and commands copied into it belong to that baseline and are never eligible. If the identity is weak, absent or conflicting, the notebook **fails closed**: no ANSWER activates, while LOCK still locks.
- **Validation:** ids must be opaque, `^[A-Za-z0-9_.:-]{1,128}$`, and must never contain a notebook name or recognized text. A `pageIndex` on its own never counts as identity.
- **Migration:**
  - Run-local handles (`nb-1`) remain for display.
  - Conversation memory (D-17) is re-keyed to `documentId`.
  - Existing ledger keys from Agent 2's current derivation stay valid for suppression: old keys are kept, never re-derived.
- **Compatibility:** the mock device must expose synthetic stable ids; consumers that ignore identity still compile.
- **Owner:** contract A1; derivation A2.
- **Regression tests:**
  - `contracts.test.ts` P3 (4 tests).
  - A copied-notebook adapter in `a2.compat` (I4).
  - Agent 6 `acceptance.test.ts` moved and copied commands.
  - A mock E2E copied-notebook scenario.
- **Acceptance:**
  1. Agent 1 physical evidence that the document id survives export, rename and restart, and how copies behave.
  2. All P3 reference and adapter tests pass.
  3. Privacy scan finds 0 identifiers in titles and logs.
- **Rollback:** revert. Ledger records already written keep their keys, because suppression does not depend on re-derivation.

## P2 — Storage and response journal (D2)

- **Affected interfaces:** `src/contracts/store.ts` (`VersionedStore` added; `PrivateStore` kept), `tests/mocks/memoryStore.ts` (A1), the Agent 2 journal (`src/ai/delivery.ts`, ledger).
- **Proposed change (documentation):**
  ```diff
  + export type Revision = number;
  + export type ReadResult = { status: 'absent' } | { status: 'deleted'; revision: Revision }
  +   | { status: 'ok'; revision: Revision; value: Uint8Array } | { status: 'corrupt'; revision: Revision };
  + export type StoreErrorCode = 'LIMIT' | 'INVALID_KEY' | 'CONFLICT' | 'CORRUPT' | 'IO' | 'ABORTED';
  + export interface VersionedStore {
  +   read(ns: StoreNamespace, key: string, signal?: AbortSignal): Promise<ReadResult>;
  +   compareAndSet(ns: StoreNamespace, key: string, expected: Revision, value: Uint8Array | null, signal?: AbortSignal): Promise<boolean>;
  +   keys(ns: StoreNamespace): Promise<readonly string[]>;
  +   readonly limits: { readonly maxValueBytes: number; readonly maxResponseBytes: number; readonly keyPattern: string; readonly retainedRevisions: number };
  + }
  - export type StoreNamespace = 'recognition' | 'activation' | 'ledger' | 'lock' | 'subjects' | 'study' | 'learning-memory';
  + export type StoreNamespace = … | 'response' | 'journal' | 'operational';
  ```
- **Expected behaviour:**
  - Content is complete and flushed before publication.
  - Publication is an atomic, **non-overwriting** primitive. Windows rename is **not** assumed to be non-overwriting.
  - Every write passes an explicit expected revision (CAS). Concurrent writers: exactly one wins; the other gets `false` or `CONFLICT`.
  - Published versions are immutable, and each revision header links to the previous version.
  - SHA-256 detects corruption. A damaged **latest** revision gives `CORRUPT`, with no fallback to an older one; writes to that key are refused until an explicit repair.
  - Recovery: temporary files are never trusted, and leftovers are reported.
  - Power-loss guarantees are claimed only as far as Agent 1 verifies them on Windows.
- **Limits:** 64 KiB per structured record, 4 MiB per response PDF (provisional; confirmed by A7 measurement).
  - A refused write gives a visible `LIMIT` failure.
  - A record is never truncated.
  - A response over the limit becomes `failed('pdf-too-large')` and nothing is uploaded.
- **Explicit cleanup procedures (D2, D7):**
  - Owner-initiated only; no automatic deletion.
  - Each procedure lists what it removes, writes tombstones, and is CAS-protected.
  - Preserved records and their reasons are in I4-RETENTION.
- **Snapshots:** at most 20 per notebook. On reaching the limit, warn and stop taking new snapshots for that notebook. Never delete automatically.
- **Validation:**
  - Key pattern `^[A-Za-z0-9_.-]{1,128}$`.
  - Bounded reads: never read more than the limit plus the header.
  - The header (key, revision, previous, length, digest) is checked on every read.
  - The journal state machine has explicit edges (13 states, including `needs-owner`).
- **Migration:**
  - `PrivateStore.put` becomes read plus CAS, and conflicts are logged.
  - `putIfAbsent(k, v)` ≡ `compareAndSet(k, 0, v)`.
  - Agent 2's current journal vocabularies are mapped once by a reader and never rewritten in place.
- **Compatibility:**
  - The memory mock gains revisions, limits and key validation (fixes D-21).
  - Tests that rely on `../` keys or oversize values change on purpose.
- **Owner:** store A1 (Windows implementation); journal A2.
- **Regression tests:**
  - `versionedStore.test.ts` (13).
  - `store.compat.test.ts` (13, run against the real store when it exists).
  - Agent 6 `storage.test.ts`.
  - The mock E2E storage-conflict and limit scenarios.
- **Windows verification (required):**
  - All 13 storage scenarios on Windows, including crash, torn-write and bit-flip injection.
  - Proof that the publish primitive refuses an existing name.
  - Two processes racing for the same revision.
- **Acceptance:** all of the above pass on Windows; A6 signs off.
- **Rollback:** revert the code. Data written in v2 format stays readable by a v2 reader kept in place, so the integration branch must not drop the reader while v2 data exists. **P2 is the only package whose rollback needs a data plan.**

## P4 — Activation and authorization (D4)

- **Affected interfaces:** Agent 2 `src/activation/*`, `src/ai/answerFlow.ts` (`handle`, `baseline`, `stillUnlocked`); new `LockState` and `BatchCompleteness` types in `recognition.ts`; the Agent 1 PC lock commands.
- **Proposed change (documentation):**
  ```diff
  + export interface LockState { readonly locked: boolean; readonly epoch: number; readonly source: 'pc' | 'exam' | 'handwritten' | 'initial' | 'recovery'; readonly needsOwner?: 'unidentified-lock' }
  + export interface BatchCompleteness { readonly expectedPages: number; readonly pageIndexes: readonly number[]; readonly recognized: readonly number[] }
  ```
- **Expected behaviour:** I2-CONTRACT-SPEC §4 rules 1–9, plus D4:
  - An unidentified confident `LOCK AI` locks, and missing identity never prevents locking. It is reported, never silently dismissed, never unlocked automatically.
  - Recovery runs at the PC: the owner starts it; the ambiguity is resolved either by removing the command on the tablet or by the owner confirming that exact command, identified by its stroke digest. Then a new epoch starts, then a complete fresh baseline, then answers resume.
  - A generic confirm-ignore does **not** exist. Recovery cannot bypass an active PC or exam lock, nor an incomplete baseline. This is documented, not implemented.
- **Validation:**
  - Completeness: `pageIndexes` must be unique and equal `0..expectedPages-1`, and every page must be recognized.
  - Delivery checks the epoch: `locked === false && epoch === entry.epoch`.
- **Migration:** a lock record without an epoch reads as locked, epoch 0.
- **Compatibility:** Agent 2's own tests that expect a first-look LOCK to be consumed must change; this is intended.
- **Owner:** A2; the PC surface is A1, and the recovery user experience is A10.
- **Regression tests:**
  - `activation.test.ts` (13).
  - `contracts.test.ts` D4 (4).
  - `a2.compat` K-7 (1)–(8) plus the I4 additions.
  - Agent 6 `acceptance.test.ts` and `activation.test.ts`.
  - Mock E2E adversarial scenarios 1–7.
- **Windows verification:** lock and epoch survive process restart and power-loss rollback, failing closed.
- **Acceptance:** D-01, D-03 and D-04 are closed by independent regression evidence (the adapters pass at the fixed head); A6 signs off S6-D01..D04 and I01.
- **Rollback:** revert. The lock state is still fail-closed under the old code.

## P1 — Answer structure

- **Affected interface:** `src/contracts/answer.ts`.
- **Proposed change (documentation):**
  ```diff
  + export type SectionRole = 'answer' | 'step' | 'explanation' | 'hint' | 'concept' | 'clarification' | 'mistake-type' | 'check' | 'warning' | 'meta';
  + export type Disclosure = 'none' | 'intermediate' | 'protected' | 'unknown';
  + export interface ContentItem { readonly field: 'text' | 'formula' | 'equation' | 'graph' | 'plot-label' | 'table' | 'corrected-value' | 'diagram-label' | 'metadata' | 'alternative'; readonly value: unknown; readonly disclosure: Disclosure; readonly intermediateId?: string }
    export interface AnswerSection { …existing;
  +   readonly role?: SectionRole;              // absent ⇒ 'answer'
  +   readonly items?: readonly ContentItem[];  // structured content; heading/text/latex/plots kept for compatibility
    }
    export interface AnswerDocument { …existing;
  +   readonly responseId?: string;
    }
  ```
  Agent 2 currently infers roles from heading prefixes (`sectionRole` in `src/ai/study.ts` @ `de97539`). P1 replaces that inference with an explicit field. Heading prefixes stay only as a fallback for legacy producers, and a legacy section without a role is treated as `answer`.
- **Validation:**
  - Exact keys.
  - Text ≤ 16 KiB per section.
  - LaTeX ≤ 32 × 2 KiB.
  - Finite plot points, ≤ 2 000 per series.
  - Document ≤ 64 KiB.
  - Any violation gives `invalid-answer-document`, never truncation.
- **Migration:** additive. Producers add `role` and `items`; the composer maps `latex` and `plots` to items with `disclosure: 'unknown'` until the producer classifies them.
- **Compatibility:** renderers that ignore `items` still render the legacy fields. Authorization (P6) uses `items` where present and treats everything else as `unknown`.
- **Owner:** A2 contract; A3, A4 and A2 as producers.
- **Regression tests:**
  - Validator tests.
  - Every producer emits roles.
  - The renderer never renders an unscreened field.
- **Acceptance:** validators pass; A3 and A4 emit `role` on 100 % of sections in their suites.
- **Rollback:** revert. The fields are optional.

## P5 — Scientific results and verification (D6)

- **Affected interface:** `SolverResult` in `answer.ts`.
- **Proposed change (documentation):**
  ```diff
    export interface SolverResult { …existing (verified kept as alias);
  +   readonly verification: { readonly label: 'verified-exact' | 'verified-symbolic' | 'numerically-consistent' | 'approximate' | 'failed' | 'unverified';
  +                            readonly checks: readonly { readonly kind: 'exact-arithmetic' | 'independent-symbolic' | 'numerical-consistency' | 'domain' | 'units' | 'approximate'; readonly passed: boolean }[] };
  +   readonly finalAnswer?: { readonly values: readonly { readonly n: number; readonly d: number }[]; readonly symbols: readonly string[] };
  +   readonly studentWork?: { readonly correct: boolean; readonly firstErrorLine?: number };
    }
  ```
- **Expected behaviour:**
  - `verified === true` only for `verified-exact` or `verified-symbolic`.
  - Numeric sample agreement alone gives `numerically-consistent`, which is never "verified".
  - Domain and unit checks alone verify nothing.
  - `studentWork.correct` is reported separately from the engine's result.
  - A trailing `=` (D-07) is accepted as an evaluation request. It does **not** activate the AI by itself; activation stays with ANSWER (F12 automatic mode is disabled by default).
- **Validation:** `verified` must agree with `verification.label`.
- **Migration:** `verified` stays one version as an alias.
- **Owner:** A3; composition shows the label (A2).
- **Regression tests:**
  - `contracts.test.ts` P5 (3).
  - `authorization.compat` 4 and 5.
  - Agent 9 science reliability.
  - Mock E2E scenario 16.
- **Acceptance:** D-07 closed (`3/4 + 1/6 =` gives 11/12, verified-exact); D-18 resolved by the separate `studentWork`.
- **Rollback:** revert. Additive.

## P6 — Tutoring and solution authorization (D5)

- **Affected interfaces:** a new shared module proposed at `src/contracts/authorization.ts` (types only), with one implementation owned by A4. A3 `check.ts`, A4 `session.ts` and `tutor`, and A2 `src/ai/study.ts` all **call** that one implementation; today there are three policies.
- **Expected behaviour (D5):**
  - **Primary mechanism: structured authorization.** Every content item carries the producer's `disclosure` classification, and an `unknown` classification counts as disclosing.
  - Hint-only mode admits the roles hint, concept, clarification and mistake-type, the fields text and formula, and only items with disclosure `none`.
  - Step mode additionally admits equations and `intermediate` items whose `intermediateId` is explicitly authorized and which do not equal a protected final value.
  - All fields are protected: text, formulas, equations, graphs, plot labels, tables, corrected values, diagram labels, metadata and alternative representations.
  - No reliable protected value means conservative generic guidance only.
  - The value and phrase screen (equivalent numbers, fractions, LaTeX `\frac`, reversed equations, phrases like "to get 4") is **defence in depth and regression coverage, not proof of non-disclosure**.
  - Hidden PDF content and metadata are never written.
- **Validation:** `authorize` is the last step before composition, and the composer refuses a document that has not passed it.
- **Migration:** the three policies are replaced by one, in three PRs: A4 first, then A3 and A2 switch to it.
- **Compatibility:** hint output becomes shorter and more generic where classification is missing. This is intended.
- **Owner:** policy A4; reasoning content A3; final composition A2.
- **Regression tests:**
  - `contracts.test.ts` P6 (7).
  - `authorization.test.ts` (6).
  - `authorization.compat` 1, 6, 7 and 8.
  - `a2study.compat` (I4).
  - Mock E2E scenario 15.
  - Agent 6 science and study suites.
- **Acceptance:** D-05, D-06 and D-19 closed with independent evidence. **Agent 6 sign-off is mandatory.**
- **Rollback:** revert to the previous policies on the integration branch. The leaks return, so rollback also blocks hint modes (fail closed: full answers only on explicit request).

## P7 — Language-model settings

- **Affected interface:** `src/contracts/llm.ts`.
- **Proposed change (documentation):**
  ```diff
  + export interface LlmCapabilities { readonly contextTokens: number; readonly maxOutputTokens: number; readonly tokenizer: 'estimate' | 'exact' }
    export interface LlmProvider { …existing;
  +   readonly capabilities?: LlmCapabilities;
    }
  ```
- **Expected behaviour:**
  1. There is no fixed window; it comes from configuration.
  2. Output is reserved first.
  3. Essential parts (system prompt, question, required context) are never trimmed.
  4. Trimming order: oldest history, then earlier pages, then course material.
  5. If the window is too small, the result is `insufficient-context`, shown to the user, and the question is never silently lost.
  6. Trimmed parts are recorded.
  7. Cancellation is honoured (S6-E01).
- **Validation:** positive integer sizes; conservative token estimate for symbol-heavy text.
- **Migration:** `capabilities` is optional, and a conservative default is set by Agent 1's configuration.
- **Owner:** contract A2; configuration A1; measurement A7.
- **Regression tests:** `contracts.test.ts` P7 (3); Agent 2 prompt-builder tests; Agent 6 E-series.
- **Windows verification:** the Ollama configuration on the target laptop (Agent 1), sized from Agent 7's measurements. **No Ollama runs are authorized in this batch.**
- **Acceptance:** the measured context size and memory headroom are recorded by Agents 7 and 1; the insufficient-context path is tested.
- **Rollback:** revert. Optional field.

## Owner decisions still open per package
- **P2:** the publish primitive (Agent 1 proof); `retainedRevisions` (proposed 4).
- **P3:** the evidence threshold for "proven stable".
- **P4:** the PC recovery user experience (A10).
- **P6:** whether `step` is the default for tutor sessions.
- **P7:** the default context size, pending measurement.
