# F01–F30 Readiness Matrix — F11.3 (Agent 11)

**Created:** 2026-12-15 · **Preserved history:** [F11.1 matrix](FEATURE-FEASIBILITY-MATRIX.md), [F11.2 matrix](FEATURE-FEASIBILITY-MATRIX-F11.2.md). All 30 original features remain project goals. Nothing here enables a feature.

## Readiness columns

| Col | Meaning | Who can tick it |
|---|---|---|
| **R** Research | requirements, risks and approach written down | Agent 11 |
| **SP** Static prototype | layout, schema or design artefact exists (SVG, doc, data model) | Agent 11 |
| **SI** Synthetic implementation | executable prototype with tests on synthetic data | Agent 11 |
| **ID** Integration-ready design | interfaces named against real Agent 1–5 modules, open contract items listed | Agent 11 + owning agent |
| **WV** Windows verification | measured on the owner's Windows laptop | Agent 7 / owner only |
| **PV** Physical tablet verification | observed on the real tablet | Agent 1 / owner only |
| **PR** Production readiness | shipped behind owner approval with independent security and reliability sign-off | owner, after Agents 6 and 9 |

Marks: **●** done · **◐** partial · **○** not started · **✖** blocked (reason in Dependencies). Cloud measurements are never counted as WV.

## Matrix

