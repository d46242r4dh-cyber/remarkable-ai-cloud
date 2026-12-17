# I7: staged integration proposal (Part H)

Status: **PROPOSAL.** It does not authorize:
- creating an integration branch;
- a merge, a pull request or any change to `main`;
- any physical or Windows step.

Every stage starts only after its entry gate is met **and** the owner authorizes that stage
explicitly. All 30 features are preserved: none is dropped, deferred out of scope or weakened. A
feature may wait at a stage, with its gate named.

It supersedes the order in `I6-INTEGRATION-BRANCH-PROPOSAL.md` where they differ. That document is
preserved.

## 1. Principles

1. **One stage at a time.** A stage is merged into a disposable integration branch only after the
   owner authorizes it. The full suite, the privacy scan and the owning agents' tests must pass at
   the merged head. Every failure must be compared by exact identity with the owning branch.
2. **Rollback is defined before entry.** Each stage lists what is reverted. The integration branch
   only ever moves forward by merge commits, so a rollback is `git revert -m 1 <stage merge>` on that
   branch. No history is rewritten and no force-push is used. `main` is untouched until stage 15.
3. **Fail closed carries forward.** A later stage may never relax a safety rule of an earlier stage
   to make its own tests pass.
4. **Windows-dependent failures are not harmless.** Until stage 13, every failure that appears only
   off Windows is recorded as "Windows-dependent, unverified". It is never counted as passing.
5. **Laptop rules** (`AGENT1-COORDINATION-HANDOFF.md` §8.2) govern every local step.

## 2. Stages

| # | Stage | Content (agents) | Entry gate (all required) | Exit gate | Rollback | Features at this stage |
|---|---|---|---|---|---|---|
| 1 | **Owner decision approval** | Written decisions on OD-1..OD-12 and the attached questions (`I7-OWNER-DECISIONS.md`) | Package delivered | Each decision recorded as approved, rejected or deferred, with date | Withdraw the decision; dependent gates return to pending | all (preconditions) |
| 2 | **Shared contract approval** | Additive contract changes per the approved decisions: P2 store, P3 identity, recognition additions RC-*, `ReconcileRequest.byteLength?`, deadline field (A7 F-1) | Stage 1 for the decisions each change depends on; Agent 1 review (integrator); every consumer's tests updated in the same cycle | `contracts.test.ts` and every consumer suite green; no removal or rename | Revert the contract merge; consumers stay on the old contract | all |
| 3 | **Storage and identity foundation** | A1 VersionedStore (CAS, put-if-absent, deletion generations, durable publish); A1 identity; A4 adapter on it | Stage 2; `storeConformance` (Agent 5 compat) passes against A1 without skips; Agent 1 Windows two-process W1–W10 | Conformance, durability model properties mapped to Windows calls (H1-4), A6 G11 → IV | Revert A1 store and A4 adapter; consumers fall back to the in-memory mock (no persistence) | F27, F29 (persistence); foundation for all |
| 4 | **Activation and lock safety** | A2 activation with durable integer epochs and the high-water mark (OD-4b), unresolved LOCK (OD-4), cancellation marker (OD-1) | Stage 3; `a2activation.compat` all pass including S6-D08; durability lock cases; A6 verifies H6-1 | A6 G-A1 including D-26, D-27, D04b, D08, D08e at IV | Revert A2 activation; the system stays **locked** (AI off), the safe default | F01, F15, F17 (activation) |
| 5 | **Recognition and context** | A1 E3a extraction interfaces; A2 recognition and context assembly with RC-1..RC-9; A11 context through A2 only | Stage 4; recognitionCoverage properties at the A1/A2 heads; expected page count available (H1-7); A8 coverage evaluation | Coverage incomplete ⇒ ANSWER/UNLOCK blocked, LOCK applied (tested at the merged head) | Revert; recognition off ⇒ no commands except LOCK by owner at the PC | F01, F12, F14, F17, F18 |
| 6 | **Academic reasoning** | A3 engines with OD-10 labels; A2 reasoning orchestration (73e4584) | Stage 5 or synthetic input; D-29 corrected; R9-M10, R9-M11, R9-P01 corrected (A9 verify); label-consistency test | `a3science`, `a3academic` all pass; A9 academic suite green | Revert A3 merge; questions in affected domains answer "not supported" | F04, F12, F13, F14, F16, F19, F20, F22, F23, F24, F25 |
| 7 | **Tutoring and learning** | A4 study service on the stage 3 store; A2 hint guard | Stage 6; OD-5 and OD-9 approved; flashcard save only with permission and storage enabled (A4 change); R9-L02 corrected; `hintpolicy`, `a2study` green | A6 G13 at IV; deletion of learning data verified (H6-4) | Revert A4; learning storage disabled (no persistence), tutoring with the structural hint floor only | F02, F03, F05, F21, F26, F27, F28, F29, F30 |
| 8 | **PDF composition** | A2 compose, overlay primitives (A11 consumer) | Stage 6 (content) and 7 (study output); A9 render suites green; page numbering unconditional (H9-1) | Composition deterministic; bounds; generated-style token | Revert compose changes; answers stay in the previous composer | F01, F13, F24 (output); F15 |
| 9 | **Delivery and reconciliation** | A2 delivery journal on the stage 3 store; A1 port with key + SHA-256 + byte length | Stage 8; OD-7 and OD-8 approved; `a2.compat` K-3..K-6 per decisions; journalStore properties at the A2 head; A6 H6-2, H6-3 | No duplicate; no upload after cancellation; absent never re-uploads | Revert delivery; responses stay stored, not uploaded (owner exports manually) | F01, F15, F08 |
| 10 | **Advanced features** | A11 search, templates, integrations, recalculation | Stages 3–9; OD-12 (and OD-SQL-1 if SQLite) approved; A7 measured budgets | A11 suites green on the merged head; permissions per RC-8 | Revert A11 merges; core features unaffected | F06, F07, F08, F09, F10, F11, F16 |
| 11 | **Independent security verification** | Agent 6 on the integrated head | Stages 3–10 merged | Every release-blocking finding closed or accepted in writing by the owner; E10 resolved | Revert the stage that introduced a regression | all |
| 12 | **Independent reliability verification** | Agent 9 on the integrated head; combined-tree identity comparison | Stage 11 | No combination-induced failure; endurance and recovery suites green | As 11 | all |
| 13 | **Windows acceptance** | Agent 1 on the owner's PC, laptop rules apply | Stages 11, 12; owner authorization for each run | Full suite on Windows with **0** failures, including every identity that fails off Windows today (117 at the I7 combined tree); two-process store tests; storage security | Stop; no further stage | all |
| 14 | **Physical acceptance** | Agent 1 with the owner present; tablet | Stage 13; owner authorization per experiment; request budget | Multi-page export, page ordering, upload, lost-confirmation reconciliation, LOCK/UNLOCK on real ink, recognition accuracy (A8 measured) | Stop; no tablet writes beyond those authorized | F01, F08, F15, F17, F18 and every device-facing feature |
| 15 | **Final release readiness** | Owner | Stages 1–14 | Owner sign-off; merge to `main` by the owner | Not merged | all 30 |

