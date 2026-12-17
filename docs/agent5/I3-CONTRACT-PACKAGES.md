# I3 — Contract implementation packages (section C)

Agent 5, 2026-12-15. **These are specifications only.** No shared contract file (`src/contracts/*`) or shared test was edited. Every package is a proposal; owner approval is needed before production implementation (I3 Decision 8). Types are written in the erasable TypeScript subset that the repository runs under (no enums, no parameter properties).

Each package uses the same headings: **(a)** types and interfaces · **(b)** required fields · **(c)** validation · **(d)** ownership · **(e)** dependencies · **(f)** migration · **(g)** compatibility · **(h)** reference tests · **(i)** required production regression tests · **(j)** security acceptance · **(k)** remaining decisions · **(l)** authorization needed.

Approval order (dependencies): **P3 identity → P2 storage/journal → P4 activation → P1 answer structure → P5 scientific results → P6 tutoring → P7 language model.** P1 and P7 can be reviewed in parallel with P2.

| Package | Contract file(s) affected | Contract owner | Main implementers |
|---|---|---|---|
| P1 Answer structure | `answer.ts` | A2 | A2, A3, A4 |
| P2 Storage and response journal | `store.ts`, new `journal` types | A1 (store), A2 (journal) | A1, A2 |
| P3 Stable identity | `device.ts`, `recognition.ts` | A1 | A1, A2 |
| P4 Activation and authorization | `recognition.ts` (`ActivationEvent`), new `lock` types | A2 | A2, A1 |
| P5 Scientific results and verification | `answer.ts` (`SolverResult`) | A3 | A3, A2 |
| P6 Tutoring and solution authorization | `study.ts`, `answer.ts` | A4 | A4, A3, A2 |
| P7 Language-model settings | `llm.ts` | A2 (contract), A1 (configuration) | A1, A2, A7 |

---

## P1 — Answer structure

**(a) Types**
```ts
type SectionRole = 'answer' | 'step' | 'explanation' | 'hint' | 'concept' | 'check' | 'warning' | 'clarification' | 'meta';
type Provenance = 'engine-verified' | 'engine-unverified' | 'course-material' | 'general-knowledge' | 'ai-generated';
interface Visual { readonly kind: 'plot' | 'diagram'; readonly title: string; readonly data: unknown /* P5 VisualData */; readonly revealsAnswer: boolean }
interface AnswerSection {
  readonly heading: string; readonly text: string; readonly latex?: readonly string[];
  readonly plots?: …;                    // unchanged, kept for compatibility
  readonly visuals?: readonly Visual[];  // new; supersedes plots
  readonly source: 'engine' | 'course-material' | 'general-knowledge';   // unchanged
  readonly role?: SectionRole;           // new; ABSENT ⇒ treated as 'answer' (fail closed)
  readonly provenance?: Provenance;      // new
}
interface AnswerDocument { …existing; readonly responseId?: string /* P3 */; readonly authorization?: AuthorizationLevel /* P6 */ }
```
**(b) Required fields** — `heading`, `text`, `source` (as today). `role` required for any new producer; absent is tolerated only as `answer`. `provenance` required when `source` is `general-knowledge` (F25 AI-generated labelling).
**(c) Validation** — `isAnswerSection` with exact keys; `latex` ≤ 32 entries × 2 KiB; plot points finite, ≤ 2 000 per series; `text` ≤ 16 KiB; total document ≤ 64 KiB structured (record limit, P2). Unknown keys rejected. Over-limit → `invalid-answer-document`, never truncated.
**(d) Ownership** — contract A2; producers A3 (solvers), A4 (study), A2 (LLM sections); renderer A2.
**(e) Dependencies** — P5 (`VisualData`), P6 (`AuthorizationLevel`), P3 (`responseId`).
**(f) Migration** — additive optional fields; producers add `role` first; the renderer treats a missing `role` as `answer`; `plots` remains readable and is mapped to `visuals` by the composer.
**(g) Compatibility** — existing consumers that ignore `role` keep working; the only behavioural change is in authorization (P6), which becomes stricter.
**(h) Reference tests** — `authorization.test.ts` (4 "missing role = answer", 6 no digit false positives).
**(i) Production regression tests** — validator tests in `tests/unit/contracts`; A2 renderer test that unknown/missing roles are not rendered in hint-only output; A3/A4 tests that every produced section has a role.
**(j) Security acceptance** — no field is rendered that was not screened (text, latex, visuals, metadata); Agent 6 S6-F series.
**(k) Decisions** — final role list (proposal above); whether `plots` is removed in a later version.
**(l) Authorization** — owner approval of a contract change to `answer.ts` (additive), implemented by A2 with A3/A4 review.

