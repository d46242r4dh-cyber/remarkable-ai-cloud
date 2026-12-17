# Roadmap (accelerated)

**Status:** Approved 2026-12-13. One authorization and one concise report per batch. All 30 features stay in scope ([FEATURES.md](FEATURES.md)).

## Done (foundation, verified)

- **Read-only USB client:** network guard, endpoint allowlist, USB route verification.
- **Privacy-safe listing; storage module** (test roots only); PDF format validation.
- **Gated experiment framework:** export and download stay gated off until physically verified.
- **Shared contracts and mocks** (`src/contracts/`, `tests/mocks/`).

## Batches

| Batch | Agent | Content | Tablet |
|---|---|---|---|
| B1 | 1 | Physical notebook discovery (nested listing experiment), promotion of the verified form, folder listing in production | Yes |
| B2 | 1 | Private storage (SECURITY.md §4), owner-created allowlist, PDF export experiment and promotion, `export` live | Yes |
| B3 | 1 | PDF upload experiment and `upload` command (idempotent, new documents only) | Yes |
| B4 | 1 | Change detection (bounded polling), `DeviceClient` production implementation | Partly |
| P1 | 2 | Recognition provider interface and first local engine (dependency proposal), activation detection, lock state, ledger, local chatbot through `LlmProvider`, response PDF composition | No |
| P2 | 3 | Deterministic math engine (expressions, variables, units, graphing), physics solvers, biology assistant | No |
| P3 | 4 | Study modes, adaptive tutor strategy, flashcards, practice exams, learning memory (opt-in) | No |
| B5 | 1 + 2 | End to end: change → recognition → `ANSWER` → answer PDF → upload, first with the mock, then physically | Yes |

### P1 progress (Agent 2)

- **P1a (done on mocks, 2026-12-14):**
  - provider-independent recognition interface with a clearly labelled MOCK fixture provider (`src/recognition/`);
  - command detection, lock state, ledger, mutex and activation engine (`src/activation/`);
  - context extraction, subject recognition, untrusted-content handling and per-notebook conversation memory (`src/context/`);
  - chatbot through `LlmProvider` and the answer flow (`src/ai/`);
  - structured, layout-neutral response composition (`src/output/compose/`).
- **P1b (done on mocks, 2026-12-14):**
  - stable activation identity (trusted notebook key; stroke or page-key identity; fail closed);
  - lock epochs with a per-epoch baseline (no retroactive activation);
  - response lifecycle (reserved to delivered) with crash recovery and idempotent delivery through `uploadPdf`;
  - dependency-free PDF renderer;
  - stroke segmentation and rasterization;
  - prompt budgeting, tolerant parsing, bounded repair and an LlmProvider conformance kit.
  - Details: `docs/agent2/`.
- **P1c (done on mocks, 2026-12-15; branch `claude/hopeful-hypatia-airb3y`):**
  - activation and delivery hardening:
    - shape-based stroke claims and coverage-checked baselines (v2);
    - checked sweeps;
    - `delivery-unknown` with reconciliation; retries use the same key and bytes;
  - small local model (qwen2.5:1.5b) profile, compact prompt, output policy and a 12-case conformance kit;
  - context intelligence: definitions, conflicts, references, crossed-out work and the single clarification;
  - recognition: region classification, a multi-recognizer ensemble, the offline helper protocol and benchmark scoring (no models installed);
  - dependency-free 2-D maths typesetting, with a vector Δ;
  - validated scientific figures (graphs, motion, free-body, vectors, circuits, Punnett squares, processes, tables);
  - study modes, with a hint-only answer-leak guard, and practice papers kept separate from answer keys;
  - documentation: `docs/agent2/`, including `INTEGRATION.md` (Agents 1, 3, 4) and `CONTRACT-PROPOSALS.md` (P-1 to P-13).
