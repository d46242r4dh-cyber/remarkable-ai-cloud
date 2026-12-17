# Agent 11 — Reviewed repository state and cross-agent evidence digest

**Status:** Research record (F11.1) · **Created:** 2026-12-15 · **Owner:** Agent 11
**Method:** every file read with `git show <branch>:<path>` from a fresh `git fetch`; no branch checked out, nothing modified outside Agent 11 paths. Summaries are condensed; the cited file is authoritative.

## 1. Repository identity

| Item | Value |
|---|---|
| Repository | `d46242r4dh-cyber/remarkable-ai-bridge` (private) |
| `origin/main` | `ed69d20b5e7b30c51cff6b55499d39675a03b780` — matches the expected sanitized baseline |
| Agent 11 branch | `claude/upbeat-ritchie-i1tds2`, created at `ed69d20` (assigned by the session; no other Agent 11 branch exists) |
| Baseline test run in this container | Node 24.22.3 (`/opt/node24`; Node 26 not available in the cloud image). `node --test` on main: 743 tests, 631 pass, **100 fail**, 12 skipped. All failures are in Agent 1's storage/export/CLI integration tests (Windows path, NTFS and storage-root behaviour). Pre-existing; not caused or touched by Agent 11. Recorded so later reports do not misattribute them. |
| Privacy scan on main | 0 findings |

## 2. Reviewed agent heads (at fetch time, 2026-12-15)

| Branch | Agent | Head commit | Date |
|---|---|---|---|
| `agent1/b1-b2-preparation` | 1 | `eb15e337f3b05fc55dba6425a1b6a3017b15ef90` | 2026-12-14 |
| `claude/hopeful-hypatia-airb3y` | 2 | `de97539df2892917ee116dc794fbc88ce61a732d` | 2026-12-15 |
| `claude/gracious-franklin-mu1roc` | 3 | `bbc0087fda362b8dd19908dfcec54924d7de2d6e` | 2026-12-15 |
| `claude/cool-johnson-gv6yvt` | 4 | `06c240d7385c02b9b1b4fe73e6d31b5fb065f8bb` | 2026-12-15 |
| `claude/laughing-carson-w2zon4` | 5 | `79499b5afba4b31bfa98ebbcd4ec7697ef98e198` | 2026-12-15 |
| `claude/gracious-ptolemy-diqzze` | 6 | `4145f5e80bce327590d8576c4455e27ed2769f30` | 2026-12-15 |
| `claude/beautiful-hawking-43ub15` | 7 (identified by its commit messages) | `c4dfe518431274ecf9e13a2c7a0defa01f302e07` | 2026-12-15 |
| `claude/eloquent-feynman-1tsz2b` | 8 (identified by its commit messages) | `88bef2ddf140f13948fd1c5b6711e027566f4594` | 2026-12-15 |
| `claude/eager-meitner-t259yf` | 9 (identified by its commit messages) | `537771414d7f16de981e85e942f05125b0c6bd3a` | 2026-12-15 |
| `claude/friendly-fermi-u5mlzi` | 10 (identified by its commit messages) | `7564e677ac4df5c86026f07d6223a42a5cfde99a` | 2026-12-15 |

None of these branches is merged into `main`. No document on any branch is addressed to Agent 11. Agent 5's `OWNERSHIP-MATRIX-PROPOSAL.md` proposed `docs/research/` for Agent 11; this assignment instead grants `docs/agent11/`, `research/agent11/`, `prototypes/agent11/`, `tests/fixtures/agent11/`, `tests/research/agent11/` (flagged to Agent 5 in the handoffs).

## 3. Baseline documents on `main`

