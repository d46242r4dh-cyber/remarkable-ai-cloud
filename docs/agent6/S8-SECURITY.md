# Agent 6 S8 — security and privacy for application integration

S6 checkpoint `820ed35` is preserved. Everything here is synthetic. There was no tablet contact, no SSH connection, no
Windows run, no model call and no change to any setting.

**Heads reviewed:**

| A1 | A2 | A3 | A4 | A5 | A7 | A8 | A9 | A10 | A11 | main |
|---|---|---|---|---|---|---|---|---|---|---|
| `8cc92cc` (contains `8c838ea`) | `4fa4b2a` | `eae6ef6` | `23097bf` | `2cbfa4c` | `107e515` | `ff1ef99` | `50322fa` | `0da8b2f` | `362d745` | `ed69d20` |

**Labels:**

- **[V]** Verified here, by a test or by reading the code at the stated head.
- **[MS]** Microsoft documentation that was read. Some pages came from a public mirror dated 2023-01, so they may be out of date.
- **[MS-s]** Microsoft text seen only as a search excerpt.
- **[C]** A community source, such as remarkable.guide, rmscene or rmapi. Read only; nothing from it was run.
- **[R]** Reported by another agent and not re-derived here.
- **[U]** Unknown. Only owner observation on the PC can settle it.

## 1. Native notebook retrieval: recommendation

**Use:** the official USB web interface, with one new GET template, `/download/{uuid}/rmdoc` [C]. One community source
says it was added in 3.9 and another says 3.10. It has not been checked on the device. The request goes through the
existing chain:

- export allowlist;
- download grant;
- network guard (`10.11.99.1` only);
- production gate;
- the streaming byte cap of at most 64 MiB (`usbWebClient.ts:399`) [V].

The archive is read **in memory**. Nothing is extracted, and no path is ever built from an entry name.

**Alternatives, and why they are not recommended:**

- **PDF export:** it holds outlines, not pen strokes. Real handwriting scored 3.7% (best 44.4%) [R].
- **SSH:**
  - On the rM2 it is root with a device password, on by default over USB [MS-s: reMarkable support]. No read-only account or mode is documented [C].
  - A restricted key would itself change the device.
  - It would need an SSH client process (a second process-execution exception) and credential handling.
  - SPECIFICATION §7 requires separate approval.
  - **Not recommended.** No connection was made.
- **Other endpoints:** `POST /upload` is the only documented write, and `/documents/` also answers POST [C]. The client must stay GET-only, and `endpoints.ts` types every template as `method: 'GET'` [V]. Never add `/log.txt`, the device log, which can name documents. Listing a folder sets the upload target [C]: that is a state change on the device, not a write to it.

**Requirements.** Each is a test in `tests/security/agent6/s8NativeKit.test.ts`, run with `A6_NATIVE_ADAPTER`:

| ID | Requirement |
|---|---|
| N1 | Every entry name carries the requested document ID. The archive's SHA-256 is returned. |
| N2 | The pages returned are byte-identical to the archive. |
| N3 | Names come from a strict allowlist: `<id>.content`, `<id>.metadata`, `<id>/<page uuid>.rm`, plus entries shown to exist in a device-made archive of the synthetic notebook. Refused: traversal, absolute paths, drive letters, backslashes, NUL, alternate data streams, device names, look-alike characters. Unknown entries fail closed. |
| N4 | No duplicates, including case variants. |
| N5 | Regular files only: no links, and no directories that carry data. |
| N6 | Every `.rm` is a page that `.content` lists. Refused: executables, nested archives, another document's entries. |
| N7 | Bounds are checked before the work they bound: entry count, declared and real size, total size, and a cap on inflated output. Only methods 0 and 8 are accepted, with no encryption. Local and central records must agree, entries must not overlap, and CRCs are checked. Every refusal comes within 2 s. |
| N8 | Limits: archive ≤ 64 MiB, entry ≤ 32 MiB, total ≤ 128 MiB, ≤ 4096 entries. A valid archive padded past the limit is refused at once. This keeps reading within the 300 MB RAM floor. |
| N9 | The reader neither writes a file nor starts a process. This is checked under the Node permission model with read access only. |
| R1 | A `.rm` page needs the exact 43-byte v6 header. Version 3 and 5 are refused. |
| R2–R4 | A truncated, 0xFFFFFFFF-length or randomly corrupted page throws, or gives finite output within its limits. Each takes under 250 ms and prints nothing. |
| R5–R7 | An unknown block, a block longer than the page, or an endless number marks the page **incomplete** (or the page is refused). Strokes are never lost silently. |

**Review items not covered by the kit:**

