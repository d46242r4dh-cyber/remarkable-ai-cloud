# I1-C: Unified minimal shared-contract proposal

**Author:** Agent 5 · **Date:** 2026-12-15 · **Status: PROPOSAL ONLY.** `src/contracts/` is unchanged. Under `AGENTS.md` §3, every change goes through a `contracts/<topic>` pull request, reviewed by Agent 1, approved by the owner, and merged first in its cycle.

The design rules: **additive first**, optional fields where a default is safe, new files rather than reshaped old ones, validators for everything that crosses a trust or persistence boundary, and **no field that carries a notebook name, a raw tablet identifier or notebook content into persistent keys**. Each item merges, where possible, proposals that already exist: A1-001 (Agent 1), P-1..P-4 (Agent 2), the local types on the Agent 3 and Agent 4 branches. Notation: **Owner** = the agent who writes the contract change; **Affected** = the agents who must update in the same cycle.

Proposed new files: `contracts/identity.ts`, `contracts/journal.ts`, `contracts/science.ts`, `contracts/tutoring.ts`. Changes to existing files: `device.ts`, `recognition.ts`, `answer.ts`, `store.ts`, `llm.ts`, `study.ts`.

---

### 1. Stable notebook and page identities
- **Existing:** `NotebookHandle` is "opaque, **run-local**"; pages are identified only by `pageIndex`.
- **Limitation:** the ledger, lock baseline, conversation memory and learning-memory scopes are persistent but keyed by values that change on restart or on page insertion. A2 already works around this with a local `IdentitySource` (P-2); A1 proposes an HMAC handle (A1-001 §1–2).
- **Proposal (unify A1-001 §1–2 with A2 P-2):** new `contracts/identity.ts`:
  ```ts
  type NotebookKey = string & { __brand: 'NotebookKey' }   // 'nb_' + 32 hex, keyed hash (per-install secret)
  type PageKey = string & { __brand: 'PageKey' }
  interface PageIdentity { readonly pageKey: PageKey | null; readonly source: 'device' | 'content' | 'none' }
  interface IdentitySource { notebookKey(h: NotebookHandle, s: AbortSignal): Promise<NotebookKey | null>;
                             pageIdentity(h: NotebookHandle, snap: SnapshotRef, pageIndex: number, s: AbortSignal): Promise<PageIdentity> }
  ```
  `NotebookPage` gains optional `pageKey?` and `pageKeySource?`. `NotebookHandle` stays run-local (no breaking redefinition); persistent state must use `NotebookKey`.
- **Owner:** A1 (identity.ts, device.ts). **Affected:** A2 (ledger, conversation), A4 (memory scope ids).
- **Compatibility:** additive. A2 swaps its local interface for the contract one.
- **Validation:** key regex `^[A-Za-z0-9_-]{8,128}$`; never derived from display names.
- **Security:** the per-install secret lives only in the private data root; keys are not reversible; a `'content'` page key means "same content", never "same page".
- **Migration:** none (no persisted production data yet). Mock gains deterministic synthetic keys.
- **Tests:** stability across mock "restart"; page insertion keeps keys; rename keeps keys; validator rejects names.

### 2. Device listing and change detection
- **Existing:** `DeviceClient.listFolder`, `pollChanges → ChangeEvent{changedPages: number[]}`.
- **Limitation:** no baseline reset (A1-001 §3), no reason flag (A2 P-4), page changes by index only, no metadata types for the A1 change-detection core.
- **Proposal:** `ChangeEvent` gains optional `changedPageKeys?: readonly PageKey[]` and `reason?: 'edit' | 'baseline' | 'first-seen'`; `DeviceClient` gains optional `resetBaseline?(notebook, signal)`. Keep `changedPages` (display and back-compat).
- **Owner:** A1. **Affected:** A2.
- **Compatibility:** additive.
- **Validation:** `isChangeEvent` validator (new).
- **Security:** `first-seen` must never produce answers (see item 5).
- **Migration:** mock reports `reason`.
- **Tests:** insertion, removal, unknown metadata, `first-seen` handling.

