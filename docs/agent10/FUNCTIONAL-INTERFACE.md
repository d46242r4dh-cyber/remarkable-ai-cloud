# Functional PC companion interface (Agent 10, functional implementation sprint)

This replaces the static D4/D5 companion pages with interface components that run and can be tested. The components are plain ES
modules with no framework and no new dependencies. They run under `node --test` and in a browser.

**They are not a desktop application, a backend, an activation engine or a renderer.** They decide nothing about activation. They
show what the application reports, send the owner's choice and show the application's acknowledgement. Agent 1 owns the
application process and its PC actions (D10: one lock writer, actions in the bridge process). Agent 2 owns the lock, ledger,
delivery and the future D4/D5 logic. Agent 5 owns the contracts. This document states **interface requirements**, not contracts.
Every D4/D5 owner decision is still pending; nothing here approves a policy.

## Components

| File | What it is | Real or simulated |
|---|---|---|
| `prototypes/agent10/app/companion-model.mjs` | State model: reads the bridge, keeps one snapshot, performs actions, maps acknowledgements to the views in `interface/states.mjs`. No timers, no retries, no network. | Logic is real; it runs on whichever port it is given |
| `prototypes/agent10/app/view.mjs` | DOM view: renders snapshots, sends every control to `model.perform()`, keeps focus, announces outcomes | Real |
| `prototypes/agent10/app/port.mjs` | The BridgePort interface requirement and `checkPort()` | Requirement only |
| `prototypes/agent10/app/adapters/synthetic.mjs` | A synthetic bridge with every capability `simulated`. It enforces the S9 rules (used, forged, changed, expired, uncertain question, suspended) so the interface can be tested against them. | **Simulated** |
| `prototypes/agent10/app/adapters/a2.mjs` | A port over Agent 2's real `LockController`, `ActivationLedger` and `DeliveryCoordinator`, injected by the composer. It imports nothing from Agent 2. | **Application** for lock, requests and cancel; **D5** with Agent 2 `f6cd879` and the application's lift action; **D4** with Agent 2 `cbba702`, the engine's `holds` and the application's confirm and decline actions. Resource is `unavailable` |
| `prototypes/agent10/app/index.html`, `main.mjs`, `app.css` | Demonstration page: the companion over the synthetic bridge, with a simulation panel | **Simulated**; a "Simulation." banner says so |