- `docs/FEATURES.md`: 30 permanent features, original classes V / LF / R / U, stages 1–13. All 30 "Not started" on main.
- `docs/SPECIFICATION.md` §4: inactive by default; `ANSWER` / `LOCK AI` / `UNLOCK AI` (AI Control notebook only); PC lock authoritative; fail closed; exactly one response per command; F12 automatic and F16 disabled by default. §7: verified only USB, `GET /documents/`, manual download/import; *imported PDFs can be annotated but are not editable like native handwriting*; not verified: programmatic upload, automated export, native stroke extraction, real-time detection, native inline insertion, wireless.
- `docs/ARCHITECTURE.md`: NetworkGuard allowlist (tablet USB address, localhost Ollama); endpoint allowlist; sequential pipeline; SQLite "when needed"; Integration API "future, local-only, disabled" for F09–F11.
- `docs/SECURITY.md`: data that never enters the repo; boundaries; private storage option S (not implemented).
- `docs/PREFERENCES.md`: `smartMath.autoEqualsSign=false`, `autoRecalculate=false`, `learningMemory.enabled=false`, cloud disabled.

## 4. Agent 5 (integration) — relevant facts

- **Feature dashboard** (`I3-FEATURE-DASHBOARD.md`): no feature has reached "Mock integration verified". Not started: F06–F11, F16. F12 isolated implementation (partial; D-07 trailing `=` refused). F14 isolated tests passing. F15 isolated implementation (interim PDF). Others: isolated tests passing or "shared contracts pending".
- **Contract packages** (`I3-CONTRACT-PACKAGES.md`), approval order P3, P2, P4, P1, P5, P6, P7: P1 answer structure with `Provenance` (`engine-verified|engine-unverified|course-material|general-knowledge|ai-generated`); P2 storage/journal; P3 identity (`NotebookIdentity`, `PageIdentity`, `CommandIdentity{page,strokeDigest}`, `LedgerKey='act-'+sha256(...)`); P4 activation (`LockState{locked,epoch,...}`, `BatchCompleteness{expectedPages,...}`); P6 tutoring authorization; P7 `LlmCapabilities`, `ContextBudget`, `PromptPlan`.
- **Storage spec** (`I2-CONTRACT-SPEC.md` §1): `VersionedStore` with CAS, key `^[A-Za-z0-9_.-]{1,128}$`, values 64 KiB (4 MiB `response`), tombstones on delete, corrupt never falls back.
- **Lifecycle** (§2): `reserved … delivery-pending, delivery-unknown, needs-owner, delivered, completed, failed, abandoned, suppressed-by-lock, no-op, pre-existing`; unknown outcomes never auto-retried; every move to `delivery-pending` re-checks lock and epoch.
- **Response identity** (§3): `responseId='rsp_'+sha256('response-v1|'+ledgerKey)[0..32]` = upload `requestKey`.
- **Data classes** (`DATA-CLASSIFICATION-RETENTION.md`): C1 originals (never deleted) · C2 snapshots (≤20/notebook, 1 GiB) · C3 responses (completed + 30 days) · C4 operational records (no notebook text) · C5 learning memory (opt-in) · C6 saved study materials · C7 conversation memory. Deletion scopes `topic|notebook|course|all-learning-data`; nothing may come back after deletion.
- **Budgets** (`PREREQUISITES-AND-BUDGETS.md` §2): physical requests per answer ≤ 4 + d + watched folders; poll ≥ 15 s; recognition ≤ 10 pages/batch; ≤ 64 question blocks, ≤ 200 context blocks; solver 200k operations; ≤ 1 generation + 1 repair; PDF ≤ 40 pages / 4 MB.
- **Conflicts K-1..K-15** (`COORDINATION-UPDATE-1.md` §3), most relevant here: K-5 request key from ledger key only; K-6 the real tablet does not dedupe uploads; K-7 epoch baselines need a complete batch; K-8 stable identity needs an HMAC secret in production storage; K-10 reconciliation depends on nested listing (B1 E1); K-12 snapshot cap vs polling churn.
- **Agent 11 placement**: `AGENT-EXPANSION-PLAN.md` — advanced feasibility research "after B3 (only desk research before)"; research agents write documents and synthetic fixtures only.

## 5. Agent 6 (security) — relevant facts

