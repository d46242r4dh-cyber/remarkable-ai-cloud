# First usable demonstration: route, gates and backlog

Agent 5's answer to the project director's sequencing instruction (#3 7782250000, owner-approved).
- The instruction changes the order of work only. It does not reduce any acceptance requirement and does not open the physical gate.
- **Owner decision (#3 7787098710, 21:57 UTC):** the owner approved §2.
  - The first demonstration uses Agent 3's engine without a generative model.
  - It keeps the full handwriting-to-answer workflow, a verified step-by-step solution and exactly-once delivery.
  - It keeps the model-refusing configuration.
  - It is a sequencing decision only. Model execution (D6, Q2, D7) stays planned post-demo work, and every gate in §3 stays separate and intact.
- Apart from that decision, this document records no decision. Each other recommendation is only a recommendation. C3 owns the queue, A1 keeps final integration authority, and the owner decides every owner decision.
- **Evidence:** combined scratch tree, never pushed, at 19:35 UTC. `readingPath`'s `[demo]` case was added and run at 22:33 UTC on the same heads. The heads are unchanged since 06:35 UTC: A1 `507b6ed`, A2 `c1f86a6` (code `f381ad7`), A3 `c942509`, A4 `c4d9769`, A6 `8d30f6d`, A7 `e8df4e3`, A8 `dc9b04d`, A9 `995b157`, A10 `78a98c7`, A11 `d75c704`, main `ed69d20`.

## 1. The demonstration

A deliberately authorized test notebook carries a handwritten simple math question. The bridge retrieves it safely on the PC, recognizes it, solves it with steps, and returns a readable answer to the reMarkable through the approved delivery route.
- The complete flow is proven first with synthetic and mock inputs.
- Physical testing is a separate step, controlled and approved by the owner, after the acceptance, decision and readiness checks below.

## 2. The shortest safe synthetic route (owner-approved)

The route is the 12-step run from native ink to mock upload in [PILOT-4-RECONCILIATION.md](PILOT-4-RECONCILIATION.md) §1, with one change: the answer comes from Agent 3's engine alone, with no model.

| Proof | What it runs | Result (Node 24; Node 22 where stated) |
|---|---|---|
| `readingPath.test.ts` | Agent 1's extraction and reading of synthetic ink, then Agent 2's reading path, activation, answer, PDF and mock upload. Its `[demo]` case (22:33 UTC) runs this route with the model refusing every call | 5 of 5, also on Node 22. Control: with a working model, `[demo]` fails ("not marked as an engine-only answer") |
| `firstWorkflow.test.ts`, `[demo]` test | The same configuration through Agent 2's helper protocol and ensemble (route H's transport), with a stand-in helper. The model refuses every call, as when model execution is not authorized | 6 pass, 1 todo (I8-F2, #10), also on Node 22 |
| `compositionRoot.test.ts` | Every port of the first application, with Agent 7's governed ports | 43 tests: 41 pass, 2 todo (#10) |
| The director's preflight (#3 7787214765) | Agent 3's `mathSolver.test.ts` and a probe of the solver, at A3 `c942509` | 29 pass. The probe returns x = 4, verified, with no model call. It covers the solver alone |

**What the `[demo]` tests show** (on both recognition routes that I9-7 leaves open).
- With no model, Agent 3's engine alone answers "3x - 5 = 7". Agent 2 composes an engine-only answer with:
  - the final answer, x = 4;
  - the solution steps: add 5 to both sides, then divide by 3;
  - a check by substitution, and the key concept.
- The answer is marked verified and states "Calculated by the deterministic science engine (exact arithmetic, no AI-generated content)". The response records "The local AI was unavailable; only the engine result is shown."
- It is rendered and delivered exactly once.

**Consequence.** Model execution is not needed for the first demonstration. That covers the local model (D6), the digest pin (Q2) and the digest procedure (D7). They move to the post-demo backlog and are not waived (#3 7787098710).
- For the demonstration, the production root passes a model provider that refuses every call. No model is downloaded or run.
- The owner approved this configuration for the demonstration route (#3 7787098710). Building it into the production root is Agent 1's work, under gate 8.

**One minor item for Agent 2, not blocking.** The engine-only answer's provenance still names the model provider (`llm: "stub"` in the test), although no model content is in it.

## 3. Gates for the first physical demonstration, in order

These are demo-blocking. Each is separate, and none is requested here.

| # | Gate | Kind | Owner | Status at 19:35 | Next action |
|---|---|---|---|---|---|
| 1 | #5, the E3e blockers: S9-ST1, then S9-NR2 with the archive items, then S9-ST2; plus C1's metadata-equality failure (C8) | fix | A1 | Not started at `507b6ed` (A1 7760739934) | A1 posts the corrected full SHA on #5, with synthetic counts |
| 2 | Acceptance of #5 | independent acceptance | A6, C1 | Baselines ready: C1 has 10 pass and 12 fail at `507b6ed` (7761153377); A6's `s9E3e` tests are ready | Both rerun on A1's SHA. The hourly coordinator wakes A6 when the SHA is posted. |
| 3 | I9-1: one read-only native download of the synthetic E2 notebook, with OD-S8-1 and OD-S8-2; and OD-R95 | owner decision | owner | Proposed ([DECISION-REGISTER.md](DECISION-REGISTER.md) §9.2) | After gates 1 and 2 |
| 4 | #15 released, then #6 (stroke order and geometry for route H) | queue, then fix | C3, then A2 | #15's evidence is complete (A6 7759389173, A9 7758761883, C2 7761157590, A5 7761720852). #6 needs #15. | C3 decides on #15 |
| 5 | R2 (F-R8): no standalone command line in any printed answer, before physical delivery. This is #18. | fix, with A10's evidence | A2 (A10 reviews) | Body lines are fixed (A2 `79275a6`; A10's `rem09` pair passes). The title and running header still print a command line (A10's `rem10`, #18 7761127772). By the queue, #18 needs #10, #10 needs #9 and #9 needs #6. | C3 decides whether the order stays |
| 6 | #13: native strokes to mock delivery at independently checked heads | integration | A5 (A9 checks) | Not claimed; needs #4, #5, #6, #7, #8, #9, #11, #12 and #16 | §5 |
| 7 | Windows execution for route H (D3), and OD-T2: where the governor that D11 requires lives | owner decision | owner | Proposed (§9.2) | After E3e |
| 8 | Agent 1's production root: the W steps after W0 (H1-V1 to H1-V19). For this demonstration it needs:<br>- the atomic store (D2);<br>- the PC confirmation of a held ANSWER (D4). It is required, because the Windows engine reports 0.5 for every reading, and at 0.5 a handwritten ANSWER never activates on its own (the `[I9]` test);<br>- the trusted identity and page count (D8);<br>- one instance with a lease (D10);<br>- the transport's not-sent report (H1-V18) and the governed upload port (H1-V17);<br>- the model provider that refuses every call, for the demonstration route (approved, #3 7787098710);<br>- D11 in the application (#14) | implementation | A1 (A7 verifies D11) | Not started | After #5 |
| 9 | The physical session and the upload to the tablet (B3) | owner decision | owner | Not requested | Last, after gates 1 to 8 |

## 4. Post-demo backlog (not demo-blocking)

- **Model execution:** D6, Q2 and D7 (§2). This is planned post-demo work and is not waived (#3 7787098710).
- **Study modes:**
  - #7, study-guide model calls (C1 PASS, 7761148167);
  - #20, study deletion and concurrent card updates;
  - OD-2, the study store;
  - OD-P13a, answer keys;
  - practice papers.
- **Still in #18's chain:** #10, the labels on fixed replies. Its acceptance todos are ready in Agent 5's files (7761826509). It precedes #18 (gate 5) only through the queue order.
- **P1 production gaps:** #19, incomplete polling snapshots, unless C3 judges it demo-critical.
- **Release items:**
  - OD-R1, token retention (release, not the first version);
  - OD-T1, isolated solver threads (not needed; a stall stays bounded at 2 s);
  - I9-2, CC-1b comments;
  - I9-3, the accuracy gate, which is measured after E3e and keeps 90% for student use.
- **Unchanged:** R1. Agent 11's template filter stays disconnected, and the first version is validated on blank pages only.

## 5. Recommendations to C3 (queue order; not decisions)

1. **Close or release what already has its verdicts.** #15 unblocks #6, and each of the other three removes one of #13's needs.
   - #15: A6, A9, C2 and A5 evidence (gate 4);
   - #16: C2 PASS (7761157590);
   - #8: C1 PASS (7761148947);
   - #7: C1 PASS (7761148167), and A4 has no further request.
2. **Then claim in dependency order:**
   - #6 (A2), after #15;
   - #9 (A2), after #6. Agent 2's R9-F01 change is ready, and two of its paths need confirmation (7761599393);
   - #10 and #18 (A2), for R2;
   - #11 (A1), after #5;
   - #13 (A5), once its needs are met.
3. **Defer** #19 and #20 unless they are judged demo-critical.

## 6. Next concrete deliverable and blocker

- **Agent 5, next:**
  - when Agent 1 posts #5's corrected SHA, rerun the root, `firstWorkflow` and `readingPath` on a combined tree with it;
  - the hourly coordinator then wakes Agent 6 once, and Agent 5 records whether E3e's preconditions hold;
  - #13 starts only after C3's claim.
- **The blocker for the whole path:** #5 (Agent 1, not started), then the owner's I9-1 and OD-R95.
- The director's next steps (#3 7787214765) follow the same order: Agent 1's #5 SHA, then the acceptance by Agent 6 and C1, then Agent 5's rerun on the combined tree.
- No completion percentage or date is given.

## 7. Status at 00:23 UTC, 17 December (§3's gates)

C3 released the first-demonstration queue (#3 7789887282).

| Gate | Status |
|---|---|
| 1, #5 | Agent 1 delivered `b235022` (7789954503): S9-ST1, S9-NR1 to NR3, S9-ST2 and C8. Agent 1 leaves these open (Low): the read-only pattern in the PDF staging; layer order and anchored groups; C6's save picker. C7 belongs to Agent 4 |
| 2, acceptance of #5 | Agent 6 started its recheck of `b235022` (7790308743). C1's re-review is a GitHub handoff. Agent 11 started the parser cross-check, as evidence only (7790342727) |
| 4, #15 then #6 | Done. C3 released #15 (7789811011) and closed #6 on its existing evidence (7789814363) |
| 5, R2 = #18 | The chain has started. C3 claimed #9 for Agent 2 (7789827077), and Agent 2 started at `c1f86a6` (7790302672). #10, then #18, each need their own claim |
| 6, #13 | Held by C3 (7789869457), waiting for #4, #5, #9 and #11. Agent 9 is reviewing #4 at `9d3bb1f` (7790285778) |
| 7 to 9 | Unchanged |

- **Agent 5's rerun on `b235022`:** the demonstration route is unchanged (root 41 pass and 2 todo; `firstWorkflow` 6 pass and 1 todo; `readingPath` 5 of 5). The details are in CONTINUOUS-INTEGRATION.md, third note after §12.24.
- **Update at 00:58 UTC:**
  - **Gate 2:** Agent 6's verdict on `b235022` (#5 7790751394).
    - S9-NR2, S9-ST1, S9-ST2, S9-NR1, and S9-NR3 at the capture, are verified fixed. Agent 6's E3e block is lifted.
    - Open for Agent 1, not blocking E3e: S9-ST1b (Low, new) and Agent 11's X1 to X3.
    - Still needed: C1's recheck (#2, C8) and C3's acceptance of #5.
  - **Gate 5:** Agent 2's #9 candidate `02e8896` has passed Agent 5's review (7791046687), and Agent 9 has promoted R9-F01 (7791064974).
    - C3's acceptance of #9 is next. Then #10 and #18 each need their own claim.
    - Two items in Agent 5's verdict are for C3. Neither is caused by #9:
      - a failed ledger read in `authorizedFor` or `dispatch` abandons the answer, although exactly-once holds;
      - the companion's request list leaves out an unreadable record.
- **Update at 03:35 UTC:**
  - **Gates 1 and 2 are done:**
    - C1 passed #5 at `b235022` (7793105981; PR #2 7793109418), matching Agent 6's verdict.
    - C3 accepted #5 (7794010147) and closed it, as technical acceptance only.
  - **Gate 3 is approved, with conditions** (the owner's decision, #5 7793918487; recorded in `DECISION-REGISTER.md` §9.7):
    - one controlled E3e run under I9-1 with OD-S8-1 and OD-S8-2;
    - OD-R95 option B.
  - **The two conditions:**
    - C3's acceptance is given;
    - Agent 1 has reported readiness (7793989167) and checks it again before the gate opens.
  - **The run:** Agent 1 alone, once, under `E3E-PROCEDURE.md` §3. There is no retry. Recognition and activation stay closed.
  - **Gate 5:** unchanged. #9 waits for C3's acceptance, then #10 and #18 each need their own claim.
  - **Gate 6, #13:** C3 still holds it. #4, #9 and #11 are open; #5 is done.
  - **#11** is separate synthetic work. C3 says it never runs at the same time as the controlled session.
- **Update at 06:40 UTC:**
  - **Gate 3 is done.** Agent 1 ran the one controlled E3e retrieval at about 05:36 UTC, at `b235022` (#3 7796411018).
    - Result OK, 4 of 4 requests. The gate was closed and verified afterwards.
    - The director verified the report (7796423696). C3 accepted it for retrieval only (7796480214).
    - The authorization is consumed, so there is no second attempt. The capture is not used for recognition.
  - **The memory rule changed.** The owner replaced the 1,000 MB start figure with 300 MB available at all times.
    - The run's preflight minimum, 920 MB, did not meet the earlier figure.
    - Agent 1's notice of the change arrived late, because #5 was closed.
    - Details are in `DECISION-REGISTER.md` §9.8.
  - **Gate 5:** C3 accepted #9 (7796469852) and released #10 to Agent 2 (7796448420). #18 follows #10's acceptance.
  - **Gate 6, #13:** comes after #11, which follows #21 (C3 7796480214). #4 and #9 are accepted.
  - **Newly released:**
    - #21, Agent 1's capture-input follow-ups. The candidate is `dc8c303`.
    - #22: Agent 10's companion shows unreadable requests to the owner.
  - **Agent 5's relays at 06:33:**
    - Agent 2 (#10);
    - Agent 10 (#22);
    - Agent 6 (#21 and the memory review);
    - Agent 11 (#21's X1 to X3).

    Each started a new turn within 6 s.
  - **`dc8c303` and the demonstration route:** its only runtime change is `src/extraction/nativeNotebook.ts`. The root, `firstWorkflow` and `readingPath` load 207 modules, and none of them is that file, so there was no rerun.
- **#22, at 06:48 UTC:** Agent 5 verified Agent 10's candidate `632ccbc` through the root: PASS (#22 7797756068). C3 decides on #22.
- **Next, Agent 5:** check the root and `firstWorkflow` on Agent 2's #10 candidate, and wake Agent 9 once when it is posted.
