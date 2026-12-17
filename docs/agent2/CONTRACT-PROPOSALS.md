# Contract change proposals (Agent 2, P1b → P1c)

**Status:** proposals only. **Nothing in `src/contracts/` has been changed.** Each goes through a `contracts/<topic>` pull request (AGENTS.md §3) with Agent 1's review and the owner's approval. All are **additive**: new optional fields, new optional methods or new interfaces. Where Agent 2 needs the behaviour now, it is implemented behind an Agent 2 interface or read defensively, as noted under each proposal.

**P1d:** `CONTRACT-COMPATIBILITY.md` reviews every proposal below against Agent 5's packages (I1, I4/I5) and Agent 6's shared-contract requirements. It covers required changes, what is already sufficient, security dependencies, backward compatibility, ownership, integration order, acceptance tests and the open divergences.

| # | Topic | Producer → consumer | Agent 2 status today |
|---|---|---|---|
| P-1 | Answer section roles | 3, 4, model → 2 | heading prefixes (`ROLE_PREFIX`) |
| P-2 | Stable notebook and page identities | 1 → 2 | `IdentitySource` in `src/activation/identity.ts` |
| P-3 | JSON model output | 2 → 1 | tolerant parsing plus one repair |
| P-4 | Change reason (baseline vs edit) | 1 → 2 | explicit `flow.baseline` call |
| P-5 | Scientific figures | 3 → 2 | `figures` read defensively and validated |
| P-6 | Unlock baseline completeness | 1 → 2 | `completeBaselineSweepChecked(epoch, notebooks)` |
| P-7 | Response lifecycle | 2 → 1 | Agent 2 ledger states |
| P-8 | Upload idempotency and reconciliation | 1 → 2 | `DeliveryPort` (`guarantees`, `reconcile`, `uploadOutcome`) |
| P-9 | Calculation verification | 3 → 2 | `SolverResult.verified` only |
| P-10 | Recognition confidence and alternatives | 2 → 2, 3, 4 | ensemble keeps candidates internally |
| P-11 | Answer provenance | 2, 3, 4 → 2 | `source`, plus the standard-hint heading |
| P-12 | Solution authorization and study modes | 4 ↔ 2 | `authorizeSolution` in `src/ai/study.ts` |
| P-13 | Protected exam answer keys | 4 → 2 | `authorizeAnswerKey` and `answerKeyFor`; the flow produces no keys |

## P-1 `AnswerSection.role` (accepted in principle, 2026-12-14; extended in P1c)

```ts
readonly role?: 'answer' | 'hint' | 'step' | 'explanation' | 'check' | 'note' | 'clarify' | 'unsupported';
```

- **Why:** hint-only, check-my-work and tutoring filter sections by role (`src/ai/study.ts`). Today the role is inferred from heading prefixes ("Hint — …"), and engine sections always count as answers. An explicit role removes the convention.
- **P1c additions:** `clarify` (the model asks one clarification instead of guessing) and `unsupported`.
- **Migration:** the heading prefix stays as a fallback. A section with `source: 'engine'` is always treated as an answer, whatever its role says.

## P-2 `IdentitySource` (new interface)

```ts
export interface IdentitySource {
  notebookKey(notebook: NotebookHandle): Promise<string | null>;
  pageKey(notebook: NotebookHandle, snapshot: SnapshotRef, pageIndex: number): Promise<string | null>;
}
```

- **Why:** `NotebookHandle` is run-local. Activation needs a stable, opaque, trusted notebook key, and a page key for image-only pages.
- **Producer:** Agent 1, for example a keyed hash of the tablet's document and page identifiers, so no raw identifier is stored.
- **Keys:** must match `^[A-Za-z0-9_-]{8,128}$`.
- **Physical questions (Agent 1):** is the page id stable under reordering? Does a copied page get a new id?

## P-3 `LlmOptions.responseFormat` (optional)

```ts
readonly responseFormat?: 'text' | 'json';
```

Ollama can constrain output to JSON, which cuts repair calls for small models (`LOCAL-MODEL.md`). Agent 1's provider maps it; the stub ignores it.

## P-4 `ChangeEvent.reason` (optional)

```ts
readonly reason?: 'edit' | 'baseline';
```

This marks the exports Agent 1 performs during an unlock sweep. It is diagnostic only; activation never depends on it.

## P-5 `AnswerSection.figures` (optional): scientific visualization

```ts
readonly figures?: readonly Figure[];   // Figure from src/output/compose/figures/spec.ts, moved to contracts
```

- **Figure kinds:** graph, motion-graph, free-body, vectors, circuit, punnett, process, table (`SCIENTIFIC-VISUALIZATION.md`).
- **Today:** `figuresFromSection` reads a `figures` property as **untrusted** data and validates every entry. Invalid entries are reported in the PDF, never drawn. At most 6 per section.
- **Agent 3** can test its specs with `validateFigure` (exported from `src/output/compose/index.ts`).
- **On approval:** the types move into `src/contracts/answer.ts` unchanged. Validation stays in Agent 2, because input remains untrusted.

## P-6 Unlock baseline completeness

```ts
export interface WatchedNotebooks {
  /** Every notebook the bridge watches, complete, or null if the list cannot be produced reliably. */
  list(signal: AbortSignal): Promise<readonly NotebookHandle[] | null>;
}
```

- **Why:** a sweep is complete only if every watched notebook got a baseline. `completeBaselineSweepChecked(epoch, notebooks)` verifies each listed notebook, but it cannot know whether the list itself was complete.
- **Producer:** Agent 1 (the listing it already uses for discovery). A `null` list means the sweep is not completed, which is fail closed: the first batch per notebook becomes its baseline.

