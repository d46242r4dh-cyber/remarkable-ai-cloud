# I6: activation compatibility (Part D)

Agents: 2 (activation), 6 (security), 8 (recognition), 9 (reliability). All results are against
Agent 2 `1793905`, read-only, on synthetic notebooks.

The **normal polling path** (`flow.handle`) is tested separately from the explicit baseline API
(`flow.baseline`). A pass on one is not evidence for the other.

New file: `tests/agent5/compat/a2activation.compat.test.ts` (10 cases: 8 production cases and 2 TODOs).

## 1. Results

| Case | Path | Result | Item |
|---|---|---|---|
| Never-claimed LOCK AI on the first look after unlock locks | polling | **pass** | S6-D04b polling half |
| Control: no LOCK; a later ANSWER is answered | polling | pass | positive control |
| Never-claimed LOCK AI during `baseline()` locks | explicit baseline | **fail** (reproduces S6-D04b) | R-ACT-4 |
| LOCK AI written while unlocked locks at once; an ANSWER on the same look is not answered | polling | pass | first-look and same-look precedence |
| A cancelled poll makes no LLM call; the next poll answers exactly once | polling | pass | recognition cancellation |
| Restored older unlocked lock record: commands written while locked | polling | **fail** (reproduces S6-D08: 1 LLM call) | C-S3-1 / OD-4b |
| Control: a genuine unlock baselines locked-period commands; a new ANSWER is answered | polling | pass | positive control |
| A claimed ANSWER copied to another page is not answered again | polling | pass | copied command |
| TODO: plausible LOCK AI (confidence 0.6) locks | polling | TODO; observed `locked=false` | OD-4 not decided (Agent 8 proposal) |
| TODO: bridge-generated response documents are never scanned | — | TODO: missing interface | see §3 |

The I5 polling cases (`a2polling.compat`, 9/9) still pass at `1793905`. They cover D-01 polling,
locked-period commands, re-answering across epochs, stale authorization (D-03 polling), D-23 policy,
D-26, D-27 and immutability.

## 2. Items

| Item | Status at `1793905` | Required correction (proposal) |
|---|---|---|
| D04b (S6) | polling path conforms; explicit baseline does not | `baseline()` applies a never-claimed LOCK AI as a lock (R-ACT-4) |
| D08 (S6) | open | monotonic epochs plus a separately stored high-water mark (ST-11, reference model `LockHighWater`) |
| Incomplete baseline recognition | explicit: refused (I5 contrast); polling: D-01 polling passes | — |
| Missing page coverage | a2 #4 still fails (an export without page 0 still answers) | I-6: eligibility needs complete coverage of the notebook as exported; a missing page index is incomplete coverage |
| First-look locks | pass | — |
| Unidentified locks | conservative (I5 `activation.test.ts`; `identity.test.ts` I-5) | OD-4 |
| Lock epochs and rollback | open (D08) | OD-4b |
| Locked-period commands | pass (polling) | — |
| Stale authorization | pass (D-03 polling) | — |
| Copied commands | pass | — |
| Recognition cancellation | pass | — |
| Generated-response exclusion | **missing interface** | §3 |
| Ambiguous lock (Agent 8) | not implemented; OD-4 pending | `needsOwner: 'unresolved-lock'`, lock applied |

## 3. Generated-response exclusion (proposal)

Response PDFs are uploaded as separate documents titled `AI response …`. Nothing in the current
contracts marks a document as bridge-generated. If an export ever includes those documents, their
printed text (for example a heading such as "Solutions") reaches recognition like any other page.

Proposal, additive to P3/P4:

- `NotebookIdentity.origin: 'owner' | 'bridge-generated'`, set by Agent 1 from the upload journal
  (request key → document id), never from the title;
- the activation engine skips commands in `bridge-generated` documents, except LOCK AI, which still
  applies (a lock is never weakened);
- printed text is a certain non-command (Agent 8 line 29). Recognition marks it with block
  `kind: 'printed'`, and only handwritten blocks can activate.

## 4. Agent 9

- Agent 9 `0a87d1e` has added no polling-path activation test.
- `activation.test.ts:49` and `harness.ts:94` call `completeBaselineSweep` without checking its
  result (unchanged since I5).

Recommendation, advisory: Agent 9 asserts the sweep result, and adds the polling-path cases of §1 to
its reliability suite.
