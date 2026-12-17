# Agent 10: functional interface implementation sprint, completion report

Branch `claude/friendly-fermi-u5mlzi`. Earlier work (`41eefc5` and before) is preserved. Every file is under Agent 10's paths. This
sprint has no shared-contract change, no new dependency, no tablet access, no model call and no merge.

Details are in [FUNCTIONAL-INTERFACE.md](FUNCTIONAL-INTERFACE.md), [PRESENTATION-ADAPTER.md](PRESENTATION-ADAPTER.md),
[DEFECT-PATCHES.md](DEFECT-PATCHES.md) and [DEFECT-IDENTITIES.md](DEFECT-IDENTITIES.md).

## 1. Functional components implemented

| Component | File | Purpose |
|---|---|---|
| Companion state model | `prototypes/agent10/app/companion-model.mjs` | One snapshot, single-flight actions, per-item busy flags, stale-version checks, acknowledgement mapping. No timers, no retries and no network. |
| DOM view | `prototypes/agent10/app/view.mjs` | Renders snapshots, sends every control to the model, keeps focus, announces outcomes |
| Port requirement | `prototypes/agent10/app/port.mjs` | The BridgePort interface requirement and `checkPort()`. Capabilities are `application`, `simulated` or `unavailable`. |
| Synthetic adapter | `prototypes/agent10/app/adapters/synthetic.mjs` | Simulated bridge that enforces the S9 refusals |
| Agent 2 adapter | `prototypes/agent10/app/adapters/a2.mjs` | Port over Agent 2's real lock, ledger, delivery and D5 suspension, injected by the composer. It imports nothing from Agent 2. |
| Demonstration page | `prototypes/agent10/app/index.html`, `main.mjs`, `app.css` | The companion over the synthetic bridge, with a "Simulation." banner |
| Delivery render wrapper | `prototypes/agent10/interface/render-wrapper.mjs` | `createPresentedRender(render, {commandLine})` for the delivery `render` option. It presents only when invariants I1–I7 hold, and otherwise renders the original. |
| D5 wording and views | `prototypes/agent10/interface/states.mjs`, `design/agent10/state-wording.json` | Lock source `unresolved`, note `lock-unresolved`, `PcUnlockResult`, `LiftResult`, `refused-suspended` |
| Validator rule M-17 | `prototypes/agent10/validate.mjs` | Security rules for `app/` pages and modules |
| Defect patch tool | `prototypes/agent10/tools/apply-defect-patches.py` | Applies the proposed Agent 2 patches to a **scratch** tree only |

## 2. Static prototypes replaced

- `companion/confirm.html` and `companion/suspended.html` are now **reference renderings**. The working D4/D5 behaviour is in
  `app/`. The old pages are kept because the physical-acceptance and gallery documents refer to them.
- `states.html` is still the catalogue of every view (166 after the D4 binding). The UX10.1–10.3 companion pages are unchanged design references.

## 3. Real and simulated functionality

