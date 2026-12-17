# Agent 9 R9.3 §L: Windows and physical verification handoff (acceptance criteria)

**Read this first:**
- This is a recommendation for ChatGPT and the owner. It is **not** an instruction to Agent 1, and Agent 9 directs no agent.
- Agent 9 has run **no** physical test. It has had no contact with the owner's computer or the tablet, and it has changed no request budget or experiment gate.
- This document supersedes the step list of [R92-WINDOWS-HANDOFF.md](R92-WINDOWS-HANDOFF.md). That file is kept unchanged as history; its Appendix B (the 114 Linux-failing identities) remains valid at A1 `be2bd55`.
- **Every experiment below is separated from its authorization.** The "Authorization" column names who must authorize it. A criterion being written here authorizes nothing.

## 0. Agent 1's current rules (preserved, quoted from Agent 1's own documents)

| Rule | Current value | Source |
|---|---|---|
| Available memory | **Start only with at least 300 MB available, and stop below 300 MB.** Check memory before each phase run; process sequentially, one page at a time | A1 `docs/E3-PLAN.md` §8 at `31604ef` |
| Sequencing | All Windows tests run **sequentially** on the owner's laptop. Nothing runs in parallel unless separately authorized | R9.3 §L |
| Request budgets and gates | Unchanged by Agent 9. The experiment gate is opened as a one-line uncommitted change and closed immediately. Production storage is enabled behind `productionGate` | A1 `2dcd6e1`, `000d61e` |
| Records | Observations only, in the ignored local folder. No names, identifiers or contents | A1 `docs/SECURITY.md` |

**Correction to R9.2:** the R9.2 handoff quoted "1,000 MB at the start; stop below 500 MB". Agent 1's current rule is the **300 MB** rule above, and R9.3 requires it to be preserved. Where Agent 1's procedure and this document differ, **Agent 1's procedure wins**.

## 1. Agent 1's progress after the R9.3 cutoff (reported by Agent 1, not reproduced by Agent 9)

| Commit | Agent 1's report | Agent 9's status |
|---|---|---|
| `2dcd6e1` | B2: production storage activated behind the production data gate (owner-authorized 2026-12-14); full suite 812/812 | Not reproduced. Windows-only |
| `000d61e` | E2 succeeded (owner-authorized, physical): one synthetic one-page notebook downloaded with 4 of 4 requests; SHA-256 and size match the manifest. PDF 1.7, handwriting is vector outlines, with no text layer | Not reproduced. **Physical**. Accepted as Agent 1's evidence only |
| `0bb77f9` | Owner-confirmed visual acceptance of the E2 PDF | An owner statement. Agent 9 cannot verify it |
| `909ab35`, `31604ef` | E3 plan; E3a bounded PDF structure and vector extraction (synthetic) | E3a code is in the comb5 suite run (CP6); no independent E3a test by Agent 9 |

## 2. Acceptance criteria by category

The "Linux evidence" column lists what Agent 9 verified independently with mocks. A category is accepted only when **every** criterion has evidence from the named run.