- The page count is cross-checked with the PDF of the same document version (D8).
- `.content` must say `fileType: notebook`.
- Typed text and highlights are counted and never read into a question. Agent 11 already does this.
- Native text is escaped before any SVG or HTML rendering. rmc fixed exactly this on 2026-11-03 [C].
- **An incomplete page (any caution) never activates a command automatically.** Agent 11's bridge returns `status: 'ok'` with `cautions` (`nativeNotebook.ts:562`) [V]. Those cautions must reach activation.

**Public parser hazards the kit targets** [C, read in source]. In rmscene 0.8.0:

- LEB128 numbers have no length limit and decode in quadratic time;
- lengths up to 0xFFFFFFFF go straight to `read()`;
- the scene tree recurses with no depth limit;
- strokes with an unknown pen are dropped silently;
- DEBUG logging writes decoded strings.

rmapi extraction takes file modes from the archive and copies with no size limit. None of these is used here: no new dependencies.

**Verification [V]:**

- **Self-test, no adapter:** 3 pass. Python zipfile confirms the fixtures, a strict reference reader passes every archive check, and a reader with no checks is caught in every group.
- **Scratch adapter:** 8 of 8 pass. Seventeen deliberate flaws are each caught:
  - version-lax, unknown-silent, slow, log, nonfinite;
  - write-temp, spawn, no-size-check;
  - no-id, dup, no-flags, no-mode, no-local;
  - trust-declared, no-crc, unlisted, no-sha.
- **Agent 11 `362d745`, `prototypes/agent11/nativeNotebook.ts`:** R1–R7 pass. The wrapper sets `complete` = CRDT order complete and no block or line version skipped.

**Owner approvals:**

- **OD-S8-1:** the E3e session, which is Agent 5's I9 §8 item 1. One GET download of the synthetic E2 notebook, allowlisted.
- **OD-S8-2:** the new GET template.
- **Before E3e:** Agent 1's reader passes the kit. Afterwards, only the entry *names* of the real archive are used to finalize N3.

## 2. Windows recognition (E3b, route H): recommendation

**Not approvable at A1 `8cc92cc`.** The exception can be approved narrowly, and only by the owner, when all of these hold:

- W1–W13 below pass at one exact commit;
- Agent 6 re-verifies them;
- the hash pinned under D3 is that commit's script.

Each run is still authorized separately (D3).

Tests are in `tests/security/agent6/s8WinRecognition.test.ts`. A fake recognizer runs through `spawnProcess`, the same seam as `windowsRouteQuery.ts`. At `8cc92cc`, 13 TODOs fail for the reasons stated:

| ID | Requirement | Behaviour at `8cc92cc` [V] |
|---|---|---|
| W1 (P1) | Fixed executable path, failing closed if `SystemRoot` differs | Path comes from `SystemRoot`/`windir` (`winrtBridge.ts:229`). Another program received the script and the strokes. |
| W2 (P2) | Minimal explicit environment, with `PSModulePath` fixed | Full environment inherited, including .NET profiler variables. |
| W3 (P4) | Bounded stdout and stderr | 6 MiB buffered; settled only at the deadline. |
| W4 (P4) | Unambiguous result framing | A candidate containing `@@END@@` breaks parsing. |
| W5 | Kill, then wait for exit | Settles while the child still runs. |
| W6 | AbortSignal cancellation | None. A cancelled run still returned a result. |
| W7 (P5) | Fixed error codes | Child stderr and engine messages are copied into errors (`:251`). |
| W8 | Validation before spawn | NaN and Infinity, and 400,000 numbers, start a process. |
| W9 (P6) | Single flight | Two recognizers ran at once. |
| W10 (P6) | Fresh 30 s stability window, plus PIR-1 and PIR-2 (D11) | Starts with no stability evidence. |
| W11 | Ink-only script, passed whole by `-EncodedCommand` and hash-pinned | The script includes PDF, OCR and COM stages, and runs script text received on stdin through `[ScriptBlock]::Create` (`:206`). OCR from an unpackaged process is outside Microsoft's documented support [MS]. |
| W12 (P5) | Refuse to run while module logging, script block logging or transcription is on | Not checked. |
| W13 | Result validated before use | A malformed result was accepted. |

**Design to reuse:** `src/device/windowsRouteQuery.ts` already provides the needed lifecycle:

- fixed arguments;
- the whole script via `-EncodedCommand`;
- a minimal environment;
- System32 as the working directory;
- bounded output;
- kill and wait;
- fixed errors;
- cancellation.

**Residuals for the owner:**

- No hard per-process memory cap without a Job Object. The bridge watches the child's working set between jobs and stops below 300 MB.
- The bridge cannot enforce network isolation. The owner observes the network passively during the first synthetic run (O2 below).

**Owner approvals:**

- **OD-S8-3:** the exception, for an exact commit and script SHA-256, after W1–W13 pass.
- **OD-S8-4:** the personalization setting (§3).