## 3. Feature check: all 30 are placed

| Feature | First stage where it can be complete |
|---|---|
| F01 Handwritten AI chatbot | 9 (then 13, 14) |
| F02 Note summarization | 7 |
| F03 Study guide generation | 7 |
| F04 Mathematical explanations | 6 |
| F05 Practice exam generation | 7 |
| F06 Intelligent notebook search | 10 |
| F07 AI-generated templates | 10 |
| F08 Wireless connectivity | 10, plus 14 (no wireless device contact is authorized today) |
| F09 Command hub integration | 10 |
| F10 Personal assistant integration | 10 |
| F11 Knowledge base integration | 10 |
| F12 Equals-sign detection | 6 |
| F13 Mathematical graphing | 8 |
| F14 Handwritten variables | 6 |
| F15 Live inline answers | 9, plus 14 |
| F16 Automatic recalculation | 10 |
| F17 Context-aware understanding | 5 |
| F18 Automatic subject recognition | 5 |
| F19 Mathematical error detection | 6 |
| F20 Step-by-step work verification | 6 |
| F21 Adaptive AI tutor | 7 |
| F22 Physics problem solving | 6 (D-29 blocks) |
| F23 Units and dimensional analysis | 6 |
| F24 Scientific diagrams | 8 |
| F25 Biology assistant | 6 |
| F26 Multiple study modes | 7 |
| F27 Learning memory | 7 (store from 3) |
| F28 Targeted practice | 7 |
| F29 Flashcard generation | 7 (OD-9) |
| F30 Curriculum awareness | 7 |

Every feature also passes stages 11–15. None is complete before stage 15.

## 4. What is ready to enter today

**No stage can be entered today.** Stage 1 needs the owner's decisions; nothing is approved.

Synthetic preparation can continue in parallel within each agent's own branch, without the
integration branch:
- Agent 1: E3a.
- Agent 2: H2-1..H2-6.
- Agent 3: D-29.
- Agent 4: OD-9 preparation.