- **P1d (done on mocks, 2026-12-15; same branch; security remediation first):**
  - Agent 6 S2 findings D01–D04, D06, I01, I01b, I02, I04–I08, E01, E02 and H01 corrected (activation fails closed; epoch-checked, single-owner delivery with immutable hashed bytes; no automatic re-upload after "absent"; bounded provider calls; template-token neutralization). Fix reported, awaiting Agent 6 verification (`docs/agent2/SECURITY-REMEDIATION.md`);
  - Agent 5 register defects D-19, D-22, D-24, D-25, D-28 and K-7 #4 corrected; D-23 waits on owner decision OD-1;
  - recognition: strike kinds, overlap, scripts, equation blocks, calibration, clarification selection and helper hints;
  - context: corrections, undefined symbols, unit checks, question types and relevance;
  - rendering: Δ text layer for extraction, visible braces for unsupported notation, and a synthetic physical-rendering acceptance pack for Agent 1;
  - evidence labels for solver results (verified, not verified, check failed, curated, approximate);
  - controlled hint structure; extended qwen2.5:1.5b conformance kit (num_ctx 4096);
  - `docs/agent2/CONTRACT-COMPATIBILITY.md` (P-1 to P-13 against Agent 5 and Agent 6).
- **P1e (done on mocks, 2026-12-15; final commit `a945a1b`):**
  - owner decisions, implemented subject to the owner's approval:
    - OD-1: durable cancellation that is never resumed;
    - a corrupt or substituted PDF goes to `needs-owner` with evidence;
    - historical LOCK AI uses provenance and fails closed;
  - Agent 6 S4 findings in Agent 2 ownership;
  - leak-guard equivalences (radicals, rounding, number words, SI prefixes, percentages, multiple choice).
  - academic recognition and context helpers (`ACADEMIC-RECOGNITION-CONTEXT-P1E.md`);
  - engine-result authority (section E), PDF overlay and acceptance pack (section G);
  - conformance kit and procedure for Agent 1 (`CONFORMANCE-PROCEDURE.md`);
  - integration acceptance I-1..I-10 and ledger compare-and-set (`INTEGRATION-HANDOFFS-P1E.md`).
  - Details: `docs/agent2/OWNER-DECISIONS-P1E.md`.
- **P1f (done on mocks, 2026-12-15; same branch; synthetic data only):**
  - recognition ensemble: material differences are never merged by text similarity (Agent 8 S8-O1/O2);
  - activation security: trusted page-count adapter, baseline coverage (gaps, count mismatch, cached recognition), late pages, lock-record rollback detection with integer epochs, compare-and-set tokens bound to the replaced bytes;
  - generated-command neutralization for every generated document (S6-E07b/c/d);
  - sealed response records: no single-bit flip accepted; corrupt or missing records go to `needs-owner` (Agent 7 S-3);
  - performance (cloud only): SHA-256 4–6× faster, constant memory; image base64 about 14× faster;
  - staged sequential recognition with a bounded cache that never establishes a baseline; ledger open-entry markers (Agent 7 S-1);
  - observed vector outlines versus inferred strokes (no fabricated timing or pressure); local AI transport readiness checks (S6-E10, no connector);
  - evidence-based result status; reasoning flags; hint guard fixes (R9-L02, S6-G15/G15b);
  - study guide, flashcards, learning report, annotated-copy target guard.
  - Details: `docs/agent2/P1F-*.md`; decisions (none approved): `docs/agent2/P1F-OWNER-DECISIONS.md`.
- **Recognition integration (done on mocks, 2026-12-15):**
  - one provider-independent path from any recognizer's page reading (stroke, image or maths engine) into the unchanged answer pipeline; commands only from a calibrated, strict top-1 reading;
  - end-to-end synthetic test from reading to delivered PDF, with Agent 3's maths solver when present; answers to Agent 1's questions;
  - Details: `docs/agent2/RECOGNITION-INTEGRATION.md`.
- **D5 and D4 (done on mocks, 2026-12-15; owner decisions OD-4 option C and OD-I8-2):**
  - D5: a plausible, uncertain or crossed-out LOCK AI suspends answering, persistently and fail closed; only the owner's lift at the PC (`pcLiftSuspension` with an owner action) ends it;
  - D4: a possible ANSWER (exact, below the threshold, read at 0.3 or more) is held. The owner's confirmation at the PC is bound to the command, the question, the page and the document version, is single-use and temporary, and is carried out only by a pass that reads exactly that reading. D5, the lock, exam and cancellation always win;
  - no threshold or shared contract changed;
  - Details and the PC requirements for Agent 1: `docs/agent2/D4-D5-IMPLEMENTATION.md`.