## 3. Handwriting privacy

**Windows:**

| Question | Finding | Status |
|---|---|---|
| Implicit learning ("automatic learning") | "Enables the collection and storage of text and ink written by the user"; up to 50 MB is stored. Only Input Panel is named. | [MS]. Storage location not documented. |
| Does `InkRecognizerContainer` called from `powershell.exe` feed it? | Not documented | [U]: observation O1 |
| Controls | Group Policy "Turn off automatic learning", or `HKCU\Software\Microsoft\InputPersonalization` `RestrictImplicitInkCollection` = 1 and `RestrictImplicitTextCollection` = 1. Enabling the policy deletes stored data. `AllowInputPersonalization` covers speech only. Two Microsoft pages conflict on the policy's direction. | [MS] |
| Improve inking & typing | Sends inking and typing data to Microsoft as Optional diagnostic data. The owner has it off, with diagnostic data set to Required [R: Agent 1 §6]. No Microsoft text explicitly excludes ink from Required data. | [MS] / [R] |
| Handwriting data-sharing and error-report policies | Cover the legacy Tablet PC tools only | [MS-s] |
| On-device recognition | No Microsoft source says `InkRecognizerContainer` works offline | [U]: O2 |
| PowerShell logging | Script block logging records script content. Module logging records pipeline events; whether 4103 events include parameter values is not documented, so treat them as recording requests and results. Transcription writes to Documents by default, which OneDrive Known Folder Move (KFM) can sync. | [MS]; W12 |
| Edge Microsoft Editor | Sends typed text to a Microsoft service. Whether it acts on a `file:` page, or respects `spellcheck="false"` (which the review page sets) [V], is not documented. | [MS-s] / [U]: O4 |
| OneDrive KFM | Desktop, Documents, Pictures, Screenshots, Camera Roll. Downloads is not listed. | [MS-s] |
| Cloud clipboard | When on, copied items are uploaded | [MS] |

**Repository findings [V]:**

- **P-1 (High, Agent 1).** This is the likely route of the OneDrive incident.
  - The review page saves through a save picker with no start folder, and falls back to a blob download when the picker is unavailable or fails (`reviewPage.ts:348-364`).
  - `readTranscription` (`privateInput.ts:87`, via `investigate.ts:109`) reads any path.
  - The only protection is advice (`E3C-REAL-RECOGNITION.md:88-89`).
  - **Fix:**
    - refuse transcription paths outside the run folder, and any path that `storagePaths.ts:186` flags as synced;
    - save into the run folder (a directory handle plus `startIn`);
    - remove the silent Downloads fallback.
- **P-2 (Medium, Agent 8).** `acceptance.ts` reads items and outputs, and writes `--log`, at any path. Its held-out items are the owner's real questions. Apply the same rule.
- **P-3 (Medium, Agent 1).** Recognizer stderr and messages reach error text (W7).
- **Temporary files:** the bridge writes none. Outputs stay under `%LOCALAPPDATA%\reMarkableAIBridge\recognition\<run>`, with a user-only ACL [R]; not verified on Windows.
- Strokes, region images, candidates and transcriptions are private notebook content throughout. The kits use synthetic data only.

**Possibly synced transcription:** the S8 steps that moved or deleted the file are **withdrawn** (S9). Agent 6 does not authorize deleting files that may be synchronized. See `S9-WINDOWS-PROCEDURES.md` §3 for the read-only steps; removal is the owner's decision. Agent 6 has not seen the file and must not see it.

**Read-only observations for the owner, with synthetic canary text only:**

- **O1:** compare `InputPersonalization` before and after a run.
- **O2:** watch the network passively during runs.
- **O3:** check `gpresult`, the 4103 and 4104 events, and any `PowerShell_transcript*` files in Documents.
- **O4:** check whether Editor runs on a `file:` page, using `edge://net-export`.
- **O5:** list the folders OneDrive syncs, including Downloads.
- **O6:** check whether clipboard history and sync are on.

## 4. Critical vulnerabilities verified

