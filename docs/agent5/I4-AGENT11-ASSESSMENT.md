# I4: Agent 11 dependency assessment (Part F)

Agent 5, 2026-12-15.

Reviewed branch: `claude/upbeat-ritchie-i1tds2` @ `4f42e75` (F11.1 checkpoint 1). Its content:
- `research/agent11/EXTERNAL-EVIDENCE.md` and `REVIEWED-BRANCHES.md`;
- isolated prototypes in `prototypes/agent11/`: `notebookSearch`, `templates`, `equalsClassifier`, `variables`, `dependencyGraph`, `expression` and `common`.

The prototypes are dependency-free, outside `src/` and outside the default test glob. They merge without conflicts (I4 scratch merge). Agent 11's later checkpoints may not exist yet. **Nothing here assumes work that has not been pushed.**

**Principles applied:**
- Agent 11 features must not delay the first deterministic arithmetic prototype (F01 path with F12 trailing `=` through ANSWER).
- No speculative device capability is authorized.
- The USB web interface is the only verified transport (E4).
- SSH, developer mode, self-hosted cloud and reverse-engineered cloud APIs are **out of scope** (E13, E15–E19).

| Area | Agent 11 evidence | Future contract implications | Depends on | Blocks the first prototype? |
|---|---|---|---|---|
| Notebook search (F06) | prototype: bounded in-memory index, stable `pageKey` plus content digest, deletions without resurrection, per-query scope, "a hit never authorizes AI processing" | needs **P3** page identity (`pageId`); index records are a new store namespace under **P2** (64 KiB records, tombstones); deletion must follow I4-RETENTION (learning-delete semantics vs operational); search scope must respect lock state (P4) | P2, P3, P4 | **No** |
| Templates (F07) | prototype: validated specs, abstract layout in PDF points, Agent 10 tokens; delivery as an ordinary uploaded PDF (native templates not installable officially) | a new composition entry point beside `AnswerDocument` (P1 extension: `TemplateDocument`); upload through the same journal (P2) and response identity (P3); the 4 MiB PDF limit applies | P1, P2, P3 | **No** |
| Wireless communication (F08) | evidence only: no official cloud API; the web interface needs the cable; community tools need root or reverse engineering | **none authorized.** A future transport would implement Agent 1's device contract unchanged, with the same non-idempotent and unknown-outcome rules (P2 journal, D-20 class) | owner approval, A1 | **No** (explicitly deferred) |
| Advanced context (F17+) | evidence register; no prototype yet | **P7** context budget (trimming priorities, insufficient-context); provenance labels (P1 `provenance`); conversation memory keyed by **P3** `documentId` (D-17) | P1, P3, P7 | No |
| Variable intelligence (F14) | prototype: scoped symbol table with provenance, versions, conflicts and uncertainty; no forward references; never across notebooks | **P5** needs a `variables` input on `AnswerRequest` (proposed: an optional, source-tagged binding list); uncertainty threshold aligned with Agent 2 (0.6); the scope rules become part of P5 validation | P5 | No |
| Recalculation (F16) | prototype: dependency graph, cycle detection, bounded incremental recalculation; `decideRecalculation` always refuses under current policy | any automatic delivery would be a **new activation source** and needs a P4 extension with the same epoch, baseline, lock and identity rules; recalculation results carry P5 verification labels; **disabled by default, owner approval required** | P4, P5, owner | No |
| Native inline responses (F15) | evidence: native inline writing is not supported officially | **not authorized.** Interim stays "response as a new PDF". A native path would need Agent 1 physical research and owner approval | A1, owner | No |
| Equals-sign recognition (F12) | prototype `equalsClassifier`: separates *recognize "="*, *recognize a complete expression* and *authorize*. With `autoEqualsEnabled=false` an "=" never activates anything | matches the I4 reference (`evaluateExact`, adversarial scenario 16) and **P5**. Agent 3 must accept trailing `=` (D-07); activation stays with ANSWER (P4) | P4, P5, D-07 | **Yes, via D-07 only** (Agent 3 fix, not Agent 11 work) |
| External applications (F09–F11: Command Centre, JARVIS, Second Brain) | evidence register; no prototype | per Agent 6 AI-SECURITY: any future tool call chosen by code from a fixed list, never by model output, with owner approval. Data leaving the PC needs a separate privacy decision. **No contract work until the owner sets scope** | owner, A6 | No |

**Recommendations:**
1. Agent 11 continues research and isolated prototypes only.
2. Its prototypes adopt the P3 identity fixture (`tests/fixtures/agent5/contracts/identity.ts`) instead of FNV hashes whenever they model persistence.
3. None of its areas enters the integration branch proposal except as a documentation-only merge (`prototypes/` and `research/` are outside `src/` and the test glob).