## P-7 Response lifecycle (shared states)

```ts
export type ResponseState = 'reserved' | 'processing' | 'composed' | 'delivery-pending' | 'delivery-unknown' | 'delivered' | 'failed' | 'abandoned';
```

- **Why:** Agent 1's upload journal, CLI and status UI show these states and drive recovery (`engine.recover()`, then `delivery.deliverPending()`). Composition and delivery are separate states (approved).
- **Today:** the type is in `src/activation/ledger.ts`. The transitions are documented in `ACTIVATION-SAFETY.md` §5.

## P-8 Upload idempotency and reconciliation

```ts
// device.ts (additive)
export interface UploadGuarantees { readonly idempotentUploads: boolean }
export interface DeviceClient {
  /** ... existing ... */
  readonly uploadGuarantees?: UploadGuarantees;
  /** Read-only: is a document for this requestKey on the device? */
  reconcileUpload?(request: UploadRequest, signal: AbortSignal): Promise<'present' | 'absent' | 'unknown'>;
}
/** Set on errors thrown by uploadPdf. 'not-sent' ONLY if no request bytes left the PC. */
export interface UploadError extends Error { readonly uploadOutcome?: 'not-sent' | 'unknown' }
```

- **Why:** the approved rule is that ambiguous outcomes are never blindly retried against the device. Agent 2's `DeliveryPort` already accepts `guarantees` and `reconcile`; this proposal puts them on the device contract.
- **Not established for the physical tablet.** Agent 1 must provide reconciliation (for example a marker in the document title or metadata) or prove duplicate-safe uploads before `idempotentUploads: true`.

## P-9 Calculation verification

```ts
// answer.ts (additive)
export interface Verification {
  readonly method: 'symbolic' | 'numeric-substitution' | 'unit-check' | 'table' | 'none';
  readonly checks: readonly { readonly description: string; readonly passed: boolean }[];
}
export interface SolverResult { /* ... */ readonly verification?: Verification }
export interface AnswerSection { /* ... */ readonly verified?: boolean }
```

- **Why:** today `verified` is per document. Per-section verification lets the PDF mark exactly which lines the engine checked, and lets the chatbot compare its answer per result.
- **Producer:** Agent 3.
- **Agent 2 change on approval:** show a "checked by: …" line per section. A section without `verified: true` stays labelled "not verified".

## P-10 Recognition confidence and alternatives

```ts
// recognition.ts (additive)
export interface RecognizedBlock {
  /* ... */
  readonly struck?: boolean;                 // crossed out by the writer (today: content wrapped in ~~ ~~)
  readonly region?: 'writing' | 'math' | 'table' | 'graph' | 'diagram';
  readonly alternatives?: readonly { readonly content: string; readonly confidence: number }[];  // ≤ 3
  readonly recognizer?: string;              // which engine produced the reading
}
```

- **Why:** the ensemble (`src/recognition/ensemble.ts`) keeps candidates and conflicts internally, but the contract has a single reading. Alternatives let Agent 3 refuse ambiguous digits instead of solving the wrong problem. A `struck` flag replaces the `~~text~~` convention.
- **Uncertainty policy:** material uncertainty triggers a clarification (`CONTEXT.md`); this proposal lets solvers see why.

## P-11 Answer provenance

```ts
// answer.ts (additive)
readonly provenance?: {
  readonly origin: 'engine' | 'course-material' | 'general-knowledge' | 'standard-hint' | 'study-service';
  readonly producer?: string;   // solver, model or service name
};
```

- **Why:** `source` has three values, but responses now also carry deterministic standard hints (`STUDY-INTEGRATION.md`) and study-service content. Today the composer recognizes standard hints by the heading prefix `Hint (standard)` and labels them correctly. A field removes that convention. F30 (the course material vs general knowledge distinction) is preserved.

## P-12 Solution authorization and study modes

```ts
// answer.ts (additive)
export type StudyMode = /* existing */ | 'step-by-step';
export interface AnswerRequest { /* ... */ readonly solution?: 'allowed' | 'withheld' }
```

- **Why:** Agent 4's tutoring decides when a student may see a full solution (for example after attempts), and Agent 2 enforces it at composition time. With a `solution` field, Agent 4 can withhold a solution even in a mode that would show it. Agent 2 stays fail closed: `withheld` always wins, and locks always win.
- **`step-by-step`:** today this is `full-explanation` with numbered steps; an explicit mode makes the intent clear.
- **Agent 2 today:** `authorizeSolution(request, lock, hasHints)`.

## P-13 Protected exam answer keys

```ts
// study.ts (additive)
export interface PracticeExam { /* ... */ readonly id?: string }
export interface StudyService {
  /* ... */
  /** The answer key of an exam produced earlier; null if unknown. Agent 2 calls this only after authorization. */
  answerKey?(examId: string, signal: AbortSignal): Promise<readonly { readonly answer: string; readonly explanation: string; readonly topic: string }[] | null>;
}
```

- **Why:** the paper and the key are separate documents. The key is released only on a separate, explicit request, without locks (`authorizeAnswerKey`). The key's answers should not travel with the paper. Today `practiceExam()` returns both, and Agent 2 copies only prompts into the paper. With `answerKey(examId)`, Agent 4 keeps the answers sealed until Agent 2 asks for them.
- **Open (owner decision):** how the student requests the key. Options: a handwritten `ANSWER KEY` command (an addition to the command set, with the same activation rules), or a PC action.