| # | Feature | R | SP | SI | ID | WV | PV | PR | Exact dependencies | Next acceptance criterion |
|---|---|---|---|---|---|---|---|---|---|---|
| F01 | Handwritten AI chatbot | ● | ○ | ○ | ◐ | ✖ | ✖ | ○ | Agent 2 recognition, Agent 1 export (E2 not authorised), ANSWER policy | Agent 1 physical export of one synthetic page round-trips |
| F02 | Note summarization | ● | ○ | ○ | ◐ | ○ | ✖ | ○ | F01 pipeline; OD-6 budget 3,520 tokens | Agent 2 summarisation fixture within budget |
| F03 | Study guide generation | ● | ◐ | ○ | ◐ | ○ | ✖ | ○ | Agent 4 study tools; templates v3 for output | Agent 4 adopts `buildTemplate3` output fields or rejects with reasons |
| F04 | Mathematical explanations | ● | ○ | ◐ | ◐ | ○ | ✖ | ○ | Agent 3 engine (authoritative); variable report v3 as input | Agent 3 accepts the v3 variable-report shape as optional input |
| F05 | Practice exam generation | ● | ● | ● | ◐ | ○ | ✖ | ○ | Templates v3 practice-exam; Agent 2 renderer limits; upload (Agent 1) | Agent 2 renders a v3 practice exam within 40 pages / 4 MB |
| F06 | Intelligent notebook search | ● | ● | ● | ◐ | ✖ | ○ | ○ | Search v3; OD-12 P2 namespace by `pageKey`; SQLite decision OD-SQL-1..4; Agent 7 Windows | Agent 7 runs `searchBenchmarkV3.ts` 10k on Windows; Agent 9 runs independent search tests |
| F07 | AI-generated templates | ● | ● | ● | ◐ | ○ | ✖ | ○ | Agent 2 renderer; Agent 10 designs; upload (Agent 1) | Agent 2 renders all 12 v3 kinds with printed-mask and page ids; Agent 6 re-tests command safety |
| F08 | Wireless connectivity | ● | ◐ | ○ | ○ | ○ | ✖ | ○ | Official pages unreadable (K1–K8 secondary only); network guard is Agent 1; SSH unauthorised | Owner confirms K1–K8 from official pages; owner decides on W2 watched folder |
| F09 | Command hub integration | ● | ● | ● | ◐ | ○ | n/a | ○ | Owner scope decision; Agent 5 contract; target app unknown | Owner sets scope; Agent 5 drafts an integration contract from gateway v3 |
| F10 | Personal assistant integration | ● | ● | ● | ◐ | ○ | n/a | ○ | As F09 | As F09 |
| F11 | Knowledge base integration | ● | ● | ● | ◐ | ○ | n/a | ○ | As F09 | As F09 |
| F12 | Equals-sign detection | ● | ● | ● | ◐ | ○ | ✖ | ○ | Policy: ANSWER only; automatic equals **disabled**; Agent 8 calibration | Agent 9 independent tests of `decideEqualsV3`; owner keeps or changes policy |
| F13 | Mathematical graphing | ● | ● | ◐ | ○ | ○ | ✖ | ○ | Graph-paper template; Agent 3 plotting not exported | Agent 3 names a plotting API or declines |
| F14 | Handwritten variables | ● | ● | ● | ◐ | ○ | ✖ | ○ | Agent 3 has no variable-environment export (C-7); Agent 8 thresholds | Agent 3 publishes a variable-environment interface; Agent 8 replaces raw thresholds |
| F15 | Live inline answers | ● | ● | ● | ◐ | ○ | ✖ | ○ | Native: no official API (K11) — long-term objective; copies: Agent 2 background import (`bg-import-0.1-proposal`), Agent 1 export/upload | Agent 2 accepts or amends the background-import proposal |
| F16 | Automatic recalculation | ● | ● | ● | ◐ | ○ | ✖ | ○ | Automatic delivery **disabled**; owner approval bound to proposal, revision, epoch; Agent 5 activation source | Agent 6 and 9 verify approval binding and stale-revision rejection |
| F17 | Context-aware understanding | ● | ● | ● | ◐ | ○ | ✖ | ○ | Wider context needs owner approval; Agent 2 has no context-grant API (C-6) | Agent 6 independent revocation and injection tests; owner decision |
| F18 | Automatic subject recognition | ● | ○ | ◐ | ○ | ○ | ✖ | ○ | Search subject filter only; Agent 2 classification | Agent 2 proposes subject labels on page records |
| F19 | Mathematical error detection | ● | ○ | ◐ | ○ | ○ | ✖ | ○ | Agent 3 engine; v3 dimension and domain checks | Agent 3 confirms v3 checks do not duplicate engine logic |
| F20 | Step-by-step work verification | ● | ○ | ◐ | ○ | ○ | ✖ | ○ | `classifyDerivation` (v3) only; Agent 3 | Agent 3 reviews derivation classes |
| F21 | Adaptive AI tutor | ● | ○ | ○ | ○ | ○ | ✖ | ○ | Agent 4 learning memory | Agent 4 learning-store contract |
| F22 | Physics problem solving | ● | ● | ◐ | ○ | ○ | ✖ | ○ | Physics template (T3-1 title fix); Agent 3 units | Owner accepts T3-1 title change |
| F23 | Units and dimensional analysis | ● | ○ | ● | ◐ | ○ | ✖ | ○ | v3 dimension checks; Agent 3 unit engine authoritative | Agent 3 cross-checks v3 unit table |
| F24 | Scientific diagrams | ● | ● | ◐ | ◐ | ○ | ✖ | ○ | Templates; annotated-copy keep-out regions for diagrams | Agent 2 honours keep-out margins |
| F25 | Biology assistant | ● | ● | ◐ | ○ | ○ | ✖ | ○ | Biology template; scientific-term search | Agent 8 biology recognition samples |
| F26 | Multiple study modes | ● | ○ | ○ | ○ | ○ | ✖ | ○ | Agent 4/10 | Agent 10 mode designs |
| F27 | Learning memory | ● | ○ | ○ | ◐ | ○ | ✖ | ○ | Agent 4 storage; unified storage strategy (SQLite doc §) | Agent 4 agrees storage namespace and limits |
| F28 | Targeted practice | ● | ● | ◐ | ○ | ○ | ✖ | ○ | Exam-revision and practice templates; Agent 4 | Agent 4 links revision tracker to learning memory |
| F29 | Flashcard generation | ● | ● | ● | ○ | ○ | ✖ | ○ | Flashcard template; Agent 2 duplex output | Agent 2 renders mirrored backs |
| F30 | Curriculum and class-note awareness | ● | ○ | ● | ◐ | ○ | ✖ | ○ | Search filters, grants over class notes | Owner decision on wider context |

**Summary:** no feature has WV, PV or PR from Agent 11 work. F11.3 moved synthetic implementation to ● for F05, F06, F07, F12, F14, F15 (copy planning), F16, F17 and F23; and added integration-ready designs (◐) wherever an owning-agent interface is named. Every ID mark stays ◐ until the owning agent accepts it.