The view models in `prototypes/agent10/interface/states.mjs` (166 views, `INTERFACE-STATES.md`) are still the single source of
wording. The model adds no wording of its own except control reasons ("The bridge is not reachable.", "Waiting for the bridge to
answer.") and the `lock:unlocked-suspended` view.

### Static prototypes replaced

- `prototypes/agent10/companion/confirm.html` and `suspended.html` are now **reference renderings** of the view catalogue. The
  working D4/D5 behaviour is in `app/`. They are kept because the physical-acceptance and gallery documents refer to them.
- `states.html` is still the catalogue of every view.
- The earlier companion pages (`companion/*.html` from UX10.1–10.3) are unchanged design references.

## How real and simulated are kept apart

1. Every port declares `capabilities: { lock, requests, cancel, d4, d5, resource }`, each `application`, `simulated` or
   `unavailable`. `checkPort()` rejects an unknown kind or a capability offered without its methods.
2. Each control carries its capability kind. A simulated control's accessible name ends in "(simulated)". An application
   control's name has nothing added. A control whose capability is `unavailable` is not shown at all.
3. A page that loads the synthetic adapter must carry a "Simulation." banner. Validator rule M-17 checks this.
4. `snapshot().simulatedOnly` is true when no capability is `application`.

## BridgePort (interface requirement)

The full text is the header of `prototypes/agent10/app/port.mjs`. In summary:

| Capability | Methods | Source today |
|---|---|---|
| lock | `readLock()`, `pcLock()`, `pcUnlock()` | Agent 2 `LockController.read()`. The PC actions belong to the application: `pcUnlock` is more than `lock.pcUnlock()`. Agent 9's harness performs the baseline sweep as well. |
| requests | `requests()` → `{ref, kind, state, at, page}` | Agent 2 ledger `list()`. `ref` is opaque; the adapter never exposes a ledger key. `page` is `null` today because ledger entries carry no page. |
| cancel | `cancel(ref)` → `{cancelled, state}` | Agent 2 `delivery.cancel(key)`, then `ledger.get(key)` |
| d4 | `held()`, `confirm(ref, version)`, `decline(ref, version)` | **Agent 2 `cbba702`** implements D4: `engine.holds.list/confirm/decline/cancel`. `held()` reads `holds.list()`. The hold id and binding stay inside the adapter; the interface sees `h1`… and `v1`…. Confirm and decline need an owner action (`'confirm-answer'`, `'decline-answer'`), so they go through the application's `confirmHeld(id, binding)` and `declineHeld(id)`. The adapter maps Agent 2's results to the interface outcomes (Agent 2 R6). A question line below Agent 2's `MIN_QUESTION_CONFIDENCE`, passed by the composer, makes the question uncertain. Verified against Agent 2's code through Agent 9's harness. |
| d5 | `suspension()`, `pcLiftSuspension()` | **Agent 2 `f6cd879`** implements D5. Lock source `'unresolved'`; `pcUnlock()` and a handwritten UNLOCK AI are refused with `'refused-suspended'`; `pcLiftSuspension(ownerAction)`. The engine reports `'lock-unresolved'` with page and reason. The OwnerAction issuer is claimed once per process by the PC command (**Agent 1**: not yet built), so the application supplies the lift action and the interface never holds an action. Verified against Agent 2's code through Agent 9's harness (`tests/app-a2.integration.test.mjs`). |
| resource | `resource()` → GuardResult, `ownerRestart()` | Agent 8 guard. Not wired to a PC surface. |

Every method may reject. The interface then shows "not known" and offers only a re-read. It never retries.

## D4 and D5 bindings (sprint section B)

| Rule | How the interface keeps it | Test |
|---|---|---|
| Confirmation or unlock success only after the application acknowledges | `d4Act` shows `confirmed` only for an `outcome` the application returned for the same `ref`. A missing, unknown or mismatched acknowledgement gives `unknown`. A lock or D5 lift is shown only from the **re-read** state, not the acknowledgement. | model: "success only after the acknowledgement", "unrecognised or mismatched acknowledgement", "lock: the shown state is the re-read one"; browser: "double click…", "suspension…" |
| No duplicate submissions | Per-item busy flag: a second action on a busy item returns `ignored-duplicate` with no call. Controls are `aria-disabled` while busy. Refresh and restart are single-flight. | model: "one click, one call"; browser: double click plus a forced third click give exactly one call |
| No stale actions | Each control carries the `version` it was rendered with. A mismatch with the model's current item marks it `stale` and sends nothing. The application refuses an old version (`changed` → `void-changed`). Source edits, moves and document-version changes all change the version. | model: "a view that changed under the owner is stale…"; browser: "a question edited on the tablet…" |
| Expiry | Checked locally by the clock before any call (no call). The application's `expired` is shown as such. | model: "expiry by the clock…" |
| Consumed confirmations | `used` and `unknown-ref` give `gone` and never success | model: "a used, unknown or forged reference…" |
| Confidence never raised | Only `[ref, version]` is sent. Confidence is shown as read and is never part of any request. | model: "only the reference and the version shown are sent" |
| No bypass of question uncertainty | `questionUncertain` gives `held-question-uncertain`: title "Cannot be confirmed", and the only action is "Do not answer". A forced confirm returns `refused-question-uncertain` locally. The application's `refused` is also honoured. | model: "a question read with low confidence cannot be confirmed from the PC" |
| D5 not lifted by handwriting or local state | The suspension shown comes only from `suspension()`. A handwritten unlock, a D4 confirmation, dismissing the notice and local busy state change nothing. "Lifted" appears only when the re-read returns `null`; otherwise it shows `not-lifted` or `lift-unknown`. While suspended, the lock card shows "Not answering", never "Ready". | model: "D5: shown once; handwriting, a D4 confirmation and interface state never lift it"; browser: "suspension…" |
| Persistent suspension | The notice is shown once per suspension. Dismissing it hides only the notice; the status card stays. A later suspension, after a lift, is notified again. With Agent 2's code: survives a restart; handwriting, a plain PC unlock and a forged action leave it in place; the lock card offers no plain unlock while suspended. | model D5 tests; `app-a2.integration` "real D5" |
| Fail closed | An unreachable bridge gives lock `unknown` (not Ready), suspension `unknown`, an alert banner, and every changing control `aria-disabled` with its reason | model and browser: "disconnection…" |
| With Agent 2's D4 (`cbba702`) | Agent 2 binds the confirmation to the command, the question (text and region), the ANSWER's confidence, the document version and the epoch; the adapter passes that binding back unchanged and never shows it. A confirmation is recorded and carried out only on the same reading. The application's own hold state is followed: `confirmed` is shown only when Agent 2 reports it; `void-changed` shows "read again first" with no decision; a confirmation that Agent 2 later voids shows "not carried out" and lets the owner decide again on the reading now shown. The displayed confidence is rounded down. | `app-a2.integration`: "real D4" (4 tests: confirm once and answer once, changed reading, uncertain question and decline, forged action and suspension); model: "D4 application states" (4 tests) |
| Every Agent 2 note has wording | The five D4 notes (`answer-held`, `hold-ended`, `answer-confirmed`, `confirmation-void`, `hold-not-created`) are worded per reason; a note without a page or time (`lock-applied`) leaves that clause out instead of throwing (Agent 5 finding T-A10-2). `check-state-wording.mjs` now also checks every reason. | states: "D4 notes", "a note without a page or time"; `app-a2.integration`: every note produced on the way is worded |
| Confirm sends what the owner saw | `confirm(ref, version)` sends the binding named by the version the owner saw, never a binding fetched later. A version that is no longer the listed one is refused locally, without a call; Agent 2's binding check refuses it as well. | `app-a2-adapter.test.mjs` (stand-ins; a mutation that sends the current binding fails it); Agent 6's S9 D4 kit through this adapter over Agent 2 `cbba702`: 22 of 22, also with `A6_PEER=restart` (Agent 6 `f3c7cac`, S9-SECURITY §12.3) |

## Accessibility and reliability (sprint section E)

The browser tests are in `prototypes/agent10/tests/app-browser.test.mjs`. They use the Playwright already in the environment
(nothing is added to `package.json`) and serve files through `page.route` with no server. Without Playwright they are skipped.

| Check | Result |
|---|---|
| Keyboard navigation | Every control can be reached with Tab. Enter activates. Focus stays on the control by stable key, or moves to the card heading when the control is replaced. |
| Accessible names | Every control is a native `<button type="button">` named by its visible text, plus "(simulated)" when it reaches the simulation |
| Focus handling | No focus jumps to the top; disabled controls keep focus (`aria-disabled`, not `disabled`) and name their reason via `aria-describedby` |
| Double click / rapid changes | Exactly one call; no success before the acknowledgement; a slow refresh never overwrites an acknowledged outcome |
| Stale confirmation views | Stale card; nothing sent until the owner shows the question again |
| Backend failure and disconnection | "Not known"; only "Check status" or "Check again"; no call within 400 ms after a failure (no automatic retry) |
| Cancellation | Wording from the state read back; no cancel offered once delivered; "nothing to cancel" when the application says so |
| Resource-limit notifications | One notice; restart only on the owner's click |
| Narrow and wide layouts | 360, 768 and 1280 px: no horizontal overflow, text at least 13 px, controls at least 44 px tall |
| Security | CSP `default-src 'none'; script-src 'self'`; no inline script or handlers; no request outside the page's own files; no `innerHTML`, `eval` or network APIs in the modules (validator M-17) |

## How to run

```
node --test prototypes/agent10/tests/*.test.mjs                 # model, states, browser (browser tests skip without Playwright)
AGENT10_TREE=<tree with Agent 2 merged> node --test prototypes/agent10/tests/app-a2.integration.test.mjs
node prototypes/agent10/validate.mjs && node prototypes/agent10/validate.mjs --self-test
```

The demonstration page `prototypes/agent10/app/index.html` must be served over HTTP from the repository root, because browsers
do not load module scripts from `file:`. Any static file server will do. The browser tests need none.

## Delivery render wrapper

`prototypes/agent10/interface/render-wrapper.mjs` wraps Agent 2's renderer for the delivery `render` option. It applies the
presentation adapter only when invariants I1–I7 hold; otherwise it renders the original. The invariants, test results and the
rollout requirement (`pdf-substituted` for bytes persisted with no attempt) are in
[PRESENTATION-ADAPTER.md](PRESENTATION-ADAPTER.md#delivery-render-wrapper-functional-implementation-sprint-section-c).
Tests: `prototypes/agent10/tests/render-wrapper.test.mjs` (no application code) and
`prototypes/agent10/tests/render-wrapper.integration.test.mjs` (Agent 2 and Agent 9 code, needs `AGENT10_TREE`).

## Production integration requirements

These go to ChatGPT and the user for routing. Agent 10 does not message other agents' sessions directly.

- **Agent 1 (application process, D10).** Compose `createCompanionModel({ port })` inside the bridge process, with a port whose
  `pcLock`, `pcUnlock` and (later) `confirm`, `decline` and `pcLiftSuspension` are the application's own actions. That includes the
  baseline sweep after a PC unlock, as Agent 9's harness `unlockFromPc()` does. Mark each capability `application` only once it
  exists. Until then, leave it `unavailable`; never `simulated` in production.
- **Agent 1 (D5 and D4).** Claim Agent 2's OwnerAction issuer in the PC command, and compose
  `createA2Bridge({ lock, ledger, delivery, actions, lastUnresolved, holds: engine.holds, minQuestionConfidence: MIN_QUESTION_CONFIDENCE })`.
  `actions` carries, beside `pcLock` and `pcUnlock`:
  - `pcLiftSuspension: () => app.liftSuspension(issuer.issue('lift-suspension'))`, minted only on the owner's click, plus
    the unlock sweep after `'lifted'`, as in Agent 9's `liftSuspensionFromPc`;
  - `confirmHeld(id, binding)`: one serialized job in the bridge's work queue (Agent 2 R5). It calls
    `engine.holds.confirm(id, binding, issuer.issue('confirm-answer'))`; on `'confirmed'` it runs `flow.handle` over the
    pages of the held item's `snapshot`, then `delivery.deliverPending()`. It resolves with `holds.confirm`'s result.
  - `declineHeld(id)`: `engine.holds.decline(id, issuer.issue('decline-answer'))`, resolving with its result.

  `lastUnresolved` is the latest `'lock-unresolved'` note with its time, so the wording can name the page and reason.
  Agent 10's `app-a2.integration.test.mjs` plays this role and is the reference for the sequence.
  To re-run Agent 6's independent D4 kit through this adapter, in a tree with Agent 2's D4:
  `A6_A10_A2=<checkout>/prototypes/agent10/app/adapters/a2.mjs node --test tests/security/agent6/s9ConfirmKit.test.ts`.
- **Agent 2 (D4 and D5).** Both are bound (above). Nothing more is needed for the interface.
  - The interface treats any question line below `MIN_QUESTION_CONFIDENCE` as making the question uncertain, and then offers
    only "Do not answer". This is Agent 10's interface policy; Agent 2's engine is safe either way.
  - A ledger entry carries no page and the lock no time. The interface drops those clauses rather than invent them. Adding
    them is Agent 2's choice.
- **Agent 5 (reference composition root).** The root already composes `createA2Bridge` over Agent 2's real D5. For D4, add
  `holds`, `minQuestionConfidence`, `confirmHeld` and `declineHeld` as for Agent 1 above; the capability then reads
  `application`. T-A10-2 (`lock-applied` without page or time) and the five D4 notes are worded.
- **Agent 5 (contracts).** If the port becomes a shared contract, it is Agent 5's to define. Agent 10 adapts to it. Outcome names
  follow the S9 kit where they overlap.
- **Agents 2 and 5 (render option).** The integration point is the coordinator's `render` option, set wherever the application
  is composed: Agent 1's bridge process, Agent 5's composition root and Agent 9's harness `render` option. Use
  `createPresentedRender(renderResponsePdf, { commandLine })`, passing Agent 2's own `commandLine`, and follow the rollout
  requirement above. Nothing else in Agent 2's code changes.
  - Where Agent 7's governor is used, `governRender` wraps the presented render, not the other way round.
  - Agent 5 (`fcffe28`) waits for Agent 2's review before adopting it in the reference root.
- **Agent 2 (response defects).** Minimal patches for F-R7, INT-17, R-C1, INT-18, INT-05 and INT-03, tested against the
  current heads, are in [DEFECT-PATCHES.md](DEFECT-PATCHES.md). Applying them is Agent 2's decision. INT-18 also needs a
  product choice.
- **Agent 3.** Informed of INT-18 (the curated answer becomes the only answer) and INT-03 (background label on Key concepts,
  Notes, Exam tips and About this answer; Agent 3's proposal 9.4 stays the long-term route). No Agent 3 file changes.
- **Agent 4.** R-C1: Agent 4's half is fixed at `5bbe1e6` (`NEEDS_CLARIFICATION` instead of an empty paper). The R-C1 patch
  maps that refusal to Agent 2's topics clarification. For partly unknown topics, Agent 4's `practiceTopicCoverage` gives
  Agent 2 what it needs to say which topics have no questions. Nothing more is needed from Agent 4.
- **Agent 9.**
  - `integration5.test.ts` labels a D4 test "R9-I01", which is Agent 9's ID for curated biology provenance. Proposed rename:
    R9-D4a ([DEFECT-IDENTITIES.md](DEFECT-IDENTITIES.md)).
  - The harness's `render` option is where the presented render can be exercised (`render-wrapper.integration.test.mjs`
    does so).
- **Agent 6 (S9 kit).** The synthetic adapter enforces the same refusals as `KitSystem`. Once Agent 2's D4/D5 lands, the same
  model tests can run against a `KitSystem`-backed port. The interface never shows success for a refusal the kit expects.