### 3. Recognition results and uncertainty
- **Existing:** `RecognizedBlock{kind, content, confidence, bbox}`.
- **Limitation:** one confidence per block; no alternatives, no "recognizer is a mock" flag, no per-page failure type in the contract (A2 has `RecognitionFailure` locally).
- **Proposal:** optional `alternatives?: readonly {content: string; confidence: number}[]` (≤ 5), `lineId?: number`; `RecognitionResult` gains optional `provider?: {name: string; synthetic: boolean}` and `status?: 'complete' | 'partial'`. New `RecognitionFailure` union exported.
- **Owner:** A2. **Affected:** A3 (min-confidence logic), A4 (notes extraction).
- **Compatibility:** additive, but `isRecognitionResult` uses **exact keys**, so the validator must be updated in the same PR (it would otherwise reject the new optional keys).
- **Validation:** bounded alternatives; confidences in [0,1].
- **Security:** alternatives are untrusted text too; command detection must use only the primary reading (an alternative must never create an `ANSWER`).
- **Tests:** validator accepts old and new shapes; alternative "ANSWER" never activates.

### 4. Activation events
- **Existing:** `ActivationEvent{kind, notebook, snapshot, pageIndex, bbox, confidence, ledgerKey}`.
- **Limitation:** no record of when the command first appeared (A1-001 §4), no identity mode, no epoch.
- **Proposal:** add `firstSeenSnapshot: SnapshotRef`, `epoch: string`, `identity: 'strokes' | 'page-cell'`. Breaking for the exact-key validator → coordinated PR.
- **Owner:** A2. **Affected:** A1 (journal), tests.
- **Compatibility:** breaking only for `isActivationEvent`; no persisted events exist yet.
- **Validation:** exact keys, lengths.
- **Security:** an event whose `firstSeenSnapshot` predates the current unlock epoch is recorded `suppressed-locked`, never answered.
- **Tests:** written-while-locked then unlock → no answer.

