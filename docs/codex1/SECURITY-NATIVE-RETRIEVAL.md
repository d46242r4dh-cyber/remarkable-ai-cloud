# Codex 1 independent security review · 2026-12-15

**BLOCKED for controlled native notebook retrieval (E3e).** Keep the physical gate closed at Agent 1 `507b6ed01dd5e10fb4b77236adda9ca19a7b457e`. A valid download can exceed the reader's memory allowance. A successful capture can also leave a writable file or silently report different handwriting depending on archive order. Nothing here authorizes a physical run, recognition on private data or activation.

**Decision scope.** Agent 6 S9 §9 blocks the one-off measurement on NR2 alone and rated storage a pass by inspection. I agree on NR2. I also require the read-only failure and ambiguous capture results below to be resolved before trusting a capture. These are my recommendations under E3e §3. They do not change owner policy. Offline recognition and activation have separate prerequisites.

## GitHub handoff

| Owner | Requested evidence before reconsideration |
|---|---|
| Agent 1 | For capture, address C1–C4, report missing pages explicitly (C5) and verify the native folder itself (C6). Return a commit, failing-then-passing synthetic tests, peak memory results and proof that refused cases publish nothing. Reconcile the procedure and policy text in C8. |
| Agent 6 | Recheck NR2 on that commit, revisit S9 §9 item 7 with both permission failures and review the native directory's own access controls. Count failing TODO assertions separately. |
| Agent 11 | Keep the prototype separate. Supply the missing/partial-page policy, strict ZIP cases and ordering comparisons as acceptance criteria for Agent 1. Retest the combined resource limits at the new head. |
| Agents 2, 4, 5 and 10 | Keep native content out of activation until C5–C6 pass end to end. Close C7 before wiring study guides. Verify confirmation, lock and exam state again at delivery. |

Use the draft PR thread for follow-up with commit IDs and synthetic counts only. No real samples, machine details or raw logs.

## Capture findings

### C1 · Medium · Document memory exceeds the 300 MiB allowance (S9-NR2)