- **Release-blocking findings:** S6-D01, D02 (incomplete baselines arm commands), D03, D04 (lock write / first-look lock), I01 (lock epoch not bound to delivery), E01 (provider ignores cancellation), G01, G02 (memory controls / retention), J01 (no Ollama transport yet), C04 (NTFS unverifiable in cloud).
- **Other findings used here:** S6-B02 page changes keyed by index, deleted pages not reported; S6-B03 unknown metadata classified as unchanged; S6-D05 moved ANSWER answered again; S6-D07 copied page answered again (accepted); S6-E02 chat-template control tokens pass `neutralize`; S6-E03 memory keyed by run-local handle; S6-E06 hint-mode answers stored in conversation memory; S6-F12 abort cannot interrupt a synchronous engine run; S6-I05 "retry once" can duplicate.
- **Gates:** G-M1 merge, G-C1 contracts, G-A1 activation, G-J1 local model, G-S1 storage, G-U1 upload, G-U2 delivery reconciliation, G-L1 learning memory, G-X1 exam mode, G-P1 batch B1, G-W1 watch loop.
- **Rules reused:** AI-SECURITY §E — model output capped (40k chars, 12 sections) and "any future tool call must be chosen by code from a fixed list, never by model output, and needs the owner's approval" (F09–F11). §F solver limits (expression 300 chars, depth 24, 400 nodes, 200k operations). §J Ollama: `127.0.0.1:11434`, `POST /api/chat` and `GET /api/tags` only, model allowlist `qwen2.5:1.5b`, `num_ctx` 4096. THREAT-MODEL §5: prompt-injection risk "Low today (no tools); rises with F09–F11". PRIVACY-AUDIT §2: imported notes ≤200 pages / 500 blocks / 200k chars; instruction-like text flagged and excluded; CSV cells starting `= + - @` escaped.

## 6. Agent 1 (device) — relevant facts

- `docs/B1-B2-DEVICE-BATCH.md`: prepared, **not authorized, nothing run**. B1 budget ≤ 4 requests; E1 nested listing experiment; B2 private data root and PDF download experiment; B3 upload and B4 change detection later.
- `src/pipeline/changeDetection.ts`: pure; `diffListings`, `pageFingerprint` (`s:` strokes or `i:` image hash), `diffPages` by `pageIndex` (uncomparable → changed); `POLL_MIN_INTERVAL_MS=15_000`; missing metadata means UNKNOWN.
- `docs/CONTRACT-PROPOSAL-A1-001.md` (PROPOSED): `NotebookHandle='nb_'+HMAC-SHA-256(device id, per-install secret)`; `NotebookPage.pageKey` + `pageKeySource: 'device'|'content'`; request journal; Ollama transport `POST /api/chat` only (not started).

## 7. Agent 2 (recognition, chatbot, composition)

- **Context** (`docs/agent2/CONTEXT.md`, `src/context/extract.ts`, `analysis.ts`): question = handwriting above `ANSWER` back to a separator/gap; context = rest of page + up to 2 earlier pages of the **same export only** (`ContextIsolationError` otherwise); caps 60 blocks / 6,000 chars (24 blocks for the 1.5B profile). `analyzeContext` extracts `symbol = value [unit]` definitions (≤40, with provenance), treats differing redefinitions as conflicts requiring clarification unless marked as a correction; units "not converted or checked dimensionally". Confidence < 0.6 on material blocks → clarification, not a model call. Notebook text wrapped in `<<<NOTEBOOK_DATA … NOTEBOOK_DATA>>>`.
- **Conversation memory** (`src/context/conversation.ts`): off by default; per notebook; 6 turns × 1,500 chars; `forget()`.
- **Response PDF** (`docs/agent2/PDF-RENDERING.md`): INTERIM; page 447.3 × 596.4 pt (1404 × 1872 px at 226 dpi); margins 34; ≤40 pages, ≤4 MB; PDF 1.4 grayscale, deterministic, standard 14 fonts; 2-D `layoutMath` LaTeX subset. **Tablet rendering NOT VERIFIED.**
- **Figures:** graph, motion-graph, free-body (≤8 forces), vectors, circuit, punnett, process, table.
- **Activation identity:** translation-invariant stroke-shape hashes + 48 px page cell.

