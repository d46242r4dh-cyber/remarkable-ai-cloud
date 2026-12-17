# I5: Agent 11 research and prototype review (Part J)

Agent 5, 2026-12-15. Reviewed read-only: Agent 11 head `d2cc2a6` (F11.1 final; I4 reviewed `4f42e75`, and I5 started at `ce27002`).

Sources:
- `docs/agent11/`: F11.1-COMPLETION-REPORT, FEATURE-FEASIBILITY-MATRIX, CROSS-AGENT-HANDOFFS, PROTOTYPE-INVENTORY, ADVANCED-SECURITY-REQUIREMENTS, EQUALS-DETECTION-RESEARCH, NATIVE-INLINE-RESPONSE-RESEARCH, WIRELESS-CONNECTIVITY-RESEARCH, EXTERNAL-INTEGRATION-ARCHITECTURE, RESOURCE-FEASIBILITY, PHYSICAL-EXPERIMENT-PROPOSALS.
- `prototypes/agent11/` (9 files); `research/agent11/`.

**Standing rule:** prototypes are not production. Nothing here authorizes firmware modification, wireless device contact, native document (`.rmdoc`) writes, model downloads, SQLite, or external integrations. All 30 features remain requirements: a lower feasibility class changes *how and when*, never *whether*.

## 1. Status of the research
- Agent 11's team assignment is complete (F11.1).
- Prototype tests: 49/49 on Node 22 and 24 (Agent 11's report). They run inside `npm test` through `tests/research/agent11/`, and are re-run in the I5 combined tree (I5-VERIFICATION).
- Feasibility classes:

  | Class | Features |
  |---|---|
  | 1 | none |
  | 3 (software prototype) | F06 keyword/topic/formula search, F07, F09–F11 contracts, the F12 classifier, F14, the F16 engine |
  | 4 | most R2 features |
  | 5 | F20, semantic F06, automatic F12, save-triggered F16, the F15 annotated copy |
  | 6 | native templates, programmatic wireless, native inline |
  | 7 | live (sub-second) recalculation |

## 2. Dependencies by area

| Area | What Agent 11 found | Dependencies (owner) | Contract impact | Status for Agent 5 planning |
|---|---|---|---|---|
| **Native inline responses (F15)** | Interim response PDF [S]/[P]. Annotated copy [F]. PDF annotation objects [R]. Native `.rmdoc` and stroke generation [X]: undocumented format, needs separate authorization. Originals are never modified. | B2 export format (X1), B3 upload (A1), rendering of generated PDFs on the tablet (X3/X3b) | P3: one `responseId` per delivery form (ND-4); `annotated-v1` form key | Interim PDF stays the product path. Native writes are **not authorized**. |
| **Wireless (F08)** | USB verified. Official sync is manual/vendor-cloud [D]. Community cloud clients, self-hosted cloud, Wi-Fi web UI and SSH [X]. Recommended: stay on USB, with an optional owner-mediated watched folder (W2). | Owner decision; A6 threat model (W-1..W-5) | None now. A future W2 would be a file-drop transport behind `DeviceClient`. | Watch only. **No wireless device contact authorized.** |
| **Equals activation (F12)** | 9-category classifier [S]. "Recognition ≠ completeness ≠ authorization". `=` never activates. Automatic mode is fenced behind a preference, owner approval and full safety checks. | Agent 3 trailing-`=` evaluation under ANSWER (D-07, now fixed at A3 `73596a9`); Agent 8 `=`/`-` confusion; owner approval for automatic mode | P3: its own `kind: 'EQUALS'` identity; P4 rules apply in full | Manual (under ANSWER) is in R2. Automatic is research and **not authorized**. |
| **External integrations (F09–F11)** | Envelope v0.1, capability registry, field allowlists, revocable expiring grants, per-item approval, idempotency, lock/exam precedence, content-free audit. File-drop first. | Owner identifies the target apps; A6 review (IR-1..IR-10); no repository access | A11→A5-1: integration envelope (additive, later than P7) | Contract drafted, not proposed for CP1. |
| **Context (F17)** | Scope-first selection, quarantine of instruction-like text, flags, budget, attribution, per-request grants; exam mode is same-page only | A2 context (same-export default unchanged) | P1: `context[].source` gains `previous-response`, `other-notebook`, `learning-memory` with attribution (A11→A5-1) | Included as a P1 follow-up (additive). |
| **Variables and recalculation (F14, F16)** | Scoped symbol table; dependency graph; stale markers; proposals are never delivered without explicit activation | A3 remains the solver; B4; F14 | Recalculation proposal identity (A11→A5-1) | R3/R4; not in CP1. |
| **Search (F06)** | Keyword, topic and formula search [S]; semantic search needs a model [R]; about 63 MB for 5,000 pages (cloud measurement) | Stable `pageKey` (P3), recognition, storage approval (P2); SQLite needs approval | Search scope and hit types (A11→A5-1); deletion must purge the index | R3. SQLite is **not authorized**. |
| **Long-term feasibility (resources)** | All advanced software fits when run sequentially. Recognition and models dominate. Embeddings, 3B+ models and VLM recognition may need more RAM/VRAM. No laptop measurements exist. | A7 measurement, A1 configuration | P7 (OD-6: 4096 provisional) | No model installation recommended or authorized. |

## 3. Security requirements
Agent 11's requirement sets are noted for Agent 6's gate review. Agent 5 does not sign them off.

| Set | Requirements |
|---|---|
| SR | SR-1..6; SR-3 binds new features to lock, epoch and exam |
| CR | CR-1..5 |
| AR | AR-1..5; AR-2 binds new features to lock, epoch and exam |
| ND | ND-1..4 |
| W | W-1..5 |
| IR | IR-1..10 |
| T | T-1..2 |

Proposed gates: G-F06, G-F14/F16, G-CTX, G-F15, G-INT, G-W. These are **not** added to the 45-gate matrix in I5 because none applies to CP0 or CP1. They are recorded in I5-READINESS-REPORT as future gates.

## 4. Handoffs to Agent 5 (A11→A5-1..3)

| Handoff | Disposition |
|---|---|
| A11→A5-1 (additive contract proposals) | Recorded. `definitions?` and context sources go to P1 follow-ups. Search, recalculation, delivery-form and integration-envelope proposals are deferred until after P7. |
| A11→A5-2 (dependencies) | Applied in I5-FEATURE-DASHBOARD:<br>• F06 ← `pageKey`, recognition and storage<br>• F16 ← B4 and F14<br>• F15 I-3 ← X1 and B3 |
| A11→A5-3 (ownership) | Accepted. Agent 11 owns `docs/agent11/`, `research/agent11/`, `prototypes/agent11/`, `tests/fixtures/agent11/` and `tests/research/agent11/`. This corrects the earlier `docs/research/` entry in OWNERSHIP-MATRIX-PROPOSAL. |

## 5. Physical experiment proposals X1–X7
X1–X7 are proposals only: export format, template writing, rendering and annotations, annotated copy, identity stability, desk review, official sync observation. **None is authorized or requested by Agent 5.**

X5 (identity stability) overlaps with H-25 and P3 acceptance item 5. If the owner schedules it, it should run as part of Agent 1's B1/B2 evidence, not separately.