[Reader](https://github.com/d46242r4dh-cyber/remarkable-ai-bridge/blob/507b6ed01dd5e10fb4b77236adda9ca19a7b457e/src/extraction/nativeNotebook.ts#L259-L275) lines 21–33, 259–275, 304–329 and 410–413. [Capture](https://github.com/d46242r4dh-cyber/remarkable-ai-bridge/blob/507b6ed01dd5e10fb4b77236adda9ca19a7b457e/src/export/exportPdf.ts#L411-L421) parses the entire notebook. Block, item and point counters restart on each page. The returned array retains previous pages. The 32 MiB transfer cap and 256 MiB expanded ZIP cap do not bound the resulting objects.

* With limits lowered separately to 3 items, 3 blocks or 9 total points, one page of six three-point strokes failed each time. Two pages of three strokes each succeeded with **6 strokes and 18 points** in every run.
* With default limits I built a synthetic 100-page archive, checked its directory and parsed a sample page. Download **27,136,777 bytes**, declared expansion **140,027,464 bytes**. One 100,000-point stroke retained **3,200,000 bytes** in five arrays. All 100 would require **320,000,000 bytes (305.2 MiB)** just for those arrays. I verified two pages parse together. The 100-page figure is an allocation lower bound. Peak process memory was not measured. I avoided full stress loads on a memory-constrained host.
* Agent 6 S9 §§9 and 12.1 separately report roughly 712 MB growth on 400,000 short strokes and over 300 MB on deleted markers. Those are upstream measurements.

**Fix and test.** Share a document budget for retained page bytes, strokes, points, blocks and all sequence items including deletions. Charge it before allocation, consider counting one page at a time for capture, and enforce the free-memory floor during processing. Include combined limits, working buffers, counts for skipped content, cancellation and low-memory stops. Require refusal or ≤300 MiB growth on both capture and validation, separately preserving the available-memory floor. Rerun both S9-NR2 cases on a suitable isolated worker.

### C2 · Medium · A writable capture reports success

[Storage](https://github.com/d46242r4dh-cyber/remarkable-ai-bridge/blob/507b6ed01dd5e10fb4b77236adda9ca19a7b457e/src/storage/snapshotStore.ts#L1313-L1331) lines 1313–1331, `src/export/exportPdf.ts:445–454`, `src/cli/commands.ts:463–472`. A permission failure sets a flag and returns normally. The CLI prints success without reporting the flag.

**Reproduce on Windows.** Copy the depth-zero success test in `tests/integration/nativeCapture.test.ts:116–149` into a disposable test. Keep its loopback policy and temporary root. With `t.mock.method(fs.promises, 'chmod', ...)`, throw once only for mode `0o444` on the archive, then repeat independently for the manifest. Delegate every other call to the saved original. Before cleanup count writable files with `statSync(file).mode & 0o200`. Both runs returned `published=true`, `readOnlyApplied=false`, two files present and one writable. The control had zero writable files.

**Fix and test.** Make protection of both files a condition of success. Verify the result, fail closed and remove only this run's files on failure. Exercise each failure position, failed cleanup and the terminal exit code. Never hide residual files behind a successful result. Read-only attributes do not replace directory access control.

### C3 · Medium · Page selection depends on ZIP entry order (S9-NR1)

`src/extraction/nativeNotebook.ts:89–91,383–385,410–412`. Exact duplicates fail. Distinct spellings of one page pass the name set and then share a lower-case map key. Through the real experiment runner with a synthetic loopback source, a three-stroke page followed by its uppercase blank alias produced **0 strokes**. Reversing the pair produced **3**. Both were published. This changes the interpreted ink. The stored raw archive remains intact.

**Fix and test.** Reject duplicate logical names and page identities before reading any bodies. Cover both orders, case changes in each path component, exact duplicates, conflicting page lists and duplicates involving deleted pages. Require no store call on ambiguity.

### C4 · Medium · Whole-archive validation is incomplete (S9-NR1, O-N2)

`src/extraction/nativeNotebook.ts:56–118,371–426`. Selected files have bounded raw DEFLATE, length and CRC checks. In loopback, changing a listed page's declared length by −1 or +1 elicited `zip-inflate` or `zip-entry-size`. A bad page CRC elicited `zip-crc`. Each stopped after two requests with no files. A bad **metadata** CRC still published, as did disagreements in local name, unsupported flag 0x40 and an end record declaring an absent comment.

Agent 6's N1–N7 kit reproduced **11 accepted variants** on the capture reader. These were a stream name, reserved device name, fullwidth page ID, case alias, directory with data, executable, nested ZIP, foreign document member, unlisted page, differing local name and shared local record. No extraction or execution was observed. Agent 11's relay additionally reports symlink mode acceptance. The S8 symlink fixture replaces page bytes too, so its rejection alone cannot prove mode enforcement.

**Fix and test.** Constrain membership to the selected document and supported regular files. Reconcile local and central records, flags, offsets, disjoint spans, end record and directory consumption before inflation. Budget expansion ratio and totals, retain hard output bounds and verify exact stream consumption, length and CRC for every retained member. Reject unsupported entries or narrow the stated guarantee explicitly. Include a mode-only change with intact page bytes, unused corrupt members, deleted-page history, trailing data and valid controls. Keep errors content-free.

### C5 · Medium · Missing and partial pages can reach scoring (S9-NR3, O-N1)

`src/extraction/nativeNotebook.ts:280–292,320–350,363–365,405–412,449`, `scripts/e3e/nativeValidation.ts:104–134,168–170`. Missing files return null. The summary skips them and validation uses an empty stroke array. A missing file and an explicit empty page both published with one page and zero strokes. The reader can distinguish them internally. The reported counts lose the distinction.

**Reproduce.** Use `tests/unit/nativeValidation.test.ts` setup and stand-in engine. Build two copies of its synthetic PDF page, duplicate the reference lines and transcription keys for page 1, and provide two different native page IDs. Keep both IDs listed but omit the second file. The control yielded **22/22 ink strokes and four native pen jobs**. The missing case still completed with **22/0 strokes and two jobs**. A count comparison alone cannot detect this.

Other independent checks found that a v1 sample with finite coordinates and NaN pressure published and preserved NaN. A page with an unknown block also published. Agent 11's `nativeOrder.test.ts` confirmed agreement on single-layer samples, point values, shuffling and deletion, but a two-layer fixture yielded first-x order **50,60,0,10** on Agent 1 and **0,10,50,60** on Agent 11. The anchored group case produced no text or unknown-block warning on Agent 1. The physical order remains unverified.

**Fix and test.** Track missing, unreadable, incomplete and confirmed blank separately. Require finite sample attributes and valid live line data, flag unsupported scene content, layer/tie uncertainty, erasure ambiguity and fallback page order. Do not score incomplete documents as ordinary captures. Until A16 establishes blank-page representation, suspend ANSWER and refuse UNLOCK AI across the document while honouring LOCK AI. Test missing first, middle and last pages beside otherwise actionable ink. Preserve stroke directions through alignment. No current native-to-activation bypass was demonstrated.

## Privacy and integration findings

### C6 · High for private recognition · Offline input verification and containment (P-1)

[Recognition](https://github.com/d46242r4dh-cyber/remarkable-ai-bridge/blob/507b6ed01dd5e10fb4b77236adda9ca19a7b457e/scripts/e3e/nativeRecognition.ts#L31-L79) lines 31–79, `scripts/e3c/privateInput.ts:33–51,89–94`, `scripts/e3c/reviewPage.ts:348–364`. Static review found that the CLI capture path uses the production gate. Offline recognition checks the physical gate and available memory, then enumerates and reads inputs without the code and storage authorization required by `docs/SECURITY.md:48`. It verifies archive length and hash against a manifest and compares the manifest ID with the snapshot. The parsed archive's own ID is never compared again at validation. The save picker and download fallback do not enforce a run folder.

**Reproduce safely.** Create an empty temporary run folder and a synthetic sibling JSON file with schema `e3c-transcription-1`, run `synthetic`, empty lines object and a mock input hash. Pass only that sibling path and matching hash to `readTranscription`. It accepted the sibling. A mismatched hash failed. This probe used only the helper and a temporary directory. No disclosure was observed.

**Additional storage concern (static).** `src/safety/productionGate.ts:88–91` checks the data root. `src/storage/snapshotStore.ts:1110–1132,1235–1269` opens a separate sibling native folder with existence, path, link and sync checks. The data folder's owner and ACL result cannot establish the sibling's permissions. No actual user ACL was inspected.

**Fix and test.** Gate before enumeration or reads, verify each actual root including native and recognition, constrain input and save paths to the approved run, refuse links, sync destinations and unverified permissions, and remove the download fallback. Bind parsed ID, manifest, snapshot and run before invoking a recognizer. Add mock denial with zero reads, synthetic sibling ACL and path refusals, swapped manifests and valid in-run controls. Keep Agent 6 W1–W13 open for separate helper review. The Windows helper was not launched.

### C7 · Low while unwired · Study guide model calls without exam evidence (S9-X4)

Agent 4 [service](https://github.com/d46242r4dh-cyber/remarkable-ai-bridge/blob/acec4ba7cd0ab2dd79177355c38de106cc5c7f80/src/study/service.ts#L465-L468), `src/study/studyGuide.ts:161–171`, `src/contracts/study.ts:13`. With an in-memory store, fixed clock, two synthetic definition blocks and a counting provider, call `engine.studyGuide(notes, signal)` once per provider. With no exam state I observed **2 calls with local=true and 2 with local=false**. Both providers were inert stubs. No external call or live exam bypass was observed. S9-X4 is a failing TODO even though the test process exits successfully.

**Fix and test.** Read fresh authoritative lock and exam state before each model call. Require explicit unrestricted state and a local provider for this path. Cancel remaining calls if state changes. Test omitted, malformed, active and changing states, both provider types and a permitted control. An active lock must prevent assistance altogether. Agent 4's tutor hint path did pass the corresponding negative cases.

### C8 · Low · Policy text and source evidence need reconciliation

Agent 1 `docs/SECURITY.md:14,35,60` describes root-only listing and disabled storage. `src/safety/networkGuard.ts:69–77,219` includes a folder listing, while `src/storage/snapshotStore.ts:256` enables gated production storage. `docs/E2-PROCEDURE.md:25` records owner approval for storage. This is stale guidance, not evidence of unauthorized enablement. Production templates still exclude downloads and the experiment switch is false.

`src/export/exportPdf.ts:125–133,425–437` allows two unavailable modification stamps to yield `unknown`. `src/cli/commands.ts:469` reports this honestly. State in E3e §3 whether indeterminate evidence requires refusal. For a run requiring unchanged metadata, require known equality. Test equal, changed, both absent and one absent.

## Verification record

All runs used Node 26.15.0 on Windows, one test worker, synthetic inputs, local mocks and temporary storage. No physical experiment, private notebook contents, real recognizer or external model. No production files changed or branches merged. A focused Agent 1 gate test used its existing real-folder metadata guard (existence and directory shape only if present, no notebook contents). No metadata from it is reproduced here. The wider rerun excluded the three test files importing that guard.

| Checkout and suite | Result |
|---|---|
| Report branch on main, `npm test` | 743 passed, zero skipped |
| A1 focused native unit tests, capture integration, production gate, static safety and boundaries | 79 passed. Broader tracked suite excluding `productionGate`, `storageRoot` and `remediation1c7a` test files passed 887. Counts overlap. Clean A1 privacy scan had zero findings. |
| A6 `s9E3e.test.ts` on A1 | 21 passed with test names containing `S9-NR2` or `60 MiB` filtered out. Three large cases excluded. Depth one made exactly four loopback GETs with four route checks. Closed policy used zero requests. Single use, allowlist, redirect, framing, timeout, source-change and no-retry checks passed. |
| A6 `s8NativeKit.test.ts` on A1 | 4 passed, 3 failed groups (N1–N7, N8, R5–R7 at R5), 1 Python self-check skipped. The scratch adapter matched capture's ID and page-count checks, returned selected raw page bytes and computed SHA-256. A1 has no completeness field. The adapter modeled successful parsing as usable, so R5 describes downstream policy, not an explicit true field returned by A1. |
| A6 S8 on A11 using `tests/fixtures/agent11/agent6KitAdapter.ts` | 7 passed, same Python self-check skipped. |
| A11 `native*.test.ts` and `inflateAcceptance.test.ts` | 105 passed, 1 physical-input case skipped. Resolved partner imports to A1–A3 and used A8's synthetic ambiguity catalogue. The inflate adapter mirrored A1's one-line bounded zlib call. The 19 contract and 13 reader cases exercise that equivalent and A11's reader. Actual A1 handling was tested separately in loopback. |
| A2 activation unit suite and confirmation flow | 262 passed. A6 confirmation, owner action and exam suites initially passed 37 with four A4-only skips. A10 companion over A2 passed all 22 confirmation checks in each of peer and restart modes. |
| A4 exam and hint suites, A5 delivery journal | 85 and 22 passed respectively. A4 authorization plus initial A6 exam suite passed 29 with ten A2-only skips. |
| Updated A6 checkpoint 8 `s9ExamStudy.test.ts` | On A2, 10 passed and six A4 cases skipped. On A4, five passed, ten A2 cases skipped, one failing TODO (C7). All seven study modes, exam persistence, attempted handwritten unlock, pending delivery and expiry were exercised on A2. |

**Interpretation.** Tests are branch-local unless explicitly paired. The A11 prototype at `ed3462d` now counts ready items incrementally and has document limits of 24 MiB page data, 400,000 points, 12,000 lines and 40,000 blocks. With A6's synthetic concurrent markers, 2,000 completed and 50,000 became unreadable with `TOO_LARGE`. This improves on A6's earlier NR2c/NR2d target. The large mixed workload was not remeasured. No credit transfers automatically to A1. A passing divergence test confirms the readers disagree.

**Missing end-to-end evidence.** Carry completeness through recognition, confirmation, persistence and delivery. Check lock precedence during work, restart, uncertain lock suspension, AI Control-only unlock, owner-only lifting of suspension, exam expiry without automatic resume and no composition, model calls or upload while locked. Verify D4-R5 version binding and D4-P private held-page expiry on the actual integration root. Require cleared review and separate owner authorization before any device work.

## Reproduction notes and source pins

Use disposable detached checkouts at the hashes below. Run `node --test --test-concurrency=1 --test-timeout=60000 <test-files>` from each target. To run another branch's kit, copy only its tests and test helpers into the same relative paths in the disposable checkout. Keep adapter scripts outside the report branch. Use absolute file URLs for ES module imports on Windows. Never set a physical acceptance directory.

1. A1 focused files are `tests/unit/native*.test.ts`, `tests/integration/nativeCapture.test.ts` and the `productionGate`, `productionSafety`, `boundaries` unit files. For a fully isolated rerun omit the metadata guard test in `productionGate`. A6 kits live in `tests/security/agent6/`. Set `A6_NATIVE_ADAPTER` to the chosen scratch adapter or A11's supplied adapter. The kit interface is documented at the top of `s8NativeKit.test.ts`.
2. For C1 use A6 `nativeSynth.ts` in A1's scratch checkout. Run the following as a local ES module. It reads only one page body.

```js
import { synPage, synRmdoc } from './tests/security/agent6/nativeSynth.ts'
import { readZipDirectory, readZipEntry, parseRmV6 } from './src/extraction/nativeNotebook.ts'
const sample = synPage({ strokes: 1, points: 100000 })
const bytes = synRmdoc(Array(100).fill(sample))
const dir = readZipDirectory(bytes)
const pages = dir.filter(e => e.name.endsWith('.rm'))
const s = parseRmV6(readZipEntry(bytes, pages[0])).strokes[0]
const retained = [s.xy, s.speed, s.direction, s.width, s.pressure]
  .reduce((n, a) => n + a.byteLength, 0)
console.log(bytes.length, dir.reduce((n, e) => n + e.size, 0), pages.length * retained)
```

3. For C3–C5 use A1's `syntheticRmdoc.ts` in the depth-zero mock test. Create a `zip` with a single `.content` listing one synthetic page via `pages: [PAGE]`. Add `<doc>/<page>.rm` from `rmV6(strokes)`. Add an uppercase spelling with `rmV6([])`, then swap them. Supply each body to `tablet({body})`. Compare the report's ink count and temporary files. In separate runs omit the page, include an empty page, set `corruptCrc` on a page or metadata entry, and vary `declaredSize` by one on a page. Change only the local filename, set unsupported flags, or declare a one-byte comment without supplying it. Check for refusal before publication.
4. A2 files are `tests/unit/activation/*.test.ts` and `tests/integration/ai/confirmationFlow.test.ts`. Add A6 `s9ConfirmKit`, `s9OwnerAction` and `s9ExamStudy` tests. Repeat confirmation with `A6_A10_A2` pointing to A10's `prototypes/agent10/app/adapters/a2.mjs` file URL and `A6_PEER` unset, then set to `restart`. A4 uses the study unit exam, hint and authorization files plus A6's exam kit. Check both provider labels independently because the first failing assertion in X4 stops its loop.

**Review basis.** Main and A1 `docs/AGENTS.md`, `docs/SECURITY.md`, `docs/SPECIFICATION.md`, A1 E2 and E3e procedures, [A6 S9](https://github.com/d46242r4dh-cyber/remarkable-ai-bridge/blob/91589ddfee30d8a2776ee8d34625d050533c5299/docs/agent6/S9-SECURITY.md) §§6, 8–9 and 11–13, [A11 relay](https://github.com/d46242r4dh-cyber/remarkable-ai-bridge/blob/ed3462d8ac746487aeca559d39ce1a383dbfb707/docs/agent11/AGENT1-RELAY.md) and A16 protocol, A2 D4/D5 implementation, A4 handoff and A5 I9 and defect register. Branches listed for inventory alone were not audited in full.

| Role | Remote branch | Commit |
|---|---|---|
| Base | main | `ed69d20b5e7b30c51cff6b55499d39675a03b780` |
| A1 | agent1/b1-b2-preparation | `507b6ed01dd5e10fb4b77236adda9ca19a7b457e` |
| A2 | claude/hopeful-hypatia-airb3y | `cbba702b8635a38045df9a57447d74125b82c8f7` |
| A3 | claude/gracious-franklin-mu1roc | `c4c102b505b72b8f2c1baa17d8495e72d13aca4e` |
| A4 | claude/cool-johnson-gv6yvt | `acec4ba7cd0ab2dd79177355c38de106cc5c7f80` |
| A5 | claude/laughing-carson-w2zon4 | `d8b68eb28302b7f7d62aa5b54006b0407a37fcbe` |
| A6 | claude/gracious-ptolemy-diqzze | `91589ddfee30d8a2776ee8d34625d050533c5299` |
| A7 | claude/beautiful-hawking-43ub15 | `0a49afed9bea3bf355a5b796b7f84f726c88bd6a` |
| A8 | claude/eloquent-feynman-1tsz2b | `4bb0835ecf5c6cf1a5b37122168b9c760365666b` |
| A9 | claude/eager-meitner-t259yf | `81196bf3c829434e76310c215dae16873eb8ecaf` |
| A10 | claude/friendly-fermi-u5mlzi | `ac6f033831880bc101dc871cee31fe8e6351d8a7` |
| A11 | claude/upbeat-ritchie-i1tds2 | `ed3462d8ac746487aeca559d39ce1a383dbfb707` |
| Coordination proposal | codex3/coordination-prototype | `75cc0c8e7369f50457c51a0ce284baf6b89b708b` |

The initial A6 kit was `f3c7cacd8f475ed8ed726836046db31ef33e949e`. The update changed S9 exam and governor tests plus the register. The native kits were unchanged. A5 delivery tests were repeated after `fcffe285a7de6b9a1c5c4f8134c240d183e591eb` advanced to the listed head.