| # | Category | Linux evidence (Agent 9, mocks) | Acceptance criteria (Windows or physical) | Evidence to return (content-free) | Authorization |
|---|---|---|---|---|---|
| L1 | **PDF retrieval** (export) | None. A1's own tests only | (a) Exactly the budgeted requests. (b) One snapshot is published atomically, with SHA-256 and size matching the manifest. (c) `ModifiedClient` is unchanged on the tablet. (d) The gate is closed again, and `git status` is clean | Request count, match yes/no, gate closed yes/no. **Reported met by A1 for E2 (`000d61e`)** | Owner, per Agent 1's procedure, for each new run |
| L2 | **Export integrity** | Structural PDF reader on Agent 2's renderer output (render2), not on tablet exports | (a) Re-reading the stored snapshot gives the same SHA-256. (b) A truncated or substituted snapshot is refused. (c) No partial snapshot is visible after an interrupted export | Pass/fail per criterion | Owner (local only; 0 tablet requests for (a) and (b)) |
| L3 | **Handwriting recognition** | Mock recognizers only (recognition2, context3). Agreement between two recognizers is **never** treated as proof | (a) On synthetic handwriting with a known transcript, per-segment confidence is reported. (b) A segment below the threshold is returned as **uncertain**, never as text. (c) An uncertain value or symbol causes a clarification, not an answer. (d) Struck content is excluded. (e) Memory stays within the 300 MB rule, one page at a time | Accuracy per class on synthetic pages only; the count of uncertain segments; the peak memory figure | Owner, per E3 phase (E3b, E3c, E3d each separately) |
| L4 | **PDF readability** | Text extraction and structure only (render2, CP3 G notes). R9-G02: ✓, ✗ and subscripts become "?" | The owner views 2–3 synthetic answer PDFs on the tablet: a maths fraction answer, a long multi-page answer and a biology table. (a) Readable yes/no. (b) "?" substitutions visible yes/no | Yes/no per document | Owner (display only) |
| L5 | **Controlled upload** (B3) | 5,000-request mock workloads: no duplicate; ambiguous outcomes held for the owner; an absent listing never re-uploads (endurance3, learning3) | (a) **One** upload of one synthetic PDF stores exactly one document. (b) The listing immediately afterwards is recorded as present, absent or unknown. (c) **No** automatic re-upload after an ambiguous outcome. (d) An owner-approved retry, if ever needed, uses the same key and identical bytes | Stored once yes/no; listing state | Owner, B3 by Agent 1's procedure. **No repeated-upload duplication test** unless a separate procedure is approved |
| L6 | **Change detection** | Mock device and activation engine (activation, stateMachine). The command baseline and epoch were verified with mocks | (a) A new ANSWER written on the tablet is detected once. (b) An unchanged page triggers nothing. (c) A command written while locked stays inert after unlock. (d) Every detection is within the request budget | Detections versus writes; request count | Owner. Physical, so a separate authorization is needed |
| L7 | **Local AI** | Scripted models only. The leak guard, including the R9-L02 gap, was tested independently of model behaviour | (a) A2's conformance kit passes with the chosen model on the owner's PC, with the tablet disconnected. (b) Output is bounded and the JSON is valid. (c) Every request is cancellable. (d) Memory stays within the 300 MB rule, or the model is shown not to fit (A1 E3-PLAN §8 already expects a 2–4 GB model **not** to fit) | Pass/fail per case; fits yes/no | Owner (model choice and download each need approval) |
| L8 | **End-to-end activation** | Mock integration only (workflows) | One synthetic question written on the tablet, then: export, real recognition, answer, render, **one** upload, readable on the tablet. Nothing is answered while locked | Answer document present once; readable yes/no | Owner, only after L1–L7 are accepted |

## 3. Suggested order (each step only with the owner's explicit authorization; Agent 1 runs every step)

1. **W1.** Run the full repository suite on Windows at the latest A1 head, with the tablet disconnected, sequentially and with ≥ 300 MB available. **Expected:** the 114 Linux-failing identities (R9.2 Appendix B, plus any added by A1 after `be2bd55`) pass, and the 12 `windowsRename` tests run.
2. **W2 (optional).** Run the Agent 9 suite on a disposable Windows tree. **Expected:** the same totals as Linux comb4 at CP6: 410 tests, 345 pass, 22 skipped and 43 todo, with 0 failures (see the CP6 final report).
3. **L2**, which is local only.
4. **L3**, per E3 phase.
5. **L7.**
6. **L5**, one upload.
7. **L4.**
8. **L6.**
9. **L8.**

## 4. What Agent 9 needs back (via ChatGPT and the owner)

- Totals and the names of any failing tests. No paths, machine names or content.
- For each criterion above: yes, no or a number, as listed in the "Evidence" column.
- With these, Agent 9 updates the Windows- and physical-verified columns of the acceptance matrix. Until then they stay **not verified**.