## P2 — Storage and response journal (Decision 1)

**(a) Types** — `VersionedStore` exactly as I2-CONTRACT-SPEC §1.1, plus:
```ts
type StoreError = 'LIMIT' | 'INVALID_KEY' | 'CONFLICT' | 'CORRUPT' | 'IO' | 'ABORTED';
interface StoreLimits { readonly maxValueBytes: number; readonly maxResponseBytes: number; readonly keyPattern: string; readonly retainedRevisions: number }
type JournalState = 'reserved' | 'processing' | 'composed' | 'delivery-pending' | 'delivery-unknown' | 'needs-owner'
  | 'delivered' | 'completed' | 'failed' | 'abandoned' | 'suppressed-by-lock' | 'no-op' | 'pre-existing';
interface JournalEntry {
  readonly ledgerKey: string; readonly responseId: string; readonly epoch: number;
  readonly state: JournalState; readonly reason?: string; readonly attempts: number;
  readonly contentHash?: string; readonly contentBytes?: number; readonly updatedAt: string;
}
```
**(b) Required fields** — every record has a header `{key, rev, prev, kind, length, sha256}`. Journal: `ledgerKey`, `responseId`, `epoch`, `state`, `attempts`, `updatedAt`.
**(c) Validation and limits**
| Rule | Behaviour |
|---|---|
| Structured record > 64 KiB | `LIMIT` before anything is written; the caller's operation fails visibly (`record-too-large`), no truncation, no partial revision |
| Response PDF > 4 MiB | `LIMIT`; the response moves to `failed('pdf-too-large')` with a user-visible PC message; nothing is uploaded |
| Read of a record whose stated length exceeds the limit | `CORRUPT` (bounded reads: never allocate more than the limit + header) |
| Key outside `^[A-Za-z0-9_.-]{1,128}$` | `INVALID_KEY` |
| Stale `expected` | `false` / `CONFLICT`, never overwrite |
| Latest revision fails digest/length/chain | `CORRUPT`; **no fallback** to an older revision; writes to that key refused until explicit repair |
| Publication | complete content written and flushed to a temp first; publish with an atomic **non-replacing** primitive. **A Windows rename is not assumed to be non-replacing.** |
| Durability | only the guarantees verified on Windows by Agent 1 are claimed; power-loss rollback of the latest revision is documented as possible (I2 §1.3) |
**(d) Ownership** — store contract and Windows implementation **A1**; journal semantics A2 with A1 transport states; limits confirmed by A7.
**(e) Dependencies** — P3 (`responseId`, `ledgerKey`); Agent 1 Windows primitive proof.
**(f) Migration** — `PrivateStore` remains; `put` is reimplemented as read + `compareAndSet` for callers that do not care about conflicts (logged); `putIfAbsent(k,v)` ≡ `compareAndSet(k,0,v)`. Agent 2's two existing journal vocabularies are mapped to `JournalState` by a one-way reader; old records are never rewritten in place.
**(g) Compatibility** — memory mock gains revisions, limits and key validation (fixes D-21); tests that write `../` keys or oversize values will fail intentionally.
**(h) Reference tests** — `versionedStore.test.ts` (13), `lifecycle.test.ts` (17), `store.compat.test.ts`.
**(i) Production regression tests** — the 13 storage scenarios run against Agent 1's Windows store **on Windows**; crash/torn/bit-flip via a fault-injection seam; mock-store conformance; the journal transition table enforced by a validator.
**(j) Security acceptance** — Agent 6 `storage.test.ts`; S6-D06 single-instance lock for side effects; no path traversal; fail closed on corruption.
**(k) Decisions** — publish primitive (hard link vs. create-plus-commit-marker) — Agent 1 to prove; `retainedRevisions` (proposed 4); whether repair is a PC command.
**(l) Authorization** — owner approval of `store.ts` v2 and of production work by Agent 1 (Windows); Agent 2 journal change in the same PR series.

## P3 — Stable identity