## 8. Agent 3 (science)

- Variables exist **per request only**: `EvalContext.vars` filled from Agent 2's context lines matching `VAR_DEF`; no persistent or cross-request environment, no named scope object.
- Units: physics module only (`src/subjects/physics/units.ts`, `Dim` 5-tuple, `parseQuantity`, `dimensionOf`); maths engine has no unit algebra.
- Solving: exact rationals + surds; linear/quadratic/polynomial (deg ≤ 8)/literal equations; systems ≤ 4×4; limits 300 chars, depth 24, 400 nodes, 200k ops.

## 9. Agent 4 (study)

- Learning memory opt-in, `learning-memory` namespace, stores topic ids / outcomes / opaque fingerprints, **never question text**; retention defaults 2000 events / 730 days; deletion per topic, scope or all.
- Curriculum graph with `identifyTopics(text)` keyword cues and `NoteRef{snapshot,pageIndex,blockIndex}`; "no text copied into the index".
- **No full-text, semantic or embedding retrieval exists** (only a 100-char substring filter over flashcards).

## 10. Agent 7 (performance)

- All numbers are cloud-measured [M] or estimates [E]; **nothing measured on the owner's laptop; no model run.**
- Usable app RAM ≈ 3.7 GB with dev tools closed (1.7–2.7 GB open) [E]; Agent 1 thresholds start heavy work ≥1,000 MB free, stop < 500 MB. qwen2.5:1.5b Q4 ≈ 1.3–1.7 GB VRAM [E]; CPU recognizer 0.6–2.0 GB RAM [E]; small VLM 2.5–3.5 GB VRAM, never co-resident with the LLM [E].
- Cloud findings: linear regex scan of 30k entries 980 ms vs 0.015 ms indexed (F6); string fingerprints OOM at 60 dense pages (F1); synchronous engine work not interruptible (F3); learning-memory whole-blob rewrite 316 KB per write (F5).
- No embeddings or SQLite analysis.

## 11. Agent 8 (recognition research)

- `INPUT-FORMAT-FEASIBILITY.md`: **no export format confirmed**; owner verified USB web download and `GET /documents/`; `.rm` v6 readable with `rmscene` but only via SSH/unofficial routes (not approved); design for raster as the baseline; never use a text layer for activation.
- `MATHEMATICAL-RECOGNITION.md`: 16 ambiguity pairs (×/x, 0/O, Greek vs Latin …); never silently correct handwriting. Proposes a page symbol table used only to raise flags, never to rewrite readings.
- `UNCERTAINTY-STRATEGY.md`: region status `agreed|conflict|single|missing|unsupported`; additive fields `alternatives?`, `flags?`, `status?`.
- Sources fetched from github.com only; arXiv/Hugging Face/ollama.com blocked in its session.

## 12. Agent 10 (UX)

- `FUTURE-EXPERIENCE-CONCEPTS.md` [F, not approved]: margin card for F15, near-term annotated copy (page left 60 %, responses right column with leader lines); "Your variables" block (F14); F12/F16 opt-in; `SEARCH:` command would be a new command and an owner decision; templates as static PDFs (Cornell, lab report, Given/Find/Solve, weekly planner).
- `INFORMATION-ARCHITECTURE.md`: `AI Bridge/` with `AI Control`, `AI Responses/`, `AI Study Centre/`, `AI Templates/`; title pattern ≤ 60 chars; uploading into a specific folder unverified.
- `GRAYSCALE-DESIGN-SYSTEM.md`: tokens (margins 36, min text 8 pt, inks 0/0.35/0.6/0.9, dashed box for uncertainty, dotted for protected); line spacing 7/9 mm for templates.
- No handoff addressed to Agent 11.

## 13. Agent 9 (reliability)

- `tests/reliability/agent9/`: fault injection, recovery, state machine, PDF, study, workflows, property runner. Nothing specific to F06–F16.
