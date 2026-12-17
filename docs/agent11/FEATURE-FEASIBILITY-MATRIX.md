# F01–F30 Feasibility Matrix (Agent 11, F11.1)

**Status:** Research proposal · **Created:** 2026-12-15 · **Owner:** Agent 11
**Evidence base:** `main` at `ed69d20`; agent heads listed in [`research/agent11/REVIEWED-BRANCHES.md`](../../research/agent11/REVIEWED-BRANCHES.md); public sources in [`research/agent11/EXTERNAL-EVIDENCE.md`](../../research/agent11/EXTERNAL-EVIDENCE.md) (E-numbers below).

All 30 features remain permanent requirements (`docs/FEATURES.md`). Nothing here removes, reduces or re-scopes a feature. A lower feasibility class changes **how and when** a feature is built, never **whether**.

## 1. Classification key (assignment §6 PART A)

| Class | Meaning | Rule used here |
|---|---|---|
| **1** | Verified capability | Observed on the owner's reMarkable 2 / PC by the owner or Agent 1, and recorded on `main` |
| **2** | Supported by available documentation | Official or maintained public documentation describes it; not yet observed here |
| **3** | Demonstrated in an isolated prototype | Software behaviour shown by tests on synthetic data (any agent's branch, including Agent 11). **Says nothing about the tablet.** |
| **4** | Plausible but physically unverified | Software path exists or is straightforward; depends on unverified device steps (export, recognition on real handwriting, programmatic upload) |
| **5** | Requires additional research | Core technical question open (algorithm, recognition accuracy, format, interface) |
| **6** | Requires unsupported or currently unauthorized device access | Needs SSH, file-system writes, firmware/configuration changes, reverse-engineered cloud protocols or similar — not authorized |
| **7** | Currently infeasible under existing constraints | No route exists under current hardware, policy and documentation |

A feature may carry **two classes**: the interim pathway and the final vision (e.g. F15 interim 4 / native 6).

**Cross-cutting facts that cap most classes**
- **Verified (class 1) today, and only these** (main `SPECIFICATION.md` §7): USB connectivity; USB web interface; `GET /documents/` metadata; *manual* download; *manual* PDF import; imported PDFs annotatable but not editable like native handwriting.
- **Not verified:** programmatic upload (B3), reliable automated export (B2), stroke extraction, real-time detection, native inline insertion, wireless.
- **No handwriting recognizer has been run** on real handwriting (Agent 8, Agent 7 [M]/[E] only). Every feature that reads handwriting is therefore at most class 4 until Agent 1 + Agent 8 run the recognition trial.
- **No local model has been run** (Agent 7: estimates only). LLM-dependent quality is unverified.
- **No feature has passed mock integration** (Agent 5 `I3-FEATURE-DASHBOARD.md`).

Complexity: **S** days · **M** 1–3 weeks · **L** 1–2 months · **XL** multi-month or research-bound (agent-effort estimates, not dates).
Phase refers to the roadmap stages in [ADVANCED-FEATURES-ROADMAP.md](ADVANCED-FEATURES-ROADMAP.md) (R1–R6).

## 2. Summary table

| ID | Feature | Current implementation status (Agent 5 dashboard + branch review) | Class (interim / final) | Complexity | Phase |
|---|---|---|---|---|---|
| F01 | Handwritten AI chatbot | Shared contracts pending (Agent 2 isolated flow) | 4 | L | R2 |
| F02 | Note summarization | Isolated tests (extractive only) | 4 | M | R2 |
| F03 | Study guide generation | Shared contracts pending | 4 | M | R2 |
| F04 | Mathematical explanations | Shared contracts pending (Agent 3 engine isolated) | 4 | M | R2 |
| F05 | Practice exam generation | Shared contracts pending | 4 | M | R2 |
| F06 | Intelligent notebook search | Not started in production; **Agent 11 prototype** (keyword/topic/formula, incremental, deletion, scope) | 3 (keyword/topic/formula, software) / 5 (semantic) | L | R3 |
| F07 | AI-generated templates | Not started; **Agent 11 parameter/layout prototype** | 2+3 as PDF (manual import verified, automated upload 4) / 6 native template | M | R3 |
| F08 | Wireless connectivity | Not started | 2 (official cloud sync exists for the user) / 5 programmatic / 6 unofficial routes | XL | R4 |
| F09 | Command hub integration | Not started; **Agent 11 envelope prototype** | 3 (contract on paper) / 5 (target app unknown) | L | R5 |
| F10 | Personal assistant integration | Not started; envelope prototype | 3 / 5 | L | R5 |
| F11 | Knowledge base integration | Not started; envelope prototype | 3 / 5 | L | R5 |
| F12 | Equals-sign detection | Isolated partial (Agent 3; D-07 trailing `=` refused); **Agent 11 classifier** | 4 manual via ANSWER / 3 classifier / 5 automatic (policy-gated) | M | R2 manual, R4 automatic research |
| F13 | Mathematical graphing | Shared contracts pending (Agent 2/3 isolated figures) | 4 | M | R2 |
| F14 | Handwritten variables | Isolated tests (per-request only); **Agent 11 scoped symbol-table prototype** | 3 (software) / 4 (real handwriting) | L | R3 |
| F15 | Live inline answers | Isolated interim PDF (Agent 2) | 4 interim PDF / 5 annotated copy / 6 native | XL | R2 interim, R4 copy, R6 native |
| F16 | Automatic recalculation | Not started; **Agent 11 dependency-graph prototype** | 3 engine / 5 save-triggered / 6–7 live | L | R4 |
| F17 | Context-aware understanding | Shared contracts pending (Agent 2 context) | 4 | M | R2 (wider context R3) |
| F18 | Automatic subject recognition | Isolated tests | 4 | S | R2 |
| F19 | Mathematical error detection | Isolated tests | 4 / 5 (conceptual errors) | L | R2–R3 |
| F20 | Step-by-step work verification | Isolated tests; step segmentation is research (Agent 8) | 5 | XL | R3 |
| F21 | Adaptive AI tutor | Isolated tests (D-05/D-19 open) | 4 | L | R2 |
| F22 | Physics problem solving | Isolated tests | 4 | M | R2 |
| F23 | Units and dimensional analysis | Isolated tests (physics module) | 4 | S | R2 |
| F24 | Scientific diagrams | Isolated implementation (graphs, FBD, Punnett …) | 4 / 5 (arbitrary biology diagrams) | L | R2 |
| F25 | Biology assistant | Isolated tests | 4 | M | R2 |
| F26 | Multiple study modes | Shared contracts pending (P6) | 4 | M | R2 |
| F27 | Learning memory | Isolated tests (D-08 open) | 4 | M | R2 |
| F28 | Targeted practice | Isolated tests | 4 | M | R2 |
| F29 | Flashcard generation | Isolated tests (D-08 open) | 4 | S | R2 |
| F30 | Curriculum and class-note awareness | Isolated tests; indexing not started | 4 / 3 (indexing via F06 prototype) | L | R2, indexing R3 |

**No feature is class 1.** Classes 1 and 2 apply only to device foundations (USB listing, manual import) and to documented-but-unused facilities (official sync).

## 3. Per-feature assessment

Field abbreviations: **Obj** objective · **Dev** device capability needed · **SW** software capability · **Rec** recognition · **AI** model capability · **Deps** other agents · **HW** hardware · **Priv** privacy · **Sec** security · **Lim** limitations · **Alt** alternative pathways · **Phys** physical experiments required.

### General AI

**F01 Handwritten AI chatbot** — class 4 · L · R2
- **Obj:** answer a handwritten question after `ANSWER`, one response PDF.
- **Dev:** export of changed pages (B2, unverified), programmatic PDF upload (B3, unverified), change detection (B4).
- **SW:** Agent 2 activation, ledger, context, prompt, composition (isolated); journal/lifecycle contracts P2/P4 pending.
- **Rec:** handwritten text with calibrated confidence; exact command recognition. **AI:** qwen2.5:1.5b profile (4,096 ctx, 512 out), unrun.
- **Deps:** A1 (device, Ollama transport J01), A2 (owner), A5 (contracts), A6 (G-A1, G-J1), A8 (recognizer), A7 (budgets).
- **HW:** sequential peak ≈ 5.3 GB RAM / ≤ 1.8 GB VRAM [Agent 7 E].
- **Priv:** notebook text leaves the PC never; local model only. **Sec:** S6-D01..D04, I01, E01 release-blocking.
- **Lim:** 1.5B model quality; recognition accuracy unknown. **Alt:** engine-only answers (T0 tier) for calculable questions; clarification instead of guessing.
- **Phys:** B2 export, B3 upload, recognition trial, end-to-end B5.

**F02 Note summarization** — class 4 · M · R2
- **Obj:** summarize notes/chapters. **Dev/SW:** as F01 plus multi-page export. **Rec:** full-page text. **AI:** summarization within 4k context → chunked map-reduce.
- **Deps:** A2, A4, A8. **HW:** chunking keeps memory bounded; time grows linearly with pages.
- **Priv:** summary is derived personal data (C3/C6 retention). **Sec:** instruction-like note text must be data-only (S6-E02).
- **Lim:** 4k context; hallucination risk → extractive-first (Agent 4 isolated). **Alt:** extractive summary without the model. **Phys:** multi-page export timing.

**F03 Study guide generation** — class 4 · M · R2
- **Obj:** organized guide from notes. **SW:** Agent 4 study modules; composition. **Rec/AI:** as F02. **Deps:** A4, A2, A10 (layout). **Priv:** C6 saved study material, deletable. **Sec:** note text untrusted. **Lim/Alt:** as F02; template-structured output (F07 synergy). **Phys:** upload of multi-page PDFs (≤ 40 pages / 4 MB).

**F04 Mathematical explanations** — class 4 · M · R2
- **Obj:** explain maths; engine verifies, model explains. **SW:** Agent 3 exact engine (rationals, surds, polynomials ≤ deg 8, systems ≤ 4×4, calculus on branch). **Rec:** handwritten maths → LaTeX (CROHME-class problem; Agent 8 sources show ~60 % ExpRate for classic models, ~80 % for VLM fine-tunes [snippet-level]). **AI:** explanation only; engine wins on numbers.
- **Deps:** A3, A2, A8. **HW:** engines < 50 MB [Agent 7 M]. **Priv/Sec:** solver limits (A6 §F). **Lim:** recognition is the bottleneck. **Alt:** clarification UX; typed fallback on PC. **Phys:** maths recognition trial.

**F05 Practice exam generation** — class 4 · M · R2
- **Obj:** exam + separate answer key. **SW:** Agent 4 exams; P6 `ProtectedAnswer`. **Deps:** A4, A2, A6 (G-X1). **Priv:** C6. **Sec:** answer key must not leak (D-05/D-19). **Lim:** question quality with 1.5B model. **Alt:** engine-generated numeric variants. **Phys:** two uploads per request (budget).

**F06 Intelligent notebook search** — class 3 (software) / 5 (semantic) · L · R3
- **Obj:** search notes by keyword, topic, formula, meaning; across notebooks; responses; class notes.
- **Dev:** export of every indexed notebook (B2) and stable page identity (A1-001 `pageKey`), deletion signals (S6-B02 gap). **SW:** inverted index (prototype), persistent store (SQLite FTS5 needs owner approval; `node:sqlite` availability on Node 26 to be checked by Agent 1).
- **Rec:** full-page recognition of *all* indexed pages (cost!). **AI:** none for keyword/topic/formula; small local embedding model for semantic (not authorized to download).
- **Deps:** A1 (export, storage), A2 (recognition), A4 (topics, class notes), A6 (index security), A7 (indexing budget), A10 (UX).
- **HW:** prototype 5,000 synthetic pages ≈ 63 MB heap, build 0.7 s, query ≤ 155 ms worst case [cloud M, not laptop]. Bulk recognition is the real cost.
- **Priv:** an index is a concentrated copy of private text → private data root, deletion propagation, per-notebook opt-in. **Sec:** a hit never authorizes AI processing (prototype `aiProcessingAuthorized: false`).
- **Lim:** recognition errors reduce recall; semantic search needs a model. **Alt:** PC-side search UI first; on-tablet results as a generated PDF; metadata-only search (titles are private and in-memory only today).
- **Phys:** bulk export budget; index rebuild after deletion. Details: [NOTEBOOK-SEARCH-RESEARCH.md](NOTEBOOK-SEARCH-RESEARCH.md).

**F07 AI-generated templates** — class 2+3 as PDF / 6 native · M · R3
- **Obj:** worksheets, graph paper, Cornell notes, planners, etc.
- **Dev:** PDF import (manually verified, class 1 for manual); programmatic upload (B3, unverified). Native template menu: officially not installable (E28) → class 6.
- **SW:** parameter validation + layout (prototype), Agent 2 renderer draws lines/rects/text already. **Rec/AI:** none for static templates; model only for "personalized" content.
- **Deps:** A10 (design tokens), A2 (renderer), A1 (upload, `AI Templates/` folder). **HW:** negligible. **Priv:** none for static. **Sec:** parameter validation; no device writes.
- **Lim:** writing on an imported PDF creates annotations on a PDF document, not a native notebook (main §7). **Alt:** duplicate pages within the imported template PDF (E28 workaround).
- **Phys:** handwriting feel/latency on template PDFs; whether templates with many lines render acceptably. Details: [INTELLIGENT-TEMPLATES-RESEARCH.md](INTELLIGENT-TEMPLATES-RESEARCH.md).

**F08 Wireless connectivity** — class 2 / 5 / 6 · XL · R4
- **Obj:** computer ↔ tablet without the cable.
- **Dev:** official cloud sync and apps exist (E5–E12, documented); **no documented public API** (E13). USB web interface needs the cable (E1, E3). Community cloud clients are reverse-engineered (E17, E18) → class 6 under current authorization; self-hosted cloud needs root (E19) → 6.
- **SW:** none built. **Deps:** A1 (exclusive), A6, owner. **Priv:** official cloud = notebook content on vendor servers (owner's existing choice, but the bridge must not add flows silently). **Sec:** credentials, tokens, network exposure.
- **Lim:** no supported programmatic wireless route found. **Alt:** keep USB; owner-mediated cloud (owner exports via official desktop app into a watched folder — official, but needs a desktop app on Windows). **Phys:** none authorized; proposals in [PHYSICAL-EXPERIMENT-PROPOSALS.md](PHYSICAL-EXPERIMENT-PROPOSALS.md). Details: [WIRELESS-CONNECTIVITY-RESEARCH.md](WIRELESS-CONNECTIVITY-RESEARCH.md).

**F09 / F10 / F11 External integrations** — class 3 (contract) / 5 · L each · R5
- **Obj:** command hub tasks (F09), personal assistant queries (F10), knowledge base export (F11).
- **Dev:** none beyond the core pipeline. **SW:** versioned local envelope with capabilities, grants, approval (prototype). Transport undecided (local only).
- **Rec/AI:** depends on payload (summaries need F02). **Deps:** A5 (contracts), A6 (threat model), A1 (local transport, network guard), owner (other projects are outside this repo).
- **Priv:** highest export risk in the project; data minimization and per-item approval. **Sec:** injection risk rises with integrations (A6 THREAT-MODEL §5); tool choice by code from a fixed list (A6 AI-SECURITY §E).
- **Lim:** the target applications' interfaces are unknown to this repository by design. **Alt:** file-based export to a user-chosen folder; manual copy. **Phys:** none on the tablet. Details: [EXTERNAL-INTEGRATION-ARCHITECTURE.md](EXTERNAL-INTEGRATION-ARCHITECTURE.md).

### Smart Math

**F12 Equals-sign detection** — 4 manual / 3 classifier / 5 automatic · M · R2 / R4
- **Obj:** recognize `expression =` and calculate — manual via `ANSWER` now; automatic mode opt-in, off by default.
- **Dev:** as F01; automatic mode additionally needs change detection with low latency (polling ≥ 15 s). **SW:** classifier (prototype) separates recognition, completeness and authorization. **Rec:** reliable `=` vs `-`/`≈` and trailing-position detection (Agent 8 ambiguity set).
- **Deps:** A2 (activation owner), A3 (solving; D-07), A8, A6, owner (policy). **Sec:** an `=` must never activate under current policy; automatic mode needs its own ledger identity and lock/exam checks.
- **Lim:** handwritten `=` confusions; intermediate steps contain many `=`. **Alt:** `ANSWER` on the line below; future dedicated command (owner decision). **Phys:** recognition trial including `=` samples. Details: [EQUALS-DETECTION-RESEARCH.md](EQUALS-DETECTION-RESEARCH.md).

**F13 Mathematical graphing** — class 4 · M · R2
- **Obj:** graphs from handwritten functions. **SW:** Agent 2 figures (≤ 4 series × 2,000 points), Agent 3 sampling. **Rec:** function recognition. **Deps:** A2, A3, A10. **Sec:** S6-F03, S6-H01 (off-screen / NaN). **Lim:** no log axes. **Alt:** table of values. **Phys:** grayscale legibility on e-paper.

**F14 Handwritten variables** — class 3 software / 4 real · L · R3
- **Obj:** understand definitions (`m = 5 kg`) and reuse them.
- **SW:** scoped symbol table with provenance, versions, conflicts, units (prototype); Agent 3 uses per-request vars only; Agent 2 extracts definitions (≤ 40) from same-export context. **Rec:** symbols, subscripts, Greek, units; letter/unit ambiguity (`2 m`).
- **Deps:** A3 (owner of calculation), A2 (context), A8 (symbol recognition), A10 ("Your variables" UX). **Priv:** per-notebook scope only. **Sec:** cross-notebook variables never implicit.
- **Lim:** implicit multiplication vs multi-letter names; stale definitions. **Alt:** page-scope only (default) with explicit "notebook constants". **Phys:** symbol recognition trial. Details: [HANDWRITTEN-VARIABLE-INTELLIGENCE.md](HANDWRITTEN-VARIABLE-INTELLIGENCE.md).

**F15 Live inline answers** — 4 interim / 5 annotated copy / 6 native · XL · R2 → R6
- **Obj:** answers near the handwriting, original preserved.
- **Dev:** interim needs upload (B3). Annotated copy needs a rendered page image or vector export (B2 format question, Agent 8). Native insertion needs notebook file writes (no documented route; `.rmdoc` import exists (E2) but creating native strokes relies on community writers (E24–E25)) → 6.
- **SW:** Agent 2 composer; overlay composition (new). **Rec:** bounding boxes of the question. **Deps:** A1, A2, A10, A6, owner. **Sec:** never overwrite originals; duplicate copies; epoch binding. **Lim:** an imported PDF is not an editable native notebook (main §7). **Alt:** response PDF with a page thumbnail and a callout. **Phys:** upload, rendering fidelity, duplication behaviour. Details: [NATIVE-INLINE-RESPONSE-RESEARCH.md](NATIVE-INLINE-RESPONSE-RESEARCH.md).

**F16 Automatic recalculation** — 3 engine / 5 save-triggered / 6–7 live · L · R4
- **Obj:** recompute dependents when a variable changes; disabled by default.
- **Dev:** change detection (B4); "live" (sub-second, while writing) has no route via USB polling → 7 under current constraints; save-triggered (polling) → 5. **SW:** dependency graph, cycle detection, bounded incremental recalculation, stale marking (prototype); production evaluation via Agent 3.
- **Deps:** A3, A2, A1, A6, owner (policy). **Sec:** never delivered without explicit activation or a separately approved opt-in; lock epoch, exam, completeness, ledger (prototype `decideRecalculation`). **Lim:** recognition noise causes false "changes". **Alt:** "Recalculate" as an explicit request; report-only stale markers in the next response. Details: [LIVE-RECALCULATION-ARCHITECTURE.md](LIVE-RECALCULATION-ARCHITECTURE.md).

**F17 Context-aware understanding** — class 4 · M · R2 (wider context R3)
- **SW:** Agent 2 same-export context (60 blocks / 6,000 chars); wider context prototype (Agent 11). **Deps:** A2, A4. **Priv:** cross-notebook only with per-request grants. **Sec:** quarantine instruction-like text. Details: [ADVANCED-CONTEXT-ARCHITECTURE.md](ADVANCED-CONTEXT-ARCHITECTURE.md).

**F18 Automatic subject recognition** — class 4 · S · R2 — keyword/LLM classifier (Agent 2 `subject.ts`); must never trigger anything. Privacy/security: none beyond F01.

**F19 Mathematical error detection** — 4 / 5 · L · R2–R3 — step equivalence via Agent 3 engine; conceptual errors need a stronger model than 1.5B (class 5). Hints first (A6 D-05/D-06 leakage findings).

**F20 Step-by-step verification** — class 5 · XL · R3 — segmenting handwritten work into steps is open research (Agent 8); equivalence checking per step is feasible in the engine once steps exist. F14 symbol tables help with step-to-step references.

**F21 Adaptive tutor** — class 4 · L · R2 — Agent 4 strategy + learning memory (opt-in). Security: hint leakage D-05/D-19.

### Smart Physics

**F22 Physics problem solving** — class 4 · M · R2 — Agent 3 extraction of knowns/unknowns, 26 formulas, chaining. **F23 Units** — class 4 · S · R2 — Agent 3 `Dim` 5-tuple; maths engine has no units (F14/F16 need unit-aware values → handoff). **F24 Diagrams** — 4 / 5 · L · R2 — FBD, circuits, Punnett implemented in isolation; arbitrary biology diagrams remain research.

### Biology and learning

**F25 Biology assistant** — 4 · M · R2 (curated content + model). **F26 Study modes** — 4 · M · R2 (P6 contract). **F27 Learning memory** — 4 · M · R2 (opt-in; G-L1 gate; D-08). **F28 Targeted practice** — 4 · M · R2. **F29 Flashcards** — 4 · S · R2 (D-08 deletion gap). **F30 Curriculum and class notes** — 4 · L · R2; indexing via F06 (class 3 prototype) in R3; must label course material vs general knowledge (P1 `Provenance`).

## 4. Required physical experiments (summary)

Only Agent 1 with the owner may run any of these; Agent 11 proposes, never authorizes. Full specifications: [PHYSICAL-EXPERIMENT-PROPOSALS.md](PHYSICAL-EXPERIMENT-PROPOSALS.md).

| Experiment | Features unblocked |
|---|---|
| X1 export format class of a designated synthetic test page (B2 extension) | F06, F14, F15, F16, all recognition |
| X2 template PDF import and writing feel | F07 |
| X3 response PDF rendering fidelity (maths, figures, grayscale) | F01–F05, F13, F15 interim |
| X4 annotated-copy upload and duplication behaviour | F15 R4 |
| X5 metadata stability across an edit (page identity) | F06, F14, F16 |
| X6 `.rmdoc` round-trip feasibility — **desk review only until separately authorized** | F15 native research |
| X7 official sync observation (no API, no credentials) | F08 |
