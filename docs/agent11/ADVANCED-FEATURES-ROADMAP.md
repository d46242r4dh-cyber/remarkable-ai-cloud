# Advanced Features Roadmap (Agent 11, PART R)

**Status:** Proposal (evidence-adjusted) · **Created:** 2026-12-15 · **No dates are given; order and gates only.** The owner approves every stage; `docs/ROADMAP.md` (batches B1–B5, P1–P3) remains authoritative for the foundation.

Adjustments versus the suggested progression, based on evidence:
- **Notebook search starts with AI responses** (no recognition needed) — moved earlier within Stage 3.
- **Templates (static PDF)** need no recognition and only manual import → can start as soon as Agent 2's renderer is merged; automated delivery waits for B3.
- **Wireless** is reduced to an owner-mediated, official "watched folder" option in Stage 4; programmatic wireless stays class 6 (unauthorized).
- **Annotated copies** (F15 I-3) belong in Stage 4; native inline stays Stage 6 and is conditional on an official mechanism or explicit authorization.

## Stages

### R1 — Foundation (existing; Agent 1)
USB listing (B1), private storage + export (B2), upload (B3), change detection (B4), explicit activation, deterministic arithmetic, response PDFs.
- **Dependencies:** owner authorization of B1–B4. **Contracts:** P2 storage/journal, P3 identity, P4 activation (A5). **Security gates:** G-P1, G-S1, G-U1, G-U2, G-W1, G-A1. **Reliability:** Agent 9 recovery/fault tests. **Resources:** Agent 1 memory thresholds. **Physical:** B1–B4 acceptance. **Responsible:** Agent 1 (+5, 6). **Blocking decisions:** B-stage authorizations.

### R2 — Core intelligence (Agents 2, 3, 4; Agent 8 recognition)
Handwriting recognition, chatbot (F01), maths/physics/biology (F04, F13, F19, F22–F25), study (F02, F03, F05, F21, F26–F30), F12 manual via `ANSWER`, F15 interim I-1/I-2.
- **Dependencies:** R1; recognizer choice (Agent 8 trial, needs model/dependency approval); Ollama transport (J01). **Contracts:** P1, P6, P7. **Security:** G-A1, G-J1, G-L1, G-X1, release blockers D01–D04, I01, E01, G01, G02, J01. **Reliability:** end-to-end B5 with mock then tablet. **Resources:** Agent 7 sequential plan. **Physical:** B5; X1, X3. **Responsible:** Agents 2, 3, 4, 8 (+1 integration). **Blocking decisions:** recognizer dependency, model choice.

### R3 — Organization and mathematical intelligence (Agent 11 research feeds owners)
- **R3a** F06 search over AI responses; F07 static PDF templates; F30 class-note indexing.
- **R3b** F06 search over opted-in notebooks (keyword, formula, topic); F17 wider context behind grants; F14 scoped variables (page scope, then notebook opt-in); F20 step segmentation research.
- **R3c** SQLite FTS5 (if approved).
- **Dependencies:** R2 recognition; stable `pageKey` (A1-001, X5). **Contracts:** additive `definitions?`, context source kinds, search scope types (A5). **Security:** G-F06, G-CTX, G-F14/F16 (proposed). **Reliability:** deletion/resurrection tests, index rebuild. **Resources:** background indexing yields to answers. **Physical:** X2, X5. **Responsible:** Agent 2 (search/context integration), Agent 3 (variables), Agent 4 (topics), Agent 1 (storage), Agent 10 (UX). **Blocking decisions:** SQLite approval; search query surface (PC only vs `SEARCH:` command).

### R4 — Change-aware and more integrated presentation
F16 explicit recalculation (H-1, H-2) then opt-in save-triggered proposals (H-3); F12 automatic-mode research (still off); F15 annotated copies (I-3) and annotation experiment (I-4); F08 owner-mediated watched folder (W2).
- **Dependencies:** R3 variables; B4 change detection; X4; X7. **Contracts:** recalculation identity, delivery-form setting. **Security:** AR-1..AR-5, ND-1, ND-4, W-1..W-5. **Reliability:** phantom-change suppression, duplicate tests. **Resources:** re-recognition cost per change. **Physical:** X4, X7. **Responsible:** Agents 3, 2, 1, 10. **Blocking decisions:** owner approval for any automatic mode; wireless option.

### R5 — External applications and knowledge synchronization
F09, F10, F11 via the integration gateway (file-drop transport first); F06 semantic search research (embeddings) if a model is authorized.
- **Dependencies:** R3; owner decisions about the external projects (outside this repository). **Contracts:** integration envelope v1 through Agent 5. **Security:** IR-1..IR-10, Agent 6 threat-model update. **Reliability:** offline queues, replay, revocation tests. **Resources:** embedding model only sequentially. **Physical:** none on the tablet. **Responsible:** Agent 5 (contracts), Agent 1 (transport), Agent 6, owner. **Blocking decisions:** transport choice; mobile pairing (JARVIS).

### R6 — Native inline experience (conditional)
F15 I-5 (new-notebook `.rmdoc` generation experiment) and I-6 (true native inline), F16 live updates.
- **Condition:** an official mechanism appears **or** the owner explicitly authorizes device-format work after Agent 6 review. Otherwise R6 remains on record as the permanent goal with I-3 as the delivered experience.
- **Responsible:** Agent 1 (exclusive device work), Agent 11 (desk research), Agent 6.

## Implementation priorities (recommended)

1. F07 static templates (cheap, no recognition, manual import verified).
2. F06 search over AI responses (no recognition), then opted-in notebooks.
3. F14 scoped variables via Agent 3 environment API; F12 trailing-`=` evaluation under `ANSWER` (fixes D-07).
4. F16 explicit recalculation with stale markers.
5. Advanced context grants.
6. F15 annotated copies.
7. Integrations (after owner decisions).
8. Wireless and native inline: research/watch only.
