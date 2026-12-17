# Production interface requirements (for Agent 5, through ChatGPT and the owner)

Agent 10 · production interface and response integration · synthetic data only, no tablet, no model calls.

These are **requirements and requests**, not changes. No other agent's file was edited. No contract field is added. Where a view needs data the application does not expose yet, the data is named here as a requirement for Agent 5 to place, accept or reject. Owner decisions other than the approved D4 and D5 remain pending and are not assumed.

Heads reviewed (scratch merge, not pushed): A1 `8cc92cc`, A2 `a7070af`, A3 `c6ecef8`, A4 `19f7942`, A5 `84723ee`, A9 `50322fa`, and Agent 8 `155cff1` for the resource guard.

## 1. Working, prototype, requirement

| Component | Status | Where |
|---|---|---|
| Presentation adapter P1–P8 | **Working against A2's real composer and renderer** (integration tests with `AGENT10_TREE`). Not wired into the application. | `prototypes/agent10/interface/present.mjs`, PRESENTATION-ADAPTER.md |
| State wording v2 (12 types, 87 values) | **Checked against source** by `check-state-wording.mjs` at the heads above | `design/agent10/state-wording.json` |
| Interface state view models | **Working, pure, tested**. Inputs are real application types. | `prototypes/agent10/interface/states.mjs`, INTERFACE-STATES.md |
| D4 confirmation and D5 suspension views | **Requirement views**. The application does not produce their inputs yet. | `d4View`, `d5View`; working components in `prototypes/agent10/app/` ([FUNCTIONAL-INTERFACE.md](FUNCTIONAL-INTERFACE.md)), over a synthetic bridge until Agent 2's D4/D5 exists; `companion/confirm.html`, `companion/suspended.html` (reference renderings) |
| Alternative-reading tablet document | **Working through A2's `composeClarification` and renderer** when given a `ClarificationTarget`. The answer flow does not produce that input today. | `alternativeReadingDocument`; integration scenario L18 |
| PC companion pages | **Static prototypes** (controls are pictures) | `prototypes/agent10/companion/*.html` |

## 2. Requirements

**PI-1 · Print through the adapter (A2).** Use `render: (r) => renderResponsePdf(present(r).response)` on `createDeliveryCoordinator` (`src/ai/delivery.ts:325`). This needs no contract change, and the output is deterministic. If the owner prefers fixes at the source, each rule is a request to A2 or A3 (§4), and the adapter can be dropped once every rule has stopped firing.

**PI-2 · Show application states only from existing types (A2, A5).** The PC application should show the `LedgerState`, `DeliveryStatus`, `BatchNote` (18 values), `RejectionReason`, `HandwrittenUnlockResult`, `EffectiveLock` and Agent 8 `StopReason` values, worded by `state-wording.json`. Any new value in these unions must get wording before release. `check-state-wording.mjs` fails when one is missing, and Agent 9 could run it in CI.

**PI-3 · D4 inputs (A2 W3, A1 PC command).** For each held low-confidence ANSWER, the PC needs:

- the page number as shown to the owner (1-based);
- the recognized question lines;
- the confidence exactly as stored;
- the time it was read;
- a state: `held | confirmed | declined | void-changed | used`.

The command needs two actions: confirm once and decline. The ledger identity, question hash, region and document version stay inside the application. The PC never shows or edits them. These are the names in the decision register, not new contract fields. Agent 5 decides where they live.

**PI-4 · D5 inputs (A2 W3, Agent 6 S8-D5).** For a suspension, the PC needs:

- the page;
- the time it was seen;
- why: `uncertain | crossed-out | plausible`;
- a state: `suspended | lifted`.

It also needs one notice per suspension, never repeated, and the action `pc-unlock-authorized`. Until D5 exists, the PC shows the honest view built from today's `rejected` LOCK_AI note: *the AI is still unlocked*, with **Lock now**.

**PI-5 · Alternative readings (A2, A5).** The tablet document needs only Agent 2's existing `ClarificationTarget {region, reason, options}`. It quotes both readings verbatim, never picks one, and offers no choice on the PC (Q1). The answer flow does not call `selectClarification` today (INT-09), so unreadable maths gets the generic "could not read" document. **Request:** A2 calls `selectClarification` in the unreadable branch and composes with the heading and text from `alternativeReadingDocument`. Meanings of readings in words (G04 design) need a field that does not exist. They are left out, not made up.