- **S8-D5 (High, Agent 2; blocks W3).**
  - A LOCK AI read at 0.5 (E3b's fixed confidence) or at 0.89 is ignored, and so is a crossed-out LOCK AI read at 0.98. The next ANSWER is answered in each case.
  - This breaks owner decision D5: a plausible, uncertain or crossed-out LOCK AI suspends answering persistently, and only an authorized PC action lifts it.
  - The tests are `s8Integration.test.ts`: 3 TODOs, failing at `109d12a` and at `4fa4b2a`. Their controls pass.
  - Agent 2's own document (`RECOGNITION-INTEGRATION.md` §3) still describes `lock-unresolved` as pending.
- **S8-W1 (High, Agent 1):** an environment variable chooses the program that receives the strokes. W2–W13 are Medium to High.
- **P-1 (High, privacy, Agent 1):** see §3.
- **D4 is not implemented (Agent 2).** The invariant holds: an ANSWER at 0.5 is never answered [V]. So today's failure mode is "never answers", which is safe, but it blocks the workflow.
- **No new defect at A3, A4 or A7–A11:** the suite shows 0 failures.
  - A3 `1d53908` (in head `eae6ef6`) moved its budget clock to `performance.now`. My S6-F12 test faked only `Date.now`, so it was updated to fake both clocks.
  - The bound was then re-verified at `bdbf998` and `eae6ef6`, and a mutation that removes it is caught.

## 5. Required fixes and responsible agents

| Fix | Owner | Gate |
|---|---|---|
| D5 persistent LOCK AI suspension with PC-only unlock: `s8Integration` S8-D5 ×3 must become plain tests | A2 | W3 |
| D4 held ANSWER with confirmation; tests D4-1 to D4-6 below | A2, A1 (PC), A10 (wording) | W3 |
| W1–W13 | A1 | W3, OD-S8-3 |
| `.rmdoc` reader and `.rm` parser pass `s8NativeKit`; cautions reach activation | A1 (with A11's parser), A2 | E3e |
| P-1 transcription location | A1 | Before the next real transcription |
| P-2 acceptance file locations | A8 | Before held-out data |

**D4 acceptance tests**, to be added by Agent 2 once the API exists:

- **D4-1:** a confirmation applies to one ledger identity only.
- **D4-2:** a confirmation is used once; a replay is refused.
- **D4-3:** an edited question (its hash changes) invalidates the confirmation.
- **D4-4:** a newer document version invalidates the confirmation.
- **D4-5:** nothing written on the tablet counts as a confirmation (for example "CONFIRM", "YES", or a copied confirmation line). Only the PC action with owner provenance does.
- **D4-6:** confidence and thresholds are never changed. The record says "owner-confirmed".

## 6. Required owner approvals

- **OD-S8-1:** E3e, one GET download.
- **OD-S8-2:** the `rmdoc` template.
- **OD-S8-3:** the E3b exception, for an exact commit and hash, with every run authorized.
- **OD-S8-4:** restrict implicit ink and text collection, or accept the risk after observation O1.
- **Incident:** the read-only steps in `S9-WINDOWS-PROCEDURES.md` §3 (the S8 deletion steps are withdrawn).

Each run also needs per-run authorization, as before.

## 7. Tests

| File | Content | Result |
|---|---|---|
| `s8NativeKit.test.ts` | N1–N9, R1–R7, self-test | Self-test 3 pass, the rest skipped with no adapter. 8 of 8 on the scratch adapter. R1–R7 pass on A11. |
| `s8WinRecognition.test.ts` | Control, W1–W13 | At A1: control passes, 13 TODOs fail as stated, temporary folder removed. Skipped on Windows and where the bridge is absent. |
| `s8Integration.test.ts` | 3 controls, D4 invariant, D5 ×3 | At A2 `4fa4b2a`: 4 pass, 3 TODOs fail as stated. |

The full suite was run at every head above.

## 8. Remaining production blockers

Security blockers:

1. **D5:** blocks W3.
2. **D4:** blocks W3.
3. **W1–W13:** block W3.
4. **The native reader:** E3e.
5. **P-1:** blocks further real transcriptions.

Also open, owned elsewhere: real-handwriting accuracy (E3e), the store (W1), `DeviceClient` (W2), `LlmProvider` (W4), and F-R8 before physical delivery.

## 9. Gates for Agent 5 (I9 §7 steps)

| Step | Approved existing behaviour [V] | Remediation | Owner authorization | Tests before physical use |
|---|---|---|---|---|
| 3 E3e | GET-only templates; allowlist, grant, guard and gate chain; A11 parser bounds | Reader and parser (A1); cautions reach activation (A1, A2) | OD-S8-1, OD-S8-2 | `s8NativeKit` with the real adapter; existing endpoint tests |
| 5 W3, D4, D5 | ANSWER at 0.5 never answered; locks serialized (S7-D09); thresholds unchanged | W1–W13 (A1); D5 and D4 (A2) | OD-S8-3, OD-S8-4, each run | W1–W13 and S8-D5 as plain tests; D4-1 to D4-6; O1–O6 on the first synthetic run |
| 6 W4 | Existing `s6LocalAiAcceptance` requirements | Implementation (A1) | Q2 | `s6LocalAiAcceptance` |
| 7 W5 | `s7Workflow` requirements | Root (A2, A1); F-R8 (A2) | — | `s7Workflow` on the root |
| 8 W6 | All of the above green; AI locked by default; PIR-1 and PIR-2 | — | W6 runs | Agent 6 suite with 0 failures and no unexpected passes |
