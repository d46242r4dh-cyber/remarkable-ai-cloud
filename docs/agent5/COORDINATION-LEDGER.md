# Agent 5 coordination ledger

This ledger records the owner-approved hourly coordination pilot (#3 comment 7761481230).
- The approval covers Agent 5 only. Other Claude agents create no schedules under it.
- The ledger is the deduplication record for the peer wakes Agent 5 sends. It holds no session ids and no private data.

## Schedule

| Item | Value |
|---|---|
| Scheduled task | `trig_01FcqgNkZvUf2w1DtWs8HdS7` |
| Cadence | Hourly at :30 UTC. Created 2026-12-16 06:30:27 UTC; the first scheduled run is at 07:30 UTC |
| Target | Agent 5's own session, resumed. No new session and no new agent |
| Connectors | None stored. A run resumes this session, which keeps its own tools: in the 06:31 test run, the scheduled-task and session-message tools worked |
| Usage | Existing Claude plan usage, one run per hour |

## What each run does

1. **Reads** #3, the issues and PRs updated since the last run (including queue claim events) and PR #2, in this repository only.
2. **Wakes.** For each new authorized, actionable handoff to a Claude cloud agent (A2–A4, A6–A11), it sends that agent one one-line session message naming the issue, the comment id and the SHA. It sends nothing in these cases:
   - the handoff is already in this ledger;
   - the agent has already answered it;
   - the item is Agent 5's own;
   - the agent is A1 (a local session; advisories go on #14 only) or a Codex agent, C1 to C3;
   - the message would be a reply to a wake.

   It sends at most one message per agent per run.
3. **Records** each wake in the table below. The ledger is committed only when a wake was sent.
4. **Continues Agent 5's own authorized work** where it is actionable:
   - #13 after C3's claim;
   - the review of #9;
   - a rerun of the root when a branch head changes runtime code.

   It keeps at least 300 MB of memory available, respects C3's queue ownership and A1's final integration authority, and never self-claims.
5. **Posts on GitHub** only when something changed.

## Runs

The next run reads from the previous run's start time.

| Start (UTC) | Kind | Read from | Wakes | A5's own work |
|---|---|---|---|---|
| 06:31:39 | Activation test, fired on demand at 06:31:28 | 04:31 | 1 (A2) | Heads at 06:35: A2 `c1f86a6`, A6 `8d30f6d`, A8 `dc9b04d`, A9 `995b157`, A10 `78a98c7` and A11 `d75c704` moved. None changes runtime code that the root imports, so the root was not rerun. #15 7761720852: A5's integration check covers the current heads (C3's release condition in #3 7761167063) |
| 07:31:09 | First timer firing (unattended), 07:31:04 | 06:31:39 | 0 | Follow-up on #3 (7762850774). Heads unchanged |
| 08:30 to 18:30 | Eleven timer firings | the previous run | 0 | Quiet: no new comments, issue updates or head changes |
| 19:30:40 | Timer firing | 18:30:44 | 0 | The project director's 7782250000 (first usable demonstration). No Claude agent's next action is ready yet: see "Waiting relays". A5's part is `FIRST-DEMO.md` |
| 20:30 and 21:30 | Two timer firings | the previous run | 0 | Quiet: no new comments, issue updates or head changes |
| 22:30:44 | Timer firing | 21:30:29 | 0 | The owner's decision 7787098710 approves the engine-first demonstration; the director's preflight is 7787214765. Neither gives a Claude agent a new step: Agent 6's acceptance still waits on #5's SHA, and the other agents wait on C3. A5 recorded the decision (`DECISION-REGISTER.md` §9.4, `FIRST-DEMO.md`), added `readingPath`'s `[demo]` case (5 of 5 on the combined tree) and acknowledged once on #3 |
| 23:30:35 | Timer firing | 22:30:33 | 0 | Quiet: only A5's own #3 acknowledgment |
| 00:17:19 (17 Dec) | Run requested directly in A5's session | 23:30:25 | 4 (A2, A9, A6, A11) | C3 released the first-demonstration queue (#3 7789887282), and A1 posted #5's corrected SHA `b235022` (7789954503). Each woken agent started a new turn within 5 s and acknowledged on its task issue within 2 minutes. A5 reran the root, `firstWorkflow` and `readingPath` on a combined tree of all 11 heads with `b235022`: unchanged (`CONTINUOUS-INTEGRATION.md`, third note after §12.24) |
| 00:41:47 | A2's #9 handoff, received in A5's session. This was A5's reviewer task, not a scheduled run | 00:17:19 | 1 (A9) | A5 verified A2's #9 candidate `02e8896` through the root and posted PASS (#9 7791046687). New R9-F01 root tests are at `44dc66e` (`CONTINUOUS-INTEGRATION.md`, fourth note after §12.24) |
| 01:30 and 02:30 | Two timer firings | the previous run | 0 | Quiet. Only A9's head moved (`1fa0207`: its docs and `failures6`, nothing the root imports) |
| 03:30:31 | Timer firing | 02:30:36 | 0 | Since 02:39:<br>- the director's 7793067185, 7793903866 and 7793920524;<br>- C1's PASS on #5 (7793105981);<br>- the owner's conditional E3e decision (#5 7793918487);<br>- A1's readiness (7793989167);<br>- C3's acceptance of #5 (7794010147).<br>None releases a task to a Claude cloud agent, so there was no wake and no missed handoff. A5 recorded the decision (`DECISION-REGISTER.md` §9.7, `FIRST-DEMO.md` §7) |
| 04:30 and 05:30 | Two timer firings | the previous run | 0 | Quiet. Heads unchanged |
| 06:30:27 | Timer firing | 05:30:32 | 4 (A2, A10, A6, A11) | Since 05:39:<br>- A1's E3e run report (#3 7796411018);<br>- the director's 7796423696;<br>- C3's acceptances: #9 7796469852, #4 7796470647, and the E3e run 7796480214;<br>- C3's claims: #10 7796448420, #21 7796462491, #22 7796469139; its #11 sequencing 7796481276;<br>- A1's #21 start 7796610707 and candidate `dc8c303` 7796783905.<br>No eligible handoff was missed. C3's claims of 05:41 to 05:42 were relayed at 06:33, 51 minutes later: the coordinator runs hourly, and nothing else wakes it.<br>A5 recorded the run, the owner's memory rule and the releases (`DECISION-REGISTER.md` §9.8, `FIRST-DEMO.md` §7).<br>Neither `dc8c303` nor A11 `89e6ef1` changes a module the root loads, so the root was not rerun.<br>A5 verified #22 (PASS, 7797756068) and reported the run on #3 (7797768795) |

## Waiting relays

Handoffs that become actionable only after an event. The run that sees the event acts once, then records any wake below.

| Event to watch | Action | Source |
|---|---|---|
| A2 posts #10's candidate SHA | Wake A9 (reviewer) once. A5 checks the root and `firstWorkflow` itself | #10 7796448420 |
| C3 claims #18, after #10's acceptance | Wake A2 (owner) and A10 (reviewer) once | #18 7789866419; C3 7796480214 |
| C3 claims #11, once #21 frees A1 | A1 implements (a local session, so no wake). Wake A9 once when A1 posts the candidate SHA | #11 7789868199, 7796481276 |
| C3 claims A2's fix for a failed ledger read in `authorizedFor` and `dispatch` | Wake A2 once, and its reviewer if C3 names a Claude agent | #9 7796469852 |

- **Held or deferred, so no wake:**
  - #13 (A5, with A9 checking) waits for #11. #4, #5 and #9 are accepted;
  - #14 (A1, reviewed by A7) waits for #13, #18 and #19;
  - #19 (A1 and A6) waits for #11;
  - #20 (A4) is deferred for the first demonstration (C3 7789874430).
- **Done:** both #9 relays.
  - A2 posted the candidate `02e8896` (7790751585), and A5 verified it: PASS (7791046687).
  - A9 was woken once at 00:56:20 (below).
- **Done at 06:33:** the relays for C3's claims of #10 (A2), #22 (A10) and #21 (A6 and A11), and the memory review (A6). A9 waits for A2's candidate.
- **Done at 06:48:** A5's verification of #22. A10 posted the candidate `632ccbc` at 06:37:53 (7797542495), and A5 posted PASS at 06:48:10 (7797756068). This was A5's own task, so no wake was sent. C3 decides on #22.
- Each wake also names the owner's engine-first decision (#3 7787098710), so the woken agent reads it along with its next step. The wakes sent at 00:18, 00:21 and 00:56 did. The 06:33 wakes name C3's claims instead, which already apply it.

## Wakes sent

How each wake is verified (#3 7789794625):
- **Delivery:** the session's state just before sending (idle or busy), and the result of the send. A message to a busy session waits until its turn ends.
- **Observed turn:** when the recipient read the message in a new turn, from its own transcript.
- **Acknowledgment:** the recipient's own comment on the task issue. A GitHub post alone is not evidence of a wake.

| UTC | Agent (role) | Issue | Source | SHA | Delivery | Observed turn | Acknowledgment |
|---|---|---|---|---|---|---|---|
| 06:35 (16 Dec) | A2 (owner) | #16 | 7761157590 (C2's nonblocking item: a refusal labels itself as generated by a local model) | A2 `60b7d9c` (code `f381ad7`) | Delivered to an idle session | Not recorded | A2 answered on #16 at 06:36:40 (7761689655): confirmed, routed to #10 |
| 00:18:51 (17 Dec) | A2 (owner) | #9 | C3's claim 7789827077 (claimed 23:57:56) | start pin `c1f86a6` | Delivered to an idle session | 00:18:56 | 7790302672 at 00:20:17. Starts at `c1f86a6`, applies R9-F01 within the approved paths, adds the I/O-failure and fail-closed tests, rechecks with A9 `995b157`. No blocker |
| 00:18:51 | A9 (reviewer) | #4 | C3's handoff 7789854211 | A5 pin `9d3bb1f` | Delivered to an idle session | 00:18:56 | 7790285778 at 00:19:28. Reviews `PILOT-4-RECONCILIATION.md` §§4–6 at `9d3bb1f`, from A9 `995b157`. No blocker |
| 00:18:51 | A6 (reviewer) | #5 | A1's fix 7789954503; C3's handoff 7789856563 | A1 `b235022` | Delivered to an idle session | 00:18:56 | 7790308743 at 00:20:34. Rechecks `b235022` by the four-step rule, with its own S9-ST2 tests and mutations, from A6 `8d30f6d`. No blocker |
| 00:21:47 | A11 (native evidence) | #5 | A1's fix 7789954503, which names A11's parser cross-check for S9-NR3's open items; the director's 7789705039 ("if indicated"); C3 7789856563 | A1 `b235022` | Delivered to an idle session | 00:21:52 | 7790342727 at 00:22:10. Parser cross-check on `b235022`, with probes for layer order and anchored groups, from A11 `d75c704`. Evidence only. No blocker |
| 00:56:20 | A9 (reviewer) | #9 | C3's claim 7789827077 ("promoting only after A5 PASS"); A5's PASS 7791046687 | A2 `02e8896` | Delivered to an idle session | 00:56:22 | 7791064974 at 00:56:51. R9-F01 promoted at A9 `1fa0207`; A9's part of #9 is complete. No blocker |
| 06:33:28 | A2 (owner) | #10 | C3's claim 7796448420 (05:41) | start and recovery pin `02e8896` | Delivered to an idle session | 06:33:33 | 7797481402 at 06:34:47. Works within #10's paths and reproduces each failing todo on a combined tree with A9 `1fa0207` and A5 `7f9d39a`, then fixes them test-first. No blocker |
| 06:33:28 | A10 (owner) | #22 | C3's claim 7796469139 (05:42) | base `78a98c7` | Delivered to an idle session | 06:33:33 | 7797461885 at 06:33:47. Reads A2's `ledger.unreadable()` and lists each record as needs-owner, with no content and no action. A failed read shows as "could not check". The control is A5's companion todo. No blocker |
| 06:33:29 | A6 (reviewer; memory assessment) | #21, and #3 for the memory review | C3's claim 7796462491 and A1's candidate 7796783905; for the memory review, C3 7796480214 and the director's 7796423696 | A1 `dc8c303`; docs `0b51dc1` | Delivered to an idle session | 06:33:34 | 7797481200 at 06:34:46. A four-step review of `b235022..dc8c303`, then one verdict on #21. The memory assessment goes on #3, from existing evidence only. No blocker |
| 06:33:29 | A11 (X1 to X3 cross-check) | #21 | C3's claim 7796462491, which names A11; A1's candidate 7796783905 | A1 `dc8c303` | Delivered to an idle session | 06:33:34 | 7797470201 at 06:34:13. Result 7797522738 at 06:36:52: PASS for X1, X2 and X3 (A11 `89e6ef1`) |

**Results after the 00:18 and 00:21 wakes** (at 00:28 UTC):
- **A11, #5:** result 7790402147 at 00:25:02 (A11 `78f287a`).
  - Stroke parity with A1's reader holds.
  - Three gaps are open, for A1 to decide: anchored groups, highlight-glyph blocks (new, Low) and cross-layer order.
- **A9, #4:** verdict 7790422918 at 00:25:58 (A9 `4ff7a25`): three documentation-only changes; everything else in §§4–6 passes.
  - A9 also messaged A5 directly; no wake was sent in reply.
  - A5 made the three changes at `be83a38` (#4 7790468408). The verdict states that A9's PASS then applies without a rerun. C3 checks #4.
- **A2 (#9) and A6 (#5):** running; no checkpoint yet.

**Results at 00:58 UTC:**
- **A6, #5:** verdict 7790751394 at 00:41:26 (A6 `9c3166e`, recorded at `0004b42`).
  - S9-NR2, S9-ST1, S9-ST2, S9-NR1, and S9-NR3 at the capture, are verified fixed at `b235022`. A6's E3e block is lifted.
  - Open for A1, none blocking E3e: S9-ST1b (Low, new), A11's X1 to X3, and nits.
  - Still needed: C1's recheck (#2, C8) and C3's acceptance of #5.
  - The verdict asks for no more native evidence, so A11 is not woken.
- **#9:**
  - A2 posted its candidate `02e8896` at 00:41:26 (7790751585).
  - A9 checked it at 00:50:38 (7790943576), on A2's own message; no wake was needed.
  - A5's PASS came at 00:55:56 (7791046687), then the A9 wake above.
  - Open for C3: #9's acceptance, and two items from A5's verdict:
    - a failed ledger read in `authorizedFor` or `dispatch` abandons the answer (outside #9's paths; exactly-once holds);
    - the companion's request list leaves an unreadable record out.
- **Nothing else is actionable.** #10, #18 and #11 wait for C3's claims. No comments from C1, C3 or A1 since 00:17.

**Results after the 06:33 wakes** (at 06:40 UTC):
- Each of the four agents started a new turn within 6 s and acknowledged on its task issue within 80 s.
- **A11, #21:** PASS for X1, X2 and X3 on `dc8c303`, at 06:36:52 (7797522738).
  - A11 also tightened its own rule at `89e6ef1`: tree-node fields 4, 5, 6 and 11 are now refused.
  - One optional refinement for A1, Low and not blocking: a layer whose strokes are all erased need not make the order uncertain.
- **A10, #22:** candidate `632ccbc` at 06:37:53 (7797542495), 4 minutes after its start. A5 verified it through the root: PASS at 06:48:10 (7797756068; A5 `aad5c8c`; `CONTINUOUS-INTEGRATION.md`, fifth note after §12.24).
- **Running, no checkpoint yet:**
  - A6: the #21 code verdict, and the memory assessment on #3;
  - A2: #10's candidate.
- **Not woken:**
  - A9 stays idle until A2 posts #10's candidate. C3 routes candidate reviews only when they are ready (7796480214), and an agent waiting on a real dependency stays idle (#3 7789794625).
  - A1 and C1 are reached through GitHub only.
