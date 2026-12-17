# Agent 9 R9.2 §M: updated Windows and physical verification handoff

**Read this first:**
- This is a recommendation for ChatGPT and the owner. It is not an instruction to Agent 1.
- Agent 9 has run no physical test and has had no contact with the owner's computer or the tablet.
- This document supersedes the step list of [WINDOWS-VERIFICATION-HANDOFF.md](WINDOWS-VERIFICATION-HANDOFF.md) (R9.1), which is kept unchanged as history. Its Appendix A, the 107 Linux-failing identities, remains valid.
- **Source:** Agent 1's own reports at `agent1/b1-b2-preparation` `be2bd55`:
  - `docs/B1-B2-DEVICE-BATCH.md`;
  - `docs/E2-PROCEDURE.md`;
  - `docs/SECURITY.md`;
  - `docs/CONTRACT-PROPOSAL-A1-001.md`.

## 0. Agent 1's rules stay authoritative (preserved exactly)

- **RAM:** at least 1,000 MB available at the start; stop below 500 MB.
- **Active repository:** the private clone, with a clean `git status`.
- **Privacy scan:** `node scripts/privacyScan.ts` reports 0 findings.
- **Code location:** `checkCodeLocation` reports "protected".
- **Gate:** `PHYSICAL_EXPERIMENTS_ENABLED` is opened as a one-line, uncommitted change, and closed immediately afterwards (`git status` clean).
- **Records:** observations only in the ignored `local\` folder: firmware, results, exit codes and request counts. **No names, identifiers or contents anywhere.**
- **Request budgets per batch, unchanged:**
  - B1 used 4 of 4;
  - an E2 session is 2 (notebook lookup) + 4 (E2) = 6.
- **Requests that count:**
  - `bridge doctor` counts as **1 request** (Agent 1's correction of 2026-12-14);
  - every request has its own USB route check.
- **On a stop:**
  - no retries;
  - Ctrl+C gives exit 6, and requests already sent count;
  - on any non-zero exit, stop, report only the Result, Hint and Requests lines, and close the gate.
- **Status per Agent 1:**
  - B1 completed 2026-12-14 (owner-authorized; trailing-slash folder listing verified at depth 1 on one empty folder; promoted);
  - **B2 not authorized**;
  - production storage is wired but **disabled**.

If anything below conflicts with Agent 1's procedure, Agent 1's procedure wins.

## 1. What remains to be verified, by category

| # | Category | What Agent 9 verified (Linux, mocks) | What only Windows or hardware can show | Status |
|---|---|---|---|---|
| 1 | **Windows software** (Node 26, storage, CLI, ACLs, rename) | Nothing Windows-specific. On Linux, **114** identities fail by design (Appendix B) and 12 `windowsRename` tests skip | The full suite on Windows at the A1 head with the tablet disconnected: the 114 identities pass, and the 12 run | Not verified |
| 2 | **USB route** | Mock transport only | Agent 1's B1 is complete: listing and one depth-1 folder listing | Physically **partially** verified (Agent 1) |
| 3 | **Read-only PDF export** (B2/E2) | Agent 1's own mock and loopback tests. Agent 9 checks only structure on Agent 2's renderer output (§G) | E2 per `docs/E2-PROCEDURE.md` (budget 6), when the owner authorizes it | Not authorized |
| 4 | **Secure storage** (`%LOCALAPPDATA%` data folder, ACLs, production gate) | Recovery and corruption with an in-memory store (CP5) | Real NTFS ownership and ACLs; `productionGate` real read-only verification; **atomic `putIfAbsent` on the production store** (A2's single-owner delivery claim, S6-D06, and the ledger reservation depend on it: K-1); **cross-process compare-and-set** for A4 learning data (A4 `b9eef59` prepares the protocol) | Not verified. Storage still disabled |
| 5 | **Physical upload** (B3) | 2,000 mock requests with ambiguous outcomes: no duplicate, ambiguous outcomes held for the owner (CP5, CP6) | Whether one upload appears once; what a listing shows after an upload | Not authorized. **No repeated-upload test is requested** (§3) |
| 6 | **Physical rendering** | Structural PDF checks, text extraction, page bounds, fonts (§G). R9-G02: ✓, ✗ and subscripts become "?" | Readability on the tablet's e-ink screen: a human looks at a few synthetic PDFs | Not verified. No readability claim is made |
| 7 | **Real model conformance** | Scripted models only. The leak guard (R9-L01, fixed) no longer depends on model behaviour | A2's conformance kit with the chosen local model (Ollama): bounded output, JSON validity, refusal behaviour. Memory is Agent 7's | Not verified |
| 8 | **Full end to end** | Mock integration only: tablet command → recognition (mock) → engine and model (stub) → PDF → mock upload | Handwriting on the tablet → export → real recognition → answer → upload → readable on the tablet | Not verified. Blocked by categories 3–7 |

## 2. Suggested safe order (each step only with the owner's explicit authorization; Agent 1 runs every step)

| Step | Category | Action | Hardware | Evidence Agent 9 would use |
|---|---|---|---|---|
| V0 | — | Preconditions per §0 | none | Agent 1's usual lines |
| V1 | 1 | `node --version`; full suite at the A1 head, tablet disconnected, ≥ 500 MB free, JUnit output to `local\` | none | Totals, plus the names of any failing tests. Expected: the 114 Appendix B identities pass and the 12 `windowsRename` tests run |
| V2 | 1 | Optional: the Agent 9 suite on a combined Windows tree (disposable) | none | The same pass, todo and skip totals as `comb3`: 255, 29, 9 |
| V3 | 3 | E2 exactly as in `docs/E2-PROCEDURE.md` | USB, storage | Agent 1's E2 evidence |
| V4 | 4 | Production storage verification (`productionGate`, read-only) per Agent 1, when activation is authorized | none | Agent 1's verification line. Whether `putIfAbsent` is atomic on the chosen store (an Agent 1 or Agent 5 statement) |
| V5 | 7 | A2's conformance kit with the chosen model, tablet disconnected | none | Pass or fail per case |
| V6 | 5 | B3: **one** upload of one synthetic PDF, with Agent 1's budget and procedure | USB | Was it stored once? What does the listing show immediately afterwards? |
| V7 | 6 | The owner views 2–3 synthetic answer PDFs on the tablet: maths with fractions, a long multi-page answer, biology | tablet display only | Readable or not; whether "?" substitutions are visible (R9-G02) |
| V8 | 8 | One end-to-end synthetic question, once V3–V7 are accepted | USB | One answer document, once |

**Removed from the R9.1 plan: the old step W8.** It asked to repeat an upload with the same request key to observe duplication. Under R9.2 §M ("Do not request repeated physical uploads merely to test duplication without a separately approved procedure"), duplicate behaviour is **not** to be tested physically unless a separate procedure is approved. Agent 2's coordinator now hands every ambiguous outcome to the owner and never assumes idempotency (`idempotentUploads` stays false), so the software does not depend on that observation.

## 3. Windows-relevant results from R9.2 (for Agent 1, via ChatGPT and the owner)

- **Single process.** Agent 2 (S6-D06) prevents two coordinators in one store from uploading twice, and R9-J01 is verified fixed. Across *processes*, the guarantee depends on atomic `putIfAbsent` in the production store. The question for Agent 1 and Agent 5 is whether the PC app can run twice and, if it can, whether the store is atomic across processes.
- **Owner backlog.** Ambiguous outcomes now wait for the owner (`needs-owner`). With many held items, every pass re-reports them all (CP6 observation). The PC app needs a way to resolve them; that is Agent 10's UX and Agent 2's behaviour, not Agent 1's.
- **Clock and time zone.**
  - Rendered PDFs and A4 practice papers are byte-identical across UTC, UTC+14, UTC−10 and UTC+5:45 (CP5).
  - Ledger times come from the host clock unless a clock is injected. That is fine for the product, and worth noting if the Windows clock jumps (NTP or DST): ordering is "oldest first" by timestamp.

## 4. What Agent 9 needs back (via ChatGPT and the owner)

- V1: totals and the names of any failing tests. No paths, machine names or content.
- V6: stored once (yes or no); the listing immediately afterwards (present, absent or unknown).
- V7: readable (yes or no) per document; whether "?" characters are visible.
- With these, Agent 9 updates the acceptance matrix rows for categories 1, 5, 6 and 8.

## Appendix B: identities failing on Linux at the CP6 heads (114)

- The **107** identities of R9.1 Appendix A, unchanged in kind.
- **4** added at A1 `7761b9c` (CP1): `snapshotStore.test.ts` "interrupted-operation recovery (Agent 1)" × 4, all "Storage refused: unsupported platform".
- **3** added at A1 `be2bd55` (CP6):
  - `cliCommands`: "E2 as planned for B2 (d = 1, promoted form) through the CLI: exactly 4 requests, one snapshot, no identifiers shown";
  - "E2 shape (B2): d = 1 through the production-promoted form: exactly 4 requests, snapshot integrity verified";
  - "a verification made with an injected query never becomes an opening token" ("storage path refused: root is not a drive path").

Some R9.1 identities were renamed by Agent 1 when the trailing-slash form was promoted, so the per-file counts differ slightly from Appendix A:

| File | Failing identities |
|---|---|
| storageRoot | 37 |
| snapshotStore | 30 |
| exportPdf | 28 |
| cliCommands | 5 |
| experimentRun | 5 |
| remediation1c7a | 5 |
| productionGate | 2 |
| codeLocation | 1 |
| file-level | 1 |

The full identity lists are produced by `tools/agent9/junitDiff.ts` from the JUnit reports. The reports stay outside the repository.
