# Interface states: confirmation, suspension, uncertainty, cancellation, delivery and resources

Agent 10 · production interface work · synthetic data only.

This spec covers the view models in `prototypes/agent10/interface/states.mjs`. It also covers the pages generated from them (`prototypes/agent10/companion/confirm.html`, `suspended.html` and `states.html`) and the tests in `prototypes/agent10/tests/states.test.mjs`.

The working interface built on these views is in `prototypes/agent10/app/` ([FUNCTIONAL-INTERFACE.md](FUNCTIONAL-INTERFACE.md)). `confirm.html` and `suspended.html` are now reference renderings of the catalogue; the working D4/D5 behaviour (acknowledgement, stale, duplicate and failure handling) is in `app/companion-model.mjs`.

The module is not a second application. It contains pure functions. Each one turns a value the application **already produces** into what the owner sees and the controls offered. A control names the application action it would request (`effect`). The interface never performs that action itself.

## 1. Where the inputs come from

| View | Input | Owner of the input | `source` |
|---|---|---|---|
| `fromType` | Any worded value in `design/agent10/state-wording.json` v2: LedgerState, DeliveryStatus, BatchNote, RejectionReason, HandwrittenUnlockResult, StopReason and others (12 types, 87 values) | Agents 2 and 8 | application |
| `lockView` | `EffectiveLock` (`null` and `fail-closed` both show *Locked (status could not be confirmed)*) | Agent 2 | application |
| `noteView` | `BatchNote`, including `rejected` with a `RejectionReason` | Agent 2 | application |
| `uncertaintyView` | The `uncertain` flags on transcript lines of a `ComposedResponse` | Agent 2 | application |
| `alternativeReadingView` | `ClarificationTarget {region, reason, options}` from `ensemble.ts` | Agent 2 | application |
| `cancellationView` | The `LedgerState` at the time of cancelling | Agent 2 | application |
| `resourceView` | `GuardResult {started, refusal, reason}` | Agent 8 | application |
| `d4View` | Agent 10 interface input, filled by `app/adapters/a2.mjs` | Agent 2 `cbba702` (`engine.holds`; not merged) | **application** |
| `d5View` | Agent 10 interface input, filled by `app/adapters/a2.mjs` | Agent 2 `f6cd879` (lock source `unresolved`; not merged) | **application** |

`tools/check-state-wording.mjs <tree> --tree-A8=<tree>` re-reads each union type from source. It fails when a value has no wording, when wording is left over for a value that no longer exists, or when a wording rule is broken. Every type was checked against A1 `8cc92cc`, A2 `a7070af`, A3 `c6ecef8`, A4 `19f7942`, A5 `84723ee`, A9 `50322fa` and A8 `155cff1`. All 12 types are OK.

## 2. Rules every view follows

1. A view never shows a more permissive state than the application can establish. A missing, malformed or fail-closed lock shows **Locked**.
2. Uncertain recognition is never shown as confirmed content. Lines that were read with low confidence are quoted and labelled. They are never shown as the question.
3. No view offers an automatic retry. *Start again* is an owner action (`owner-restart`).
4. A PC choice never starts a request (OD-F1 as settled by D4). The only exception is D4 confirmation, which applies to exactly one held request.
5. There is no correction on the PC (D4 Q1). No view lets the owner edit a reading.
6. Technical identifiers are never shown. That covers ledger keys, hashes, document versions and paths.
7. Notices about locking are shown once (`notifyOnce`). They are not repeated on every batch.

## 3. D4: confirming a question that was read with low confidence

Approved in Agent 5's DECISION-REGISTER as D4. It is **not implemented** in A2 `a7070af`; it is scheduled for A2 W3. Agent 10 owns the wording. Agent 1 owns the PC command.

**Update (functional sprint):** Agent 2 implemented D4 at `cbba702` and D5 at `f6cd879`. The companion binds to both (`FUNCTIONAL-INTERFACE.md`). The views below are now marked `source: 'application'`. D4 adds two states, `rereading` and `confirmation-void`, and the five D4 notes are worded per reason.

**Today** (application view, `note:rejected-ANSWER`): *ANSWER on page 4 was not acted on. It was not read clearly enough to act on. Nothing was answered. Write ANSWER again, clearly and on its own line, below the question.*

**With D4**, requirement input `{ page, question[], confidence, readAt, state }`:

