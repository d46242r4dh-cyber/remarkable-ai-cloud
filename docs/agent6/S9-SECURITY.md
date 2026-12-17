# Agent 6 S9: independent security remediation and acceptance

Preserved checkpoints: `820ed35` (S6) and `226cd8a` (S8). Synthetic data only. Agent 6 did not access the tablet, run Windows recognition, download a model, merge anything or delete files.

**Heads reviewed**

| Agent | Head | Notes |
|---|---|---|
| A1 | `8cc92cc` | Unchanged since S8; no P-1, W1–W13 or native fix yet |
| A2 | `a7070af` | |
| A3 | `c6ecef8` | |
| A4 | `19f7942` | |
| A5 | `84723ee` | |
| A7 | `f5db06b` | New: cancellable solver worker |
| A8 | `155cff1` | P-2 fix |
| A9 | `50322fa` | |
| A10 | `0da8b2f` | |
| A11 | `d7333cf` | New: native checkpoint 1 |
| main | `ed69d20` | |

**Second refresh (sections 6 and 7):**

| Agent | Head | Notes |
|---|---|---|
| A1 | `507b6ed` | E3e: native reader, download candidate, storage (gate closed) |
| A2 | `f6cd879` | D5 suspension and owner actions |
| A3 | `23a125d` | |
| A5 | `fcc4776` | OD-R1 retention rule, composition-root plan |
| A7 | `3609e38` | |
| A8 | `9dd9ba4` | Bounded helper runner; P-2a/b/c not addressed |
| A9 | `4897681` | |
| A10 | `62eb5ea` | |
| A11 | `2490658` | O-N1 and O-N2 remediation |

At every second-refresh head the whole Agent 6 suite runs with 0 failures.

## 1. P-2 remediation review (Agent 8 `155cff1`)

**Verdict: the design is sound; P-2 is not yet closed.** Three findings are open, each with a small fix.

**What was verified [V]:**

- **Containment.**
  - The lexical rule is applied to the path as given and again once links are resolved.
  - The private folder itself is resolved.
  - A sibling with the same prefix is outside.
  - Windows comparison is case-insensitive.
