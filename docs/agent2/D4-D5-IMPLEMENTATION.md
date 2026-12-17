# D4 and D5: implementation and handoff (Agent 2)

**Status.** Both decisions are implemented on `claude/hopeful-hypatia-airb3y` and tested on synthetic
data only. Nothing is merged, no W3 step was run, no shared contract changed, and no threshold
changed (ANSWER 0.9, LOCK AI 0.9, UNLOCK AI 0.95, floor 0.75, question 0.6).
- D5: commit `f6cd879`.
- D4: the commit that adds this document.

The owner's decisions are in Agent 5's `docs/agent5/DECISION-REGISTER.md` (D4: OD-I8-2; D5: OD-4
option C). This document describes the implementation. It approves nothing.

## 1. D5: an unresolved LOCK AI suspends answering

**What suspends.** A LOCK AI read with confidence 0.5 (`LOCK_PLAUSIBLE`) or more that is not a clean
command:
- read below the 0.9 threshold (reason `uncertain`);
- crossed out (reason `crossed-out`);
- decorated, lower case, read as maths, inside a multi-line block or not standalone (reason
  `plausible`).

A multi-line block now reports every command kind it holds, so an ANSWER line cannot hide a LOCK AI
line.

**Where it applies.** On every path: the normal look, a notebook's first look, a late page, the
baseline after an unlock, a notebook without identity, and the AI Control notebook while locked.
Only a structurally certain non-command is ignored: a LOCK AI proven older than the unlock, or the
same strokes already claimed.

**Effect.**
- The lock source becomes `unresolved`. While it lasts, nothing is read (scope `none`) and
  `holds.list()` is empty.
- It wins over every ANSWER in the same batch and over every pending D4 confirmation.
- The owner is told once: note `lock-unresolved` with the page and the reason.
- The command is claimed, so after the lift the same writing never suspends again.

**Persistence (fails closed).** The suspension is written through the lock record and a flag on the
rollback mark. It survives a restart, a corrupt or deleted lock record, a deleted mark and a restored
older record.

**What never lifts it:**
- a handwritten UNLOCK AI;
- a plain PC unlock (`pcUnlock`);
- a PC lock or an exam lock;
- a D4 confirmation;
- erasing the command;
- time.

**The only lift.** `lock.pcLiftSuspension(action)`, where `action` is an owner action of kind
`lift-suspension`:
- it returns `'lifted' | 'not-suspended' | 'refused-not-owner'`;
- answering resumes in a NEW epoch, so nothing reserved before the suspension can be delivered;
- an exam lock that is still running stays in force;
- after `'lifted'` the PC must run the baseline sweep, as after any unlock.

**Owner actions** (`src/activation/ownerAction.ts`):
- The PC command claims the issuer once per process with `claimOwnerActionIssuer()`. A second claim
  throws.
- `issuer.issue(kind)` mints one action for one explicit owner step. Kinds: `lift-suspension`,
  `confirm-answer`, `decline-answer`.
- Actions are recognized by object identity. A copy, parsed JSON or any text ("CONFIRM", "YES") is
  not an action.
- Each action is single-use (spent on first presentation, whatever the outcome) and expires after 10
  minutes (`OWNER_ACTION_TTL_MS`).
- So tablet content and model output can never produce one. `decline-answer` replaces the earlier
  name `reject-answer`; no other branch used it.

## 2. D4: PC confirmation of a possible ANSWER

**What is held.** A possible ANSWER is an exact, standalone, single-line `ANSWER` whose only fault is
a confidence below 0.9, read at 0.3 (`POSSIBLE_ANSWER_FLOOR`) or more. Every earlier rule applies
first:
- it must be new against the epoch baseline;
- a lock or a suspension in the same batch wins (the command is consumed, never held);
- nothing is held without identity.

It is claimed in the ledger as state `held` (transitions `held` to `reserved`, `failed` or
`abandoned`). It is reported once (note `answer-held`, reason `new`). It is never answered and never
discarded until the owner confirms or declines it, the source changes, or it expires.
- Hold lifetime: 24 hours (`HOLD_TTL_MS`).
- At most 50 holds (`MAX_HOLDS`); beyond that the command waits unclaimed (note `hold-not-created`,
  `limit`).
