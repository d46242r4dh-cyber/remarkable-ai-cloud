# Agent 6 S4 — release-gate matrix, physical acceptance criteria and Agent 1 handoff

**Status:**
- Proposal and verification record only. **Agent 6 authorizes no physical experiment and no production activation.**
- Every physical step needs the owner's explicit authorization and Agent 1's procedure.
- Review cutoff heads: A1 `be2bd55`, A2 `1793905`, A3 `40e50b3`, A4 `4e74927`, A5 `c69b677`, A7 `2f9dbc7`, A8 `90d80f0`, A9 `0a87d1e`, A10 `7564e67`, A11 `59772f5`, main `ed69d20`. Commits after the cutoff are not reviewed here.

**Owner laptop threshold (S4, the owner's rule, quoted verbatim; it supersedes the earlier planning value in PHYSICAL-ACCEPTANCE-PLAN.md):**
> Minimum available RAM before testing: 300 MB. Stop immediately below 300 MB. Stop immediately on instability. Sequential tests only. No automatic retries.

Agent 6 does not change this threshold, any request budget or any authorization requirement. The criteria below assume them.

## 1. Release-gate matrix

**"Isolated milestone readiness"** means the milestone's own experiment can run safely under its own authorization. It never means the product is production-ready.

| Milestone | What runs | Agent 6 blockers open at cutoff | Verdict at cutoff | Minimum safe conditions |
|---|---|---|---|---|
| **B2**: PDF retrieval and secure snapshot storage | Agent 1 export code only | C01, C02 (Windows reading, owner-run checks P-ST-1..6) | **Isolated-ready under its own authorization**, once P-ST checks are run or explicitly deferred by the owner | gates switched only for the batch; storage check `ok`/`present`; one synthetic notebook; 300 MB rule; no upload, no AI |
| **B3**: controlled upload and reconciliation | Agent 1 upload experiment (and Agent 2 coordinator, if used) | C-S3-6 decision; I05c, I04b, I08/I08b if Agent 2's coordinator is used | **Not ready.** Needs a decision and the listing measurements | absent never authorizes; immutable bytes with digest check (P-UP-1); listing delay measured (P-UP-2); identity fields measured (P-UP-5); owner-only retry |
| **B4**: notebook monitoring | Agent 1 watcher | B01–B03; R-A1-3 (generated documents excluded); E07 neutralization | **Not ready** | watcher ignores AI Responses folder and marked documents (mock-tested first); bounded polling (B01–B03) |
| **AI-1**: local AI execution | Agent 2 chatbot and a provider adapter (none exists at cutoff) | provider adapter (R-A1-2: exact loopback, no redirects or proxy); owner-run P-AI checks | **Not ready.** Agent 2's side is ready; the provider does not exist | see §2.6 |
| **LS**: learning storage | Agent 4 CAS protocol on Agent 1's K-1 store (not shipped) | G11/G11b (production store), G11c, G10/G10b, G13, C05/C05d; C-S3-2/3/4 | **Not ready.** Protocol verified on a synthetic store only | see §2.7 |
| **Recognition** | Agent 8 research, Agent 2 synthetic recognizer | none for the synthetic path; real recognizer not selected | **Research only** | thresholds unchanged (ANSWER ≥ 0.9, UNLOCK ≥ 0.95, floor 0.75); struck, printed and embedded text never activates; plausible LOCK never discarded |
| **B5**: end-to-end activation | everything | D04b, D08/D08b, E07, I04b, I05c, I08/I08b, G14; academic correctness F16 (a wrong limit answer with a ✓ check), F07r, F09, F11, F13, F17; plus B3, B4, AI-1, LS | **Not safe** | §2.8 |
| **Production** | everything, unattended | all of the above plus D08c (an explicit decision on restores), K01, K05, K06 | **Not authorized. Agent 6 does not authorize it** | — |

**Summary of the state at cutoff**
- Main activation defects from S2 (D01–D03, I01, E01, E02): fixed and independently verified at A2 `3157df8`, and still verified at `1793905`.
- I03: verified fixed in S4 (it failed at `6f586fc`).
- Remaining items are narrower: rollback, ambiguous delivery identity, model-text commands, evidence fragility, cross-process storage, deletion durability.

## 2. Physical acceptance criteria (for Agent 1's procedures; not authorized)

**Common to every step**
- RAM: at least 300 MB available at start and stop below 300 MB, per the owner rule above.
- Stop on instability.
- Sequential only; no automatic retries.
- Privacy scan with 0 findings and a preserved exit code.
- Clean `git status`; code location `protected`.
- Records go only in the ignored local folder: counts, exit codes, durations and verdicts only. No notebook names, contents, identifiers, user names or paths.
- A failed step is reported as Result / Hint / Requests and is **not** repeated in the same authorization.

### 2.1 PDF retrieval (B2)
- **Pass** if all of these hold:
  - exactly the budgeted requests (E2: d + 3);
  - the PDF starts with `%PDF-`;
  - its size is within the configured limit;
  - its SHA-256 is recorded locally only;
  - no request outside the `pdf-download` experiment policy;
  - the gate is closed afterwards and verified closed.
- **Fail** on any extra request, on a redirect followed, or on content written outside the verified storage root.

### 2.2 Secure snapshot storage (B2)
- **Pass** if all of these hold:
  - `checkStorageLocation` reports `ok`/`present` before the write;
  - the root is on a local NTFS volume, not redirected, not a reparse point, and not in a sync folder (P-ST-1..6);
  - the ACL is limited to the owner account;
  - the snapshot is published exactly once (exclusive create);
  - a second run with identical content creates no new snapshot.
- **Fail** on any write before verification, or on a verification older than 60 s at write time.

### 2.3 Controlled upload (B3)
- **Pass** if all of these hold:
  - one synthetic PDF is uploaded once;
  - the listed document's size and page count match;
  - the downloaded bytes' digest equals the uploaded digest (P-UP-1);
  - no second document appears on any later listing in the window.
- **Fail** on any automatic retry, or on any upload after an ambiguous outcome without an owner decision.

### 2.4 Reconciliation (B3)
- **Measure only:** the listing delay (P-UP-2) and which identity fields survive (P-UP-5).
- **Pass** if the bridge's reconciliation rule uses only fields shown to survive, and **never the title alone** (S6-I08b).
- An "absent" listing must not trigger any upload (C-S3-6).

### 2.5 Notebook monitoring (B4)
- **Pass** if all of these hold:
  - polling stays within budget (B01–B03);
  - generated response documents and the AI Responses folder are never enumerated as notebooks (R-A1-3; P-AC-10);
  - a synthetic notebook containing an ANSWER written while locked is baselined, not executed;
  - a LOCK AI is applied on first sight (D04/D04b).

### 2.6 Local AI execution (AI-1)

**Prerequisites:**
- a provider adapter exists;
- it is pinned to the exact loopback endpoint `127.0.0.1:<configured port>`;
- it refuses redirects, ignores proxy environment variables for loopback, enforces a response size limit and a deadline, and discards late responses;
- invalid JSON or an invalid structure is treated as `invalid-response`;
- diagnostics carry no prompt or response text.

Agent 2's chatbot side (bounded calls, token neutralization, structured parsing) is verified synthetically.

**Owner-run checks P-AI-1..6, synthetic prompts only:**
- a model reply containing `ANSWER`, `LOCK AI` or template tokens is neutralized (E02, E07);
- a reply longer than the limit is refused;
- a hung model is cut off at the deadline;
- the 300 MB rule is checked before and during the run, and the run stops if available RAM falls below it.

Agent 6 does not run or download models.

### 2.7 Learning storage (LS)
- **Pass** if the production-intended store passes `s4CasStorage.test.ts` with its synthetic model replaced by the real store.
- That run must also include two **real OS processes**: concurrent additions both kept, and a stale writer after delete-all invisible.
- It must also pass S6-G10/G10b (no removed value in any retained revision), S6-G11c (a missing or older deletion epoch fails closed) and S6-G13.
- No real course content: synthetic topics only.

### 2.8 End-to-end activation (B5)
**Order:**
1. mock run first;
2. then physical, with the AI **locked by default**;
3. one synthetic notebook;
4. ANSWER, then LOCK AI, then UNLOCK AI in the AI Control notebook.

**Pass** if all of these hold:
- exactly one response per ANSWER;
- no response for a command written while locked;
- no response after a lock applied during generation;
- the delivered PDF's digest matches the composition-time hash;
- the generated document is not re-read as a command.

**Fail-stop** on any second upload, any response while locked, any unexpected request, or available RAM below 300 MB.

## 3. Sanitized handoff to Agent 1

This section contains no private data, no identifiers and no paths. Items are listed by finding ID.

| For Agent 1 | Why | Evidence |
|---|---|---|
| 1. Provide the K-1 VersionedStore (atomic CAS, exclusive-create publication, tombstones, same-operation older-revision removal for learning classes) | Unblocks LS. Agent 4's protocol is verified on a synthetic store only | `s4CasStorage.test.ts` (run it against your store) |
| 2. Treat the deletion epoch and the lock HWM as class-C4 state: missing or older means fail closed | S6-G11c, S6-D08b | `s4CasStorage` G11c, `s4Activation` D08b |
| 3. Do not offer a port-declared `idempotentUploads: true` until proven on the device | S6-I05c | `delivery.test.ts` I05c |
| 4. Expose a reconciliation identity other than the title, or adopt a responseId-derived title suffix | S6-I08/I08b | `s4Delivery.test.ts` |
| 5. Provider adapter: exact loopback, no redirects, no proxy, response limit, deadline | AI-1 | requirements §2.6 |
| 6. Watcher excludes generated documents | B4, E07 | §2.5 |
| 7. Privacy scan: case-insensitive profile paths, `/home/` and `/Users/` paths, JWT, Bearer (S6-K06); research candidates with documented false negatives are in `tests/security/agent6/privacyRules.ts`. Keep exit 1 on any finding; hooks must not pipe it | K06 | `s4Privacy.test.ts` |
| 8. Owner RAM rule (300 MB, verbatim above) in every procedure | S4 owner decision | — |

## 4. Baseline failures in the cloud suite (attribution corrected)

The S1–S3 documents attributed the 100 failing tests of `npm test` on main (`ed69d20`) to running Node 22 in the cloud instead of the project's Node 26. **That attribution was wrong.** S4 re-ran `npm test` on main at Node 22.23.5: 743 tests, 631 pass, 100 fail, 12 skipped. It then classified every failing test by file and error:

| File | Failures | Dominant error |
|---|---|---|
| `tests/integration/storageRoot.test.ts` | 32 | `Storage refused: unsupported platform` |
| `tests/integration/exportPdf.test.ts` | 28 | `unsupported platform` |
| `tests/integration/snapshotStore.test.ts` | 26 | `unsupported platform`, `path-form`, "root is not a drive path" |
| `tests/integration/remediation1c7a.test.ts` | 5 | `unsupported platform` |
| `tests/integration/cliCommands.test.ts` | 4 | exit 5 / `STORAGE_REFUSED` instead of the expected code |
| `tests/integration/experimentRun.test.ts` | 4 | `unsupported platform` |
| (suite-level) | 1 | a scandir on a backslash-separated path |

**Breakdown by cause:**
- 64 of 100 fail with `Storage refused: unsupported platform`, raised by `src/storage/snapshotStore.ts`: `if (process.platform !== 'win32') throw refused('unsupported platform')`.
- 9 fail on Windows drive-path forms (`path-form`, "not a drive path").
- One fails on a Windows-style path.
- Of the 25 with no single error line, the sampled ones assert a storage-dependent exit code and get `STORAGE_REFUSED` (exit 5).
- One cancellation test fails with "Missing expected rejection", because the storage query refuses before the cancellation point.

**Conclusion:**
- The failures are Windows-only storage safety checks refusing to run on Linux, as Agents 7 and 8 reported. They are not Node-version failures.
- They are integration tests of Agent 1's Windows storage path. Agent 6's own suite has 0 failures on every head.

**Remaining uncertainty:**
- Agent 6 has not run the suite on Windows or on Node 26. This analysis does not show that these tests pass there, or that no Node-26 difference exists elsewhere.
- The 25 failures without a captured error line were sampled, not each inspected.

The failing-test list is kept in the Agent 6 scratch area, outside the repository, because it holds local temporary paths.