**PI-6 · Progress (A2).** Today the PC can show only `LedgerState: processing`. No step-level progress is shown or made up. If the owner wants progress detail, A2 must expose it. The wording exists in UX10.3 for the case where it does.

**PI-7 · Resource limits (A2, Agent 8).** Pass `GuardResult {started, refusal, reason}` to the PC. A refusal shows "Not started … Nothing was sent". A stop shows the `StopReason` wording. Only the owner restarts; nothing is retried automatically.

**PI-8 · Readability on the panel (A2).** Rendered at 1404 × 1872 (226 dpi), 16 synthetic documents were checked (the 18 scenarios less the two that deliver nothing). The pages read well and no ink reaches the page edge. Three defects remain, all in A2's renderer:

- the footer is 7 pt (22 px, x-height 11.5 px) in 0.4 ink, and the running header on pages 2 onward is 7.5 pt;
- step working lines lose their indent;
- inks 0.3 and 0.35 fall on one of the panel's 16 levels.

Fixes: 8 pt footer and running header at ink ≤ 0.35 (F-R7 / INT-10 / INT-19), `indent.step` 14 pt (INT-17), and the four-ink palette (INT-20).

## 3. Cancellation and delivery uncertainty (no new requirement)

These views use existing values only:

- cancelled before sending: *not sent*;
- send started: *it may have reached the tablet*;
- `delivery-unknown`: never shown as delivered.

## 4. Open defects by owner

**Functional sprint update.** Each defect now has one stable identity, with aliases, in
[DEFECT-IDENTITIES.md](DEFECT-IDENTITIES.md): F-R7 covers INT-10 and INT-19; R-C1 covers R9-E01 and INT-06; F-R1 covers INT-04;
I8-F2 covers INT-02. Minimal, tested patches for F-R7, INT-17, R-C1, INT-18, INT-05 and INT-03 (all in Agent 2's files, not
applied here) are in [DEFECT-PATCHES.md](DEFECT-PATCHES.md). INT-09 is a handoff that needs a contract decision.

| ID | Owner | Defect | Adapter |
|---|---|---|---|
| INT-01 | A2 | Model heading "Answer" defused to `the command word “ANSWER”` (`chatbot.ts:37`) | P3 shows "The answer" (corrected: "Answer" alone reads as an ANSWER command to `commandLine()`; not "Final answer", which ranks sections) |
| INT-02 / I8-F2 | A2 | No-model documents labelled AI-generated (`compose.ts:175`) | P4 |
| INT-03 | A3, A5 | Engine label on Key concepts and Notes; needs the contract value proposed by A3 | none (source) |
| INT-04 / F-R1 | A2, A3 | ✓ ✗ print as "?" | P1 |
| INT-05 | A2 | Genetic cross classified as general | none |
| INT-06 / R9-E01 | A2, A4 | Empty practice paper delivered instead of the topics clarification | P8 (says so) |
| INT-09 | A2, A5 | `selectClarification` not used by the answer flow | none (PI-5) |
| INT-10 / F-R7 | A2 | 7 pt footer; 7.5 pt running header on pages 2 onward (design: 8 pt) | none |
| INT-17 | A2 | Step working lines lose their 3-space indent in the PDF (`render.ts` trims). Design: `indent.step` 14 pt | none |
| INT-18 | A2 | A curated biology answer and a model "Answer" both appear in one response, and can word the same fact differently | none |
| INT-19 | A2 | Footer and running-header ink 0.4 is lighter than the 0.35 text minimum | none |
| INT-20 | A2 | Inks 0.3 and 0.35 share one of 16 panel levels (no meaning is carried by grey, so this is low severity) | none |
| INT-21 | A2 | No-model documents are titled "AI response". The title is document identity, so the adapter leaves it alone. A2 may want "Response" for clarifications. | none |

## 5. How to verify

```sh
node --test prototypes/agent10/tests/*.test.mjs                        # pure tests
AGENT10_TREE=<tree> node --test prototypes/agent10/tests/*.test.mjs    # + A2 composer/renderer
node prototypes/agent10/tools/check-state-wording.mjs <tree> --tree-A8=<a8-tree>
node prototypes/agent10/tools/integration-layouts.mjs <tree> <out> --present
node prototypes/agent10/tools/readability-226.mjs <out> --png
node prototypes/agent10/tools/build-state-pages.mjs && node prototypes/agent10/validate.mjs
```