- **Targeted production remediation (done on mocks, 2026-12-16; owner-approved T-G1 and R9-E01):**
  - T-G1: a render or upload refused by the resource governor (owner's 300 MB floor, stability window) never deletes a composed answer. A refused render uses no delivery attempt and is delivered once by a later pass, with the same key and bytes, once the governor admits it. A refused upload counts as a not-sent attempt (at most 3, existing policy); if the last one is refused the answer is kept for the owner (`needs-owner`). Permanent failures, cancellation, lock and ambiguous outcomes are unchanged;
  - R9-E01 / R-C1: a practice exam whose topics have no questions gets the "Please name the topics" clarification, never an empty paper or a silent failure (Agent 10's patch `be3b362` incorporated);
  - Details, composition-root requirements and the owner reading of the no-retry rule: `docs/agent2/TG1-R9E01-REMEDIATION.md`.
- **#15 exam-lock dispatch (done on mocks, 2026-12-16; C3 queue, P0; Codex 2 audit §§1–2; Agent 6: PASS for Agent 2's change; L11 closed by Agent 7's `6f1e4ff` (Agent 6 verified; `1316afd` answers Agent 6's S9-L11b); Agent 5's cancellation residual fixed (Agent 6: PASS; Agent 9's L20 and Agent 5's root test promoted)):**
  - every model call, practice-paper call, upload and reconciliation starts only through `engine.dispatch`: the lock, epoch, suspension and durable cancellation are checked in the same step as the start, in order with lock changes, after every journal write;
  - work already running is stopped before a lock change is written; a possibly sent upload is held for reconciliation, never retried;
  - the owner's cancellation also stops the work already started for that request, before its marker is written (Agent 5's residual): an upload waiting for its admission reading is never sent, and a model or practice-paper call is stopped and reported as cancelled;
  - malformed lock states never release a full solution or an answer key; the study policy gets the state read for the request; with no study service, exam preparation gets a clarification, never a chat answer;
  - elsewhere: the governor's signal re-check after admission (Agent 7's `6f1e4ff`, verified by Agent 6, and `1316afd`; Agent 9's L11 promoted), the transport's signal check at entry (Agent 1), paper-bound answer-key requests (P-13 amendment); a stop while the transport is running is reported with the transport's own answer, because Agent 7's port waits up to 2 s for it (`72000b7`, `e8df4e3`; Agent 6: PASS; Agent 5 promoted its test);
  - Details: `docs/agent2/EXAM-DISPATCH.md`.
- **#6 recognition order and page units (done on mocks, 2026-12-16; C3 queue, P0; Agent 5 I9 register; Agent 8: PASS; Agent 5 confirmed; Agent 9 promoted I9-R1):**
  - I9-R1: each region hands its strokes to the recognizer helper in the page's order (for native strokes, the order they were written), never sorted by position; the regions stay in reading order and the classification is unchanged;
  - I9-P1: a page reading is scaled to page units by one factor for both axes (owner decision D1); an overhang within the 4-unit edge tolerance is clamped, a larger one fails the page instead of being squeezed onto it;
  - R-D1: the `struck` flag is proposal P-10, not P-6 (three Agent 2 documents and one code comment corrected);
  - no threshold, calibration claim or shared contract changed;
  - limit: a page built from the PDF export (strokes newest first) reaches the helper newest first unless its producer reorders it (Agent 5's OD-R95, proposed, for the owner).
- **Not done:**
  - the PC lift, confirm and decline actions (Agent 1; `docs/agent2/D4-D5-IMPLEMENTATION.md` §3);
  - real handwriting recognition (helper and models need approval; see `docs/agent2/RECOGNITION.md`);
  - Ollama wiring and model benchmarks (Agent 1, through the network guard);
  - any physical verification (PDF rendering, stroke export, upload reconciliation);
  - contract changes (proposals P-1 to P-13 and OD-P1f-1 to OD-P1f-10 await approval);
  - integration readiness: gates remain open (see `docs/agent2/P1F-FINAL-VERIFICATION.md`);
  - the answer-key request mechanism (owner decision, P-13).

**Priority:** discovery → export → upload → recognition → `ANSWER` → chatbot → maths, physics, biology → study modes. P1-P3 start in parallel immediately against the mocks.

## Later (permanent, after B5)

- F06 notebook search;
- F07 templates;
- F08 wireless;
- F09-F11 local integrations;
- F12 automatic mode and F16 live recalculation (opt-in);
- F15 native inline answers;
- SQLite adoption (when approved).

## Process

- **Tests:** full suite at the end of each batch; focused security tests and mutations only for new or changed boundaries.
- **Documentation:** once per batch.
- **Recovery:** a recovery checkpoint per batch, made locally by Agent 1.