| state | Class | What the owner sees | Actions |
|---|---|---|---|
| `held` | Needs your attention | The page, the confidence as stored (for example 0.5) and the time read; the question as read, quoted; "answered once, exactly as read"; "if the reading is wrong, do not confirm: rewrite it" | **Answer this question once** (`d4-confirm`), **Do not answer** (`d4-decline`) |
| `confirmed` | Working | Confirmed by you. Working on page n. | none |
| `declined` | Not done | Not answered (you chose not to). Nothing was sent. | none |
| `void-changed` | Not done | This confirmation no longer applies: the page changed after it was read. | none |
| `used` | Hidden | The ledger shows the normal answer states from here on. | none |

The ledger identity, question hash, region and document version bind the confirmation inside the application. The view does not need them and never shows them. The confidence value is shown exactly as stored and never rounded up. No threshold is changed.

## 4. D5: answering suspended after an unresolved LOCK AI

Approved as D5. **Not implemented**: today an uncertain or crossed-out LOCK AI is only rejected and reported, and answering continues (Agent 6 S8-D5 is open). Agent 10 owns the notice.

**Today** (application view, `note:rejected-lock`), shown once: *A possible LOCK AI on page n was not acted on. … The AI is still unlocked. If you meant to lock it, lock it on this PC.* The actions are **Lock now** (`pc-lock`, an existing command) and **It was not meant as LOCK AI** (`dismiss`). The view states plainly that the AI is still unlocked. It does not imply a suspension that is not happening.

**With D5**, requirement input `{ page, seenAt, why: 'uncertain'|'crossed-out'|'plausible', state }`:

| state | Class | What the owner sees | Actions |
|---|---|---|---|
| `suspended` | Locked | "A LOCK AI on page n {could not be read clearly / was crossed out / may be a LOCK AI} … so the AI stopped answering in every notebook. This stays in place after a restart. A handwritten UNLOCK AI does not lift it." | **Unlock on this PC** (`pc-unlock-authorized`), **Keep answering suspended** (`dismiss`); shown once |
| `lifted` | Ready | Answering resumed: you unlocked on this PC. | none |

## 5. The other states

- **Recognition uncertainty** (`uncertaintyView`). When the question was answered, the view quotes the uncertain lines and says they did not affect numbers or symbols. When it was not answered, it says so and names the tablet document "Could not read the question".
- **Alternative readings** (`alternativeReadingView`). Both readings are shown only when Agent 2's `ClarificationTarget` has `reason: 'conflict'` and exactly two `options`. Any other input falls back to the could-not-read view. The view never makes up a second reading, and the owner cannot pick a reading on the PC (that would be a correction, which Q1 rules out). See also RESPONSE-INTEGRATION.md §Production interface for the tablet document. Note that the answer flow does not call `selectClarification` today.
- **Cancellation** (`cancellationView`). There are three outcomes, chosen by the ledger state at the moment of cancelling: *Cancelled · not sent*; *Cancelled · it may have reached the tablet* (send started; this is the OD-1 wording); *already sent*.
- **Delivery uncertainty.** This is the `DeliveryStatus`/`LedgerState` wording from state-wording.json. `delivery-unknown` says the response *may* be on the tablet and is never shown as delivered.
- **Resource limitation** (`resourceView`). There are two cases. *Not started* applies when memory was not stable, and nothing was sent. *Stopped* applies for each Agent 8 `StopReason`, and nothing more is tried until the owner starts it again. No automatic retry is offered.

## 6. Pages and checks

`node prototypes/agent10/tools/build-state-pages.mjs` regenerates the three companion pages from `catalogue()`. That is 166 views in 26 groups. Controls are drawn as pictures marked "illustration". (Before the functional sprint, requirement views carried the line *Approved owner decision, not implemented by the application yet.* D4 and D5 are now implemented by Agent 2, so it no longer appears.)

Measured in Chromium at 360 px and 1280 px, together with the other 24 companion pages: no text under 13 px, no horizontal overflow, headings in order and no low-contrast text (54 page×width checks, 0 issues). The companion validator reports no problems for these pages.

Tests: `node --test prototypes/agent10/tests/*.test.mjs`. The `states.test.mjs` tests cover the fail-closed lock, the today-versus-requirement split, both D4 and D5 actions, the rule against making up a second reading, the cancellation outcomes, the resource reasons, missing placeholders, wording that never promises a retry or reads as a command, and the absence of technical identifiers.