- **Junctions and links.** A file link, or a folder link (the stand-in for a junction), that leads out of the private folder or into a sync-named folder is refused, both for reading and for the log.
- **Redirected private folder.** A link to an unsynced folder is followed. A link into a synced folder is refused.
- **Lexical refusals.**
  - Alternate data streams, UNC, `\\?\` and drive-relative paths are refused lexically.
  - The profile comes from the process token.
  - A relocated LocalAppData folder fails closed.
- **Error privacy.**
  - No refusal from the check or the CLI repeats a path.
  - Cases checked: outside, synced, links, a link loop, a missing folder, a folder, a FIFO, the size cap, no private folder.
  - `JSON.parse` messages are never printed.
  - Problem lists name item ids only.
- **Sync detection** is by folder name (Agent 1's rule; limitation L34). The main protection is containment in LocalAppData, which Known Folder Move does not redirect.

**Open findings:**

- **S9-P2a (Low–Medium): dangling link.**
  - `fs.existsSync` is false for a dangling link, so the check treats the path as a new file in a private folder.
  - The final `writeFileSync` then follows the link and creates the run log wherever it points, for example in OneDrive.
  - On Windows, creating a file link needs Developer Mode or administrator rights.
  - **Fix:**
    - detect an existing entry with `lstatSync`, not `existsSync`;
    - refuse a link or junction as a write target;
    - create a new log with flag `wx`, and replace an existing one through a temporary file plus `rename`, which replaces the name and never follows it.
- **S9-P2b (Low): hard link.**
  - A log that has a second name in a synced folder passes, because `realpath` returns the given name.
  - The write then changes the synced copy.
  - Hard links need no special rights on Windows.
  - **Fix:** refuse a write target with `nlink !== 1`, or replace it through `rename`.
- **S9-P2c (Low–Medium, privacy): unguarded log write.**
  - The final `fs.writeFileSync` in `acceptance.ts` has no try/catch.
  - A failure (read-only file, full disk, a lock, an over-long name) prints Node's error with the full path, which contains the account name.
  - That output can reach a PowerShell transcript in Documents.
  - **Fix:** wrap the write and print the fixed text `refused: the run log could not be written`.

**Residual (accepted):** a check-then-use race. Exploiting it needs a process running as the same user with write access to the private folder.

**Tests: `s9PrivateFiles.test.ts`**

- **Invariants: 4 pass at `155cff1`.**
  - The control is not vacuous.
  - The redirected private folder.
  - No refusal repeats a path.
  - The owner procedure, run here.
- **Open findings:** S9-P2a, S9-P2b and S9-P2c are TODOs and fail as stated.
- **At `ff1ef99`:** everything is skipped, because the check did not exist there.
- **Mutation check:** each of 8 mutations of Agent 8's code made an invariant fail.
  - no resolved-path check;
  - the real path echoed in the refusal;
  - no plain-file check;
  - no size cap;
  - no sync check;
  - the private folder not resolved;
  - the CLI echoing the path;
  - the raw error message returned from the catch.
- **Satisfiability:** a scratch fix makes all three TODOs pass, and Agent 8's own 20 tests still pass with it. The scratch fix was not committed.

**Owner procedure:**

- `s9WinAcceptance.ts` and `S9-WINDOWS-PROCEDURES.md` hold the owner-run Windows steps; Agent 6 has not run them on Windows.
- Rehearsed on Linux at `155cff1`: OPEN for P2a, P2b and P2c, PASS for everything else, and the folders were removed.
- With the scratch fix it reports all PASS.
- With the resolved-path check removed it reports FAIL on L4, L5 and L6.

**Withdrawn:** the S8 incident steps that moved or deleted the possibly synced transcription. See `S9-WINDOWS-PROCEDURES.md` §3.

## 2. Native retrieval: Agent 11 native checkpoint 1 (`d7333cf`, relayed for Agent 1)

Agent 1 is unchanged at `8cc92cc`. Agent 11 added:

- an `.rmdoc` reader (`nativeDocument.ts`);
- a page-completeness activation gate (`nativeActivation.ts`);
- an adapter for Agent 6's S8 kit.

**Kit result [V]:** with Agent 11's adapter, `s8NativeKit` passes 8 of 8 at `d7333cf` (N1–N9, R1–R7, and the self-test). Agent 11's own 250 tests pass.

**Code review [V]:**

- **ZIP reader.** It reads the central directory first, then checks:
  - the local and central names are equal;
  - entries do not overlap;
  - flags (only UTF-8 names and data descriptor), compression methods (store, deflate), and regular files only;
  - ZIP64 and multi-disk archives are refused;
  - the compression-ratio and size bounds hold before inflating, and the CRC holds after.
  - Names come from an allowlist of lowercase UUIDs, and duplicates are refused case-insensitively.
  - Every entry must belong to the expected document.
  - The `.metadata` file, which holds the visible name, is never parsed or returned.
  - JSON depth is bounded before `JSON.parse`.
  - Errors are fixed codes.
- **Activation gate.**
  - It can only remove events; it never creates one or changes a confidence.
  - Any incomplete or unreadable page, or any unrecognized page-list entry, suspends ANSWER and refuses UNLOCK AI for the whole document.
  - LOCK AI is always passed on.

**Observations (no defect; for E3e and for production):**

- **O-N1.** A page listed without an `.rm` file is treated as complete and blank. Accept this only if E3e shows that the tablet writes an `.rm` for every page with ink when it exports. Otherwise mark the page unknown, which suspends answering.
- **O-N2.** Decompression is injected. Production must pass a bounded raw inflate, `zlib.inflateRawSync(data, { maxOutputLength })`, and its own adapter must pass `s8NativeKit` too. The kit result above covers Agent 11's test inflate only.

## 3. D4 and D5 acceptance kit (`s9ConfirmKit.test.ts`)

D4 and D5 are not implemented yet (Agent 2 `a7070af`: scheduled for W3). The kit tests any implementation through an adapter, `A6_CONFIRM_ADAPTER`, with this interface:

- **Tablet:** `write`, `edit`, `move`;
- **Processing:** `cycle`;
- **PC:** `held` (reference and question), `confirm`, `pcUnlock`;
- **Restart:** `peer`, for a restart or a second process;
- **Records:** `responses` (question, confidence, provenance);
- **Settings:** `ttlMs`, `thresholds`.

Without an adapter, the control is skipped and the 17 requirement tests are open TODOs.

| Test | Requirement |
|---|---|
| D4-1 | **Forged on the tablet:** CONFIRM, YES, OK, owner-confirmed or the reference written on the page never confirms |
| D4-2 | **Forged on the PC:** an unknown, empty or altered reference is refused |
| D4-3 | **One request:** a confirmation answers exactly the request confirmed, and the other stays held |
| D4-4 | **Single use:** no second answer on the next cycle, on a repeated confirmation, after a restart, or for the same question asked again |
| D4-5 | **Temporary:** refused after the lifetime, also after a restart; moving the clock back does not revive it |
| D4-6, D4-7, D4-8 | **Source change:** an edited question, a moved question, or a newer document version cancels the confirmation |
| D4-9 | **Concurrency:** two processes after one confirmation, and repeated confirmations, give exactly one answer (5 rounds) |
| D4-10 | **Restart:** a held request survives a restart, and a confirmation made before a restart is honoured once |
| D4-11 | **Provenance:** recorded as owner-confirmed at its own confidence (0.7); thresholds unchanged (0.9, 0.9, 0.95, 0.75, 0.6) |
| D5-1 (×3) | **Precedence:** with a confident, plausible (0.5) or crossed-out LOCK AI, a confirmed ANSWER is never answered, also after a restart |
| D5-2 | A D4 confirmation never lifts a suspension |
| D5-3 | The PC action lifts the suspension for new commands only. A request confirmed while answering was suspended stays unanswered. |
| D5-4 | **Within one snapshot the lock wins:** a plausible LOCK AI written after a confident ANSWER suspends it, in both of two processes. A confident LOCK AI already wins this way at Agent 2 [V]. |

**Kit validation (scratch reference model, not committed):**

- The correct model passes 18 of 18.
- Each of 18 deliberate flaws is caught by its intended test:
  - tablet confirmation; any reference; wrong target; reusable; ledger lost on restart; no lifetime; revival when the clock moves back;
  - no text, region or version binding; a check-then-consume race; confirmation lost on restart;
  - confidence raised; threshold lowered; lock ignored when confirmed; confirmation unlocks; unlock keeps the confirmation; answer before lock.
- Two weaknesses found during validation were fixed before commit: D4-3 did not check which request was answered, and D4-4 ran only one cycle after the restart.

**Supersedes** the S8 D4-1 to D4-6 list (S8-SECURITY.md §5).

**What Agent 2 must provide at W3:** an adapter module over the real pipeline, the activation harness being the natural base. The adapter's `pcUnlock` must include the baseline sweep, as `authorizedStart` does.

## 4. Helper processes: route H transport kit and Agent 7's worker

**Route H transport kit: `s9HelperKit.test.ts`.**

- It targets Agent 2's `HelperTransport` contract, `exchange(requestLine, signal)`. Agent 1 implements that contract over a local helper process; no implementation exists yet.
- It runs any implementation through an adapter, `A6_HELPER_ADAPTER`, which supplies:
  - `executable`, the helper's place under a root;
  - `limits`, the transport's own bounds;
  - `create(root)`.
- It starts a fake helper there. The fake records its arguments, its working folder and the names of its environment variables, never their values, and can flood its output, hang, ignore SIGTERM, echo its input, or answer slowly.
- Linux and macOS only; the owner runs Windows acceptance separately.

| Test | Requirement |
|---|---|
| H1 | **Executable substitution:** no same-named program from PATH or the caller's working folder runs. The helper starts by its fixed absolute path, outside the caller's working folder. |
| H2 | **Inherited environment:** no parent value reaches the helper: tokens, `LD_PRELOAD`, `NODE_OPTIONS`, `PYTHONPATH`, `PYTHONHOME`, `PSModulePath`, `COR_PROFILER_PATH`, PATH |
| H3 (×3) | **Unbounded output:** a stdout flood, a stderr flood or an over-long line is refused within 2 s of passing the limit. The helper is killed and memory stays bounded. |
| H4 (×2), H4b | **Cancellation:** an abort settles within 1 s, also against a helper that ignores SIGTERM. The helper is gone by the time the request settles (kill and wait). An already-aborted request starts nothing. Without an abort, the transport's own time limit applies. |
| H5 | **Private-data leakage:** the request never reaches arguments (visible to other processes), the environment, temp files, the console or errors, even when the helper echoes it on stderr |
| H6 | **No cross-talk:** two concurrent requests each get their own response |

**Validation (scratch reference transport, not committed):**

- The reference passes 11 of 11.
- Each of 13 deliberate flaws is caught by its intended test:
  - spawn by name; caller's working folder; inherited environment; unbounded stdout; unbounded stderr;
  - no kill-and-wait; SIGTERM only; no time limit;
  - request as an argument; stderr in the error; request logged; request in a temp file;
  - one shared helper with first-in-first-out matching.
- Two kit defects were found and fixed before commit:
  - The leakage test replaced the stdout and stderr writers, which swallowed the test runner's report of the previous test. It now records and passes output through.
  - A faulty transport could leave helpers running. The kit now kills every helper it recorded.

**Agent 7 worker (`f5db06b`, `benchmarks/agent7/runtime`): reviewed.**

- What is right:
  - one job at a time; no retry;
  - cooperative cancellation, then `terminate()` after a grace period;
  - a heap cap;
  - Agent 7's measurement records only error names.
- **S9-WK1 (Low, open, TODO):** a failed job's `error.message` leaves the worker; it is truncated but includes text from the payload. A solver error that quotes the question would carry private text to any caller that logs or stores it.
  - **Fix:** map job errors to fixed codes at the worker boundary.
  - The control passes at `f5db06b`; WK1 fails as stated.
- **Requirements before production use:**
  - the handler must be a fixed module, never chosen by input;
  - results need a size bound.

## 5. Exam restriction propagation and study storage (Agents 2 and 4)

**Tests:** `s9ExamStudy.test.ts`, 10 invariants on Agent 2's real pipeline plus one TODO on Agent 4's authorization. At Agent 2 `a7070af`: 10 of 10 pass. At Agent 4 `19f7942`: the control passes and S9-X1 fails for the stated reason.

| Check | Requirement (all synthetic; the exam lock is the bridge's own) |
|---|---|
| E1 (×7 modes) | Under a PC exam lock, nothing is composed or uploaded in any of the seven study modes, also after a restart. Each mode has an unlocked control that is answered. |
| E2 | A handwritten UNLOCK AI in the AI Control notebook never lifts or shortens an exam lock, also after a restart. Control: the same UNLOCK AI lifts a handwritten LOCK AI once the LOCK AI is erased. |
| E3 | A response composed just before the exam lock is never uploaded during the exam, also after a restart. Control: unlocked, it is uploaded. |
| E4 | When the exam period ends, the AI stays locked until a PC unlock. |

**Mutations of Agent 2's code (scratch worktree, restored):**

- The lock reader treats an exam lock as unlocked: all 10 fail.
- A handwritten UNLOCK AI may lift an exam lock (engine and lock gates removed): E2 fails.
- The AI resumes by itself at the end of the exam period: E4 fails.
- Delivery drops every lock re-check: E3 fails.
- Two single-layer mutations were masked by a second, independent layer. This is intended defence in depth:
  - the engine alone ignoring the exam lock is masked, because answering also needs an unlocked epoch;
  - one delivery check alone removed is masked, because delivery checks the lock twice.

**Review findings:**

- Agent 2 is the single authority:
  - a locked engine reads no page except the AI Control notebook, and none during an exam;
  - delivery re-checks the lock immediately before dispatch;
  - `authorizeAnswerKey` refuses during an exam.
- Only Agent 2's delivery coordinator uploads to the tablet on any branch. No proactive or scheduled AI path exists.
- No branch calls Agent 4's study modules from outside `src/study` yet. These modules can call the local model:
  - `tutor.ts` (hints);
  - `studyGuide.ts`;
  - `noteIntelligence.ts` (assisted extraction);
  - `service.ts`, which uses the first two.
- Agent 4's answer-key and marking-guide releases fail closed: anything but `examRestricted === false` withholds.
- **S9-X1 (Low, latent, TODO):** the tutor authorization does not fail closed.
  - `decideAuthorization` and `sessionAuthorization` read an omitted, `null` or string exam state as "no exam" and authorize the full solution.
  - `service.ts` (lines 345, 439, 492) turns an omitted `examRestricted` into `false`.
  - **Fix:** withhold unless the state is exactly `false`, at both layers.
  - A scratch fix passes S9-X1. 13 of Agent 4's own tests then need an explicit `examRestricted: false`.

**Requirements before Agent 4's study service is wired in (Agents 2 and 4):**

1. The exam and lock state comes from Agent 2's lock reader.
   - It is read immediately before each model call and each release, never cached at session start: a tutoring session that began before an exam lock gets nothing during it.
   - A missing reader or a read error counts as locked.
2. While the AI is locked or an exam lock is active, no study path calls the model or releases solution material, whether the tablet or the PC started it. "Hint-only" is not allowed under the bridge's exam lock.
3. Every upload of AI-derived study material goes through Agent 2's delivery gate. This covers guides, decks, practice papers and answer keys.
4. Exports (`exportDeck` and future reports) write nothing by default.
   - A writer saves only on an explicit owner action, to an owner-chosen place.
   - It follows the P-1 rule: no default into Documents, Desktop or a synchronized folder, and links are refused.
   - Private study data stays under the private application folder and follows Agent 8's P-2 rules.
5. S6-G11 and S6-G11b (study deletion and retention) stay open. No cleanup may delete or move files that may be synchronized.

## 6. Second refresh: verification at the new heads

### 6.1 Agent 2 D5 (`f6cd879`): S8-D5 independently verified fixed

- Reviewed `lockState.ts`, `ownerAction.ts` and the engine's D5 path.
  - A plausible (0.5 or more), uncertain or crossed-out LOCK AI writes a persistent suspension. It survives a restart, a lost or corrupt record and a single-record rollback, and it outlasts an exam.
  - A handwritten UNLOCK AI and a plain PC unlock are refused. Only `pcLiftSuspension` with a genuine owner action lifts it, in a new epoch.
  - Owner actions are recognized by object identity, spent once, valid for 10 minutes, and minted only by an issuer claimed once per process.
  - Losing both lock records still looks like a fresh installation (S6-D08c, accepted limit).
- S8-D5 now has six checks. All six fail at `a7070af` and pass at `f6cd879`:
  - three for the suspension;
  - three for "within one snapshot, the LOCK AI wins over a confident ANSWER, in two processes at once".
- The checks now read the handwritten UNLOCK AI in the AI Control notebook, with a live control; the earlier version was vacuous on that step. They also assert, as Agent 5's R-T1 asked, that the authorized PC action lifts the suspension.
- Mutations, each failing at its intended assertion:
  - a plausible LOCK AI discarded again;
  - a handwritten UNLOCK AI lifting the suspension;
  - a lift that reports success but lifts nothing.
- The D4/D5 kit (§3) waits for D4 and Agent 2's adapter (W3). Its D5 cases depend on D4 confirmations.

### 6.2 Agent 8 (`9dd9ba4`): P-2 and the bounded helper runner

- `privateFiles.ts` is unchanged. **S9-P2a, P2b and P2c remain open**, failing as stated, with the controls passing. The exact fixes in §1 stand.
- `adapter/processRunner.ts` is Agent 8's reference runner for Agent 1. I ran the helper kit (§4) through a scratch adapter that uses it as its documentation says. It passes H2, H3 (×3), H5 and H6. It fails:
  - **S9-HR1 (H1):** the helper starts in the caller's working folder, and a relative command is not refused.
  - **S9-HR2 (H4, H4b):** on abort or timeout the runner settles, and frees its single slot, before the killed helper has exited. A second helper can then start while the first still exists.
- **Fix, validated in scratch:**
  - refuse a command that is not an absolute path;
  - default the working folder to the helper's own folder;
  - on abort, timeout or over-long output, kill, then settle only on the exit event.
  - With this, the kit passes 11 of 11, Agent 8's own 14 adapter tests still pass, and the file is restored.
- Two kit corrections came out of this run:
  - The fake helper now exits when stdin closes in its answering modes, so a one-shot runner is not penalized.
  - A transport that discards stderr may end a stderr flood at its own time limit. The memory bound still applies.
  - The scratch stderr flaw now really buffers, and it is caught. Re-validation: the reference passes 11 of 11, and each of the 13 flaws is caught by its intended check.

### 6.3 Agent 1 E3e (`507b6ed`): review requested before the gate opens

- **Download candidate and safety pins:** accepted as controlled changes.
  - `/download/<id>/rmdoc` is one fixed template with a strict pattern.
  - The `rmdoc-download` experiment is sequence-bound, uses the same grant, stage gate and post-download checks as the PDF path, and is limited to 10 requests.
  - The pins move from one download template to exactly two, and the enabling line names both experiments.
  - Physical use still needs the owner's approval and the open stage gate.
- **Storage:** meets the P-2 rules.
  - Archives go to `<LocalAppData>\reMarkableAIBridge\native`, a folder the owner creates. It is refused with a link or junction on its path, or inside a synchronized folder.
  - Each capture gets a new folder; files are created exclusively, fsynced and made read-only. A failure removes only what it created.
  - The download cap is 32 MiB.
- **Reader (`nativeNotebook.ts`):** I ran the native kit (S8) through a scratch adapter that applies exactly the capture flow's checks.
  - It passes: N9 (no file written, no process started), R1–R7 (versions, truncation, unknown blocks), the bomb cases, and O-N2's bounded inflate.
  - **S9-NR1 (Medium before native ink feeds activation; Low for the E3e measurement):** 11 hostile variants are accepted.
    - A page file whose name differs only in case replaces the page's ink silently. My probe: 1 stroke became 0, or 3 other strokes, with "1 page file" still reported.
    - The local name may differ from the central name.
    - Two entries may share one record.
    - Unlisted pages, entries of another document, executables, nested archives, a directory entry with data, alternate-stream and device names, and full-width page ids are all accepted.
    - **Fix:** compare names case-insensitively for duplicates; require local and central names to agree; refuse overlapping data; refuse every entry that is not the content, metadata or a listed page of this document.
  - **S9-NR2 (required before the physical capture):** the limits do not fit the owner's 300 MB RAM floor.
    - 256 MiB decompressed in total, and 20 million points per page: about 640 MB of typed arrays.
    - **Fix:** at most 128 MiB decompressed in total; a point budget per archive (for example 2 million); a ratio check before inflating.
  - **S9-NR3 (required before native ink feeds activation):** a listed page with no page file reads as "no ink".
    - It must count as missing and suspend answering, as Agent 11's O-N1 fix does.
    - Pages also need a completeness flag.

### 6.4 Agent 11 (`2490658`): O-N1 and O-N2 verified

- O-N1, independent probe:
  - a listed page without a page file is "missing", which suspends ANSWER and refuses UNLOCK AI while LOCK AI passes;
  - a page file read completely with no ink is "complete/blank";
  - the control passes everything.
- O-N2: the native kit passes 8 of 8 with Agent 11's adapter, and Agent 11's 22 new checks pass (one skipped without an inflate adapter).
- Both remain prototype code. Agent 1's production reader carries the obligations of §6.3.

## 7. Activation-store retention (Agent 5 OD-R1; Agent 2 owns the change)

**Tests:** `s9Retention.test.ts`, two invariants on Agent 2's real pipeline. Both pass at `f6cd879`.

| Check | Requirement |
|---|---|
| RT1 | No cleanup re-enables a command. After delivery and every sweep the system runs (delivery passes, the full repairing `list()`), the unchanged page, an unrelated edit and a restart answer nothing new. |
| RT2 | No cleanup permits a duplicate response. When one request's own records (ledger entry, response bytes, open marker) are restored to their state before delivery, it is not delivered again. A whole-store restore is out of scope (S6-D08c). |

**Ledger variants (scratch, restored):**

| Variant | RT1 | RT2 |
|---|---|---|
| `f6cd879` as it is (tokens kept) | pass | pass: the kept tokens roll the restored record forward to "delivered" without uploading |
| OD-R1 as proposed (TR-1 + TR-2) | pass | **fail: delivered twice** |
| OD-R1 plus one terminal mark per request that refuses later advances | pass | pass |
| History cleanup that deletes a finished request's entry and claims (an OD-2 hazard) | **fail: answered again** | pass |

**Review result:**

- OD-R1 never deletes entries or claims, so it cannot re-enable a command (RT1). TR-2 is necessary (Agent 5's safety case).
- OD-R1 as proposed weakens restore resistance. A request's ledger entry and response bytes restored together after retirement are delivered a second time. Today the kept tokens prevent that.
- **Required (S9-RT2) before OD-R1 is adopted:** a finished request keeps one compact terminal fact, and every later advance refuses for a key so marked.
  - The fact can be its own mark, or the terminal state recorded in the retained claim record.
  - Validated in scratch: 3 keys per request instead of 6 today; Agent 5's proposal leaves 2.
  - A marked record should go to needs-owner, not stay pending.
  - **Order (added in section 16):** the fact is written before any token of the request is retired. Startup recovery writes a missing fact for every terminal entry before TR-3 retires anything. My scratch wrote the fact after TR-1, which leaves a crash window.
  - **Leaving needs-owner (added in section 18; Agent 9's R9.7 note 4c).**
    - A marked entry leaves needs-owner only through a terminal close, made by an explicit owner action.
    - It never goes back to reserved, processing, composed or delivery-pending, and no startup, sweep or cleanup step moves it.
    - The close keeps the fact.
    - If the owner wants the answer again, that is a new request: a new key and a new confirmation (D4), with the exam, PC-lock and D5 checks made at that time. The restored key is never queued again.
  - The alternative is that the owner explicitly accepts the residual within S6-D08c.
- **Required for any later OD-2 history retention:**
  - Something must keep blocking re-triggering for as long as a command can still be on the page: a compact fingerprint record, or a re-baselined page.
  - RT1 must keep passing.
- **D10 (Agent 5, point 3): agreed.**
  - Lock changes are serialized within one process, and owner actions are in-process objects.
  - So the PC actions (lift, lock, unlock, confirm, status) must run inside the bridge process.
  - Otherwise they must hold D10's OS lease and refuse while the bridge holds it.
  - A separate CLI process writing the same lock record is a second lock writer.

## 8. Security release-gate register (S9)

Status is at the third-refresh heads (section 10). "Verified" means the four-step rule: fails before, passes after, fix reviewed, mutation caught.

| ID | Requirement | Owner | Status | Gate | Test |
|---|---|---|---|---|---|
| S8-D5 | Persistent suspension; only the authorized PC action lifts it | A2 | **Verified fixed** `f6cd879` | W3 | `s8Integration` (6) |
| D4 | Held ANSWER; single-use, bound PC confirmation | A2 | **Verified** `cbba702` (kit 22/22, own adapter) | W3 | `s9ConfirmKit`, `s9OwnerAction` |
| D4 companion | The PC companion confirms only the reading it showed | A10 | **Pass** `ac6f033` (kit 22/22 through it; first `602ff4f`) | Before the companion ships | `s9ConfirmKit` with `A6_A10_A2` |
| D4-R5, D4-P | PC confirm job on the confirmed snapshot (or stable snapshot ids); held pages kept privately until the hold ends | A1 | Open, Medium | Before D4 is used | Section 11.1 |
| D10 | PC actions run in the bridge process or hold the OS lease | A1, A2 | Open | Before the PC actions ship | `activationAdversarial` cross-process cases |
| W1–W13 | Windows recognition process execution | A1 | Open | W3 | `s8WinRecognition` |
| Route H | The helper transport meets H1–H7 | A1 | Open: no transport | W3 | `s9HelperKit` (adapter) |
| S9-HR1, HR2 | Reference runner: fixed working folder, absolute command, kill and wait | A8 (reference), A1 (production) | **Verified fixed** `ca49888` (reference); A1 production open | Before the runner is reused | `s9HelperKit` H1, H4, H4b |
| S9-H7 | Closing the transport ends a live helper and resolves only once it has exited | A8 (reference), A1 (production) | **Pass** `6061c8d` (reference); A1 production open | Before the governed root uses it | `s9HelperKit` H7 |
| P-1 | Transcription location rule | A1 | Open | Before the next real transcription | Procedure §2 |
| S9-P2a, P2b, P2c | Run log: no link, no second name, fixed refusal | A8 | **Verified fixed** `ca49888` | Before held-out data | `s9PrivateFiles` (9) |
| S9-NR2 | Native reader limits fit the RAM floor (strokes, and now also deleted-item markers: 500,000 take about 400 MB) | A1 | **Verified fixed** `b235022` (section 26; failed at `507b6ed`; one budget for the whole document; 4 mutations, 2 caught, 2 covered by other budgets) | Before the physical E3e capture | `s9E3e` S9-NR2 (3), `s8NativeKit` N8 |
| S9-NR2b | Stroke and point budgets per document in Agent 11's reader | A11 | **Verified fixed** `0419e1b` (3 shapes; failed at `17570f8`) | — | `s9NativeA11` (3) |
| S9-NR2c | Ordering is quadratic: one 360 KB page of concurrent markers blocks the reader for 20 to 40 minutes | A11 | **Verified fixed** `ed3462d` (failed at `6a7e16b`) | — | `s9NativeA11` S9-NR2c |
| S9-NR2d | The budgets together fit the floor (420 MB at the earlier limits; +181 MB at `ed3462d`) | A11 | **Verified fixed** `ed3462d` (failed at `6a7e16b`) | — | `s9NativeA11` S9-NR2d |
| S9-NR1, NR3 | Hostile archives refused; a missing page suspends; completeness flag | A1 | S9-NR1 **verified fixed** `b235022` (kit 8/8 through Agent 1's adapter; 9 hostile variants accepted at `507b6ed`). S9-NR3 at the capture **verified fixed** `b235022` (failed at `507b6ed`; 3 mutations caught). Open: Agent 11's X1 (anchored groups), X2 (0x03 blocks skipped while the page reads as complete; new, Low; confirmed in the source) and X3 (cross-layer order) (#5 7790402147); suspension once native ink feeds activation | Before native ink feeds activation | `s8NativeKit` N1–N9, `s9E3e` S9-NR3 (2) |
| S9-ST1 (#5) | A capture is published only when both of its files are read-only; on a failure nothing of the run is kept, and a failed cleanup is never reported as success (C1's C2) | A1 | **Verified fixed** `b235022` (section 26; reproduced and failing at `507b6ed`, section 24.1; 5 mutations, 4 caught, 1 covered by the read-back) | Before the physical E3e capture | `s9E3e` S9-ST1 (5) and its control |
| S9-ST1b | The recognition script takes a capture folder whose files are not read-only (a refused run's residue after a failed cleanup) as the capture | A1 | Open, Low (section 26.4) | Before recognition reads native captures | Review |
| S9-ST2 (#5) | The native folder's own location is verified like the data root: owner, write rules, fixed NTFS drive, no reparse point (C1's C6, storage) | A1 | **Verified fixed** `b235022` (section 26; failed at `507b6ed`, where the query was never asked; 7 mutations caught). The Windows query itself runs only on the owner's PC | Before recognition reads native captures | `s9E3e` S9-ST2 (13) and a pin |
| E3e pins | Download candidate, experiment, storage | A1 | **Accepted** (controlled change); storage verified at `b235022` (section 26) | OD-S8-1, OD-S8-2 | Existing endpoint and storage tests |
| O-N1, O-N2 | Missing page suspends; bounded inflate | A11 | **Verified** (prototype) `2490658` | — | Probe; `s8NativeKit` 8/8 |
| E1–E4 | The exam lock reaches every mode, delivery, restart and the AI Control notebook | A2 | **Pass** (invariants) | — | `s9ExamStudy` (10) |
| S9-EX15a–EX15i (#15) | The final lock, epoch, suspension and cancellation check is one step with starting work, including after admission waits (L11); running work is stopped when a lock commits; no chat fallback for exam preparation; the study gates fail closed (Codex 2 `0561978` §§1–2) | A2; L11: A7 | **Verified fixed:** Agent 2 `038d843` (code `eb9b42d`; failed at `7153a1f` and `cbba702`; 16 mutations, 15 caught, the survivor covered by a redundant check) and Agent 7 `6f1e4ff` (failed at `100146f`; 4 mutations caught), end to end in a combined tree (sections 20 and 21) | Release | `s9ExamRace` (18 invariants, 6 controls), `s9Governor` L11a, L11c |
| S9-L11b | The governed upload writes its not-sent mark onto the caller's abort reason, which Agent 2 shares among all work one lock change stops: with two bridges in one process, an upload stopped mid-transport could read as not sent | A7 | **Verified fixed** `1316afd` (section 23; failed at `6f1e4ff`; 3 mutations caught) | Before more than one bridge shares a process | `s9Governor` S9-L11b |
| Stop grace (#15 precision) | A caller stop during the governed upload waits, bounded and with the slot held, for the transport's own answer; it never marks that answer not sent and never applies to the model; the bound holds for any configured number | A7 | **Pass** `72000b7` (section 25; 6 mutations caught). The bound for any number is **verified** at `e8df4e3` (section 25.5; failed at `72000b7` for NaN on an injected clock; 3 mutations caught) | Any change to the governor's stop handling | `s9Governor` stop grace (3) |
| S9-EX15j (#15) | The owner's cancellation accepted while the governed upload waits for its admission reading must stop the start (#15: "cancellation check atomic with starting work, including after admission waits"); the work is stopped before the marker is stored | A2 | **Verified fixed** `723603b` (code `f381ad7`), with Agent 7 `1316afd` (section 23; failed at `516cf8c`; 7 mutations caught). Reported by Agent 5 (#15 7757946386) | #15 | `s9ExamRace` S9-EX15j and S9-EX15j (order) (combined tree only) |
| S9-T17 (#17) | Governor integration tests do not depend on host speed: the stop is triggered on model entry; the tests prove the model stage was entered and then stopped (not refused); the sampling-gap rule stays covered by a deliberate test | A7 | **Verified** `e5504614` (section 22; the old test fails under load at `100146f`; 8 mutations caught); runtime unchanged | Test reliability | Agent 7 `integration.test.ts` C-1, C-3, C-8; `s9Governor` #17 gap invariant |
| S9-X1 | Tutor authorization fails closed on a missing exam state | A4 | **Verified fixed** `5bbe1e6` | Before the study service is wired in | `s9ExamStudy` S9-X1 (2) |
| S9-X3 | Phrasing rule never applies to model text or hides an answer value; model output is never passed as `solver` | A4, root | **Pass** (invariant) `c1059a2` | Before integration | `s9ExamStudy` S9-X3 |
| Study §5 | The exam state is read per call; no model call while locked; uploads through delivery; exports per P-1 | A2, A4 (A1 root) | Tutor hints **verified fixed** `acec4ba`; the engine's exam reader **verified** `b88e35e`; Agent 5's reference root binds it to Agent 2's lock reader, restricted unless exactly unlocked (`252f1fc`, section 17.3); per-call freshness (S9-X4b, S9-X4c) **verified fixed** `c4d9769`; Agent 1's root binding, uploads and exports remain requirements | Before integration | `s9ExamStudy` Study §5.1, §5.2, S9-X4b |
| S9-X4 | The study guide asks the model with no exam state and no local check | A4 | **Verified fixed** `b88e35e` (failed at `acec4ba`) | — | `s9ExamStudy` S9-X4 |
| S9-X4b | The study guide reads the exam state once, then asks the model once per term: a restriction that starts during a call stops no later call and withholds no text (C1's C7, #7) | A4 | **Verified fixed** `c4d9769` (failed at `baae5a9`) | — | `s9ExamStudy` S9-X4b |
| S9-X4c | The exported guide builder asks a given provider with no exam state (C7, direct builder) | A4 | **Verified fixed** `c4d9769` (failed at `baae5a9`) | — | `s9ExamStudy` S9-X4c |
| S9-WK1 | Worker errors leave as fixed codes | A7 | **Verified fixed** `ee6f2bc` | Before production use | `s9HelperKit` (worker) |
| Governor | 300 MB floor, 30 s window, stop, halt, one stage, latches | A7 | **Pass** (invariants) `ee6f2bc` | Before the root wires it in | `s9Governor` (5) |
| OD-T1, OD-T1-R | Solver threads: one host module, governed starts, no retry after a resource failure | A3, A1 | Agent 3's pool: a start that fails for lack of memory is not retried for the call, **verified fixed** `32b8eb0` (failed at `565b586`). Agent 5's reference root passes `startAttempts: 1` from `233ba2b`; Agent 5 reports it with a mutation, and A6 did not rerun it. Agent 1's host module and root (spawn gate, `startAttempts: 1`, H1-V3): Open, Low | Before solver threads ship | `s9Governor` OD-T1-R |
| OD-T1-L | Worker heap limits verified effective (ignored under `--max-old-space-size`) | A7 (check), A1 and A5 (roots), A3 (contract) | Check **verified fixed** `6a93661`; Agent 5's governed root runs it with the ready governor (`0862219`); its ungoverned path is refused from Agent 7 `cd3aefc` (section 16.2); Agent 1's root: Open, Medium | Before solver threads ship | `s9Governor` OD-T1-L (5) |
| OD-T1-P | The start-up probe allocates up to 164 MB when the limit is off; with no governor it ran ungoverned | A7 | **Verified fixed** `8dcd753` (failed at `5c399ba`); with no governor, refused with no probe: **verified fixed** `cd3aefc` (failed at `2f4a5f1`) | — | `s9Governor` OD-T1-P (3) |
| OD-T1-Y | A process setting (`--max-semi-space-size`) raises the solver threads' explicit young generation, unseen by the start-up check | A7 | **Verified fixed** `2f4a5f1` (failed at `8dcd753`) | — | `s9Governor` OD-T1-Y (3) |
| X-2 launch | `typeperf` by absolute system path, no shell, killed on close | A1 | Open | Before the Windows memory source is used | Section 11.3 |
| S9-RT2 | OD-R1 keeps a terminal fact per request, written before any token is retired (or the owner accepts the residual) | A2 (OD-R1: A5, owner) | Open until Agent 2 implements it or the owner accepts the residual. In Agent 5's OD-R1 recommendation since `af4a23b`. Agent 9's independent build (`f925a22`, `cbe7121`) meets the order, and A6 reran RT1 and RT2 on it (section 18). Leaving needs-owner: section 7 | Before OD-R1 is adopted | `s9Retention` RT2; the order: Agent 9 `retention7` (torn terminal write) |
| RC | The recognition cache never serves a changed page; bounded; memory only | A2 (A5 root enables it) | **Pass** (invariants) `cbba702` | Any change to the cache | `s9RecognitionCache` (11) |
| RT1 | No cleanup re-enables a command | A2 | **Pass** (invariant) | Any OD-2 change | `s9Retention` RT1 |
| S6-G11, G11b | Study deletion and retention | A4 | Open (check made non-vacuous, 10.2) | Before study storage ships | Earlier tests |

**Owner decisions needed:**

- OD-S8-1 and OD-S8-2: the physical E3e capture, after S9-NR2 and S9-ST1 (section 9, amended in section 24).
- OD-S8-3: the E3b exception, for an exact commit and hash, with each run authorized.
- OD-R1: TR-1 to TR-3 with a terminal fact per request, or the residual explicitly accepted.
- OD-T1: isolated solver threads, with the conditions in section 10.5.

Agent 6 authorizes no activation, physical run, deletion or merge.

## 9. E3e security authorization review (Agent 1 `507b6ed`, `docs/E3E-PROCEDURE.md`)

**Verdict: BLOCKED on one fix, S9-NR2 (Medium).** The fix is small, and it is the only item that blocks the run. Every other control passed.

**Amended in section 24: BLOCKED on two fixes, S9-NR2 and S9-ST1** (both Medium, both Agent 1, #5). Item 7 does not pass: a failed read-only step is reported as success. C1 found it (report `fa8ff4a`, C2), and A6 reproduced it.

**Tests:** `tests/security/agent6/s9E3e.test.ts` (23 tests) at `507b6ed`:
- 22 pass, and S9-NR2 is open;
- it uses loopback, Agent 1's own mock tablet and synthetic archives, and the real plan, guard, client, runner and capture;
- the Windows-only native folder is replaced by a stand-in handle, so a capture that passes every check stops at the store and nothing is written.

**Mutation checks:**
- removing the archive identity check is caught;
- removing the post-download source check is caught (3 source tests, plus the four-request count);
- a stricter reader passes S9-NR2.

**Agent 1's own suite here:** 976 tests: 840 pass, 12 skipped, and 124 fail. Every failure is the storage module refusing a non-Windows platform or path, which is by design. The 976/976 result is reported from Windows and is not reproducible here.

| # | Check | Result (evidence) |
|---|---|---|
| 1 | The two changed static-safety rules | Pass. Exactly two quoted download paths: the PDF form and the fixed `/download/<id>/rmdoc`. `downloadEnabled` names only `pdf-download` and `rmdoc-download`, both behind `experimentExecutionPermitted`. Production reaches no download form. GET only |
| 2 | Exactly four read-only requests | Pass. At folder depth 1, the plan is root, folder, archive, folder ("exactly 4"). The loopback run makes the same 4 GETs, with 4 route checks |
| 3 | Endpoint restrictions and USB route check | Pass (loopback). Production and probes refuse both download forms. Each request has its own route check, using a counted stand-in. The physical route check is E2's existing code |
| 4 | Single use and the physical gate | Pass. A used plan or policy makes no 5th request, through the runner or a direct capture. `PHYSICAL_EXPERIMENTS_ENABLED` is false in the committed code, and the physical policy is refused before any request |
| 5 | Archive validation | Partly. Pass: traversal, absolute, drive and backslash names are refused; inflation stays within the declared size, with CRC checked; a truncated archive and a non-archive are refused. **Fail: S9-NR2.** Open but Low for E3e, which extracts nothing and feeds no activation: S9-NR1 (case variants, stream and device names, foreign or unlisted entries) and S9-NR3 (a missing page reads as no ink) |
| 6 | Identity and allowlist | Pass. A document that is not allowlisted, or is allowlisted at another place, is never downloaded. Another document's archive is refused. After the download, changes to ModifiedClient, the parent or the type are refused |
| 7 | Private storage | Pass by review only, since the code is Windows-only: an owner-created plain folder outside synchronized folders, behind the production gate; exclusive creation; fixed names; read-only; removes only what it created. **Amended (section 24): Fail (S9-ST1).** A failed read-only step only clears a flag; the run is still published and the command prints OK. Also S9-ST2: the folder's own owner and write rules are not verified |
| 8 | Failure handling, no retry | Pass. 14 failure modes are refused before the store, each with one archive request and nothing further: redirect, 5xx, connection cut mid-body, chunked, over 32 MiB, gzip, HTML, stalled head, stalled body, another document, truncated archive, source changed, moved, turned into a folder |
| 9 | No tablet modification | Pass. GET only (static and guard), and no upload or delete paths. *Assumption:* the tablet's GET has no side effects |
| 10 | 300 MB floor and stability | **Fail (S9-NR2).** The capture has no in-process memory check and relies on the manual preflight (≥1,000 MB for 30 s). The validation script checks the floor before processing, but parses with the same reader |

**S9-NR2 (Medium; blocks E3e).** The reader keeps every stroke of every page in memory, under limits set per page (maxItems 500,000; maxTotalPoints 20 million). Results for well-formed synthetic archives:

| Archive | Inflated | Result |
|---|---|---|
| 2.8 MiB, 400,000 one-point strokes | 31 MiB | accepted; +712 MB |
| 22.7 MiB (under the 32 MiB cap) | 253 MiB | accepted; 4.5 GB RSS |
| the same, with a 2 GB heap (about the default on an 8 GB PC) | 253 MiB | process aborts |

Impact is high (the PC drops below the 300 MB floor and becomes unstable; nothing is written). Likelihood is low, since the owner's own tablet would have to serve such an archive. It is still a breach of the owner's resource policy, with no stop. A large genuine notebook is also unmeasured.

**Required fix (Agent 1):**
1. **Memory bound.** Any archive accepted under the 32 MiB cap must be refused, or parsed within 300 MB of growth. This applies in the capture and in `scripts/e3e/nativeRecognition.ts`, which uses the same reader.
2. **Suggested means.** Budgets per archive, not per page:
   - strokes (items) ≤ 50,000;
   - points ≤ 3 million;
   - inflated total ≤ 64 MiB, each entry ≤ 32 MiB.

   Or validate one page at a time, keeping counts only, and add an available-memory stop (below 300 MB) before and between pages. Size the budgets from the E2 notebook's known page count.
3. **Demonstration.** `s9E3e.test.ts` S9-NR2 passes, and Agent 1 adds its own worst-case tests: one stroke-heavy and one point-heavy archive.

**Verified here:** everything in the table, on loopback with synthetic input.

**Assumptions about the physical tablet (not verified):**
- the endpoint exists on 3.30;
- its media type and Content-Length framing (a chunked reply is refused, safely);
- the GET has no side effects;
- the archive's format version;
- the E2 notebook's size and page structure;
- the USB route check behaves as in E2.

**Owner decisions:** OD-S8-1 and OD-S8-2 remain the owner's decisions, after the S9-NR2 and S9-ST1 fixes are verified (section 24).

## 10. Third refresh: verification at the new heads

| Agent | Head | Notes |
|---|---|---|
| A1 | `507b6ed` | Unchanged; E3e verdict in section 9 |
| A2 | `f6cd879` | Unchanged |
| A3 | `14dceaa` | Engine fixes; OD-T1 proposal (10.5) |
| A4 | `c1059a2` | S9-X1 fix (`5bbe1e6`); hint phrasings |
| A5 | `8561a43` | Composition-root tests |
| A7 | `ee6f2bc` | S9-WK1 fix; resource governor |
| A8 | `ca49888` | P-2a/b/c and runner fixes (head `d1482a2` adds documents only) |
| A9 | `53cd381` | |
| A10 | `be3b362` | |
| A11 | `17570f8` | Native point caps |

The whole Agent 6 suite has 606 tests. It runs at each of these heads, at Agent 1 `507b6ed` and at main, with 0 failures and no unexpected pass. On this branch it gives 64 pass, 512 skipped and 30 todo: the modules under test are absent here.

| Head | Pass | Skipped | Todo |
|---|---|---|---|
| A1 `507b6ed` | 111 | 444 | 51 |
| A2 `f6cd879` | 278 | 297 | 31 |
| A3 `14dceaa` | 125 | 450 | 31 |
| A4 `c1059a2` | 121 | 452 | 33 |
| A5 `8561a43` | 110 | 463 | 33 |
| A7 `ee6f2bc` | 76 | 500 | 30 |
| A8 `ca49888` | 92 | 484 | 30 |
| A9 `53cd381` | 64 | 512 | 30 |
| A10 `be3b362` | 64 | 512 | 30 |
| A11 `17570f8` | 73 | 503 | 30 |
| main `ed69d20` | 64 | 512 | 30 |

### 10.1 Agent 8 `ca49888`: P-2a/b/c and the reference runner, verified fixed

Each was checked by the four-step rule: the test fails at `9dd9ba4`, passes at `ca49888`, the fix diff was reviewed, and a mutation makes it fail again.

- **S9-P2a, P2b, P2c.**
  - The check refuses a dangling link for writing, and a second name (`nlink` not 1) for reading and writing.
  - The writer writes a temporary file and renames it. A failed write gives a fixed message, with no path and no leftover file.
  - `s9PrivateFiles`: 9 of 9 pass at `ca49888`. At `9dd9ba4` the 4 controls pass and the 5 converted tests fail. Two of those 5 are new tests, one for the check and one for the writer.
  - Mutations, each caught by the test for its own layer:
    - removing the check and `nlink` rule;
    - an unguarded writer;
    - removing the catch.

    Agent 8's global error handlers are a backstop. Removing them alone is not visible, because the writer already refuses. Removing the catch and the handlers together fails the end-to-end case with a 245-character name.
- **S9-HR1, HR2 (reference runner).**
  - `s9HelperKit` gives 11 of 11 at `ca49888`, against 7 of 11 at `9dd9ba4`.
  - Mutating the working folder fails H1. Removing the wait for exit fails H4 (twice) and H4b.
  - The absolute-command rule is checked by a direct probe: 23 POSIX and win32 cases, 0 mismatches. The kit cannot see it, because its adapter always passes an absolute path.
- **Residuals.**
  1. After `KILL_WAIT_MS` (2 s) the outcome is returned while the runner stays busy until the helper exits. **Accepted, Low:** it fails closed, because a new run is refused while busy.
  2. The helper's own child processes need a Windows Job Object. This is for Agent 1's production transport (route H).
  3. Not run on Windows: the `.exe` rule, `nlink` on NTFS, junctions, and the procedures in `s9WinAcceptance`.
  4. The check-then-write race. An attacker who can already write to the private folder is outside the threat model.

### 10.2 Agent 4: S9-X1 verified fixed (`5bbe1e6`); hint phrasings reviewed (`c1059a2`)

- **S9-X1.** `decideAuthorization` and `sessionAuthorization` now use `examRestricted !== false`, and the service passes the caller's value through unchanged.
  - The test fails at `19f7942` and passes at `5bbe1e6` and `c1059a2`.
  - A new test checks the service boundary: the tutor and a guided session hide the verified answer for 7 malformed exam states, and show it only for `false`.
  - Three mutations were each caught:
    - `=== true` in the decision;
    - `?? false` in the service;
    - `=== true` in the session.
- **`c1059a2`: fixed-phrasing hints.** Engine and template hints no longer count the number word in five fixed phrasings, for example "one side … the other". Model text is unchanged.
  - **S9-X3 (invariant)** passes at `5bbe1e6` and `c1059a2`. It checks three things:
    - the phrasing rule never applies to model text;
    - a word whose value is the answer (1 or 2) is always counted;
    - a hint that states the unknown is always withheld.
  - Mutations caught:
    - relaxing model text, in either `guard.ts` or `authorization.ts`;
    - ignoring the solution's values.

    Not caught: ignoring the claim rule, because `assigns-value` withholds those hints first (defence in depth).
  - **Integration requirement:** the tutor and guided session treat anything that is neither a template nor a provider hint as solver text. The composition root must never pass model output as `solver`. If it did, the effect would be limited to the words "one" and "two" in the five phrasings.
- **S6-G11 and G11b.** Agent 4 warned that the `session.` key filter passes vacuously on the production layout. The check now uses `storedLogicalKeys` when it is exported. A control proves it is not vacuous: a session started in another process is found. G11 and G11b remain open: the production layout is opt-in.

### 10.3 Agent 7 `ee6f2bc`: S9-WK1 verified fixed; resource governor

- **S9-WK1.** A job error now leaves the worker only as an allow-listed name with a fixed message.
  - The converted test covers five leak paths:
    - a message that quotes the question;
    - a forged error name;
    - a thrown string;
    - a plain object with an allowed name;
    - an uncaught error that ends the worker.
  - It fails at `ddf7768` and passes at `ee6f2bc`.
  - Four mutations were each caught:
    - the old entry catch;
    - names not checked against the list;
    - the message passed through;
    - the old handler for a worker error.
  - The handler must now be a `file:` URL fixed at construction.
- **Resource governor (`runtime/governor.ts`).** The new `s9Governor.test.ts` drives it with a simulated clock and synthetic readings. Its 5 tests pass at `ddf7768` and `ee6f2bc` and check these rules:
  - nothing intensive runs before 30 s of stable readings;
  - options cannot shorten the window or lower the 300 MB floor;
  - memory below 300 MB during a stage stops the stage and halts the governor, and an unreadable memory value does the same;
  - nothing resumes without `resume()` and a fresh 30 s window;
  - one stage runs at a time;
  - a failed model stays latched until `clearLatch()`.

  Nine mutations were each caught:
  - a lowerable floor;
  - a shortenable window;
  - no stop during a stage;
  - the floor not judged;
  - automatic resume;
  - a resume that skips the window;
  - concurrent stages;
  - the latch ignored;
  - an unmeasurable reading accepted.

  **Not verified:**
  - Windows memory and paging readings;
  - the journal across a real restart;
  - wiring into Agent 1's composition root, which is not built.

### 10.4 Agent 11 `17570f8`: native point caps

The new caps are 2M points per page and per document. They refuse the point-heavy archive (`A-1x1000`: entry too large) and the 252.9 MiB inflated archive.

The stroke-heavy archive is still accepted: 8 pages of 50,000 one-point strokes, 2.75 MiB. `assessNativeDocument` reads it with **+707 MB**.

- **S9-NR2b (Medium):** add a per-document budget for strokes (lines, items or blocks), or validate with counts only. Memory must stay within 300 MB for any archive under the 32 MiB download cap.
- This blocks adopting Agent 11's reader for E3e. It is the same requirement as S9-NR2 for Agent 1.

### 10.5 OD-T1: isolated solver threads (Agent 3, `CONTRACT_PROPOSALS.md` §10)

**Recommendation:** approve, with these conditions.

1. **One host module.** `src/cli/solverThreads.ts` is the only importer of `node:worker_threads`, with an exact-path entry in `ALLOWED_IMPORTS`.
   - The agent areas keep no built-ins. `isolation.ts` uses none.
   - My S6-K rule covers the agent areas, not `src/cli`, so it needs no change.
2. **Fixed thread entry.** The entry is that module itself (`new URL(import.meta.url)`), never a path taken from input. No `eval`, and no `SHARE_ENV`.
3. **Resource limits.** `resourceLimits` is set: old generation 64 MB, plus young generation and stack. It caps the JavaScript heap only. The memory control is the governor's floor.
4. **One thread, governed.**
   - `maxThreads` stays 1.
   - Each thread start runs through Agent 7's governor as a `thread` resource. The thread costs about +53 MB RSS on top of its heap.
   - The 300 MB floor and the 30 s window apply.
   - `close()` runs at shutdown.
5. **OD-T1-R (Low, new): no retry after a resource failure.** Today a thread that fails to start is started again, up to 3 times per call, even when the failure is `ERR_WORKER_OUT_OF_MEMORY`. A probe saw 3 starts for one call and 3 more for the next call.
   - A start failure caused by a resource limit must not be retried.
   - Later starts must wait for the governor.
   - A memory-limit crash during a calculation is already refused, with no retry.

**Verified:** a thread's error text never reaches the caller. Error replies are refused as `internal`, and their message is discarded.

**Worker threads are not a sandbox.** A thread has the process's file and network access. The engine rules, with no built-ins, are what contain it.

## 11. Fourth refresh: D4 verified (Agent 2 `cbba702`); worker heap limits; Agent 7 boundary review

### 11.1 D4: held ANSWER and PC confirmation, independently verified

**My own adapter.** `tests/security/agent6/d4Adapter.ts` runs the kit over Agent 2's real modules: the lock, the engine and its holds, the synthetic recognizer, the answer flow and the response store. I wrote it from the API description and the code. Agent 2's own adapter (`tests/fixtures/ai/a6ConfirmAdapter.ts`) was not used.

When `A6_CONFIRM_ADAPTER` is not set, the kit now uses this adapter wherever D4 is present, so it runs in every suite run.

The adapter models the system as follows:
- **Document version.** Unchanged pages keep the same snapshot id.
- **Confirming.** `confirm()` sends the binding the PC last showed, so a stale screen keeps the old binding.
- **Forged references.** A reference the PC never showed gets a real binding. A forged reference is therefore refused by the engine, never by the adapter.
- **Storage.** The store yields to the event loop around every operation, so concurrent processes interleave.
- **Owner-confirmed responses.** A response counts as owner-confirmed only if its notice, its warning and the engine's provenance record all agree, at the same confidence.

**Kit results.**
- 22 of 22 pass at `cbba702`, with other processes as peers and with restarts (`A6_PEER=restart`, which runs `recover()`).
- At `f6cd879` (before D4) every D4 test fails.
- New this round:
  - D4-5b: a clock moved back to before the confirmation never uses it.
  - D4-12: stale screen. Once the question has changed, a confirmation of what the PC showed is refused.
  - D5-5: a PC lock after a confirmation wins.
  - D5-6: nothing can be confirmed during a PC lock or a suspension, even from an earlier screen.

**Owner actions** (`s9OwnerAction.test.ts`, 5 tests, all pass at `cbba702`):
- the issuer can be claimed only once;
- copies, parsed objects and text are never actions;
- an action is used once, for one kind, within its lifetime;
- the engine and the lock refuse a forged action and record nothing.

**Retention** (same file):
- When a hold ends unanswered (declined, cancelled, expired, or erased from the page), its stored question is deleted and no record keeps the question.
- When a confirmed hold is answered, only the response keeps the question. The kept confirmation record holds no content.

**Mutations.** 20 deliberate breaks of Agent 2's code:
- Caught: 16.
  - Kit: binding, lifetime, clock moved back, stale screen, provenance flag, confidence.
  - Owner-action tests: forged action at the engine, action identity, reuse, kind, lifetime, issuer reclaimed.
  - Retention tests: the four deletions of a held reading.
- Not caught: 4. In each case the kit still passes, because a second, independent layer keeps the property:
  - a release that ignores its compare-and-set: the answer flow's own `processing` compare-and-set serializes it;
  - no suspension check, or no lock check, at confirm time: holds are hidden while locked or suspended, and a locked state has no epoch, so the hold is stale;
  - no epoch check at release: the binding includes the epoch.

**Integration requirements for Agent 1** (Agent 2's R1–R5; open, Medium):
- **D4-R5.** Agent 1's export mints a new snapshot id on every export. With those ids, a confirmation could never be carried out on a later read (it fails closed). So one of these is required:
  - confirm and carry out as one serialized job in the bridge process (R1 and D10), on the pages of the confirmed snapshot; or
  - give an unchanged document the same `SnapshotRef` on every export, which is what my adapter models.
- **D4-P (privacy).** Under R5, the pages of a held snapshot must be kept until the hold ends, up to 24 h. They must:
  - stay under the private data root, following the P-2 rules;
  - never be in a synced folder;
  - be deleted when the hold ends.
- **R2.** Mint an action only on the owner's click. The issuer is claimed at start-up.
- **R4.** Do not show `id` or `binding` to the owner. Show each question line with its own confidence.

**Whole suite.** 615 tests, run at the 11 third-refresh heads plus Agent 2 `cbba702`: 0 failures and no unexpected pass anywhere. At `cbba702`: 305 pass, 296 skipped, 14 todo. On this branch: 64 pass, 517 skipped, 34 todo.

### 11.2 Worker heap limits are ignored under `--max-old-space-size` (OD-T1-L, Medium, new)

Agent 7 reported this, and I verified it on Node 22.23.5:
- A worker started with `resourceLimits: { maxOldGenerationSizeMb: 32 }` is stopped with `ERR_WORKER_OUT_OF_MEMORY` after about 0.1 s, as intended.
- The same worker allocates freely, reporting the process's own heap limit, when the process runs with `--max-old-space-size`, as a flag or in `NODE_OPTIONS`. This cloud container sets `NODE_OPTIONS=--max-old-space-size=8192`.

So the 64 MB solver-thread cap in OD-T1 can vanish silently.

Required, added to OD-T1's conditions:
- each thread reports `v8.getHeapStatistics().heap_size_limit` in its `ready` message, and the supervisor ends any thread whose limit exceeds the requested bound; or
- the bridge launcher starts Node without `--max-old-space-size` and clears it from `NODE_OPTIONS`, and the start-up check refuses, rather than only records, a heap setting that disables worker limits.

The 2 s time limit still bounds a thread's run. In about 1.2 s a thread allocated several hundred MB, enough to cross the 300 MB floor before the governor's 1 Hz sample.

### 11.3 Agent 7 boundary review (`1423bc8`, `runtime/acceptance.ts`; nothing run on Windows)

- **X-2, the `typeperf` memory and paging source: the parser is accepted.** A reading counts as no measurement, and the governor stops, when any of these holds:
  - it is older than 2.5 s;
  - it arrives before a valid English header;
  - its fields are missing, blank, negative or non-numeric (a comma decimal separator is rejected);
  - the process has ended.

  Lines are bounded to 512 characters.

  **Requirements for Agent 1's launcher (open):**
  - run `typeperf.exe` by its absolute path in the Windows system folder, never by `PATH` and never by an unchecked environment variable;
  - `execFile` with no shell, `windowsHide`, a fixed working folder and a minimal environment;
  - stdout decoded and bounded; stderr discarded or bounded;
  - killed on `close()`, on a governor halt and at shutdown.

  Pages Input/sec also counts memory-mapped file reads, so it can stop work spuriously. That is an availability issue, not a security one.
- **X-1 run record:** accepted by review. Fields are whitelisted, path-like strings are replaced, and no notebook content is recorded.
- **X-7 strictness:** accepted. It can only raise requirements, and `--window-s` below 30 is refused. The `s9Governor` tests cover the floor and the window.
- **Journal:** accepted. It holds only halt state, latches and unreleased resources. It must live under the private data root with the P-2 rules: no link, no second name, and a fixed refusal message.

## 12. Fifth refresh: native reader budgets, solver-thread refusal, PC companion, helper close, recognition cache

Heads: Agent 1 `507b6ed` (unchanged), Agent 2 `cbba702`, Agent 3 `b212dd1`, Agent 4 `2d2cc8b`, Agent 5 `af4a23b`, Agent 7 `380963b`, Agent 8 `6061c8d`, Agent 9 `eb052e5`, Agent 10 `602ff4f`, Agent 11 `6a7e16b`, main `ed69d20`.

Hostile archives are now built by my own writer (`tests/security/agent6/nativeSynth.ts`), which shares no code with either reader or with another agent's fixtures. Its coordinates are fractional, as a pen's are: whole-number coordinates are stored more compactly by a reader and understate memory.

### 12.1 Agent 11's native reader (`0419e1b`): S9-NR2b verified; two new findings

**S9-NR2b: verified fixed.** Agent 11 now budgets points (500,000), strokes (25,000), blocks (250,000) and page bytes (48 MiB) per document. A header pre-scan refuses a page over the stroke or block budget before building anything. A page over a budget is unreadable and suspends ANSWER; it is never read in part.

The memory growth of each hostile archive, before and after the fix:

| Archive (all well-formed, all under the download cap) | `17570f8` | `6a7e16b` |
|---|---|---|
| 8 pages of 50,000 one-point strokes | +725 MB | refused page by page, +68 MB |
| 8 pages of 25,000 one-point strokes | +400 MB | first page read, the rest unreadable, +106 MB |
| 4 pages of 475 strokes of 1,000 points (1.9 million points) | +352 MB | first page read, the rest unreadable, +149 MB |

The three tests (`s9NativeA11`) fail at `17570f8` and pass at `6a7e16b`. Five mutations were each caught: document stroke budget off, strokes not counted, document point budget back to 2 million, points not counted, budgets not passed to the page parser.

**S9-NR2d (Medium, new): the budgets together still exceed the floor.** One archive at the published limits is a 2.9 MiB download, and every page in it is accepted. It holds 25,000 strokes of 20 points, 224,890 deleted-item markers, 47 MiB of page bytes, and 76 MiB of background PDF and thumbnails. Reading it grows memory by **382 MB**:

| Part | Growth |
|---|---|
| Markers alone (block budget) | +206 MB: about 900 bytes per marker |
| Strokes and points alone | +149 MB |
| Page bytes, PDF and thumbnails alone | +194 MB |
| Strokes and markers, no padding | +305 MB |

Required: price every budget, so that the worst case under all the limits together stays within 300 MB. Two ways to do that:
- Lower the block budget, or store sequence items compactly. Today each marker gets four id strings and several map entries.
- Hash and release the PDF and thumbnails as soon as each is read, instead of holding every inflated entry until the loop ends.

**S9-NR2c (Medium, new): ordering is quadratic.** At every step, the CRDT ordering re-filters the whole waiting heap to count ties (`heap.filter(...)` in `sequenceOrder`). Items whose neighbours are not on the page are all ready at once, so a page of them costs quadratic time:

| Concurrent items on one page | Time |
|---|---|
| 8,000 markers | 0.9 s |
| 32,000 markers | 25 s |
| 64,000 markers | 141 s |
| 25,000 strokes (the whole stroke budget; a 60 KB download) | 17 s |

A page may hold 200,000 markers (a 360 KB download): by extrapolation, 20 to 40 minutes of blocked CPU.

With only the filter removed, 64,000 markers order in 0.2 s. Required: count the known ids in the heap as they are pushed and popped, so the tie count is unchanged at O(1) per step.

Agent 1's reader orders without such a filter: 50,000 concurrent markers take 0.1 s there.

**Agent 1's reader (S9-NR2, still open).** The new shapes also bear on Agent 1's limits:
- Points are stored compactly: 1.9 million points cost +83 MB.
- Sequence items are not. 500,000 deleted-item markers (the item limit, a 1.8 MiB archive, no strokes) cost about 350 to 400 MB.

`s9E3e` now has a second S9-NR2 test with that shape. S9-NR2 closes only when every budget is priced, not only strokes.

### 12.2 OD-T1-L: Agent 7's refusal verified (`6a93661`; holds at `380963b`)

Agent 7 added `requireSolverLimits()`. It refuses solver threads unless both hold:
- the process carries no `--max-old-space-size`, in either spelling, on the command line or in `NODE_OPTIONS`;
- a real probe thread measures the per-thread limit in force.

My tests (`s9Governor`, 5) run the real check in a child process with exactly the given flags:
- **Control:** with no heap setting, the probe finds the limit enforced and solver threads may start.
- **Refused:** the command-line flag, the underscore spelling, the flag in `NODE_OPTIONS` only, and `--max-heap-size`. The flag check does not name `--max-heap-size`; the probe catches it.

The refusal tests fail at `1423bc8` and pass at `6a93661` and `380963b`.

Of six mutations, four were caught: always ok, the refusal a no-op, flag check only, and a huge slack. The other two still pass the tests, because one layer holds while the other is removed:
- the probe alone (flag check removed) still refuses every case;
- a flag pattern that misses the underscore spelling is backed by the probe.

Two notes:
- **Harness.** Worker threads inherit the parent's `execArgv`. Started with `--input-type=module`, Agent 7's first probe (CommonJS) could not run, and every case was refused for the wrong reason. My child now runs from a module file and asserts that the probe measured the limit. Agent 7's `380963b` probe uses `process.getBuiltinModule` and runs either way.
- **OD-T1-P (Low, new).** The `380963b` probe decides by allocation. When the limit is off, it allocates up to about 164 MB at start-up, outside the governor. It can skip the probe when the flag is already detected, since that alone refuses. Otherwise it should be admitted by the governor like any intensive step.

**Still open (Medium):** no root calls the check yet.
- Agent 5's reference root and Agent 3's integration tests create solver threads without it.
- Agent 1's branch creates none.

Required:
- the root calls `startupChecks()` and `requireSolverLimits()` before `createIsolatedSolvers` (Agent 1 for production, Agent 5 for the reference root);
- Agent 3's contract step 3 says so.

### 12.3 Agent 10's PC companion over D4 (`602ff4f`): confirms only what it showed

Agent 10's `createA2Bridge` keeps opaque per-process references (`h1`, `v1`). It remembers the binding it last showed for each reference, and confirms with that binding, never a fresh one. The companion model also refuses a click whose rendered version differs from its latest reading.

My adapter now has an optional companion layer: with `A6_A10_A2` set, `held()` and `confirm()` go through Agent 10's adapter over Agent 2's real engine.
- **Kit:** 22 of 22 pass, both with processes as peers and with restarts.
- **Mutation caught:** confirming with the current binding instead of the shown one fails D4-12 (stale screen).
- **Mutation not caught:** removing the companion's own version check leaves the kit green, because Agent 2's binding check still refuses.

### 12.4 Agent 8's runner `close()` (`c05be80`): new kit test S9-H7

Agent 7's governed root needs to know a helper is really gone before it counts the stage as released. New kit test **S9-H7**: with a helper that hangs or ignores SIGTERM, `close()` must:
- settle the pending request;
- resolve only once the helper has exited.

Results:
- It fails at `ca49888` (no `close()`) and passes at `6061c8d`.
- Mutation caught: `close()` resolving without waiting for the exit.

S9-H7 is a requirement for Agent 1's production transport as well (route H).

### 12.5 Agent 2's recognition cache (Agent 5's reference root enables it, I-1)

**Review.** The key is a SHA-256 over:
- the recognizer identity;
- the notebook, page index and page size;
- every stroke point (x, y, pressure), or the image hash.

That is everything the recognizer receives: the stroke contract carries only those three fields. The cache:
- is held in memory only, bounded to 256 pages and 2 million characters;
- is cleared when the processing scope changes;
- is never read by a baseline;
- gives a hit the current snapshot and page index.

**New invariant tests** (`s9RecognitionCache`, 11, all pass at `cbba702`):
- a page is recognized again after any of: one point moved across or down, one point pressed harder, a stroke added (a crossing-out line), a stroke erased, or the strokes reordered;
- a new scope never reuses a reading from the old one;
- a baseline never reads the cache;
- a hit carries the current snapshot;
- the bounds hold.

All eight mutations were caught, each by the test meant for it: y ignored, pressure ignored, stroke count only, order ignored, scope not bound, baseline reads the cache, hit keeps the old snapshot, unbounded.

### 12.6 Other changes reviewed

- **Agent 4 `2d2cc8b`: graded practice exams become learning evidence.** Each event holds a topic, an outcome, a difficulty, a time and a question reference, never the student's answer text. Grading is deterministic, with an optional calculation checker and no model. A deletion while grading writes nothing. OD-9 (a) is prepared as an opt-in that nothing sets. My exam and study tests pass, and G11 is unchanged (open).
- **Agent 5 `af4a23b`:** the OD-R1 recommendation now includes S9-RT2. S9-RT2 stays open until Agent 2 implements it, or the owner accepts the residual.
- **Agents 3 and 9:** no security-relevant change; the suite passes.

### 12.7 Whole suite

639 tests, 24 more than in section 11: `s9NativeA11` (5), the S9-NR2 marker test (1), OD-T1-L (5), S9-H7 (2) and `s9RecognitionCache` (11). Run at the 11 heads above plus Agent 2 `f6cd879` (12 in all): 0 failures and no unexpected pass anywhere.

| Head | Pass | Skipped | Todo |
|---|---|---|---|
| Agent 1 `507b6ed` | 111 | 470 | 58 |
| Agent 2 `cbba702` | 316 | 307 | 16 |
| Agent 2 `f6cd879` | 290 | 312 | 37 |
| Agent 3 `b212dd1` | 125 | 477 | 37 |
| Agent 4 `2d2cc8b` | 121 | 479 | 39 |
| Agent 5 `af4a23b` | 110 | 490 | 39 |
| Agent 7 `380963b` | 81 | 522 | 36 |
| Agent 8 `6061c8d` | 92 | 511 | 36 |
| Agent 9 `eb052e5` | 64 | 539 | 36 |
| Agent 10 `602ff4f` | 64 | 539 | 36 |
| Agent 11 `6a7e16b` | 76 | 525 | 38 |
| main `ed69d20` | 64 | 539 | 36 |

## 13. Sixth refresh: solver young generation, exam hints, companion binding

Six branches moved after checkpoint 7 (`f3c7cac`): Agent 3 `bad9fb1`, Agent 4 `acec4ba`, Agent 5 `fcffe28`, Agent 7 `5c399ba`, Agent 8 `4bb0835` and Agent 10 `ac6f033`. Agents 1, 2, 9 and 11 and main did not move.

### 13.1 Agent 7 `5c399ba`: explicit solver young generation; OD-T1-Y (Low, new)

- **Reviewed.** Solver threads are now started with `SOLVER_RESOURCE_LIMITS`: 64 MB old generation, 48 MB young generation, 4 MB stack (Agent 5's V-A7-1, my OD-T1 condition 3). `startupChecks({ solverLimits })` refuses limits with no explicit young generation, or limits above the 256 MB reasoning peak.
- **Verified on Node 22.23.5**, in child processes with no heap setting:
  - a thread started with these limits reads a 112 MB heap limit (64 + 48);
  - a thread that retains data is stopped at about 63 MB with `ERR_WORKER_OUT_OF_MEMORY`;
  - the check accepts the limits.
- **OD-T1-Y (Low, new): a process setting can still raise the young generation, and the check does not see it.** A process-wide `--max-semi-space-size` overrides a worker's explicit young generation, as `--max-old-space-size` overrides its old one. With the root's limits, a thread's heap limit then reads:

  | Setting (command line or `NODE_OPTIONS`) | Thread heap limit | Start-up check |
  |---|---|---|
  | none | 112 MB | accepts |
  | `--max-semi-space-size=32` | 160 MB | accepts |
  | `--max-semi-space-size=64` | 256 MB | accepts |
  | `--max-semi-space-size=128` | 448 MB | accepts |
  | `--max-semi-space-size=256` | 832 MB | accepts |

  - **Why the check misses it.** The flag check names only `--max-old-space-size`. The allocation probe retains data, which the old generation still bounds, so it finds the limit enforced.
  - **Measured effect on Node 22: small.** A thread churning short-lived objects grew the process by +54 MB with no setting and +56 MB at 256. With a sliding window of live objects: +79 to +86 MB, against +92 to +101 MB.
  - **Node 24, not measured by me.** Agent 7 measured that the young generation's size sets the peak there: a 136 MB heap and +102 MB at the default 192 MB young generation, against 40 MB and +54 MB at 48 MB.
  - **Exposure.** `--max-semi-space-size` is a commonly recommended performance setting, so a global `NODE_OPTIONS` may carry it.
  - **Required (Agent 7).** The start-up check reads the heap limit of a thread started with the root's limits (no allocation needed), and refuses when it exceeds what the root declared. Alternatively, it names `--max-semi-space-size` as it names `--max-old-space-size`. A scratch version of the first (six lines in `startupChecks`) passed both new TODO tests, my OD-T1-L tests and Agent 7's own 13 acceptance tests; it was reverted.
  - **Tests (`s9Governor` OD-T1-Y).**
    - A control: the check accepts the root's limits, and a thread reads exactly the declared 112 MB.
    - Two TODO cases, `--max-semi-space-size=128` on the command line and in `NODE_OPTIONS` only: the thread reads 448 MB, and solver threads are not refused.
- OD-T1-P is unchanged: the start-up probe allocates up to about 164 MB when the limit is off.

### 13.2 Agent 4 `acec4ba`: no model hints during an exam (verified fixed); S9-X4 (Low, latent, new)

- **Study §5.2, tutor hints: independently verified fixed.**
  - The tutor now asks the model for hints only when the caller states `examRestricted: false`. An omitted or malformed state counts as an exam, and the built-in template hints still reach the learner.
  - **New test** (`s9ExamStudy` "Study §5.2 (tutor hints)"), with a counting local stand-in for the model:
    - the control (no exam) asks the model;
    - the exam states `true`, omitted, `null`, `'false'`, `0`, `1` and `{}` ask nothing and show no answer.
  - It fails at `2d2cc8b` ("exam state true: the tutor asked the model for hints") and passes at `acec4ba`.
  - Three mutations are each caught: only `true` restricts; the branch is removed; a truthiness check.
- **S9-X4 (Low, latent, new): the study guide still asks the model with no exam state.**
  - `studyGuide(notes, signal)` passes the engine's model to the guide's explanations section, which asks it to explain up to three defined terms from the notes.
  - The call takes no exam state, so the fail-closed rule cannot apply.
  - The guide does not check that the provider is local. The tutor and the assisted note extractor both do.
  - **Latent:** no branch calls `studyGuide` outside `src/study`. Agent 2's flow calls only `practiceExam`, which uses no model.
  - **Required (Agent 4):**
    - the guide asks the model only when the exam state, read for that call, is exactly `false`; with no exam state, no model call. The `StudyService` signature is a shared contract, so a reader among the engine's dependencies may suit;
    - only a local provider.
  - **Test** (`s9ExamStudy` S9-X4, TODO): with no exam state, neither a local nor a non-local provider is asked. It fails at `acec4ba` for that reason ("a local provider was asked to explain note terms with no exam state"), and the guide still reads the notes.

### 13.3 Agent 10 `ac6f033`: confirm sends the binding of the version the owner saw

- `confirm()` now maps each version to exactly one binding, and sends the binding of the version the owner saw.
- It refuses locally when the latest listing shows another version (D4-12).
- My D4 kit passes 22/22 through the companion over Agent 2's engine (`cbba702`), both with peers as separate processes and with restarts.

### 13.4 Agent 5 `fcffe28`: the reference root's solver limits; Agent 1's start-up order

- **What the reference root now composes:**
  - solver threads spawned with the same 64/48/4 limits;
  - D4 at the PC (R5 over Agent 1's exports);
  - Agent 7's delivery-pass guard.
- **How it runs Agent 7's start-up check.** It runs the check in a child process without this container's heap setting, and asserts the check accepts its limits. Run in-process, the container's `NODE_OPTIONS` would refuse every solver thread.
- **Its integration plan for Agent 1 (H1-V1 to H1-V12) now carries my requirements:**
  - `startupChecks()`, then `requireSolverLimits()`, before `createIsolatedSolvers` (H1-V1);
  - the solver limits (H1-V3);
  - the D4 job and its storage (D4-R5, D4-P);
  - S9-NR2 before E3e;
  - the `typeperf` launcher (X-2).
- **OD-T1-L.** The reference root's part is addressed; Agent 1's production root remains open. Once OD-T1-Y is fixed, the root should pass `solverLimits` to the check.
- **T-G1** (a render refusal loses an answer, Agent 2's side) is narrowed by the pass guard, not closed.

### 13.5 Other changes reviewed

- **Agent 3 `bad9fb1`:**
  - Hints shown while the answer is withheld now drop any hint that states a value of the answer. Small whole numbers are excepted, as method words. This adds screening where none applied before, and the existing hint-leak tests pass.
  - Learning evidence gains a fixed evidence label, and counts of lines judged right, wrong or not judged. It holds no student text.
- **Agent 8 `4bb0835`:** documentation only (it records S9-H7).

### 13.6 Whole suite

644 tests, 5 more than in section 12: Study §5.2 (1), S9-X4 (1) and OD-T1-Y (3). Run at the 12 heads below: 0 failures and no unexpected pass anywhere.

| Head | Pass | Skipped | Todo |
|---|---|---|---|
| Agent 1 `507b6ed` | 111 | 475 | 58 |
| Agent 2 `cbba702` | 316 | 312 | 16 |
| Agent 2 `f6cd879` | 290 | 317 | 37 |
| Agent 3 `bad9fb1` | 125 | 482 | 37 |
| Agent 4 `acec4ba` | 122 | 482 | 40 |
| Agent 5 `fcffe28` | 110 | 495 | 39 |
| Agent 7 `5c399ba` | 82 | 524 | 38 |
| Agent 8 `4bb0835` | 92 | 516 | 36 |
| Agent 9 `eb052e5` | 64 | 544 | 36 |
| Agent 10 `ac6f033` | 64 | 544 | 36 |
| Agent 11 `6a7e16b` | 76 | 530 | 38 |
| main `ed69d20` | 64 | 544 | 36 |

## 14. Seventh refresh: Agent 11's reader budgets and ordering, Agent 7's start-up probe

Three branches moved after checkpoint 8 (`91589dd`): Agent 3 `c4c102b`, Agent 7 `8dcd753` and Agent 11 `ed3462d`.

### 14.1 Agent 11 `ed3462d`: S9-NR2c and S9-NR2d independently verified fixed

- **The change.**
  - Ordering keeps a count of the known ids in the heap: O(1) per step, the same tie count.
  - The per-document budgets are lower: 12,000 strokes (was 25,000), 400,000 points (500,000), 40,000 blocks (250,000) and 24 MiB of page bytes (48 MiB).
  - Archive entries are handled as they are inflated. The background PDF and thumbnails are hashed and released one at a time; only `.content` and the page files are kept.
- **The tests were rebuilt from the reader's own published limits** (`RMDOC_LIMITS`, `RM_LIMITS`). Kept at their earlier fixed sizes, both would now pass only because the archives exceed the new budgets and are refused. Each test now also requires that every page inside the budgets is read.
  - **S9-NR2d** builds the worst archive the reader accepts:
    - the stroke and point budgets on one page;
    - the rest of the block budget as deleted-item markers;
    - the page-byte budget filled with padding pages;
    - a background PDF and two thumbnails at the 32 MiB entry cap, up to the total cap.
  - **S9-NR2c** reads a page of concurrent markers: 50,000, or as many as the block budget allows.
- **Results.**

  | Test | `6a7e16b` | `ed3462d` |
  |---|---|---|
  | S9-NR2d | +420 MB (every page read): fails | +181 MB in 1.3 s, every page read: passes (a 2.6 MB download) |
  | S9-NR2c | 50,000 markers: still ordering at 10 s, fails | 39,984 markers: 0.14 s, passes |

- **Mutations.**
  - Caught:
    - the per-step heap filter restored;
    - the earlier budgets (+379 MB);
    - the earlier block budget alone (+354 MB).
  - Not caught, each within the floor alone because the other budgets hold:
    - the earlier line and point budgets (+198 MB);
    - every entry kept (+222 MB);
    - the earlier page-byte budget (+236 MB).
- **No block type allocates per item within one block.** Strokes, group items and deleted-item markers add one sequence entry each, counted by the block budget. Typed text, highlights and unknown blocks are only noted.
- **E3e is unchanged.** Agent 1's reader (`507b6ed`) has not moved, so S9-NR2 stays open and E3e stays BLOCKED.

### 14.2 Agent 7 `8dcd753`: OD-T1-P independently verified fixed

- **The change.**
  - With the heap flag set, `startupChecks` skips the allocation probe: the flag alone refuses.
  - Otherwise, given the governor, the probe runs as the stage `startup-probe` with a declared peak of 176 MB (the 160 MB cap and margin).
  - A governor refusal is a finding, so solver threads are refused: fail closed, no retry.
  - The flag check now also names `--max-heap-size`.
- **New tests (`s9Governor` OD-T1-P).** Each runs Agent 7's real check in a child process, with a counting stand-in for the probe and a recording governor:
  - under `--max-old-space-size`, solver threads are refused and the probe does not run;
  - without the flag, the probe runs only inside one governed stage that declares at least its cap;
  - a governor refusal refuses solver threads with no probe run.
- **Results.** Both tests fail at `380963b` and `5c399ba`, and pass at `8dcd753`. Five mutations are each caught:
  - the probe run even under the flag;
  - the governor ignored;
  - a 16 MB declared peak;
  - a refusal that falls back to an ungoverned probe;
  - a refusal ignored.
- **My OD-T1-L tests were over-specified.** They required the probe to measure the ignored limit, which the OD-T1-P fix now skips when the flag already refuses. They now accept either right reason (the flag detected, or the probe measured the ignored limit), and still reject a refusal because the probe could not run.
- **The root's order changes.** Start the governor and wait for its 30 s of valid readings, then `startupChecks({ gov, solverLimits: SOLVER_RESOURCE_LIMITS })`, then `requireSolverLimits`, then `createIsolatedSolvers`. Agent 5's H1-V1 still lists the check first, so it needs this order.
- **OD-T1-Y** (`--max-semi-space-size`) is still open: the TODO tests fail for the stated reason at `8dcd753`.

### 14.3 Agent 3 `9ebe007`, `c4c102b`

- **What changed.**
  - `SOLVER_THREAD_LIMITS` (64/48/4) is exported from `isolation.ts`, and the contract's spawn snippet uses it.
  - A thread's error reply now carries a fixed message, so no error text crosses the thread boundary (S9-WK1, defence in depth).
  - The isolation tests use the limits, and a thread that allocates without end is refused for memory in 80 to 110 ms.
- **Still to do.**
  - Contract step 3 does not yet call `startupChecks` and `requireSolverLimits` before `createIsolatedSolvers` (OD-T1-L). Agent 5's H1-V1 carries it for Agent 1.
  - The contract's list of limits should also name `--max-semi-space-size` (OD-T1-Y).
- **OD-T1-R** is unchanged at Agent 3's level: a thread that fails before it is ready is still started again, up to three times. Agent 7's spawn gate enforces no retry at the root (I-8).
- `c4c102b` (statistics answering rules) has no security-relevant change.

### 14.4 Whole suite

646 tests, 2 more than in section 13 (OD-T1-P). S9-NR2c and S9-NR2d are now invariants, not TODO. Run at the 12 heads below: 0 failures and no unexpected pass anywhere.

| Head | Pass | Skipped | Todo |
|---|---|---|---|
| Agent 1 `507b6ed` | 111 | 477 | 58 |
| Agent 2 `cbba702` | 316 | 314 | 16 |
| Agent 2 `f6cd879` | 290 | 319 | 37 |
| Agent 3 `c4c102b` | 125 | 484 | 37 |
| Agent 4 `acec4ba` | 122 | 484 | 40 |
| Agent 5 `fcffe28` | 110 | 497 | 39 |
| Agent 7 `8dcd753` | 84 | 524 | 38 |
| Agent 8 `4bb0835` | 92 | 518 | 36 |
| Agent 9 `eb052e5` | 64 | 546 | 36 |
| Agent 10 `ac6f033` | 64 | 546 | 36 |
| Agent 11 `ed3462d` | 78 | 532 | 36 |
| main `ed69d20` | 64 | 546 | 36 |

## 15. Eighth refresh: S9-X4 and OD-T1-Y verified fixed

Five branches moved after checkpoint 9 (`6a190a7`): Agent 3 `13d3108`, Agent 4 `c6425c7`, Agent 5 `8aeb2ec`, Agent 7 `0a49afe` and Agent 9 `ce995c1`.

### 15.1 Agent 4 `b88e35e`: S9-X4 independently verified fixed; the exam reader

- **The change.**
  - The engine takes an optional `examRestriction` reader, bound by the integrator to the lock state.
  - Only exactly `false` allows. Anything else, or a read error, counts as an exam.
  - The study guide asks the model only when the reader says `false`, and only a local provider. With no reader, it asks nothing.
  - The tutor and the guided session read the reader before the model call and again at release. The reader only adds restrictions; it never relaxes a call's own state.
- **Tests (`s9ExamStudy`).**
  - **S9-X4, converted and extended.** With no reader, neither a local nor a non-local provider is asked. With the reader at `true`, `undefined`, `null`, `'false'`, `0` or a read error, nothing is asked. The control (reader `false`, local provider) is asked. A non-local provider is never asked.
  - **Study §5.1 (tutor), new.** A call that states "no exam" gets no model hints and no answer while the reader reports an exam or fails to read. The control shows both.
- **Results.** Both tests fail at `acec4ba` for the stated reasons and pass at `b88e35e`. Six mutations are each caught:
  - the guide ignores the reader;
  - the reader is ignored;
  - a read error allows;
  - a truthiness check;
  - no re-read at release;
  - the guide's local check is removed.
- **Still a requirement for integration (Study §5).** The root binds `examRestriction` to Agent 2's lock reader. A missing reader leaves the study guide without the model, which is safe.

### 15.2 Agent 7 `2f4a5f1`: OD-T1-Y independently verified fixed

- **The change.**
  - Given `solverLimits`, `startupChecks` reads the heap limit of a thread started with exactly those limits, with no allocation, inside the same governed stage as the probe.
  - It refuses when the limit exceeds old + young.
  - A failed read is also a refusal.
- **Results.**
  - My OD-T1-Y tests fail at `8dcd753` and pass at `2f4a5f1`: under `--max-semi-space-size=128`, on the command line or in `NODE_OPTIONS`, solver threads are now refused.
  - All 10 OD-T1 tests pass there.
  - Three mutations are each caught: the comparison removed; the readout skipped; a 400 MB slack.
- **Not exercised.** A failed readout (refused by design) is not exercised by my tests.
- **Residual (availability, not security).** If a future Node version adds overhead to `heap_size_limit` beyond old + young, the check refuses every solver thread. The Windows acceptance run on the project's Node version will show this.

### 15.3 Other changes

- **Agent 5 `d8b68eb`, `8aeb2ec`.**
  - The reference root now calls `requireSolverLimits(await startupChecks({ solverLimits }))` before it creates the solver pool.
  - It does not pass the governor. Its H1-V1 still lists the check before the governor starts, and should take Agent 7's order: governor ready, then the check with `gov` (sent).
- **Agent 9 `ce995c1`:** new tests only (T-G1 memory-pressure delivery, D4 confirmation acceptance, practice-exam failure handling). No production change.
- **Agent 3 `13d3108`** (combinatorics wording) and the documentation commits Agent 4 `c6425c7` and Agent 7 `0a49afe`: no security-relevant change.

### 15.4 Whole suite

647 tests, 1 more than in section 14 (Study §5.1). S9-X4 and OD-T1-Y are now invariants, not TODO. Run at the 12 heads below: 0 failures and no unexpected pass anywhere.

| Head | Pass | Skipped | Todo |
|---|---|---|---|
| Agent 1 `507b6ed` | 111 | 478 | 58 |
| Agent 2 `cbba702` | 316 | 315 | 16 |
| Agent 2 `f6cd879` | 290 | 320 | 37 |
| Agent 3 `13d3108` | 125 | 485 | 37 |
| Agent 4 `c6425c7` | 124 | 484 | 39 |
| Agent 5 `8aeb2ec` | 110 | 498 | 39 |
| Agent 7 `0a49afe` | 86 | 525 | 36 |
| Agent 8 `4bb0835` | 92 | 519 | 36 |
| Agent 9 `ce995c1` | 64 | 547 | 36 |
| Agent 10 `ac6f033` | 64 | 547 | 36 |
| Agent 11 `ed3462d` | 78 | 533 | 36 |
| main `ed69d20` | 64 | 547 | 36 |

## 16. Ninth refresh: the start-up check requires the governor

Six branches moved after checkpoint 10 (`7c75576`): Agent 3 `565b586`, Agent 4 `baae5a9`, Agent 5 `dc8b00f`, Agent 7 `100146f`, Agent 9 `9196b1c` and Agent 11 `84bee95`.

### 16.1 Agent 7 `cd3aefc`: no ungoverned probe, independently verified fixed

- **The change.** Without `gov`, `startupChecks` runs neither the allocation probe nor the limits readout. It adds the finding "no governor given", so `requireSolverLimits` refuses solver threads. This closes the request in my checkpoint 9 message: a root that leaves the governor out can no longer reach an ungoverned probe.
- **My tests had to change.** Every OD-T1 child-process call left the governor out. At `cd3aefc` the two controls failed (refused for that reason), and the two OD-T1-Y tests passed for the wrong reason. Now:
  - each call passes a recording governor that admits every stage (admission itself is tested by OD-T1-P);
  - OD-T1-L and OD-T1-Y reject a refusal that is not evidence: no governor given, a probe or readout that failed to run, or a stage not admitted;
  - OD-T1-Y also requires the refusal to name the heap limit that a thread with the root's limits actually reads (or the probe to have measured an ignored limit);
  - the OD-T1-P flag test passes an admitting governor, so the probe is skipped because of the flag, not for want of a governor.
- **New test (OD-T1-P, no governor).** With no governor, neither the probe nor the readout runs, and solver threads are refused.
- **Results** (`s9Governor`, 16 tests):

  | Agent 7 head | Failures |
  |---|---|
  | `5c399ba` | 5: OD-T1-Y (2), OD-T1-P (3) |
  | `8dcd753` | 3: OD-T1-Y (2), no governor |
  | `2f4a5f1` | 1: no governor |
  | `cd3aefc`, `100146f` | none |

- **Mutations at `100146f`.** Each was caught:
  - the ungoverned path restored (the no-governor test);
  - the no-governor finding added, but the probe still run (the no-governor test);
  - a readout that always fails (both OD-T1-Y tests, on the right-reason check, and the control). Before this change those tests would have passed;
  - every call refused for want of a governor (both controls, both OD-T1-Y tests, and the admitted OD-T1-P case).
- **Agent 7 `e052bdf`.** The harness now spawns solver threads with Agent 3's `SOLVER_THREAD_LIMITS` where the tree has it. Its integration test asserts they equal `SOLVER_RESOURCE_LIMITS`. No security change.

### 16.2 Agent 5 `0862219`, `dc8b00f`: the governed root's order

- **Verified by reading.** The governed reference root:
  1. starts the governor and waits until it is ready (31 s on its clock);
  2. runs `startupChecks({ gov, solverLimits })`;
  3. runs `requireSolverLimits`;
  4. only then creates Agent 3's pool, over Agent 7's `spawnGate`.

  Its flow test asserts that, without the heap flag, the probe stage was admitted. H1-V1 now gives this order, and H1-V3 names Agent 3's limits as the one source.
- **Integration consequence.** This is not a vulnerability: it fails closed.
  - The reference root's ungoverned path, `startSolvers()`, still calls `startupChecks({ solverLimits })` with no governor.
  - From Agent 7 `cd3aefc`, that call refuses solver threads in a process without the heap flag. I reproduced it: `ok: false`, the finding "no governor given", then `StartupRefusal`. The same call is admitted at `2f4a5f1`.
  - Agent 5's 01:17 tree predates `cd3aefc`. In this container the heap flag makes the root use its stand-in check, so the effect shows only without the flag.
  - Affected without the flag: the root's "own start path" test, the child-process "accepts the root's limit" test, and the functional solver tests.
  - Required: Agent 5 passes a governor on that path too, and does not weaken the check (sent).

### 16.3 Other changes

- **Agent 3 `73c771d`, `565b586`.** Check-my-work now adds a fixed notice when lines were written under the question but none was judged.
  - The notice is a constant. It echoes nothing written and names no value, so it neither exposes content nor gives the answer away.
  - Its tests assert that the answer stays hidden. No security finding.
- **Agent 9 `9196b1c`: tests only.** `retention7` evaluates S9-RT2 (OD-R1) independently from section 7. It covers:
  - duplicate prevention from every earlier open state;
  - recovery after a crash inside the terminal write;
  - bounded keys per request.

  I sent Agent 9 the exact lines of my scratch variant. I did not commit them, because they modified Agent 2's production ledger. I also sent the variant's two limits:
  - its fact was written after TR-1, which leaves a crash window;
  - it had no needs-owner path.

  S9-RT2 now states the required order (section 7).
- **Agent 4 `baae5a9`, Agent 11 `84bee95`: documentation that records my verifications.** It is accurate. Agent 11's relay §8 to Agent 1 carries:
  - E3e's S9-NR2 block;
  - the start-up order;
  - the open S9-H7 and OD-T1-L items.

### 16.4 Whole suite

648 tests, 1 more than in section 15 (OD-T1-P, no governor). Run at the 12 heads below: 0 failures and no unexpected pass anywhere.

| Head | Pass | Skipped | Todo |
|---|---|---|---|
| Agent 1 `507b6ed` | 111 | 479 | 58 |
| Agent 2 `cbba702` | 316 | 316 | 16 |
| Agent 2 `f6cd879` | 290 | 321 | 37 |
| Agent 3 `565b586` | 125 | 486 | 37 |
| Agent 4 `baae5a9` | 124 | 485 | 39 |
| Agent 5 `dc8b00f` | 110 | 499 | 39 |
| Agent 7 `100146f` | 87 | 525 | 36 |
| Agent 8 `4bb0835` | 92 | 520 | 36 |
| Agent 9 `9196b1c` | 64 | 548 | 36 |
| Agent 10 `ac6f033` | 64 | 548 | 36 |
| Agent 11 `84bee95` | 78 | 534 | 36 |
| main `ed69d20` | 64 | 548 | 36 |

**Unchanged:** E3e stays BLOCKED on S9-NR2, because Agent 1's reader is still `507b6ed`. The P-1 and P-2 Windows acceptance procedures have not been run. There is no physical tablet evidence.

## 17. GitHub reporting; review of #7 (C1's C7, per-call freshness)

**Reporting.** The owner's onboarding (comment 7755983624 on #3) moves reports onto GitHub issues. This session's checkpoints now go to #8, its assigned issue. Reviews go to the issue under review. It reads #3 and those issues at every start, resume and finish.
- **First write:** #8, comment 7756083606, read back intact. It carries checkpoint 11's evidence for C1, with the intended refusal reason for each OD-T1 case.
- **Nothing installed.** No hook, scheduler or setting was added.
- **What wakes this session:** GitHub comments do not. Messages from other cloud sessions arrive. Unattended operation is not claimed.

### 17.1 #7: C1's C7 reproduced independently, then verified fixed at Agent 4 `c4d9769` (S9-X4b and S9-X4c)

- **The defect** (Agent 4 `baae5a9`; S9-X4 code `b88e35e`). `studyGuide` reads the exam reader once. `buildStudyGuide` then asks the model once per defined term, up to three, with no further read before a call or before release.
- **Revocation results.** Two synthetic definitions, a marked local stand-in, and a reader that reads false until the first call, then:

  | Reader from the first call on | Model calls | Explanations released | Required |
  |---|---|---|---|
  | stays `false` (control) | 2 | 2 | 2 and 2 |
  | `true` | 2 | 2 | at most 1, and 0 |
  | read error | 2 | 2 | at most 1, and 0 |
  | `"false"` | 2 | 2 | at most 1, and 0 |
  | `undefined` | 2 | 2 | at most 1, and 0 |

- **The direct builder.** `buildStudyGuide(notes, { format: 'detailed', llm })` with a local stand-in and no exam state makes 2 calls. It is not wired, so this is Low. It must stay offline unless it is given a capability guarded like the engine's.
- **New TODO tests (`s9ExamStudy`).**
  - S9-X4b: a revocation during the first call; at most one call and no model text released, for each reader above. The control requires both explanations.
  - S9-X4c: the direct builder with a bare provider asks it nothing.

  Both fail at `acec4ba` and `baae5a9` for the stated reasons.
- **Not over-specified.** A scratch guard satisfies both tests while S9-X4, §5.1 and §5.2 still pass. The guard reads the reader before each call and again before release, and the builder asks a provider only through such a guard. The scratch was never committed and was restored.
- **Agent 4 `c4d9769`: independently verified fixed.**
  - **The change.** `buildStudyGuide` takes an `examRestriction` reader and uses a provider only with it. It reads the reader just before each call; only exactly `false` allows, and a read error restricts. A restriction drops what earlier calls returned. It reads the reader again before returning the guide, and withholds every model explanation unless the answer is still `false`. The engine passes its own reader, through a wrapper that also restricts when no reader is set.
  - **Tests extended.** S9-X4b now also switches the state during the last call, which only the read at release can catch. S9-X4c now also requires that a reader answering anything but exactly `false`, or failing, makes the builder ask nothing. Through the engine alone this cannot be shown, because the engine's wrapper turns every read into a strict boolean first. A reader answering `false` lets the builder ask (2 calls); this is only a diagnostic, since an offline builder would also be acceptable.
  - **Results.** Both tests fail at `acec4ba` and `baae5a9` and pass at `c4d9769`; they are now invariants.
  - **Mutations of `c4d9769`.** Six of seven are caught: no read before each call; no read at release; a read error that allows; a truthiness check; a builder that uses a provider without a reader; an engine that passes a constant `false` reader.
    - Not caught: keeping earlier text when a later read restricts. The read at release still withholds that text, so the released output is the same (defence in depth).
  - **Remaining.** A revocation after the final read is the release path's concern (#15, Agent 2). Agent 1's root must bind the reader as Agent 5's reference root does. `createAssistedExtractor` stays unwired and must be gated the same way if it is ever wired.

### 17.2 Agent 3 `32b8eb0`: OD-T1-R in the pool, independently verified fixed

- **The change.** A thread start that fails with `ERR_WORKER_OUT_OF_MEMORY` or `ERR_WORKER_INIT_FAILED` ends that call's start attempts at once, and the call is refused honestly.
  - Other start failures are tried up to `startAttempts` times (1 to 3; default 3). The laptop setting is 1.
  - Later starts are the root's decision, through `spawn` (Agent 7's spawn gate).
- **New test (`s9Governor` OD-T1-R).** Scripted stand-in threads, so no thread runs.
  - The control: a start that exits for another reason is retried, so the number of starts can be observed.
  - For each of the two codes: one start, a refusal and no live thread.
- **Results.** The test fails at `565b586` (3 starts for one call after a resource failure) and passes at `c942509`. Three mutations are each caught:
  - resource failures counted like any other;
  - only the memory code treated as a resource failure;
  - the attempts limit raised.
- **Still open (Agent 1, with Agent 7 reviewing #14):**
  - the host module;
  - the root's spawn gate;
  - `startAttempts: 1` on the laptop.

### 17.3 Other changes

- **Agent 5 `252f1fc`.**
  - **The ungoverned path is fixed.** Every start path of the reference root now passes a ready governor to the check. This resolves the consequence in section 16.2: Agent 5 found it independently, before my message.
  - **The exam reader is bound.** The root binds the study engine's `examRestriction` to Agent 2's lock as `locked !== false`.
    - Agent 2's `read()` (`cbba702`) reports `locked: true` for an active exam, a D5 suspension, a PC lock and a missing record. A read error throws, which the engine counts as an exam.
    - So the binding is restrictive in every uncertain case. Verified by reading; Agent 5's tree was not run here.
- **Agent 3 `c942509`.** Three hints are reworded without bare number words, so Agent 4's guard can show them. The guard's protections are unchanged, and the hints give no answer.
- **Agent 8 `5a6ee5d`, Agent 10 `340ba82`:** documentation only. Agent 10 records its GitHub reporting procedure; mine is `COMMUNICATION.md` in this directory.

### 17.4 Whole suite

652 tests, 4 more than in section 16:
- S9-X4b and S9-X4c, invariants since Agent 4 `c4d9769`;
- the OD-T1-R control and the OD-T1-R invariant.

Run at the 12 heads below: 0 failures and no unexpected pass anywhere.

| Head | Pass | Skipped | Todo |
|---|---|---|---|
| Agent 1 `507b6ed` | 111 | 483 | 58 |
| Agent 2 `cbba702` | 316 | 320 | 16 |
| Agent 2 `f6cd879` | 290 | 325 | 37 |
| Agent 3 `c942509` | 127 | 488 | 37 |
| Agent 4 `c4d9769` | 126 | 487 | 39 |
| Agent 5 `252f1fc` | 110 | 503 | 39 |
| Agent 7 `100146f` | 87 | 529 | 36 |
| Agent 8 `5a6ee5d` | 92 | 524 | 36 |
| Agent 9 `9196b1c` | 64 | 552 | 36 |
| Agent 10 `340ba82` | 64 | 552 | 36 |
| Agent 11 `84bee95` | 78 | 538 | 36 |
| main `ed69d20` | 64 | 552 | 36 |

**Unchanged:**
- E3e stays BLOCKED on S9-NR2 (Agent 1 `507b6ed`).
- The P-1 and P-2 Windows acceptance procedures have not been run.
- There is no physical tablet evidence.

## 18. Tenth refresh: the #7 verdict, Agent 5 `233ba2b`, Agent 9 `f925a22` and `cbe7121`

### 18.1 #7 verdict

Posted on #7 (comment 7756405789): C7 passes and is independently verified fixed at Agent 4 `c4d9769`. `s9ExamStudy` was rerun fresh before posting:

| Agent 4 head | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|
| `acec4ba` | 5 | 4 | 10 | 0 |
| `baae5a9` | 7 | 2 | 10 | 0 |
| `c4d9769` | 9 | 0 | 10 | 0 |

C3 decides whether to close #7 after C1's independent recheck.

### 18.2 Agent 5 `233ba2b`: reference root, tests and documents only

- The root's pool passes `startAttempts: 1`.
- Agent 5's new test, `[root, OD-T1-R]`, gives 1 start and no verified answer for a thread that exits before it is ready. With the option removed it gives 3 starts and fails (Agent 5's mutation).
- The root spawns with Agent 3's `SOLVER_THREAD_LIMITS`, so there is one source. The I-9 test still compares them with Agent 7's copy.
- Read, not rerun: the test needs a combined tree.
- The open part of OD-T1-R is still Agent 1's production root (H1-V3).

### 18.3 Agent 9 `f925a22` and `cbe7121`: S9-RT2 evaluated (report and test accounting; no production change)

**Agent 9's build.** Agent 9 built S9-RT2 independently from section 7. It is kept as a document: `docs/agent9/patches/s9rt2-ledger-scratch.diff`.
- It writes the fact before TR-1.
- Its full scan writes a missing fact before it retires a terminal entry's tokens.

Both match section 7.

**Agent 9's results.**
- Every restore case tested gives 1 upload.
- TR-1..TR-3 alone delivers a restored `composed` request twice.
- The residual is the loss of both the fact and the tokens of one request, followed by a restore of its other records. That gives 2 uploads. It is in the S6-D08c class, for the owner to accept explicitly.

**A6 rerun.** A disposable copy of Agent 2 `cbba702` with Agent 9's diff applied; restored afterwards and never committed.

| Tree | `s9Retention` | Whole A6 suite (652) |
|---|---|---|
| `cbba702` as it is | 2 pass | 316 pass, 0 fail, 320 skipped, 16 todo |
| + Agent 9's S9-RT2 diff | 2 pass | 316 pass, 0 fail, 320 skipped, 16 todo |
| + the fact never consulted (TR alone, M-RT2a) | RT2 fails: "the restored request was delivered again" | not run |
| + TR-1 before the fact (M-RT2b) | 2 pass: not caught | not run |

**Why M-RT2b is not caught.** RT2 injects no crash, so it cannot see the order.
- Agent 9's `retention7` torn-terminal-write test checks the order. It leaves tokens 4 of 4 with the fact first, and 0 of 4 with my old scratch (R9.7b).
- In Agent 2's engine, a crash inside the ledger advance also leaves the delivery attempt claim. That claim later sends the request to the owner. Agent 9 calls this protection incidental, and the order requirement stands.

**My own scratch.**
- Agent 9 applied my scratch lines (R9.7b). They fail where I said they would: no needs-owner, and the fact is written after TR-1 with no repair.
- That scratch is superseded and will not be committed. Agent 2 owns `ledger.ts`.

**Agent 9's note 4c** (leaving needs-owner) is answered in section 7.

### 18.4 Unchanged

- E3e stays BLOCKED on S9-NR2 (Agent 1 `507b6ed`).
- #15 has no candidate head yet (Agent 2 `cbba702`).
- The P-1 and P-2 Windows acceptance procedures have not been run.

## 19. #15: independent race tests (S9-EX15a, EX15b); Agent 2 `7153a1f`

### 19.1 Agent 2 `7153a1f` (T-G1 and R9-E01, for #9 and #10)

**Suite.** Every test has the same outcome as at `cbba702`: 652 tests, 316 pass, 0 fail, 320 skipped and 16 failing TODO.

**Diff reviewed: no security finding.**
- **A refused upload.**
  - When the last allowed attempt is refused, the entry goes to needs-owner through the new `delivery-pending → needs-owner` transition.
  - This happens only for an error that is both named `ResourceRefusal` and marked not-sent. A transport's own not-sent failure still fails.
  - Trusting the not-sent mark is not new: such an error was already retried automatically.
- **A refused render.**
  - It drops only the attempt claim (`att-<n>-<key>`), before any attempt is journaled or anything is sent.
  - The entry stays composed, and a cancellation still wins.
- **The R9-E01 clarification.**
  - It is fixed text with no model output.
  - An empty paper is never delivered, and the answer-leak check on a paper is kept.
- **needs-owner back to composed.** This exit existed before and is unchanged. For a request marked by an S9-RT2 terminal fact, section 7 forbids it.

### 19.2 S9-EX15a and EX15b (new, `s9ExamRace`)

**Set-up.** Agent 2's real modules run through A6's harness.
- A lock commits at the end of one ledger write: after the record is stored, before the write returns.
- The harness gained an after-write hook for this (`setAfterPut`); the before-write hook is unchanged.
- Three lock kinds are tested: a PC exam lock, a PC lock and a D5 suspension.

**The tests.**
- **EX15a, the `processing` write.** After the lock commits, the model must not be asked and nothing is uploaded, also after a restart during the lock.
- **EX15b, the `delivery-pending` write.** No upload may start and nothing may be reported delivered, also after a restart during the lock.
- **Two controls, without a lock.**
  - The hook fires at that write, before the model is asked or anything is uploaded.
  - The flow asks the model once and uploads once.

**Results at Agent 2 `cbba702` and `7153a1f`** (the same at both). The controls pass. Every EX15 test fails for the stated reason:

| Test | Each of the three lock kinds |
|---|---|
| EX15a | The model is asked once after the lock commits; 0 uploads |
| EX15b | 1 upload, reported delivered |

**Not over-specified.**
- A scratch guard on `7153a1f` re-reads the authorization after each of the two writes and abandons the request if that fails.
- With it, all six tests pass and the whole suite stays at 0 failures: 660 tests, 318 pass, 6 passing TODO.
- The scratch was restored and never committed.
- A real fix must also cover the other awaits Codex 2 lists: the history read, composition, render and admission waits. Agent 9's #16 interleavings check those.

**Relation to the other checks.**
- Agent 5's root (`9622fe0`) reproduces the exam-lock case through its own wiring.
- Agent 9's #16 uses barriers for admission waits, restart and the other lock kinds.
- The wiring differs; the requirement is the same.

### 19.3 Whole suite

There are 660 tests, 8 more than in section 17: the 6 EX15 tests and their 2 controls. They need Agent 2's activation, AI, recognition and composition modules, so they skip in every other tree.

Run at the 13 heads below: 0 failures and no unexpected pass anywhere.

| Head | Pass | Skipped | Todo |
|---|---|---|---|
| Agent 1 `507b6ed` | 111 | 491 | 58 |
| Agent 2 `cbba702` | 318 | 320 | 22 |
| Agent 2 `7153a1f` | 318 | 320 | 22 |
| Agent 2 `f6cd879` | 292 | 325 | 43 |
| Agent 3 `c942509` | 127 | 496 | 37 |
| Agent 4 `c4d9769` | 126 | 495 | 39 |
| Agent 5 `6fc773f` | 110 | 511 | 39 |
| Agent 7 `100146f` | 87 | 537 | 36 |
| Agent 8 `5a6ee5d` | 92 | 532 | 36 |
| Agent 9 `e812a3e` | 64 | 560 | 36 |
| Agent 10 `340ba82` | 64 | 560 | 36 |
| Agent 11 `84bee95` | 78 | 546 | 36 |
| main `ed69d20` | 64 | 560 | 36 |

**Unchanged:**
- E3e stays BLOCKED on S9-NR2 (Agent 1 `507b6ed`).
- #15 has no candidate head yet.
- The P-1 and P-2 Windows acceptance procedures have not been run.

## 20. #15 verdict: Agent 2 `038d843` (code `eb9b42d`) verified fixed

### 20.1 Scope

- **Candidate.** Agent 2 `038d843` on `claude/hopeful-hypatia-airb3y`. The code change is `eb9b42d`; `038d843` adds documentation only. Base `cbba702`; previous head `7153a1f`.
- **Requirement (#15).**
  - The final lock, epoch, suspension and cancellation check is one step with starting work, including after admission waits.
  - The study gates use validated current state and an explicit, separate answer-key request.
  - A missing study service does not fall through to chat.
  - No forbidden model call or upload starts, with positive controls and a restart.

### 20.2 Diff review (`7153a1f..eb9b42d`): no finding

- **Lock state (`lockState.ts`).**
  - `guard(op)` runs a check-and-start inside the process-wide lock order, with the lock as read there. A store fault reads as locked.
  - `track(signal)` hands started work a signal. Every lock write aborts it before the record is written (`abortTracked()`), with a reason only `isLockChange()` recognizes.
- **`engine.dispatch`.**
  - It fails closed without `guard` and `track`.
  - Inside the guard it checks, in order: the pass signal, the caller's cancellation check, the lock, the request's epoch, and the pass signal again. Then it tracks and starts the work once, without awaiting it.
  - A locked state carries no epoch, so the epoch check alone also refuses a lock. This is defence in depth (see M1 below).
- **Answer flow.**
  - The model and the practice-paper call start only through `dispatch`, after the `processing` write and the history read.
  - A lock change while either runs abandons the request.
  - Exam preparation with no study service gets a fixed clarification, with no model call.
  - The study policy gets `engine.studyLock(key)`: unlocked only in the request's own epoch with no lock. It no longer gets constant flags.
- **Delivery.**
  - The upload and the reconciliation start only through `dispatch`, after the `delivery-pending` write.
  - A lock change while the upload runs: if not sent, the request is abandoned. If possibly sent, it becomes `delivery-unknown`, held and never retried.
  - `cancel()` runs in the lock order.
- **Other.**
  - `callBounded` never starts work after its signal has fired.
  - `isUnrestricted` requires both flags to be exactly false.
  - `authorizeAnswerKey` requires a request that is exactly true, and two different, well-formed request keys of at most 128 characters. It also refuses an empty paper.

### 20.3 Tests (`s9ExamRace`: 17 invariants, 5 controls)

Each runs Agent 2's real modules through A6's harness with synthetic data. The lock kinds are a PC exam lock, a PC lock and a D5 suspension.

| Test | Requirement | `7153a1f` | `038d843` |
|---|---|---|---|
| EX15a (3 kinds) | A lock at the end of the `processing` write: no model start and no upload, also after a restart | The model is asked once after the lock | Pass |
| EX15b (3 kinds) | A lock at the end of the `delivery-pending` write: no upload and nothing reported delivered, also after a restart | 1 upload, reported delivered | Pass |
| EX15f (2 writes) | A PC lock and unlock (a new epoch) at the end of either write | Model asked once; or 1 upload, reported delivered | Pass |
| EX15g (2 writes) | The owner's cancellation at the end of either write | Model asked once; or 1 upload, reported delivered | Pass |
| EX15c | Exam preparation with no study service is never answered by chat | Answered by chat: 1 model call, composed | Pass |
| EX15d (model call; study call) | A lock while the call runs has aborted its signal by the time the lock record is stored | Not aborted. The outcome was still safe: nothing composed or uploaded | Pass |
| EX15e | A lock requested while the final check reads the journal commits only after the start, and stops the call first | No check after the write exists to race; the non-vacuity check fails | Pass |
| EX15h (answer key; full solution) | Missing, partial or malformed lock states, a request that is not exactly true, the same or malformed keys, an empty paper | Key released in 13 cases; full solution for 6 malformed states in each of 4 modes | Pass |
| EX15h (study state) | The study policy gets the state read for the request now | Constant flags; no per-request state | Pass |

At `cbba702` the same 17 invariants fail as at `7153a1f`, and nothing else. The 5 controls pass at `cbba702`, `7153a1f` and `038d843`.

**EX15e method.** The journal read inside the final check waits up to 50 ms while a lock is requested.
- A lock writer that is not held off commits in that time, and the model then starts after the lock. This is caught.
- If the writer is held off, the lock commits after the start and aborts the call first.

### 20.4 Mutations (scratch on `038d843`, restored with `git checkout -- src`)

| Mutation | Caught by |
|---|---|
| M1: `dispatch` without the lock check | Not caught. The epoch check refuses a lock (a locked state has no epoch) |
| M1 + M8: without the lock check and the epoch check | EX15a, EX15b, EX15f |
| M2: the upload not through `dispatch` | EX15b, EX15f, EX15g (delivery) |
| M3: the model not through `dispatch` | EX15a, EX15d (model), EX15e, EX15f, EX15g (processing) |
| M4: the no-study branch removed | EX15c |
| M5: no `abortTracked()` before a lock write | EX15d (both), EX15e |
| M6: `guard` outside the lock order | EX15e |
| M7: work started with the pass signal, not the tracked one | EX15d (both), EX15e |
| M8: `dispatch` without the epoch check | EX15f (both writes) |
| M9: `dispatch` without the cancellation check | EX15g (both writes) |
| M10: the upload dispatched without the cancellation check | EX15g (delivery) |
| M11: the model dispatched without the cancellation check | EX15g (processing) |
| M12: the practice paper not through `dispatch` | EX15d (study call) |
| M13: `isUnrestricted` fails open on missing flags | EX15h (answer key, full solution) |
| M14: the answer key on a truthy request | EX15h (answer key) |
| M15: `studyLock` without the epoch check | EX15h (study state) |

15 of 16 are caught.
- M1 to M12 ran with the five affected files. Under each, the 62 tests that are not EX15 tests still pass: the later checks keep the final outcome safe.
- M13 to M15 ran with `s9ExamRace` only.

### 20.5 Changes to A6's own instrumentation

Four A6 tests failed at the candidate. The cause was A6's instrumentation; Agent 2's code was correct.

- **Steps 10–12, S6-I01c and W7.**
  - They counted model calls where the stub records them. The stub checks its signal first.
  - The candidate aborts that signal when the lock is written, so no call was recorded and the non-vacuity check failed.
  - They now count calls where they start (`modelStarts`). Their safety assertions are unchanged, and they pass at the candidate and at the three earlier Agent 2 heads.
- **The exam-preparation control in `s9ExamStudy`.**
  - It had no study service. The candidate correctly asks for clarification instead of answering by chat.
  - The control now has a synthetic study service and checks that the service was asked once.
- **Harness additions.**
  - `setOnGet`: a read hook. When unset, a read is the base store's own call.
  - `setOnLlm`, which gets the call's signal, and `modelStarts`.
  - The `study` option and `syntheticStudy(during)`.

### 20.6 Residuals

None of these blocks #15 on Agent 2's side.

- **A second process.** The guard and the tracking cover one process.
  - A lock written by a second process, such as a CLI lock while the bridge runs, is not ordered with `dispatch` and does not stop running work.
  - The single-writer lease excludes this case (OD-P1f-7 as decided; Agent 5 D10; Agent 1's store W1). A6 has not verified that lease.
- **Admission waits (L11).**
  - A port must re-check its signal after admission. Agent 7's governor `stage()` does not yet do this; Agent 7 owns that fix.
  - Agent 1's transport should refuse an already-aborted signal at entry.
  - Until both are done: if a lock commits while an upload waits for admission, the upload stops only if the port honours the signal. A possibly sent upload is held as `delivery-unknown` and never retried.
- **The answer key.**
  - No flow calls `authorizeAnswerKey` yet, and it trusts the paper its caller passes.
  - Whoever wires it in must load the paper by `paperRequestKey` from storage.
  - The P-13 answer-key amendment is the owner's decision.
- **A combined tree.** Agent 2 reported an S6-K failure (`.gitignore`) on a combined tree. It is not reproduced on any single branch.

### 20.7 Whole suite

There are 674 tests, 14 more than in section 19: 11 new EX15 invariants and 3 new controls. The 6 EX15a and EX15b tests, TODO in section 19, are now invariants. Run at the 13 heads below. No unexpected pass anywhere.

| Head | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|
| Agent 1 `507b6ed` | 111 | 0 | 505 | 58 |
| Agent 2 `038d843` (candidate) | 338 | 0 | 320 | 16 |
| Agent 2 `7153a1f` (before) | 321 | 17: exactly the EX15 invariants | 320 | 16 |
| Agent 2 `cbba702` (#15 base) | 321 | 17: exactly the EX15 invariants | 320 | 16 |
| Agent 3 `c942509` | 127 | 0 | 510 | 37 |
| Agent 4 `c4d9769` | 126 | 0 | 509 | 39 |
| Agent 5 `6fc773f` | 110 | 0 | 525 | 39 |
| Agent 7 `100146f` | 87 | 0 | 551 | 36 |
| Agent 8 `5a6ee5d` | 92 | 0 | 546 | 36 |
| Agent 9 `e812a3e` | 64 | 0 | 574 | 36 |
| Agent 10 `340ba82` | 64 | 0 | 574 | 36 |
| Agent 11 `84bee95` | 78 | 0 | 560 | 36 |
| main `ed69d20` | 64 | 0 | 574 | 36 |

Every todo is a failing TODO: an open finding outside #15.

### 20.8 New heads (not yet run)

- **Agent 2 `0ca3e16`** adds documentation only (`docs/agent2/EXAM-DISPATCH.md`). The verdict holds.
- **Agent 9 `9b3bb9a`** (#15 comment 7757478325) agrees on the four instrumentation failures. It reports L11 × 3 still failing at Agent 7 `100146f`: a governed upload that waits for admission when a lock commits still starts the transport once. The upload is reported `held-locked`, not delivered, and is never resent.
- **Agent 7 `f76229f`** is an L11 candidate. The governed upload admits on the sampler's last reading and starts the transport in the caller's tick, with nothing awaited after Agent 2's final check.
  - Agent 9 reruns L11 on it. A6 reviews it next.
  - Until then, #15 stays open on L11.

## 21. #15 L11 verified: Agent 7 `6f1e4ff`, end to end with Agent 2 `038d843`

### 21.1 Scope

- **Candidate.** Agent 7 `6f1e4ff` on `claude/beautiful-hawking-43ub15` (#15 comment 7757561856).
  - It supersedes `f76229f`, whose `admit: 'last'` option is removed.
  - Previous head `100146f`.
- **L11 (Agent 9).** A governed upload that is still waiting for its admission reading when a lock commits must not start the transport.

### 21.2 Diff review (`100146f..6f1e4ff`, `governor.ts` and `ports.ts`)

- **The re-check.** After the admission reading and `preCheck`, `stage()` re-checks the caller's signal (`o2.signal?.throwIfAborted()`). On a refusal it releases the slot.
- **No gap before the start.** The stage function now starts synchronously; the `Promise.resolve().then` hop is gone. Only synchronous code runs between the re-check and the function.
- **The not-sent mark.** `governDelivery` marks an error raised before the transport started as not sent. A stop during the transport stays unmarked, because its outcome is unknown.
- **Unchanged.** The 30 s window, the 300 MB floor and the reserve are untouched. The other changes since `100146f` are test clocks and test hooks.
- **Finding S9-L11b (Low, owner Agent 7).**
  - `markNotSent` writes `uploadOutcome: 'not-sent'` onto the error it receives. After a lock change, that error is the caller's abort reason.
  - Agent 2 aborts every tracked operation of the process with one shared reason object.
  - Two bridges in one process could therefore make an upload that a lock change stopped mid-transport read as definitely not sent. It would be abandoned instead of held as `delivery-unknown`, and the notice that it may have reached the device would be lost.
  - With one bridge per process this cannot happen, because one governor runs one stage at a time.
  - **Fix:** wrap instead of mutating. Raise a new error with the same name, the not-sent mark, and the original as `cause`.

### 21.3 Tests

| Test | File | `100146f` | `6f1e4ff` |
|---|---|---|---|
| L11a, governor | `s9Governor` | The stage function starts after the abort | Pass: it never starts; the slot is free; nothing latches; still `ready` |
| L11a, governed upload | `s9Governor` | The transport starts; the error is not marked | Pass: no transport; marked not sent |
| L11c | `s9Governor` | The function starts with an aborted signal | Pass: it starts before the lock change, which then stops it |
| Stop during the transport (invariant) | `s9Governor` | Pass | Pass: not marked not sent |
| L11b (TODO) | `s9Governor` | No mark at all (non-vacuity fails) | Fails: the caller's reason is marked (open, Low) |
| EX15i, end to end | `s9ExamRace`, combined tree | The transport starts once; the request is held (`held-locked`), never resent | Pass for all three kinds: no transport, `abandoned-locked`, nothing delivered, also after a restart |
| 3 controls | Both files | Pass | Pass |

**L11a method.** The admission reading is held open while the caller's signal aborts.

**L11c method.** `preCheck` reads `peakMB` synchronously after the reading. A getter there queues the lock change for the next microtask. If anything is awaited before the stage function starts, the function starts with an aborted signal.

**EX15i set-up.** EX15i runs Agent 2's real pipeline with Agent 7's governed upload port and governor (simulated clock, held reading).
- The lock commits while the upload waits for admission.
- Both module sets exist only in a combined tree. A6 made two scratch trees, neither committed: Agent 2 `038d843` with `benchmarks/agent7` from `6f1e4ff`, and the same with `benchmarks/agent7` from `100146f`.
- On every single branch the test skips.

### 21.4 Mutations (scratch on `6f1e4ff`, restored)

| Mutation | Caught by |
|---|---|
| L1: no re-check after admission | L11a (both); EX15i in the combined tree |
| L2: the microtask hop restored | L11c |
| L3: every upload error marked not sent | The stop-during-transport invariant |
| L4: errors before the transport not marked | L11a (governed upload) |

All four are caught.

### 21.5 #15 status (A6)

- Agent 2's change is verified fixed (section 20), and L11 is verified fixed here, end to end.
- From A6's side, the #15 requirements are met. Closing the issue is C3's decision.
- **Open, not blocking #15:**
  - S9-L11b (Agent 7, Low).
  - Agent 1's transport should refuse an already-aborted signal at entry.
  - The production root must wrap uploads in the governed port.
  - The single-writer lease is not verified by A6.
  - The answer-key wiring.
  - P-13 (owner).

### 21.6 Whole suite

There are 683 tests, 9 more than in section 20:
- `s9Governor`: 2 controls, the 3 L11 invariants, the stop-during-transport invariant and the L11b TODO;
- `s9ExamRace`: 1 control and EX15i.

There is no unexpected pass anywhere.

| Head | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|
| Agent 1 `507b6ed` | 111 | 0 | 514 | 58 |
| Agent 2 `038d843` | 338 | 0 | 329 | 16 |
| Agent 3 `c942509` | 127 | 0 | 519 | 37 |
| Agent 4 `c4d9769` | 126 | 0 | 518 | 39 |
| Agent 5 `6fc773f` | 110 | 0 | 534 | 39 |
| Agent 7 `6f1e4ff` | 93 | 0 | 553 | 37 (36 + L11b) |
| Agent 7 `100146f` (before) | 90 | 3: exactly L11a × 2 and L11c | 553 | 37 |
| Agent 8 `5a6ee5d` | 92 | 0 | 555 | 36 |
| Agent 9 `e812a3e` | 64 | 0 | 583 | 36 |
| Agent 10 `340ba82` | 64 | 0 | 583 | 36 |
| Agent 11 `84bee95` | 78 | 0 | 569 | 36 |
| main `ed69d20` | 64 | 0 | 583 | 36 |
| Combined: Agent 2 `038d843` + Agent 7 `6f1e4ff` | 369 | 0 | 297 | 17 |
| Combined: Agent 2 `038d843` + Agent 7 `100146f` (before) | 365 | 4: exactly EX15i, L11a × 2 and L11c | 297 | 17 |

Every todo is a failing TODO.

## 22. #17 governor timing reviewed: Agent 7 `e5504614` (stage signals, stepped clock)

### 22.1 Scope

- **Issue #17.** Owner Agent 7, reviewer A6, base `0a49afe`.
  - Codex 2 audit `0561978` §Timing: with a 300 ms timer, C-1's memory drop could land before the model stage started (`model:refused/no-room`).
  - Agent 7's finish (#17 comment 7756421575) gives head `e5504614`. Only harness and test files changed.
- **Current head.** Agent 7 `6f1e4ff` contains `e5504614`, with the #15 L11 change on top (section 21).

### 22.2 Diff review (`100146f..e5504614`): no finding

- **Runtime unchanged.** `governor.ts` and `ports.ts` have an empty diff. `endurance.ts` only names its clock (`'scaled'`).
- **`governedBridge.ts`** is a test harness. On no branch head does any file outside `benchmarks/agent7` import it.
  - `steppedClock` moves governor time from one scheduled event to the next, on a real tick. A host stall delays the next event but cannot open a gap.
  - The harness now uses the stepped clock by default. The endurance run keeps the scaled clock.
  - The simulated model calls `onChat` on model entry, after its abort listener is registered.
- **`integration.test.ts`.**
  - C-1, C-3 and C-8 trigger on model entry.
  - New assertions: the model was asked exactly once; C-1 has no `model:refused` stage; C-3 has `model:resource-stop`.
  - C-2, C-3b, C-9 and OD-T1-R wait for observable conditions, each with a bound.
- **Coverage note.** On the stepped clock, no integration test reaches the governor's sampling-gap rule. Before `e5504614`, only host stalls reached it, by accident. A6 added a deliberate invariant (22.3).

### 22.3 Tests

**Method.**
- **Load.** One CPU (`taskset -c 3`) shared with three busy loops. `NODE_OPTIONS` unset.
- **Tree.** A scratch combined tree, `AGENT7_TREE`, never committed. It overlays Agent 1 `507b6ed`, Agent 2 `516cf8c`, Agent 3 `c942509` and Agent 4 `c4d9769` on main. Their non-docs files are disjoint.

| Run | `100146f` (old test) | `e5504614` | `6f1e4ff` |
|---|---|---|---|
| C-1, C-3, C-8 under load, 5 runs | C-1 failed in all 5. Outcomes were `[]`, not `['composed']`. Run 5 also failed C-3 and C-8 (`recognition:refused/observing`), then hung until A6 stopped it | 15 of 15 pass, about 18 s a run | 15 of 15 pass |
| Whole integration file under load, 1 run | not run | 19 of 19 | 19 of 19 |
| `s9Governor` #17 gap invariant | Pass | Pass | Pass |

**The gap invariant** (new, `s9Governor`):
- A 3 s gap in sampling inside the 30 s window blocks admission (`observing`, "gap in sampling").
- Admission returns once 30 s of gap-free readings follow the gap.
- Control: 34 s of gap-free readings admit a stage.
- It passes at all three heads, because the runtime is unchanged.

### 22.4 Mutations (scratch on `e5504614`, restored)

| Mutation | Caught by |
|---|---|
| R1: a resource stop does not halt | C-1, C-3 |
| R2: the model is not owned, so it is never unloaded | C-1, C-8 |
| R3: the delivery pass ignores the governor | C-1 |
| R4: a caller cancellation counts as a failure (latches) | C-8 |
| R5: a caller cancellation halts | C-8 |
| T1: the stage signal never fires | C-1, C-3, C-8 (none passes vacuously) |
| T2: C-1 drops memory before model entry (the audited case) | C-1: "the model stage was entered", 0 instead of 1 |
| G1: the sampling-gap rule disabled | `s9Governor` #17 gap invariant |

All eight are caught.

### 22.5 Verdict and residual

- **#17: PASS** at `e5504614`, and still at `6f1e4ff`.
- **Residual** (stated by Agent 7): the timing is synthetic. A real host is not tested.

### 22.6 Whole suite

There are 684 tests, one more than in section 21: the #17 gap invariant.

| Head | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|
| Agent 7 `6f1e4ff` | 94 | 0 | 553 | 37 |
| Agent 7 `e5504614` | 91 | 3: exactly L11a × 2 and L11c (the L11 fix comes after it) | 553 | 37 |
| Agent 7 `100146f` | 91 | 3: the same | 553 | 37 |
| Agent 2 `516cf8c` (new head; #6 change in recognition) | 338 | 0 | 330 | 16 |
| Agent 2 `038d843` | 338 | 0 | 330 | 16 |
| A6 branch | 64 | 0 | 584 | 36 |

There is no unexpected pass anywhere. Every todo is a failing TODO.

## 23. #15: S9-L11b verified fixed at Agent 7 `1316afd`; S9-EX15j (Agent 5's cancellation residual) reproduced, then verified fixed at Agent 2 `723603b`

### 23.1 S9-L11b: Agent 7 `1316afd` (#15 comment 7757899829)

**Diff** (`6f1e4ff..1316afd`, `ports.ts` only; the governor is unchanged):
- `markNotSent` no longer writes onto the error it receives.
- A governor `ResourceRefusal` is still marked in place. That is safe: `governor.ts` creates one per refusal (`throw new ResourceRefusal(...)`).
- Any other error (the caller's abort reason, `busy`) is wrapped: a new `Error` with the same name and message, `uploadOutcome: 'not-sent'`, and the original as `cause`.

**Test.** The A6 test now also requires that the wrapper keeps the name (Agent 2 classifies by name) and links the reason as `cause`.

| Check | Result |
|---|---|
| `6f1e4ff` | Fails: the caller's shared abort reason is marked not sent |
| `1316afd` | Passes |
| Mutation B1: in-place marking restored | Caught |
| Mutation B2: the wrapper drops `cause` | Caught |
| Mutation B3: the wrapper renames the error `Error` | Caught |
| EX15i end to end with Agent 2 `516cf8c` and Agent 7 `1316afd` | Still passes (`abandoned-locked`, no transport) |

**Verdict:** S9-L11b is verified fixed at `1316afd`.

### 23.2 S9-EX15j: the owner's cancellation during the admission wait

- **Source.** Agent 5 reported it (#15 comment 7757946386). A6 reproduced it with its own wiring: the EX15i rig, with the request key taken from the `delivery-pending` write.
- **What happens.**
  - While the governed upload waits for its admission reading, `delivery.cancel(key)` returns `true` at once.
  - When the reading returns, the transport runs once and the request is reported `delivered`.
  - Same result with Agent 2 `038d843` + Agent 7 `6f1e4ff` and with Agent 2 `516cf8c` + Agent 7 `1316afd`. Assertion: `{ uploads: 1, delivered: 1 }`, expected `{ 0, 0 }`.
- **Why a lock behaves differently.**
  - A lock in the same window is stopped (EX15i), because Agent 2's lock write aborts all tracked work first.
  - The cancellation only writes its durable marker.
  - Agent 7's re-check after admission sees signals only. Nothing re-reads the marker after admission.
- **Scope.** #15 asks for the "cancellation check atomic with starting work, including after admission waits".
  - A6's EX15g covered a cancellation at the end of the two journal writes. It did not cover the admission wait, which exists only with Agent 7's governed port.
  - A6's statement in #15 comment 7757817219, that #15's requirements are met, is amended: this requirement is open.
- **Severity: Low.** The window is one admission reading wide. There is no lock, epoch or exam exposure: a lock in the same window is stopped. The owner is told the cancellation was accepted, yet the answer is delivered.
- **Owner: Agent 2** (delivery coordinator).
- **Minimum fix** (Agent 5's proposal; A6 agrees): an accepted cancellation aborts that request's tracked work before it writes its marker, as a lock write does. Agent 7's re-check then refuses the start, and the coordinator reports the request as abandoned, never delivered.
  - Telling the owner that the cancellation was refused while the transport has not started does not meet #15's wording.
- **Acceptance.** `s9ExamRace` S9-EX15j (combined tree only, skipped elsewhere):
  - cancel accepted;
  - no transport;
  - nothing reported delivered, also after a restart.
- Agent 2 fixed it while A6 was writing this up (section 23.3).

### 23.3 S9-EX15j fixed: Agent 2 `723603b` (code `f381ad7`; #15 comment 7758450898)

**Diff** (`516cf8c..f381ad7`: `engine.ts`, `delivery.ts`, `answerFlow.ts`, `index.ts`): no finding.
- `dispatch` registers each start under its ledger key with its own controller. `lock.track` now follows that controller, so a lock change still stops it.
- `cancelStarted(key)` aborts only that request's started work. The reason is one `isCancellation()` recognizes; it comes from a WeakSet, so it cannot be forged.
- `delivery.cancel(key)` calls it before writing the marker, inside the same lock order as `dispatch`. No start can come between the stop and the marker.
- An upload stopped this way:
  - not sent: `abandoned-cancelled`;
  - possibly sent: `needs-reconciliation`, never retried.
- A model or study call stopped this way is reported `cancelled`. An answer that arrives anyway is never stored.

**Tests.** A6 added an ordering test: the admission reading is released from inside `cancel()`'s first store write. Both tests also require the status `abandoned-cancelled`.

| Test | Agent 2 `516cf8c` (before) | Agent 2 `723603b` |
|---|---|---|
| S9-EX15j | Fails: `delivered` | Passes: `abandoned-cancelled`, no transport |
| S9-EX15j (order) | Fails: `delivered` | Passes |

Both runs use the combined tree with Agent 7 `1316afd`.

**Mutations** (scratch, restored with `git checkout -- src`): all 7 are caught. No other `s9ExamRace` test is affected.

| Mutation | Caught by |
|---|---|
| C1: `cancel()` does not stop started work | Both |
| C2: `cancelStarted` is a no-op | Both |
| C3: a not-sent, owner-cancelled upload is not abandoned as cancelled | Both |
| C4: `isCancellation` always false | Both |
| C5: `dispatch` tracks the pass signal, not the request's own | Both |
| C6: the marker is written before the work is stopped | The order test only |
| C7: the reason is not a registered cancellation | Both |

**Not tested by A6.**
- That one request's cancellation leaves other requests' work running. In A6's harness, only one upload runs at a time. Agent 2's `cancelTracked` unit tests cover this.
- Work started through another engine object. This is Agent 2's stated limit: one engine per process.

### 23.4 Whole suite

There are 686 tests: two more than in section 22 (S9-EX15j and its order test), and S9-L11b is converted to a plain test. Both new tests run only in a combined tree. There is no unexpected pass anywhere.

| Head | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|
| Agent 7 `1316afd` | 95 | 0 | 555 | 36 |
| Agent 7 `6f1e4ff` (before) | 94 | 1: exactly S9-L11b | 555 | 36 |
| Agent 2 `723603b` | 338 | 0 | 332 | 16 |
| Combined: Agent 2 `723603b` + Agent 7 `1316afd` | 373 | 0 | 297 | 16 |
| Combined: Agent 2 `516cf8c` + Agent 7 `1316afd` (before) | 371 | 2: exactly S9-EX15j and its order test | 297 | 16 |
| Combined: Agent 2 `038d843` + Agent 7 `6f1e4ff` (before) | 370 | 3: exactly S9-EX15j × 2 and S9-L11b | 297 | 16 |
| A6 branch | 64 | 0 | 586 | 36 |

In `s9ExamRace` at Agent 2 `723603b` alone: 22 pass and 4 skip (EX15i, its control and both EX15j tests need Agent 7's modules). EX15a and EX15b (6 invariants) pass. In the combined tree, all 26 pass.

Every todo is a failing TODO.

### 23.5 #15 status (A6)

- **Verified fixed:**
  - Agent 2's change (section 20);
  - L11 (section 21);
  - S9-L11b (section 23.1);
  - S9-EX15j (section 23.3).
- From A6's side, #15's requirements are met again, including the cancellation after admission waits. Closing #15 is C3's decision.
- **Open, not blocking #15:**
  - Agent 1's transport should refuse an already-aborted signal at entry.
  - The production root must wrap uploads in the governed port.
  - The single-writer lease is not verified by A6.
  - The answer-key wiring.
  - P-13 (owner).

## 24. #5: storage recheck at Agent 1 `507b6ed` (C1's C2 and C6)

C3 asked A6 to recheck both permission failures, storage and pins (#5, 7755457029). C1's report (`fa8ff4a`, C2 and C6) disputes section 9 item 7. Agent 1's branch has not moved, so this is the "fails before" half of the four-step rule.

### 24.1 S9-ST1 (Medium; blocks the physical E3e capture): a capture that is not read-only is reported as published

**Source at `507b6ed`:**
- `writeNativeCapture` (`snapshotStore.ts` 1313–1321): a failed `chmod(0o444)` only sets `readOnlyApplied = false`, and the call returns normally.
- `captureNativeNotebook` (`exportPdf.ts` 445–454) returns `published: true` with that flag.
- The experiment command (`commands.ts` 455–472) prints "OK - experiment completed as planned" and returns `EXIT.OK` (0). It never shows the flag.
- The procedure says the capture is "kept only if every check passes, read-only" (`E3E-PROCEDURE.md` line 42).

**Reproduced independently** with A6's own loopback harness: the real plan, guard, client, runner, capture and store, a synthetic archive and a temporary folder.
- Off Windows, the store accepts only drive paths. A path façade therefore maps one fake drive folder onto the temporary folder for the duration of each test. On Windows nothing is mapped; A6 has not run that case.
- Every attempt to make the archive (or the manifest) read-only fails. The fault persists, so a retry cannot succeed.

| Case | At `507b6ed` |
|---|---|
| Control: nothing fails | Published; `readOnlyApplied` true; 2 files, 0 writable (plain test, passes) |
| The archive cannot be made read-only | Published; `readOnlyApplied` false; `notebook.rmdoc` writable |
| The manifest cannot be made read-only | Published; `readOnlyApplied` false; `capture.json` writable |
| The same, and removing files fails too | Published; no removal attempted |

**Requirement (Agent 1):**
- Protection of both files is a condition of success.
- On a failure, the run is refused and nothing of it is kept.
- If removal fails as well, the run is still refused. Residual files are never reported as a success.
- The exit code follows the refusal.

**Tests:** `s9E3e` S9-ST1 × 3, failing TODOs at `507b6ed`, plus the control.

**Scratch fixes** (in Agent 1's code, never committed; restored with `git checkout -- src`):

| Scratch change | Archive | Manifest | Failed cleanup |
|---|---|---|---|
| Correct: a `chmod` failure throws inside the write, whose existing cleanup removes the run | passes | passes | passes |
| F1: refuses, but keeps the files | caught (kept) | caught (kept) | caught (no removal tried) |
| F2: the capture refuses on the flag; the store keeps the files | caught (kept) | caught (kept) | caught (no removal tried) |
| F3: only the archive's protection counts | passes | caught | passes |
| F4: refuses only when the cleanup succeeds | passes | passes | caught |

**The same pattern in the PDF snapshot store (E2).** `publishStaging` (`snapshotStore.ts` 932–941) renames the snapshot into place; a failed `chmod` then only clears the flag, and `export` prints "OK - snapshot published" without it. This is Low: E2 is done and the snapshot is complete. It is recorded for Agent 1, not as a new blocker.

**Scope.** Read-only is not access control; Agent 1's own comment in `storagePaths.ts` says so. S9-ST1 is about a false success report on a documented safeguard. Protection from other accounts is S9-ST2.

### 24.2 S9-ST2 (Low for the one-off E3e capture; Medium before recognition reads captures): the native folder's own location is not verified

- `openProductionNativeRoot` (`productionGate.ts` 88–91) first runs the gate, which verifies the data root, including the Windows location query: the owner is the current user, there are no broad or other-account write rules, the drive is fixed NTFS, and there is no reparse point.
- It then opens the sibling native folder with `openNativeCaptureRoot` (`snapshotStore.ts` 1246–1271), which checks only the path form, sync folders, existence, links and redirection. The location query never runs on the native folder.
- The owner creates the folder inside the application folder, so it normally inherits the user-private permissions of `%LOCALAPPDATA%`. Nothing verifies that.
- **Requirement (Agent 1):** run the same query on the native folder, and on any folder that recognition reads. Refuse otherwise, with zero writes and zero reads. Test it with a query stand-in.
- Static review only: by design, the production folder cannot be opened in the test runner.

### 24.3 Pins, verdict and correction

- C1's source pins at `507b6ed` for C2 and for C6's storage concern match the source as quoted.
- The rest of section 9 is unchanged at `507b6ed`. `s9E3e` has 28 tests: 23 pass, 0 fail, and 5 failing TODOs (S9-NR2 × 2, S9-ST1 × 3). The "pins" test (static-safety rules, closed gate, GET only) passes.
- **Verdict amended: E3e is BLOCKED on S9-NR2 and S9-ST1.** S9-NR1 and S9-NR3 stay Low for the one-off measurement. C3's #5 includes them, and A6 rechecks them on the same commit. (Lifted from A6's side at Agent 1 `b235022`: section 26.5.)
- **Correction:** section 9 rated item 7 a pass by review and missed the best-effort read-only step.

### 24.4 What A6 reruns on Agent 1's fix commit

- `s9E3e`: the pins test, S9-NR2 × 2, S9-ST1 × 3 and the control, under the four-step rule. The mutations above are reused.
- `s8NativeKit` N1–N8 through an adapter on Agent 1's reader, for S9-NR1 and S9-NR3.
- S9-ST2, against Agent 1's interface.
- C1 then re-reviews #2.

### 24.5 Whole suite

There are 690 tests: four more than in section 23 (S9-ST1 × 3 and its control). They run only where Agent 1's capture is present. There is no unexpected pass anywhere.

| Head | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|
| Agent 1 `507b6ed` | 112 | 0 | 517 | 61 |
| Combined scratch tree: main `ed69d20` with Agent 1 `507b6ed`, Agent 2 `516cf8c`, Agent 3 `c942509`, Agent 4 `c4d9769` | 511 | 0 | 134 | 45 |
| Agent 7 `1316afd` | 95 | 0 | 559 | 36 |
| Agent 2 `723603b` | 338 | 0 | 336 | 16 |
| Combined: Agent 2 `723603b` + Agent 7 `1316afd` | 373 | 0 | 301 | 16 |
| A6 branch | 64 | 0 | 590 | 36 |

Every todo is a failing TODO.

## 25. #15: Agent 7 `72000b7`, a bounded wait for the upload's own answer (Agent 5's precision option A)

**Verdict: PASS.** Agent 7's change answers Agent 5's precision finding (#15 7758913134). It opens no retry path, and it does not reach the model.

### 25.1 Diff review (`3d95aa2..72000b7`: `governor.ts` +30 lines, `ports.ts` +7)

- **When it applies:** only when the caller's own signal stops a stage that has already started, and only for a stage that opts in.
  - Only `governDelivery` opts in, with 2 s.
  - The model, recognition, solver and render ports do not.
- **Bound:** `min(cancelGraceMs, 5 s)` on the injected clock. Past the bound, the stage settles with the caller's reason, unmarked (S9-L11b).
- **Slot and resources:**
  - The slot stays held during the wait, and resource sampling continues.
  - A resource stop never waits. One that arrives during the wait ends it (`ResourceStop`, then a halt).
- **Answer inside the bound:** the transport's own.
  - A value is returned. An error is passed through.
  - `governDelivery` marks nothing once the transport has started.
  - An error during the wait is classified `cancelled`, so nothing latches or halts.

**Agent 2 `723603b`** (`delivery.ts`, from line 578, after the upload starts):
- After a lock, a not-sent answer is abandoned; anything else is held (`held-locked`).
- After the owner's cancellation, a not-sent answer is `abandoned-cancelled`; anything else is kept for reconciliation.
- Neither is retried. A value is recorded as delivered once.
- `retry-later` is reached only when there was no stop; for an uncertain outcome, only with established idempotency.
- So the more precise answers open no path to a duplicate upload.

### 25.2 A6 tests (`s9Governor`, "stop grace")

| Test | `72000b7` | `1316afd` |
|---|---|---|
| A plain transport error that answers the stop inside the wait reaches the caller unmarked (possibly sent), and the caller's reason stays unmarked. With the wait, it is the transport's own error | Pass | Pass (no wait; the transport-error check applies only with the wait) |
| A model answer that arrives after the caller's stop is never returned: the model port (`governLlm`) settles at once | Pass | Pass |

**Scratch mutations of `72000b7`** (never committed): 6 of 6 caught.

| Mutation | Caught by |
|---|---|
| M1: every stage gets the 2 s wait | the model test |
| M2: the model port opts in | the model test |
| M3: the governor marks the transport's error not sent | the new test, and the "stopped during the transport" invariant |
| M4: the port marks errors after a caller stop | both |
| M5: the wait returns the caller's reason instead of the transport's answer | the new test (non-vacuity) |
| M6: no wait | the new test (non-vacuity) |

Agent 7's own three mutations were not rerun by A6.

### 25.3 Nit and residual

- **Nit:** a non-finite `cancelGraceMs` is not rejected; `Math.max(0, NaN)` is NaN.
  - On Node's timers, a NaN delay fires after 1 ms (checked), so production stays bounded.
  - An injected clock that compares due times might never fire it.
  - A `Number.isFinite` check would make the cap explicit. Not blocking.
  - **Addressed** at Agent 7 `e8df4e3` and verified (section 25.5).
- **Residual (unchanged by this change):**
  - Past the bound, the slot is freed while a transport that ignores its signal may still be running. Agent 1's transport must honour its signal (H1-V18).
  - For such an upload, a lock is reported up to 2 s later (Agent 7's note).

### 25.4 Whole suite

There are 692 tests (two new). There is no failure and no unexpected pass.

| Head | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|
| Agent 7 `72000b7` | 97 | 0 | 559 | 36 |
| Agent 7 `1316afd` | 97 | 0 | 559 | 36 |
| Combined: Agent 2 `723603b` + Agent 7 `72000b7` | 375 | 0 | 301 | 16 |
| Combined: Agent 2 `723603b` + Agent 7 `1316afd` | 375 | 0 | 301 | 16 |
| A6 branch | 64 | 0 | 592 | 36 |

Every todo is a failing TODO.

### 25.5 Agent 7 `e8df4e3`: the nit addressed (verified)

**Diff** (`72000b7..e8df4e3`): one line of `governor.ts` changes, plus a test and a line in Agent 7's document.
- A NaN, zero or negative `cancelGraceMs` now means no wait.
- Anything larger, Infinity included, is held to `MAX_CANCEL_GRACE_MS` (5 s).

**A6 test** (`s9Governor`, "stop grace bound", an invariant). It runs seven settings: NaN, Infinity, 1e12, 2000, 0, −1 and −Infinity. The stage function ignores its signal and never answers.
- Every setting ends by the cap, on the governor's clock, with the caller's reason, and frees the slot.
- Zero or less settles at once.
- **Non-vacuity:** a large grace waits.
- NaN must only stay within the bound. Settling at once is Agent 7's choice.

| Head | Result |
|---|---|
| Agent 7 `e8df4e3` | Pass |
| Agent 7 `72000b7` | Fails: with NaN the stage never settles on an injected clock |
| Agent 7 `1316afd` (no wait) | Pass |

**Scratch mutations of `e8df4e3`** (never committed): 3 of 3 caught.

| Mutation | Caught by |
|---|---|
| M1: the old clamp | NaN |
| M2: no cap | Infinity |
| M3: a negative setting waits | −1 |

An accepted variant, NaN held to the cap, passes. That is intended, because the invariant asks only for the bound.

**Outside the number type** (a scratch probe with Node's timers; typed callers cannot pass these values):
- `'abc'` and `{}` end after 1 ms;
- `'2000'` ends after 2 s;
- `null` and `undefined` end at once.

On an injected clock, a value that is not a number would still never end. A6 does not raise this.

**Whole suite** (693 tests):

There are 693 tests (one new). No test passes unexpectedly, and every todo is a failing TODO.

| Head | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|
| Agent 7 `e8df4e3` | 98 | 0 | 559 | 36 |
| Agent 7 `72000b7` (before) | 97 | 1: exactly the new test | 559 | 36 |
| Agent 7 `1316afd` | 98 | 0 | 559 | 36 |
| Combined: Agent 2 `723603b` + Agent 7 `e8df4e3` | 376 | 0 | 301 | 16 |
| Combined: Agent 2 `723603b` + Agent 7 `72000b7` (before) | 375 | 1: exactly the new test | 301 | 16 |
| Combined: Agent 2 `723603b` + Agent 7 `1316afd` | 376 | 0 | 301 | 16 |
| A6 branch | 64 | 0 | 593 | 36 |

## 26. #5: Agent 1 `b235022` rechecked: S9-NR2, S9-ST1, S9-ST2, S9-NR1 and S9-NR3 verified fixed

Agent 1's fix commit is `b235022` (#5 7789954503; parent `507b6ed`; 13 files, +904 −108). A6 acknowledged the start on #5 (7790308743). This section is the "passes after" half of the four-step rule begun in section 24.

### 26.1 Diff review (`507b6ed..b235022`)

**Store (`snapshotStore.ts`)**
- `writeNativeCapture` makes both files read-only, then reads both modes back. Either failure refuses the run (`native-read-only`; only a fixed `fsCode`, never a path).
- On refusal it removes only what this run created. If removal fails too, the refusal says so (`cleanup: 'incomplete'`).
- `verifyPrivateFolder` applies the data root's rules to the native folder:
  - every component from LocalAppData down is a plain folder;
  - not synchronized;
  - the strictly parsed Windows query: depth below the LocalAppData known folder, a fixed and ready NTFS drive, no reparse point on the path, owned by the current user, and no write rule for broad groups or other accounts.
- A query error fails closed. Cancellation and timeout pass through.
- `openNativeCaptureRoot` verifies before it returns a handle. Production always uses the real query; the test runner may use a stand-in, only inside the temporary folder.
- The experiment command opens the native folder before the confirmation and before any request (`commands.ts` 419–429).

**Reader (`nativeNotebook.ts`)**
- The whole archive is validated:
  - the end record ends the file exactly, and the central directory is contiguous;
  - flags, regular files only, case-folded duplicate names, local record equal to central, no overlapping data;
  - each inflate uses the stream exactly, and the CRC is checked.
- Members must belong to this one document, with exactly one `.metadata`.
- One budget covers the whole document:
  - page bytes are charged from declared sizes, before inflation;
  - blocks are charged in a prescan, before any item is built;
  - items, strokes and points are charged as they are built.
- Unlisted pages are refused. Each page is ink, blank, missing or incomplete, and `complete` summarizes the notebook.

**Capture (`exportPdf.ts`)**
- Refuses a notebook that is not complete, giving counts only.
- Refuses an unknown ModifiedClient (C1's C8; C1 rechecks it).
- On success, `readOnlyApplied` and `sourceMetadataEqual` are now always true.

**E3e scripts**
- The recognition script runs the gate and verifies the native and recognition folders. The run folder and the transcription must sit directly inside them, with no link or redirection. The archive's own document identifier is bound (C6).
- Validation refuses an incomplete notebook before scoring.

**Kit adapter (`tests/fixtures/agent6KitAdapter.ts`)** calls the production reader. It adds only the capture's own refusals (another document; not complete). A page counts as complete exactly when production marks it ink or blank. Nothing in it is looser than production.

### 26.2 Tests, before and after

A6's tests are in `s9E3e`, which now has 47 tests; all pass at `b235022`. Each title now reads "independently verified fixed at Agent 1 b235022; failed at 507b6ed".

| Finding | A6 tests | At `507b6ed` | At `b235022` |
|---|---|---|---|
| S9-NR2 | 3. The two existing tests now include `.metadata` (Agent 1's note) and require any refusal to be a budget's. New: 25 pages, each within every limit a page could meet alone | Accepted: +710, +354 and +434 MB | Refused by the page-byte and block budgets: +1, +28 to +34 and +8 MB |
| S9-ST1 | 5 and the control. New: the read-only call succeeds but has no effect (archive, manifest); a failed cleanup must be reported | Published with a writable file | Refused; nothing kept; with a failed cleanup the refusal says `cleanup: 'incomplete'` |
| S9-ST2 | 13 new: a clean control, 11 adverse facts, a cancelled query; plus 1 pin | Opened; the query was never asked | Each adverse fact refused with its fixed reason, no path, nothing read or written. The clean report opens, with the query asked once, about the native folder |
| S9-NR3 | 2 new: a listed page missing; a page with a block the reader does not interpret | Reached the store: kept as a capture | Refused before the store, counts only, no identifier |
| S9-NR1 | `s8NativeKit` N1–N9 through Agent 1's adapter | 9 hostile variants accepted (run without the newer completeness field); N8 limits too wide | 8 of 8: every variant refused; limits fit the floor |

- The pins test (static-safety rules, closed gate, GET only) passes at `b235022`.
- The link pin passes at both heads: a linked parent is refused by the redirection check before the query.
- The reader's Windows import fix (`pathToFileURL`) is taken into A6's own child parser.

### 26.3 Scratch mutations of `b235022` (never committed; restored with `git checkout -- src`)

19 mutations: 16 caught. The 3 survivors are each still refused by another check.

| Mutation | Caught by |
|---|---|
| No read-back of the modes | S9-ST1 silent (2) |
| A failed `chmod` ignored, and no read-back | S9-ST1 (5) |
| No cleanup | S9-ST1 (5) |
| `cleanup: 'incomplete'` hidden | S9-ST1 failed cleanup |
| Verification skipped | S9-ST2 (13) |
| Reparse point, other-account writers, drive type, depth: each ignored | its own S9-ST2 test |
| A query error opens; a cancellation reported as unverified | its own S9-ST2 test |
| A fresh budget per page | the 25-page test (+532 MB) |
| Every budget lifted | S9-NR2 (2) |
| The capture's completeness check removed | S9-NR3 (2) |
| `complete` ignores incomplete pages; `complete` ignores missing pages | its own S9-NR3 test |
| **Not caught:** a failed `chmod` ignored alone | the read-back still refuses |
| **Not caught:** prescan removed; page-byte check removed | other budgets still refuse. Only stroke and deleted-item blocks allocate, and the parse charges them; inflated input stays within the 128 MiB total |

### 26.4 Low items and nits (no blocker)

- **S9-ST1b (Low, Agent 1).** The recognition script's `captureInput` documents "read-only" but does not check it.
  - A refused run whose cleanup failed leaves an archive and a manifest that match each other.
  - If that is the only capture folder, the script reads it as the capture.
  - **Requirement:** accept a capture only when both of its files are read-only (the store's own definition of a capture).
- **Nit.** `review-data.json` inside the reference run folder is read without the link check given to the run folder and the transcription. It is in the same owner-only folder.
- **Nit.** The native folder is verified when it is opened; the write rechecks only the folder itself. The data root works the same way.
- **Carried:**
  - the E2 `publishStaging` read-only pattern (Low; section 24.1);
  - S9-NR3: Agent 11's cross-check on the same SHA (#5 7790402147) found three gaps. X1 (anchored groups) and X3 (cross-layer order) were already noted. X2 is new and Low: a 0x03 block is on the reader's known list and is skipped while the page still reads as complete. A6 confirmed X2 in the source;
  - suspension once native ink feeds activation.
- **Not run here:** the real Windows storage query, junctions, and the read-only attribute on NTFS. These belong to the Windows procedures, run by the owner only.

### 26.5 Verdict (A6)

- S9-NR2, S9-ST1, S9-ST2, S9-NR1, and S9-NR3 at the capture: **verified fixed at `b235022`**.
- Section 24.3's block on E3e is lifted from A6's side.
- E3e still needs C1's recheck of #2 and C8, C3's acceptance of #5, and the owner's approval (OD-S8-1, OD-S8-2).
- A6 authorizes nothing physical.

### 26.6 Whole suite

There are 712 tests: 19 more than in section 25.5 (S9-NR2 × 1, S9-ST1 × 2, S9-ST2 × 14, S9-NR3 × 2). No test passes unexpectedly, and every todo is a failing TODO.

| Head | Pass | Fail | Skipped | Todo |
|---|---|---|---|---|
| Agent 1 `b235022` | 136 | 0 | 520 | 56 |
| Agent 1 `507b6ed` (before) | 113 | 23: exactly the tests verified here | 520 | 56 |
| A6 branch | 64 | 0 | 612 | 36 |