**(a) Types**
```ts
interface NotebookIdentity { readonly documentId: string /* tablet's stable id, opaque */; readonly handle: NotebookHandle /* run-local */ }
interface PageIdentity { readonly documentId: string; readonly pageId: string /* stable page id if exported */; readonly pageIndex: number }
interface CommandIdentity { readonly page: PageIdentity; readonly strokeDigest: string /* sha256 over normalized stroke points */ }
type LedgerKey = string;   // 'act-' + sha256(documentId|pageId|strokeDigest|command)[0..32]
type ResponseId = string;  // 'rsp_' + sha256('response-v1|' + ledgerKey)[0..32]
```
**(b) Required** — `documentId` and `strokeDigest` for ANSWER and UNLOCK; `pageId` if the export provides it, else `pageIndex` plus a page-content digest (weaker; flagged).
**(c) Validation** — identities are hex/opaque, ≤ 128 chars, never contain notebook names or text; absence ⇒ the command is **unidentified** (P4 rules).
**(d) Ownership** — A1 (device and export provide ids), A2 (derivation).
**(e) Dependencies** — Agent 1 physical prerequisite: proof that the document id is stable across exports and renames, and how copies and moved pages behave (B-series).
**(f) Migration** — run-local handles stay for display; conversation memory (D-17) moves to `documentId`.
**(g) Compatibility** — the mock device must expose stable synthetic ids; existing `nb-1` handles keep working.
**(h) Reference tests** — `lifecycle.test.ts` "identity depends on the ledger key only"; `activation.test.ts` "missing identity never authorizes".
**(i) Production regression** — a copied notebook or moved page does not re-activate a consumed command (Agent 6 acceptance covers moved/copied); response title token derived from `responseId` only.
**(j) Security** — no private identifier or name in titles, logs or ids (privacy scan); ids are not guessable from content alone (salted by `documentId`).
**(k) Decisions** — behaviour on copied notebooks (new `documentId` ⇒ commands are new; must be baselined, not answered); stability evidence threshold.
**(l) Authorization** — owner approval of the identity contract **after** Agent 1's physical evidence.

## P4 — Activation and authorization (Decision 6)