### 5. Unlock baseline completeness
- **Existing:** not in contracts; A2 has a local v2 baseline with `cover` flags and a sweep marker.
- **Limitation:** **confirmed defect** (BRANCH-REVIEW §2): a baseline built from a partial batch is marked complete. Completeness is a cross-agent fact (A1 knows which notebooks/pages were exported, A2 knows which were recognized).
- **Proposal:** batch input carries an explicit completeness statement: `BatchCompleteness { notebook; expectedPages: number; recognizedPages: number; complete: boolean }`, produced from A1's export count and A2's recognition result. **Rule:** a baseline may be established only from a `complete` batch; otherwise nothing is answered and the next batch retries. A sweep completes only with the explicit notebook list (A2's `completeBaselineSweepChecked(epoch, notebooks)`); notebooks first seen after the sweep get `reason: 'first-seen'` and **establish a baseline rather than answer**.
- **Owner:** A2 (rule), A1 (expected page count). **Affected:** A1, A2.
- **Compatibility:** additive.
- **Validation:** `recognizedPages <= expectedPages`.
- **Security:** fail closed: incomplete = no answers.
- **Tests:** the reproduction from BRANCH-REVIEW §2 as a regression test; first-seen notebook with an old `ANSWER`.

### 6. Answer requests
- **Existing:** `AnswerRequest{notebook, snapshot, pageIndex, question, context, subject, mode, detail, hintsFirst}`.
- **Limitation:** no authorization (item 14), no attempt count, no stable keys, no curriculum ids, context source tags ignored by A3.
- **Proposal:** optional `notebookKey?`, `pageKey?`, `authorization?: SolutionAuthorization` (item 14), `attempt?: {attempts: number; hintsGiven: number}`, `courseIds?: readonly string[]`, `requestId?: string` (ledger key). Defaults keep today's behaviour.
- **Owner:** A2. **Affected:** A3, A4.
- **Compatibility:** additive.
- **Validation:** new `isAnswerRequest` with size limits (≤ 64 question blocks, ≤ 200 context blocks).
- **Security:** `authorization` is set by A2/A4 from state, never from recognized text.
- **Tests:** solvers ignore unknown optional fields; defaults preserved.

### 7. Answer document structure
- **Existing:** `AnswerDocument{request, sections, verified, warnings}`.
- **Limitation:** embeds the whole request (including untrusted context) in the output object; no document kind (answer, exam paper, answer key, flashcards), no title, no transcript.
- **Proposal:** add `kind: 'answer' | 'exam-paper' | 'exam-key' | 'study-guide' | 'flashcards'` (optional, default `'answer'`), `title?: string` (≤ 120, no notebook name), `transcript?: readonly RecognizedBlock[]` (what was read, shown as such), `interim: true` label constant for F15.
- **Owner:** A2. **Affected:** A3, A4.
- **Compatibility:** additive.
- **Validation:** `isAnswerDocument` with total-size limit before rendering.
- **Security:** titles never contain notebook names (privacy); `exam-key` documents are rendered and delivered separately (item 17).
- **Tests:** composer rejects oversize documents; kind round-trip.

### 8. Structured answer section roles
- **Existing:** `AnswerSection{heading, text, latex?, plots?, source}`. Roles are inferred from **heading text** ("Hint — …", "Final answer") by A2 and A4 guards.
- **Limitation:** string-matching headings is fragile and is the root of the A4 leak class.
- **Proposal (A2 P-1, accepted in principle):** `role?: 'answer' | 'hint' | 'step' | 'explanation' | 'check' | 'finding' | 'note' | 'source'`. Producers **must** set it; consumers treat a missing role as `'answer'` (most restrictive for authorization).
- **Owner:** A2 (contract), A3/A4 (producers). **Affected:** all.
- **Compatibility:** additive. A4's local `RoledSection` becomes the contract type.
- **Validation:** enum check.
- **Security:** authorization filters by role **and** screens every field (`text`, `latex`, `plots`, `visuals`), not text only.
- **Tests:** a hint section carrying `latex: ['x = 4']` is withheld in hint mode.

### 9. Answer provenance
- **Existing:** `source: 'engine' | 'course-material' | 'general-knowledge'` — mixes *how* (engine) with *from where* (course material).
- **Limitation:** cannot say "curated knowledge" (A3 biology) or "AI-generated", which the spec requires to be distinguishable (F30; LLM never produces an unchecked number).
- **Proposal:** add `provenance?: 'calculated' | 'curated' | 'ai-generated' | 'student-supplied'` and `basis?: 'course-material' | 'general-knowledge' | 'notes'`. Keep `source` (deprecated, derived). A3's `Provenance` maps 1:1.
- **Owner:** A2. **Affected:** A3, A4.
- **Compatibility:** additive.
- **Validation:** enum; an `ai-generated` section may not contain a number that is not present in a `calculated` section (A2 check, see item 12).
- **Security:** none beyond honesty of labels.
- **Tests:** composer renders provenance labels; LLM sections always `ai-generated`.

### 10. Scientific visualization specifications
- **Existing:** `plots?: {title, series:{label, points}[]}[]`.
- **Limitation:** loses axes, units, key points and graph kind; diagrams (force diagrams, cycles, flowcharts, structures) have no representation and reach the composer as text (A3).
- **Proposal:** new `contracts/science.ts` with A3's `GraphData` (axes with label, unit, min, max; series; key points; kind) and `DiagramData` union (force-diagram, flowchart, cycle, structure); `AnswerSection.visuals?: readonly (GraphData | DiagramData)[]`. Keep `plots`.
- **Owner:** A3 (types), A2 (rendering). **Affected:** A2, A3.
- **Compatibility:** additive.
- **Validation:** `isVisual` with hard bounds (≤ 4 series × 2000 points, ≤ 40 nodes, finite numbers, label length ≤ 60).
- **Security:** labels are text in the PDF (escaped by the renderer); bounds prevent rendering DoS.
- **Tests:** renderer conformance for each visual kind; oversized visuals refused.

### 11. Structured student error findings
- **Existing:** none in contracts; A3 `ErrorFinding`, A4 `MistakeKind` and its own check logic.
- **Proposal:** `contracts/science.ts`: `ErrorFinding{kind, step, issue, hint, why?, correction?, confidence: 'certain' | 'likely'}` with A3's 12 kinds as the enum. `why` and `correction` are **solution-bearing** fields and fall under authorization (item 14).
- **Owner:** A3. **Affected:** A4 (learning memory records `kind`), A2 (rendering).
- **Compatibility:** additive (`SolverResult.findings?`).
- **Validation:** enum, length limits.
- **Security:** the confirmed A3 leak is a "why" containing the corrected value: the authorization filter must drop `why`/`correction` when the solution is not authorized.
- **Tests:** hints-first check-my-work output contains no corrected value.

### 12. Calculation verification
- **Existing:** `SolverResult.verified: boolean` — A3 sets it true also when it checked a **wrong** student answer, and for "undefined" results.
- **Proposal:** `verification?: {status: 'verified' | 'refuted' | 'unverifiable' | 'not-applicable'; method: string; checkedValues?: readonly string[]}`. `verified` keeps meaning "the engine checked its own output".
- **Owner:** A3. **Affected:** A2 (engine-wins rule), A4 (grading via `CalculationChecker`).
- **Compatibility:** additive.
- **Validation:** enum.
- **Security:** A2 compares numbers in AI text with `checkedValues`; mismatch → engine wins, disagreement shown (spec §6).
- **Tests:** LLM text with a wrong number is flagged.

### 13. Study modes
- **Existing:** `StudyMode` (7 values). A4 adds `step-by-step` locally; A3 implements a per-mode render policy; A4 also implements one.
- **Proposal:** add `'step-by-step'` to `StudyMode` (additive union widening), and make **A4 the single owner of the mode policy** exported as data: `ModePolicy{revealAnswer: 'never' | 'after-attempts' | 'on-request' | 'always'; showSteps; showCorrections; maxHintLevel}`. A3 renders by policy flags, not by mode names.
- **Owner:** A4. **Affected:** A2, A3.
- **Compatibility:** widening a union is breaking for exhaustive `switch` statements: coordinated PR.
- **Validation:** enum.
- **Security:** single policy prevents divergent leak behaviour.
- **Tests:** a table test per mode across A3 output + A4 filter.

### 14. Solution authorization
- **Existing:** `hintsFirst: boolean` only; A4 decides locally from caller-supplied `attempts`/`solutionRequested`.
- **Proposal:** `SolutionAuthorization{level: 'hint-only' | 'hints-first' | 'full'; reason: 'mode' | 'explicit-request' | 'attempts' | 'exam-lock'; grantedBy: 'policy' | 'owner'}` computed by A4 from mode + session state, carried in `AnswerRequest.authorization`, enforced by **one shared filter** applied by A2 just before composition (defence in depth: A3 and A4 also respect it).
- **Owner:** A4 (decision), A2 (final enforcement). **Affected:** A3.
- **Compatibility:** additive; default derived from `hintsFirst`.
- **Validation:** enum.
- **Security:** never derived from recognized text ("give me the answer" written on the page may *request*, A4 decides).
- **Tests:** adversarial matrix: every role × field × mode.

### 15. Tutoring session state
- **Existing:** none in contracts; A4 `SessionRecord` state machine.
- **Proposal:** `contracts/tutoring.ts` exports only the **handoff**: `TutoringSessionRef{sessionId; state: 'active' | 'awaiting-attempt' | 'completed' | 'expired'; step; totalSteps}` returned with a response. Internals stay in A4.
- **Owner:** A4. **Affected:** A2 (stores the ref with the conversation).
- **Compatibility:** additive.
- **Security:** session ids are random, scoped, never notebook names.
- **Tests:** expiry; restart continues a session.

### 16. Learning-memory scope
- **Existing:** `LearningRecord{topic, subject, outcome, at}`; opt-in only stated in docs; A4 scopes by fingerprinted notebook/course ids.
- **Proposal:** `LearningScope = {kind: 'notebook'; key: NotebookKey} | {kind: 'course'; id: string} | {kind: 'default'}`; `LearningRecord` gains optional `scope?` and `errorKind?`. One authoritative opt-in setting (PC-side config `learningMemory.enabled`, PREFERENCES §5), read by A4 — not two.
- **Owner:** A4. **Affected:** A1 (config), A2.
- **Compatibility:** additive.
- **Security:** when disabled, **nothing** derived from notes is persisted, including flashcard decks (confirmed A4 gap); delete operations cover every namespace holding learner data.
- **Tests:** memory off → zero writes to `learning-memory` and `study` content keys.

### 17. Protected exam answer keys
- **Existing:** `PracticeExam{title, questions[{prompt, answer, explanation…}]}` — answers inline.
- **Proposal:** `PracticeExamPaper{title, questions[{id, prompt, marks, difficulty}]}` and `PracticeExamKey{examId, answers[{id, answer, explanation}]}`; `StudyService.practiceExam` keeps its signature (deprecated) and a new `practiceExamSplit()` returns both. A2 renders **two documents**; the key is delivered only when authorized (never during exam lock).
- **Owner:** A4. **Affected:** A2.
- **Compatibility:** additive.
- **Security:** the paper object type has no answer field at all (type-level guarantee).
- **Tests:** serialize the paper → no answer strings present.

### 18. Revisioned storage and compare-and-swap
- **Existing:** `PrivateStore{get, put, putIfAbsent, delete, keys}`.
- **Limitation:** no CAS; A2 `ledger.advance`/baseline and A4 `writeRecord` emulate it in-process only; no size limit; no `journal` namespace.
- **Proposal:** optional `getVersioned?(ns, key): Promise<{value; revision: string} | null>` and `compareAndSet?(ns, key, expectedRevision: string | null, value): Promise<boolean>`; namespaces `'journal' | 'delivery'`; documented max value size (e.g. 4 MiB) and key regex. A2 and A4 drop their emulations when the method exists.
- **Owner:** A1. **Affected:** A2, A4.
- **Compatibility:** additive (optional methods); memory mock implements them.
- **Security:** single-process assumption documented until production store supports CAS; corrupt values never silently overwritten.
- **Tests:** a shared store conformance suite (atomic create, CAS conflict, size limit, key validation) run against memory and production stores.

### 19. Response lifecycle
- **Existing:** none in contracts; A2 has a 12-state ledger; A1-001 proposes a 9-state journal. They differ.
- **Proposal:** `contracts/journal.ts` adopts **A2's implemented state set** (it is tested) mapped to A1's names: `reserved, processing, composed, delivery-pending, delivery-unknown, delivered, completed, failed, abandoned, suppressed-by-lock, no-op, pre-existing`, with an explicit transition table and `RequestJournal{begin, transition(key, from, to), get, pending}` on top of item 18 CAS. A2 owns states up to `composed`; A1 owns `delivery-*`/`delivered`.
- **Owner:** A1 + A2 jointly (A1 writes the file). **Affected:** A1, A2.
- **Compatibility:** new file.
- **Security:** `delivery-unknown` is never retried blindly.
- **Tests:** crash at every state (recovery suite).

### 20. Upload idempotency and reconciliation
- **Existing:** `UploadRequest{pdf, title, requestKey}`, `UploadResult{status: 'uploaded' | 'already-present'}`. The **mock** dedupes by key in memory; the real tablet has **no verified** way to do that.
- **Proposal:** formalize A2's `DeliveryPort`: `UploadResult.documentRef?: string | null`; `DeviceClient.reconcile?(req: {requestKey; title}, signal): Promise<'present' | 'absent' | 'unknown'>`; `DeviceClient.guarantees?: {idempotentUploads: boolean}` (**false** for the physical tablet until B3 proves otherwise); errors carry `uploadOutcome: 'not-sent' | 'unknown'`. Request key derivation from A1-001 §6 (`rq_` + hash(ledgerKey + PDF hash)); the title embeds a short non-identifying token derived from the request key so reconciliation can find it by listing.
- **Owner:** A1. **Affected:** A2.
- **Compatibility:** additive. The mock must default `idempotentUploads: false` to stop over-promising.
- **Security:** duplicate-safe by reconciliation, not by assumption.
- **Tests:** lost confirmation → reconcile → no second upload.

### 21. Local AI provider capabilities
- **Existing:** `LlmProvider{name, local, complete(messages, {maxTokens, temperature}, signal)}`.
- **Proposal:** `capabilities?: {contextTokens: number; jsonMode: boolean; maxOutputTokens: number}`; `LlmOptions.responseFormat?: 'text' | 'json'` (A2 P-3); `LlmOptions.timeoutMs?`. Consumers size prompts from `contextTokens` (a 1.5B model has a small window).
- **Owner:** A2 (contract), A1 (Ollama implementation). **Affected:** A3 (none yet), A4.
- **Compatibility:** additive.
- **Security:** `local === false` providers remain disabled; per-request approval stays outside the contract.
- **Tests:** conformance kit (A2's `llmConformance.ts`) run against the Ollama provider locally.

### 22. Structured AI output validation
- **Existing:** A2 `response.ts` and A4 `tutor.ts` validate model output separately with different limits.
- **Proposal:** one pure validator exported from contracts: `validateModelSections(raw: string, limits) → {sections, warnings} | {error}` (limits: 12 sections, heading 120, text 8 000, LaTeX 20 × 500, control/bidi stripping, provenance forced to `ai-generated`, instruction-like lines rejected). A2 and A4 both call it.
- **Owner:** A2. **Affected:** A4.
- **Compatibility:** additive; contracts may contain pure runtime validators (precedent: `isRecognitionResult`).
- **Security:** single, tested chokepoint for model text; never parsed as commands.
- **Tests:** adversarial corpus (role prefixes, fake delimiters, `ANSWER`/`UNLOCK AI` text, oversized output).

---

## Recommended contract PR grouping and order

| PR | Items | Owner | Waits for |
|---|---|---|---|
| C1 `contracts/identity-and-journal` | 1, 2, 18, 19, 20 | A1 (with A2 review) | owner approval only (mock-testable now) |
| C2 `contracts/activation` | 3, 4, 5 | A2 | C1 |
| C3 `contracts/answer-structure` | 6, 7, 8, 9, 22 | A2 | — (parallel to C1) |
| C4 `contracts/science` | 10, 11, 12 | A3 | C3 |
| C5 `contracts/tutoring` | 13, 14, 15, 16, 17 | A4 | C3, C4 |
| C6 `contracts/llm` | 21 | A2 | — |

Physical facts that may still change C1: whether the listing exposes a stable notebook id (B1) and whether exports carry page ids or stroke data (B2).