| Capability | With Agent 2's code (adapter `a2.mjs`) | Demonstration page |
|---|---|---|
| Lock read, PC lock and unlock | **Real** (Agent 2 `LockController`, through Agent 9's harness) | Simulated |
| Requests list | **Real** (ledger) | Simulated |
| Cancel | **Real** (`delivery.cancel`, read back from the ledger) | Simulated |
| D5 suspension and PC lift | **Real** at Agent 2 `f6cd879`, given the application's lift action | Simulated |
| D4 held / confirm / decline | **Real** at Agent 2 `cbba702` (§9), given the engine's holds and the application's confirm and decline actions | Simulated |
| Resource-limit notice and restart | **Unavailable**: Agent 8's guard has no PC surface | Simulated |
| Presented response PDF | **Real** wrapper over Agent 2's `renderResponsePdf`, in Agent 2's delivery coordinator (integration tests) | — |

How they are kept apart:
- A simulated control's name ends in "(simulated)".
- An unavailable control is not shown.
- A page that loads the synthetic adapter must show "Simulation." (M-17).
- `snapshot().simulatedOnly` is true when no capability is real.

## 4. Compatibility results

**Final heads:**

| Agent | Head |
|---|---|
| main | `ed69d20` |
| A1 | `507b6ed` |
| A2 | `f6cd879` |
| A3 | `b3a0efa` |
| A4 | `5bbe1e6` |
| A5 | `ee8d354` |
| A6 | `10c9032` |
| A8 | `a2d1363` |
| A9 | `31a0fbc` |

The scratch tree merged main with A1, A2, A3, A4, A5, A6 and A9.

| Check | Result |
|---|---|
| Agent 10 tests, no tree | 85 tests: 70 pass, 15 skipped (they need the merged tree) |
| Agent 10 tests, `AGENT10_TREE` = final tree with the patches | **85 pass, 0 fail**, including 12 browser tests, the real-D5 tests and the 6 render-wrapper integration tests |
| State wording (`check-state-wording.mjs`, with `--tree-A8`) | Every application state has wording, including `LockSource 'unresolved'`, `PcUnlockResult`, `LiftResult` and 9 `StopReason` values |
| Render wrapper, 115 renderer fixtures | 0 invariant violations. The 48 render errors are identical with and without the wrapper. |
| Render wrapper in Agent 2's delivery | Presented bytes on a fresh delivery; deterministic across a restart; recovery reuses the persisted bytes; rollout with no attempt gives `needs-owner` / `pdf-substituted` (see the rollout requirement) |
| `integration-layouts.mjs --present`, 18 scenarios, final heads | Without the patches: 18 failed checks. L17 is now `failed (internal)`: Agent 4's new refusal reaches no clarification. With the patches: **0 failed checks**. |
| Smallest text at 226 dpi | 7 pt = 22 px, rising to **8 pt = 25.1 px** with patch F-R7 |
| Full `npm test`, first scratch tree (5260 tests) | The patches add no failure. The 124 failures are present without the patches. Two todo tests pass: R9-E01 and [root, R-C1]. |
| Full `npm test`, final heads (5298 tests) | Without and with the patches: the **identical** 124 failures (same list), no new failure. The two R-C1 todo tests (R9-E01, [root, R-C1]) pass with the patches. The failures are existing ones: storage on Linux, test-root overlap, S9 kit cases with no D4 and helper transport ([DEFECT-PATCHES.md § Results](DEFECT-PATCHES.md#results)). |

## 5. Security and accessibility tests

Security:
- CSP `default-src 'none'; script-src 'self'`.
- No inline script and no `on*=` handlers.
- No links, forms, embeds, external or `data:` references.
- No `fetch`, XHR, WebSocket, EventSource, `sendBeacon`, `eval`, `new Function` or HTML injection in the modules.
- No timers in the model.

These are enforced by M-17. The validator's negative fixtures prove that each rule fires (self-test: 27 files, 0 unexpected).

Activation safety:
- Success is shown only after the application's acknowledgement for the same `ref`, and a lock or lift only from the re-read
  state.
- Only `[ref, version]` is sent, so confidence is never raised.
- A question read with low confidence offers only "Do not answer".
- A D5 suspension is lifted only by the application's PC lift. Handwriting, a D4 confirmation, a dismissed notice and local
  state do not lift it. This was checked with Agent 2's real code: the suspension survives a restart, a handwritten UNLOCK AI,
  a plain PC unlock and a forged action.

Accessibility and reliability (browser tests, Playwright already in the environment):

| Check | Result |
|---|---|
| Keyboard navigation | Every control reachable and usable from the keyboard |
| Accessible names | Native buttons named by their visible text |
| Focus | Kept, or moved to the card heading when a control is replaced; disabled controls keep focus and name their reason |
| Double clicks | Exactly one call |
| Rapid changes | A slow refresh never overwrites an acknowledged outcome |
| Stale views | Marked stale; nothing is sent |
| Disconnection | Fails closed, with "Not known" |
| Retries | None |
| Cancellation | Wording comes from the state read back |
| Resource limit | One resource notice; restart only on the owner's click |
| Layouts | 360, 768 and 1280 px: no overflow, text at least 13 px, targets at least 44 px |

## 6. Remaining dependencies

| Dependency | Owner |
|---|---|
| The PC confirm job (Agent 2 R5) and decline, with the owner-action issuer | Agent 1 (D4 is implemented by Agent 2 at `cbba702`, not merged) |
| Claim the OwnerAction issuer in the PC command; compose the companion in the bridge process; provide `pcLiftSuspension` and `lastUnresolved` | Agent 1 |
| Resource-limit PC surface | Agent 8, through Agent 1 |
| How a `ClarificationTarget` reaches the answer flow (INT-09; a shared-contract question) | Owner, Agent 5, Agent 2 |
| Applying the response patches F-R7, INT-17, R-C1, INT-18, INT-05 and INT-03. INT-18 also needs a product choice. | Agent 2 |
| Adopting one ID per defect; Agent 9 renaming its D4 test that reuses R9-I01 | Agents 5 and 9 |

## 7. Exact production integration requirements

1. **Agent 1:**
   - compose `createCompanionModel({ port })` in the bridge process, over `createA2Bridge({ lock, ledger, delivery, actions,
     lastUnresolved, holds: engine.holds, minQuestionConfidence: MIN_QUESTION_CONFIDENCE })`;
   - `actions.pcLiftSuspension` mints `issuer.issue('lift-suspension')` only on the owner's click, then performs the unlock sweep;
   - `actions.confirmHeld(id, binding)` mints `'confirm-answer'`, calls `engine.holds.confirm` and, on `'confirmed'`, runs
     `flow.handle` over the held item's snapshot and then delivery, as one serialized job (Agent 2 R5);
     `actions.declineHeld(id)` mints `'decline-answer'` and calls `engine.holds.decline`;
   - a capability is marked `application` only once it exists, and is never `simulated` in production.
2. **Agents 2 and 5:**
   - set the delivery `render` option to `createPresentedRender(renderResponsePdf, { commandLine })` wherever the coordinator is
     composed;
   - follow the rollout requirement: a key whose bytes were persisted without an attempt goes to `needs-owner` and is not
     re-rendered silently.
3. **Agent 2 (D4):** nothing more. The adapter binds to `engine.holds` at `cbba702` (§9).
4. **Agent 2 (response defects):** apply `docs/agent10/patches/agent2-response-defects.diff`, or the equivalent, after review.

## 8. Commits and privacy

| Checkpoint | Commit |
|---|---|
| CP1 | `62eb5ea` |
| CP2 | `7e6a963` |
| CP3 | `983fa12` |
| CP4 | `4ba9621` |
| CP5 | `efcd81a` |
| CP6 | `c4cbc50` |

The report was added in `be3b362`. The D4 binding in §9 is the next commit.

The privacy scan (`node scripts/privacyScan.ts`) reports 0 findings at every checkpoint.

## 9. After the report: D4 binding to Agent 2 `cbba702`

Agent 2 implemented D4 after this report was first written (`cbba702`, reported by Agent 5 with two wording findings). The
companion now binds to it the same way it binds to D5, within Agent 10's files:

- **Adapter** (`app/adapters/a2.mjs`). `held()` reads `engine.holds.list()`. Hold ids and bindings stay in the adapter;
  the interface sees opaque `h1`… and `v1`…. Confirm and decline go through the application's `confirmHeld` and
  `declineHeld`, which hold the owner-action issuer. Agent 2's results are mapped to the interface outcomes (Agent 2 R6).
  A question line below `MIN_QUESTION_CONFIDENCE` makes the question uncertain, and then only "Do not answer" is offered.
  The confidence is shown rounded down, so it never reads higher than recognized.
- **Model.** Follows Agent 2's own hold state:
  - `confirmed` is shown only when Agent 2 reports it;
  - `void-changed` waits for the page to be read again, with no decision offered;
  - a recorded confirmation that comes back as held was void, and the owner may decide again on the reading now shown.
- **Wording.** The five D4 notes, per reason, plus `LedgerState 'held'`, `HeldAnswer.state`, `ConfirmRefusal` and
  `DeclineResult`. A `lock-applied` note without page or time no longer throws (Agent 5 T-A10-2). The wording check now
  also checks each reason: every application state has wording at `cbba702`.
- **Tests.** A scratch tree of main + A1 `507b6ed`, A2 `cbba702`, A3 `9c056f5`, A4 `2540d7c`, A5 `af4a23b`, A6 `8632aa3`
  and A9 `10e9e12` gives **97 of 97** Agent 10 tests passing. That includes four real-D4 tests through Agent 9's harness:
  - confirmed once and answered once, with a double click sending one call;
  - a reading that changed after it was shown is refused by Agent 2 and offered again;
  - an uncertain question can only be declined, and the decline ends the hold unanswered;
  - a forged action is refused, and a suspension empties the list.

  - render wrapper: an answer released by a D4 confirmation keeps Agent 2's notice ("processed only because you confirmed
    it on the PC") and the original confidence, with 0 invariant violations and nothing withheld as a command.

  Without a tree: 97 tests, 77 pass, 20 skipped. With the three adapter tests added after Agent 6's review: 100 tests, 80 pass
  and 20 skipped without a tree.

**Independent verification.**
- Agent 5 (`fcffe28`) drives the D4 controls from its reference composition root. In its test, an answer is delivered once
  and a second confirm is reported as `used`.
- Agent 6 (`f3c7cac`) ran its S9 D4 kit through this adapter: 22 of 22 pass. Agent 10 re-ran it on main + A1, A2 `cbba702`,
  A6 `f3c7cac` and A9 `eb052e5`: 22 of 22 pass, also in restart mode.
- Agent 6 asked that `confirm()` always send the binding the owner saw. The adapter now looks the binding up by that
  version. A new stand-in test (`app-a2-adapter.test.mjs`) fails when the adapter instead sends a binding fetched later.

D4 is still reachable only from tests until Agent 1's PC command exists. Agent 2's branch is not merged.