**(a) Types**
```ts
interface LockState { readonly locked: boolean; readonly epoch: number; readonly source: 'pc' | 'exam' | 'handwritten' | 'initial' | 'recovery'; readonly needsOwner?: 'unidentified-lock' }
interface BatchCompleteness { readonly expectedPages: number; readonly pageIndexes: readonly number[]; readonly recognized: readonly number[] }
interface ActivationEvent { …existing; readonly epoch: number; readonly identity: CommandIdentity | null; readonly firstSeenSnapshot: string }
type ActivationOutcome = 'answer' | 'lock' | 'unlock' | 'baseline' | 'baseline-incomplete' | 'locked-scope' | 'pre-existing' | 'consumed'
  | 'lock-unidentified-needs-owner' | 'lock-old' | 'ignored';
```
**(b) Required** — `epoch` on every event and journal entry; `BatchCompleteness` for each first look.
**(c) Validation and rules** — I2-CONTRACT-SPEC §4 rules 1–9, plus Decision 6:
- An unidentified confident `LOCK AI` locks (`source:'handwritten'`, `needsOwner:'unidentified-lock'`), is **reported** on the PC, and is **never** dismissed silently or auto-unlocked. It never authorizes ANSWER or UNLOCK.
- While it is still present, every pass re-locks (fail closed).
- **PC-assisted recovery workflow:** (1) the PC shows "unidentified LOCK AI in AI Control, page n" without page text; (2) the owner removes or rewrites the command on the tablet, or explicitly confirms at the PC that it should be ignored (`recovery` command with an owner confirmation, recorded with the command's stroke digest); (3) a new epoch starts; (4) a **complete baseline** of every watched notebook is established; (5) only then do answers resume. PC and exam locks are never overridden by recovery.
- A reliably identified historical LOCK AI (consumed in the ledger) does not relock.
**(d) Ownership** — A2 (engine, ledger), A1 (lock persistence, PC command surface, `expectedPages`).
**(e) Dependencies** — P3 identity; P2 CAS (lock record written before the command is marked consumed).
**(f) Migration** — existing lock records without `epoch` read as `locked`, epoch 0 (fail closed).
**(g) Compatibility** — tests that relied on first-look LOCK consumption change expectation (intended).
**(h) Reference** — `activation.test.ts` (13); mock E2E tests 2–4.
**(i) Production regression** — `a2.compat` K-7 (1)–(8) must all pass; Agent 6 `acceptance.test.ts` 12 steps.
**(j) Security** — D-01..D-04 closed; S6-D01..D04, I01 closed; recovery requires the owner at the PC.
**(k) Decisions** — recovery confirmation UX (Agent 10); whether "confirm ignore" is allowed at all or only removal.
**(l) Authorization** — owner approval of the activation contract and of Agent 2's fixes; Agent 1 PC command changes separately.

## P5 — Scientific results and verification

**(a) Types**
```ts
type Verification = { readonly status: 'verified' | 'unverified' | 'not-applicable' | 'failed'; readonly method: 'symbolic' | 'numeric' | 'unit-check' | 'curated' | 'none'; readonly detail?: string };
interface StudentWorkCheck { readonly correct: boolean; readonly firstErrorLine?: number; readonly errorKind?: string }
interface SolverResult { …existing sections, warnings; readonly verified: boolean /* deprecated alias */;
  readonly verification: Verification; readonly studentWork?: StudentWorkCheck; readonly finalAnswer?: { readonly text: string; readonly latex?: string; readonly values: readonly string[] } }
```
**(b) Required** — `verification`; `finalAnswer.values` whenever a final answer exists (lets P6 screen reliably); `studentWork` in check-my-work.
**(c) Validation** — `verified === (verification.status === 'verified')`; `verification.status` describes the **engine's** result, `studentWork.correct` the student's (fixes D-18 ambiguity); "undefined"/unsupported results ⇒ `not-applicable`.
**(d) Ownership** — A3; A2 composition shows provenance.
**(e) Dependencies** — P1 roles and visuals.
**(f) Migration** — `verified` kept as an alias for one version.
**(g) Compatibility** — additive.
**(h) Reference** — mock E2E test 1 (`verified` and stated value); `authorization.compat` 5.
**(i) Production regression** — trailing `=` support (D-07: `3/4 + 1/6 =` → 11/12, `2 + 3 =` → 5); wrong work flagged with `studentWork.correct=false`; Agent 9 reliability suites.
**(j) Security** — no LLM output may set `verification.status='verified'`; engine wins on disagreement.
**(k) Decisions** — whether numeric-only checks count as `verified`.
**(l) Authorization** — owner approval of `SolverResult` v2 (additive); A3 implementation.

## P6 — Tutoring and solution authorization (Decision 4)

**(a) Types**
```ts
type AuthorizationLevel = 'hint-only' | 'step' | 'full';
interface ProtectedAnswer { readonly values: readonly string[] /* normalized */; readonly equivalents: readonly string[]; readonly visualsReveal: boolean }
interface AuthorizationDecision { readonly level: AuthorizationLevel; readonly reason: 'mode' | 'session-progress' | 'owner-request' | 'exam' }
function authorize(sections: readonly AnswerSection[], level: AuthorizationLevel, protectedAnswer: ProtectedAnswer | null): readonly AnswerSection[];
```
**(b) Required** — every section passes through `authorize` before composition; `ProtectedAnswer` from P5 `finalAnswer`.
**(c) Rules (hint-only)** — allowed: concepts, formulas, general procedures, one limited next step, clarifying questions, mistake-type explanations. Withheld: protected final answers, solving corrected values, complete worked solutions, equivalent representations, revealing visuals, answer-bearing metadata (headings, titles, warnings), hidden PDF content (no invisible text, no metadata fields).
- Screen **every** field: heading, text, latex, visual data, warnings, finding why/correction.
- Sections with role `answer`, `step`, `explanation` (or no role) are withheld.
- **No known protected answer ⇒ conservative**: suppress numeric results stated as outcomes ("to get 4", "= 4", "gives 4", "so x is 4") and any visual with `revealsAnswer` true or unknown (fixes D-19).
- When leakage cannot be ruled out, withhold and replace by a generic hint.
**(d) Ownership** — unified policy **A4**; reasoning content A3; final composition A2 (applies `authorize` last, as the single gate).
**(e) Dependencies** — P1 roles/visuals, P5 `finalAnswer`.
**(f) Migration** — A3's and A4's two policy implementations are replaced by one module imported by both; A2 calls it at composition.
**(g) Compatibility** — hint outputs become shorter where formulas carried answers (intended).
**(h) Reference** — `authorization.test.ts` (6).
**(i) Production regression** — `authorization.compat` 1, 6, 7, 8 must pass; Agent 6 F-series.
**(j) Security** — exam mode never includes answers in the paper (scenario 9 passes); learning memory off by default (10 passes); D-08 deletion fixes.
**(k) Decisions** — exact phrase list for conservative suppression; whether step mode may reveal intermediate values.
**(l) Authorization** — owner approval of the policy and of A4/A3/A2 changes.

### P6 annex — learning-data deletion and retention (Decisions 2 and 3)
| Category | Default retention | Automatic deletion | Delete-all-learning-data |
|---|---|---|---|
| Original notebooks | forever (owner's tablet) | **never** | untouched |
| Notebook snapshots | 20 per notebook | never (capacity warning) | untouched |
| Response content (PDF bytes, rendered text) | 30 days, configurable | only if eligible **and** policy enabled by the owner | untouched (not learning data) |
| Response metadata (journal) | while needed for duplicate suppression | never while active/unresolved | untouched |
| Activation identities (ledger) | indefinite; bounded **compaction** preserving suppression | never by age alone | untouched |
| Unlock baselines | current epoch + previous | replaced on new baseline | untouched |
| Operational security records | 90 days proposed | configurable | untouched, minimal content |
| Learning data (memory, decks, attempts, aggregates) | until deleted | no | **deleted**, with tombstones that prevent stale writes, cache resurrection or older-revision reads |
| Saved study materials | until deleted | no | owner choice (separate action) |

Rules: expired content never makes an old command executable (the ledger identity outlives the content); compaction may merge ledger records into a digest set but never drops a key that could re-activate a command; unresolved delivery evidence, active responses, current lock and authorization state are never deleted automatically.

## P7 — Language-model settings (Decision 7)

**(a) Types**
```ts
interface LlmCapabilities { readonly contextTokens: number; readonly maxOutputTokens: number; readonly tokenizer: 'estimate' | 'exact' }
interface ContextBudget {
  readonly total: number;            // = capabilities.contextTokens (configured, not fixed)
  readonly reservedOutput: number;   // reserved first
  readonly essential: number;        // system rules + question + required context, never trimmed
  readonly optional: number;         // history, earlier pages, course material
}
type PromptPlan = { status: 'ok'; readonly trimmed: readonly ('history' | 'earlier-pages' | 'course-material')[] } | { status: 'insufficient-context'; readonly need: number; readonly have: number };
interface LlmProvider { …existing; readonly capabilities?: LlmCapabilities }
```
**(b) Required** — `contextTokens`, `maxOutputTokens` from configuration.
**(c) Rules** — reserve output first; essential content never trimmed; trimming priority: oldest history → distant earlier pages → course material; if essential + reserved > total ⇒ `insufficient-context` shown to the user, never silent loss of the question; token estimates conservative for symbol-heavy text (S6-E05); trimmed parts recorded in the response note.
**(d) Ownership** — contract A2; configuration A1 (Ollama `num_ctx`); measurements A7.
**(e) Dependencies** — Agent 7 measurements on the target laptop (RESOURCE-BUDGETS: qwen2.5:1.5b at `num_ctx` 4096 ≈ 1.3–1.7 GB VRAM, estimate only).
**(f) Migration** — `capabilities` optional; absent ⇒ conservative default chosen by Agent 1 configuration.
**(g) Compatibility** — stub LLM gains capabilities.
**(h) Reference** — none yet (proposed: `contextBudget` reference tests next batch).
**(i) Production regression** — prompt builder tests: essential question preserved at every budget; `insufficient-context` path; provider cancellation honoured (S6-E01).
**(j) Security** — local only; network guard; no cloud provider without per-request approval.
**(k) Decisions** — **no minimum context is fixed** until Agent 7 evidence; default `num_ctx`.
**(l) Authorization** — owner approval of `llm.ts` capabilities; Agent 1 configuration change after Agent 7 measurement.

## Per-answer budget (Decision 5)
Ceilings are planning targets, not authorization. Agent 1's budgets are preserved. Accounting categories (each counted separately, every physical request counted, diagnostics included): discovery, folder traversal, export, recognition, inference, PDF, storage, upload, reconciliation. Over budget ⇒ stop and report; never bypass. Detail in PREREQUISITES-AND-BUDGETS §2.