- A reading larger than 256 KiB is never held or answered (`too-large`).

**Binding.** A held item carries `binding`: a SHA-256 over the command occurrence (its ledger key),
the notebook, the page, the document version (the export's `SnapshotRef`), the question as recognized
(a hash of each question block's kind, text and rounded region), the ANSWER's own confidence and the
lock epoch.
- A newer reading of the same command re-binds the hold (note `answer-held`, reason `changed`).
- A complete export without the command ends the hold (`hold-ended`, `gone`).
- An incomplete export of a newer version makes the hold unconfirmable until it is read again
  (state `void-changed`).

**Confirmation records; the next pass carries it out.**
1. `holds.confirm(id, binding, action)` only records the confirmation, once, with owner provenance:
   the action id, the time, the binding and the reading's confidence. It answers nothing by itself.
2. The next `flow.handle` that reads the command again releases it, once, only if all of these hold:
   - it reads exactly the confirmed reading (the same binding);
   - it is within 10 minutes of the confirmation (`CONFIRMATION_TTL_MS`);
   - it is in the same epoch, unlocked, unsuspended and not cancelled.
3. The release is a compare-and-set from `held` to `reserved`, so concurrent passes in any process
   answer it once.
4. The released event keeps its original confidence and is listed in `BatchDecision.confirmed`. The
   note is `answer-confirmed`.

Any difference voids the confirmation before the AI runs. The note is `confirmation-void` with reason
`changed`, `expired` or `invalid` (a damaged record). The hold stays, and the owner may confirm the
reading now shown.

**Refusals.** `confirm` checks, in this order:
1. the owner action;
2. suspension, lock and exam;
3. that the hold exists and is still held;
4. the epoch;
5. a cancellation;
6. that the stored reading is current and not expired;
7. the binding;
8. a pending confirmation of the same reading (`refused-duplicate`);
9. the atomic create (two concurrent confirmations: one `confirmed`, one `refused-duplicate`).

A malformed id is refused (`refused-unknown`) before any store access.

**The response.** An answer released by a confirmation carries:
- a visible notice: "The ANSWER command was read with low confidence (X) and was processed only
  because you confirmed it on the PC. Check that the question shown matches what you wrote.";
- the warning `answer-command-confirmed-by-owner`.

A confident command never gets either. `holds.provenance(id)` returns the recorded confirmation.

**The question is not confirmed.** Confirming ANSWER confirms the command only:
- The question goes through the same 0.6 check as any request.
- An uncertain question gets the "could not read" reply, with no model call, also after a
  confirmation.
- The PC shows each question line with its confidence unchanged. A line below
  `MIN_QUESTION_CONFIDENCE` (0.6, exported from `src/context`) means the confirmation will not
  produce an answer.

**Decline and cancel.**
- `holds.decline(id, action)` (kind `decline-answer`) ends the hold unanswered and withdraws a
  confirmation that was not carried out yet.
- OD-1 cancellation (`delivery.cancel(key)` or `holds.cancel(id)`) ends a held request the same way.
  It writes the cancel marker first, so a racing confirmation is refused or its answer never kept.

**Stored records** (namespace `activation`):
- `hold-<key>`: the question as recognized (bounded), deleted when the hold ends;
- `hcf-<key>`: the confirmation, with no content. It is deleted when void and kept as the owner's
  authorization once carried out;
- `cxl-<key>`: the cancel marker.

Each record is checksummed and checked against the ledger. Missing, corrupt or inconsistent records
fail closed.

## 3. PC side: requirements for Agent 1

Agent 2 provides the application functions. Agent 1 owns the PC command and its interface. No
competing interface exists in Agent 2's code.

**R1. One process (D10).** Owner actions are in-process objects. The PC actions must run inside the
bridge process, with the same lock controller, engine, flow and delivery coordinator as the poller.
The PC command claims `claimOwnerActionIssuer()` at start-up, before anything else can.

**R2. Mint only on the owner's explicit step.** Call `issuer.issue(kind)` only when the owner clicks
the matching button. Never mint from tablet content, model output, a file or a message.

**R3. D5 lift.** `pcLiftSuspension(issuer.issue('lift-suspension'))`. On `'lifted'`, run the baseline
sweep (`flow.baseline` for every watched notebook, then `completeBaselineSweep`), exactly as after a
PC unlock.

**R4. D4 list.** `engine.holds.list()` returns the holds of the current epoch, oldest first (none while
locked or suspended). Each item has:
- `id`: the reference;
- `binding`: the version the owner confirms;
- `notebook`, `snapshot`, `pageIndex`;
- `question`: each line with its confidence;
- `confidence`, `readAt`, `expiresAt`;
- `state`: `held`, `confirmed` or `void-changed`. A `void-changed` item has an empty binding and
  cannot be confirmed.

Do not show `id` or `binding` to the owner.

**R5. D4 confirm, then carry it out at once on the same version.** The PC confirm action is one
serialized job in the bridge's work queue, so the poller cannot interleave:
1. `engine.holds.confirm(item.id, item.binding, issuer.issue('confirm-answer'))`;
2. on `confirmed`, `flow.handle(item.notebook, pagesOf(item.snapshot))`;
3. `delivery.deliverPending()`.

This is required because the binding names the export's `SnapshotRef`:
- Agent 1's export (`507b6ed`, `snapshotStore.ts`) gives every export a new snapshot id
  (time + random), even for identical content.
- A fresh export after the confirmation is therefore another version and voids the confirmation
  ("a new export needs a new confirmation").
- So the PC must re-run the pages of the snapshot the owner confirmed: recognized again, or from
  cache, since cached recognition may activate but never baselines.

Test: `confirmationFlow.test.ts`, "a new snapshot id on every export (Agent 1 today)". If Agent 1
instead gives an unchanged document the same `SnapshotRef` on every export, a fresh export also
works.

**R6. Refusal values for the interface** (Agent 10's names in brackets):

| `confirm` returns | Meaning | Agent 10 |
|---|---|---|
| `confirmed` (with `expiresAt`) | recorded; carry it out now (R5) | `confirmed` |
| `refused-mismatch` | the reading changed since it was shown; show it again | `changed` |
| `refused-stale` | the hold is over: expired, an earlier epoch, or not confirmable | `expired` or `changed` |
| `refused-duplicate` | already confirmed, carried out or declined | `used` |
| `refused-unknown` | no such held command | `unknown-ref` |
| `refused-suspended` | D5 suspension | `refused-suspended` |
| `refused-locked`, `refused-exam`, `refused-cancelled`, `refused-not-owner` | as named | `refused` |

`decline` returns `declined`, `refused-not-owner`, `refused-unknown` or `refused-duplicate`.

**R7. Notices.** The batch notes are diagnostics for the owner: `lock-unresolved` (page, reason),
`answer-held`, `hold-ended`, `hold-not-created`, `answer-confirmed` and `confirmation-void`. They
never contain notebook text.

## 4. Verification run by Agent 2 (synthetic, cloud only)

| Suite | Result |
|---|---|
| D4 unit and integration (`confirmation.test.ts`, `confirmationFlow.test.ts`) | 64 of 64 pass |
| Agent 2 focused suite (own areas, boundaries, production safety) | 1112 of 1112 pass |
| Full `npm test` (Linux) | 1832 tests, 1720 pass, 100 fail, 12 skipped. The 117 failure identities are the same as before this change: Agent 1's storage, export and experiment suites, which need Windows. None new, none fixed |
| Agent 6 S9 D4/D5 kit with `tests/fixtures/ai/a6ConfirmAdapter.ts` (Agent 6 `917e1fd`) | 18 of 18 pass: control, D4-1 to D4-11, D5-1 ×3, D5-2, D5-3, D5-4 |
| Agent 6 full security suite (`917e1fd`, no adapter) | 596 tests, 0 fail. Open TODOs: the S9 kit without its adapter, S9-H (Agent 1 helper transport), S6-K06/K06b (shared scan), S6-D08c (documented limit) |
| Agent 6 S8-D5 | all six pass |
| Agent 9 reliability (`bb3fc3f`) | 121 tests, 100 pass, 0 fail. R9-D5a to d pass. R9-D4a and R9-D4b (TODOs) now pass. Open: R9-C01, R9-C02, R9-F01 (not D4/D5) |
| Agent 9 changed files at `53cd381` | 14 tests, 0 fail |
| Agent 5 compat (`ee8d354`) | 129 tests, 115 pass, 0 fail; `[D5]` and `[D5 control]` pass |
| Agent 5 integration on a scratch combined tree (A1 `507b6ed`, A3 `b3a0efa`, A4 `5bbe1e6`, A5 `ee8d354`) | 40 tests, 0 fail. Open TODOs: R-C1 and I8-F2 (not D4/D5) |
| Agent 3 subject integration on the same scratch tree | 195 of 195 pass |
| Mutations of the D4 code (29: binding, lifetime, single use, atomic create, cancel, lock and D5 precedence, provenance, checksums, id validation) | all 29 caught |

Exact commands:
```bash
A6_CONFIRM_ADAPTER=<path>/tests/fixtures/ai/a6ConfirmAdapter.ts node --test tests/security/agent6/s9ConfirmKit.test.ts
```
```bash
A5_IMPL_A2=<agent 2 tree> node --test --test-concurrency=1 tests/agent5/compat/*.test.ts
```

## 5. Independent verification requested

- **Agent 6:**
  - run the S9 kit through the adapter above;
  - review `holds.ts`, the D4 parts of `engine.ts` (`holdPossible`, `sweepHolds`, `holds`), the
    `answerFlow.ts` change and the compose notice;
  - check that nothing can release a held command without a live, matching owner confirmation,
    and that D5 and the lock always win.
- **Agent 9:**
  - re-run R9-D4a/b and promote them;
  - add the binding checks listed in `R96-RELIABILITY.md` §3 against `holds.confirm`;
  - check endurance with holds present (the hold records are one listing per batch).
- **Agent 5:**
  - re-run the compat suite;
  - in the combined tree, wire the PC confirm job of R5 into the reference composition root in
    place of the calibrated stand-in, and record D4 as implemented if it passes.
- **Agent 10:** the interface outcome mapping is R6. `version` is `binding`. `questionUncertain` is
  any question line below 0.6. "Cannot be confirmed while the question is uncertain" is Agent 10's
  interface policy; the engine is safe either way.

## 6. Remaining blockers and limits

- **No PC command yet** (Agent 1): R1 to R5 are unimplemented, so D4 and D5 are reachable only from
  tests.
- **Snapshot semantics** (Agent 1): R5 depends on the PC re-running the confirmed snapshot. A
  poller that re-exports a notebook on every pass (for example while its ModifiedClient is unknown)
  would re-bind its holds on every pass. That fails closed: the owner must confirm the newest
  reading.
- **Atomicity across processes.** `putIfAbsent` and the ledger's compare-and-set are atomic in the
  memory store. Agent 1's production store must provide the same (Agent 9's versioned-store tests
  are pending).
- **Clocks.** Lifetimes use the wall clock. A confirmation is live only while the clock reads
  between its time `at` and `at + 10 min`:
  - a clock set back to before `at` voids it;
  - a smaller step back lengthens the real lifetime by that step.
- **The S9 kit adapter.** `peer()` builds a second system over the same world without running
  crash recovery, as a second process would.
- **Pre-existing and out of scope:**
  - R9-C01: compose warnings are not rendered. D4 uses its own visible notice block.
  - I8-F2: the "could not read" reply's source label.
  - Agent 10's response-defect patch proposals (`efcd81a`).
- **Not done:** real recognition calibration, any physical or Windows run, model execution, and
  the full W3 checkpoint.
