# P1f checkpoint 6 — final integration verification

Agent 2, P1f section P.
- Starting commit: `a945a1b` (P1e).
- Branch: `claude/hopeful-hypatia-airb3y`.
- `origin/main` is `ed69d20`, untouched.

**No integration-readiness claim is made: gates remain open (§5).**

## 1. Heads reviewed

| Agent | Branch | At P1f start | Refreshed at checkpoint 6 |
|---|---|---|---|
| 1 | `agent1/b1-b2-preparation` | `874e50e` | `34d64f4` (E3a extraction, handoff) |
| 3 | `claude/gracious-franklin-mu1roc` | `db1d9ab` | `33a1f32` (Batch 4) |
| 4 | `claude/cool-johnson-gv6yvt` | `47ec426` | `6fbfcba` (batch 5) |
| 5 | `claude/laughing-carson-w2zon4` | `028746d` | `0c242fb` (I7 readiness report) |
| 6 | `claude/gracious-ptolemy-diqzze` | `3057d02` | `820ed35` (S6 release gates) |
| 7 | `claude/beautiful-hawking-43ub15` | `ffd5964` | `799f5c1` (P7.3 resource policy) |
| 8 | `claude/eloquent-feynman-1tsz2b` | `c3641a2` | `541c6f4` (R8.4) |
| 9 | `claude/eager-meitner-t259yf` | `98d3557` | `a5608b6` (R9.4 handoffs) |
| 10 | `claude/friendly-fermi-u5mlzi` | `98b4452` | `ab0592f` (UX10.3) |
| 11 | `claude/upbeat-ritchie-i1tds2` | `25e4a2c` | `3c8ee28` (handoff patches) |

## 2. Handoffs addressed to Agent 2 at the refreshed heads

| Source | Item | Outcome |
|---|---|---|
| A9 R9.4 §3 / A5 H2-8 | **R9-L02** (High): physics hint stating the withheld result in guided modes | **Candidate fix** (`study.ts`). Only a withheld **result** counts as known, and a hint that *states* a value not among the question's values is replaced. Agent 9 `learning3` overlay (`ed69d20` + this tree + A3 `33a1f32`): 18 pass, 0 fail, **9/9 R9-L02 TODOs now pass**, controls pass. Own regression: `hintStatedResult.test.ts` (14; removing the fix makes 12 fail) |
| A9 R9.4 §1 | Independent verification of `e4d0044` (checkpoints 1–3) | Agent 9: 5/5 mandatory end-to-end tests; suite identical test by test to its cutoff; 0 fail |
| A5 H2-1 | Stale D-23 documentation | **Corrected**: `SECURITY-REMEDIATION.md` (D-23 row), `CONTRACT-COMPATIBILITY.md` (cancellation row): request versus pass cancellation |
| A5 H2-4, H2-6 | Lock rollback; durable integer epochs | Implemented at checkpoint 1. Agent 5 `[I6 D-08 rollback]` passes; Agent 6 D08, D08b and D08d pass |
| A5 H2-5 | Reconciliation byte length | Contract proposal (Agent 1); not changed |
| A5 H2-7 | OD-8 vocabulary | Recorded policy difference (#36a/b/c) |
| A6 S6-G15, G15b | Number words after `=`, lists, full-width digits, radicals in words | **Candidate fix** (`study.ts`); both TODOs now pass |
| A11 | `agent2.patch` (search hook, bridge output) | **Reviewed, not applied.** It needs `src/agent11/` copied in, outside Agent 2 ownership, and is intended for the owner's integration stage. Checked against this tree: new files apply cleanly; the `answerFlow.ts` hunk applies with fuzz 2 (context moved by the optional `recognitionCache` field). No semantic conflict. With the cache on, `onRecognized` also receives cached results, which is fine for indexing |

## 3. Independent suites (this tree, exact identities)

### Agent 6 @ `820ed35`
439 tests: 202 pass, 2 fail, 217 skipped (other agents' modules), 18 TODO.

| Class | Identities |
|---|---|
| **TODO findings that now pass** (candidate fixes; Agent 6 promotes) | S6-D01d, S6-D08, S6-D08b, S6-D08d, S6-E07b, S6-E07c, S6-E07d, S8-O1, S8-O2, S6-I09b, S6-G15, S6-G15b |
| **Non-TODO failures: fixture disagreement** | "S6-I09 control: an unmodified stored response loads identically" and "S6-I09 control: truncated or non-JSON response records are refused". The fixture `RESP` uses a block `{ type: 'text' }`, which is not in the `ComposedBlock` union, and P1f's strict schema refuses it on save (section F: an unsupported schema is refused). A scratch copy of the file with `type: 'paragraph'` (the only change) passes both controls **and** the S6-I09 bit-flip TODO. Agent 6's test was not modified |
| Still open, contract or tooling | S6-I05c (transport evidence for idempotency: contract), S6-K06 ×2 and S6-K06b (shared privacy scan, not Agent 2 code) |
| Still open, documented limit | S6-D08c: a whole-store restore cannot be detected from inside the store (OD-P1f-2) |
| Still open, fixture | S6-I09 (the bit-flip TODO): passes with a valid block type, as above |

### Agent 5 @ `0c242fb` (A2 compat)
112 tests: 92 pass, 5 fail, 10 skipped, 5 TODO.

| Failure | Class |
|---|---|
| `[K-3] (#24b)` cancelled pass abandons | **Policy**: OD-1 scope (request versus pass), owner decision pending |
| `[K-6] (#36a)` corrupt response → `failed` | **Policy**: OD-8 vocabulary; Agent 2 routes to `needs-owner` as the brief and Agent 5's OD-8 recommend |
| `[K-6] (#36b)`, `(#36c)` corrupt PDF → `failed` | **Policy**: OD-8 vocabulary (Agent 5 H2-7: recorded difference) |
| `[D-01 polling]` positive control (new ANSWER on a late page) | **Policy**: OD-P1f-1. Without a trusted page count, a late page cannot be told apart from a missing last page (S6-D01d). Answered once Agent 1 supplies the trusted count |

### Agent 9 @ `a5608b6` (`learning3` overlay)
32 tests: 18 pass, 0 fail, 5 skipped (pending integration), 9 TODO (all R9-L02, now passing).

## 4. Agent 2 suites

| Suite | Result |
|---|---|
| Focused (activation, recognition, context, ai, compose, integration/ai, boundaries, production safety) | **911/911** |
| Full `npm test`, run 1 | 1,631 tests: 1,519 pass, **100 fail**, 12 skipped |
| Full `npm test`, run 2 | identical, test by test |
| Failure identities against the P1e baseline | **identical set (117 distinct identities, parents included); 0 new, 0 removed.** All are the pre-existing Windows-dependent failures (Agent 1 storage and CLI), unverified on Windows |
| Privacy scan | 0 findings |
| Ownership | only Agent 2 paths |
| Contracts | `git diff origin/main -- src/contracts` empty |

**Mutation checks during P1f** (each reverted):

| Mutation | Tests that failed |
|---|---|
| Ensemble reverted to similarity | 32 |
| Command skeleton reduced to letters | 21 |
| Late-page handling off | 7 |
| Gap check off | 3 |
| Checksum comparison off | 3 |
| Baseline mode using the cache | 1 |
| Queue bound off | 1 |
| No ledger marker write | 1 |
| No first full scan | 6 |
| R9-L02 statement rule off | 12 |

## 4a. Follow-up: Agent 6 S7 findings (Agent 6 @ `4af06b7`)

Agent 6 re-tested `8b94600` and reported five findings still open in Agent 2 code. All five are fixed in the follow-up commit. These are candidate fixes; Agent 6 decides when a TODO is promoted.

| Finding | Fix | Own regression |
|---|---|---|
| **S6-D08f**: an older unlocked record restored while the high-water mark is missing was accepted | `lockState.ts`: a **sequenced** record with no mark reads as rolled back (locked, `fail-closed`). Only a legacy record without `seq` (written before P1f) may stand without a mark. The PC unlock recovers | `lockRollback.test.ts` (S6-D08f) |
| **S6-E07e**: a command on its own LaTeX **row** (`x \\ \text{ANSWER}`, aligned, array, cases, substack, `\cr`) was drawn alone | `commandSafety.ts` `defuseLatexRows`: each row is judged on its own (environment markers ignored). A command row is prefixed with `\text{command word: }`, which keeps braces and alignment and makes the drawn row prose | `commandRows.test.ts` (8 row forms, negative controls, brace balance) |
| **S6-E07f**: the word wrap left a command word alone on a line (“… then write” / “ANSWER”) | `pdf/render.ts`: after wrapping (text and linear maths), a line that reads as a command takes the last word of the line above (“write ANSWER”). No word is reworded or lost | `commandRows.test.ts`: 120 sentences × paragraph and notice, headings; fails without the fix |
| **S8-O1b**: a dot product merged with a cross product | `ensemble.ts` `mathKey`: `×` and `\times` are kept apart from `·`, `\cdot` and `*`. Next to a digit, `×` is an ordinary product (`3 × 4` ≡ `3 \cdot 4`) | `ensembleCorrectness.test.ts`: two material pairs, scalar positive controls |
| **S8-O2b**: one-letter changes between real terms merged (afferent/efferent, proton/photon, alkane/alkene, …) | `ensemble.ts` `textAgree`: any difference inside a word separates the readings. Without a lexicon a slip cannot be told from a different term; the conflict is shown instead. The confusable-word list is removed as no longer needed | 9 material pairs. The former “one spelling slip” equivalence is now a separated pair |

**Cost of S8-O2b:** two recognizers that disagree by one letter now show a conflict instead of merging. This is the safe direction (the student is asked, nothing is guessed).

**Results after the follow-up:**
- Agent 6 @ `4af06b7`: 230 pass, 0 fail. D08f, E07e, E07f, S8-O1b and S8-O2b now pass as TODOs. The 5 TODOs still failing are outside Agent 2 code or a documented limit: S6-I05c (contract), S6-K06 ×2 and S6-K06b (shared privacy scan), S6-D08c (OD-P1f-2).
- Agent 5 @ `0c242fb`: 92 pass, the same 5 policy failures (§3).
- Agent 2 focused suite: 936/936.
- Full `npm test`: 1,656 tests, 1,544 pass, 100 fail, 12 skipped. The failing identities are the same 117 as the baseline (Windows and filesystem-dependent export and storage tests); none is new.
- The Agent 9 overlay was not re-run: `study.ts` is unchanged since checkpoint 6.

**OD-P1f-1 refinement (Agent 6):** a trusted page count must come from the **same document version** as the snapshot. Metadata that agrees with a truncated (stale) export would otherwise let a locked-period ANSWER run. Recorded in `P1F-OWNER-DECISIONS.md`.

**Functional notes from Agent 6 (recorded, not changed):**
- Without a trusted count, the first ANSWER on a new page is consumed without a notice (OD-P1f-1).
- An abort during generation consumes the command without a notice.

Both are owner-facing behaviour and remain open.

## 4b. Second follow-up: Agent 6 verification of `ddfc903` (Agent 6 @ `980aa50`)

Agent 6 independently verified D08f, E07e, E07f, S8-O1b, S8-O2b, G15/G15b and R9-L02 as fixed. Each fails at `8b94600`, passes at `ddfc903`, and fails again when its fix is reverted. Agent 6 then reported new findings, all in Agent 2 code. All are addressed as candidate fixes:

| Finding | Fix | Own regression |
|---|---|---|
| **S6-E10c** (Medium): `assessLocalTransport` trusted the `verifiedBy` field of any object | `claimLocalEvidenceIssuer()`: one issuer per process, claimed by the network guard at start-up (a second claim throws). Issued evidence is frozen and recorded in a module-private `WeakSet`. Evidence is recognized by **identity**; a hand-made or copied object gives `evidence-not-issued`. Limit: in one process this is not a boundary against code that runs before the guard claims the issuer | `localTransport.test.ts` (forged, copied, frozen, second claim) |
| **S6-E07g** (Low-Medium): the wrap guard missed a paragraph that starts with a command, a long word above one, and the line above after a move | **Output-side check** in `pdf/render.ts`. After each block is laid out, every drawn baseline is read back from the PDF operators in two groupings (drawing order, split at each vertical move; and all runs on one absolute baseline, including rise). If any reads as a command, the block is redrawn with command words bound to their neighbours (no-break space; maths shown as written). If that still draws one, the block becomes a notice (**fail closed**) | `commandRows.test.ts` (paragraph cases, `drawnBaselines` groupings) |
| **S6-E07h** (Low-Medium): single-row environments, fraction parts, scripts and binomials drew a command alone | Closed by the same output-side check | `commandRows.test.ts` (7 layouts) |
| **S8-O1c** (Low): `a × 2b` merged with `a · 2b` | `mathKey`: `×` is an ordinary product only **between two numbers** | 3 material pairs; positive controls with numbers only. My own older test, which assumed `x × 2` is scalar, was updated |
| **S6-E10b** (Low): non-canonical loopback spellings were accepted after URL normalization | `checkLocalEndpoint`: a URL that differs from `new URL(url).href` gives `url-not-canonical` | 6 spellings (trailing dot, `127.1`, decimal, hex, octal, upper-case scheme). My own control, which accepted `127.1`, was reversed |
| **R5 note**: the digest was configured but never compared with the served model | **Claim corrected**: only the model name is claimed as pinned (source comment, `P1F-ADVANCED-ACADEMIC-TRANSPORT.md`). Verifying the digest needs a read-only metadata call, which is added to OD-P1f-9 for decision. No path was added | — |

**Cost of the output-side check.** In 99 adversarial paragraphs (Agent 6's E07g shapes), 30 needed the bound-words redraw and **none** was withheld. The LaTeX cases are shown as written source. Ordinary blocks render byte for byte as before; the extra cost is one scan of each block's operators.

**Results after the second follow-up:**
- Agent 6 @ `980aa50`: 238 pass, 0 fail. The five new findings pass. The only TODOs still failing are S6-I05c, S6-K06 ×2, S6-K06b and S6-D08c.
- Agent 5 @ `0c242fb`: 92 pass, with the same 5 policy failures.
- Agent 2 focused suite: 952/952.
- Full `npm test`: 1,672 tests, 1,560 pass, 100 fail, 12 skipped. The failures are the same 117 identities as the baseline.

**Still open from before:** S6-D08c (owner decision T3, OD-P1f-2). S6-I05c is addressed in §4c.

## 4c. Third follow-up: S6-I05c (Agent 6 @ `08cae46` verified `79275a6`)

Agent 6 independently verified E07g, E07h, S8-O1c, E10b and E10c. Each fails at `ddfc903`, passes at `79275a6`, and fails again when its fix is reverted.

| Finding | Fix | Own regression |
|---|---|---|
| **S6-I05c**: a port that declared `idempotentUploads: true` itself was trusted to resend after a lost confirmation | `delivery.ts`: `claimUploadGuaranteeIssuer()` follows the same pattern as the E10c evidence issuer: one issuer per process, claimed by Agent 1's transport once duplicate safety is established (contract C-S3-6), and a second claim throws. Issued guarantees are frozen and recognized by identity. A self-declared object is ignored, so an ambiguous outcome is reconciled and never resent. This matches Agent 5's reference rule J-3 | `securityRemediation.test.ts` (S6-I05c; fails without the fix). My own tests for established duplicate safety now use issued guarantees |

The physical tablet still has no established duplicate safety; nothing issues guarantees in production code.

**Results:**
- Agent 6 @ `08cae46`: 246 pass, 0 fail; S6-I05c passes. The only TODOs still failing are S6-K06 ×2 and S6-K06b (the shared privacy scan, not Agent 2 code) and S6-D08c (owner decision).
- Agent 5 @ `0c242fb`: 92 pass, with the same 5 policy failures.
- Agent 2 focused suite: 953/953.
- Full `npm test`: 1,673 tests, 100 fail. The failures are the same 117 identities as the baseline.

## 4d. Integration review: Agent 1 E3b adapter `src/recognition/inkRecognition.ts` (unmerged, `32a2c4b`)

Agent 6 (checkpoint `ec3e0a4`) noted that Agent 1's E3b head adds a file in Agent 2's area. I reviewed it **read-only**. It is not imported, copied or modified here. Whether Agent 2 owns it after integration is the **owner's decision (OD-P1f-11, proposed)**. Agent 2 is willing to own it once the items below are resolved.

**Sound as written:**
- Pure: no process, file or network access.
- Uses the shared recognition contract unchanged and validates every result.
- Engine text is treated as untrusted.
- The command rule is conservative: a line is ANSWER only when it is one word whose top candidate is exactly `ANSWER` and nothing on it is crossed out. ANSWER among alternatives never triggers.
- Agent 6 S7-K08 (info): `PageExtraction` comes from `src/extraction/` through a type-only import. This is erased at runtime and must stay `import type` (the inline `import { type … }` form loads the module).

**Integration problems (for Agent 1 and the owner; nothing changed on this branch):**

| # | Problem | Effect | Proposal |
|---|---|---|---|
| E3b-1 | Fixed confidences: 0.5 per line, 0.3 with exclusions (`CONFIDENCE`; the Windows recognizer gives none). The activation thresholds are ANSWER 0.9, LOCK AI 0.9, UNLOCK AI 0.95, with a floor of 0.75 | A handwritten **LOCK AI** or **UNLOCK AI** line reaches the detector as an ordinary text block below every threshold and **never activates**. A missed LOCK AI is the **unsafe** direction (approved rule: a new LOCK AI is honoured) | Do **not** lower the thresholds. Either the adapter reports LOCK AI and UNLOCK AI through the same exact-top-candidate rule as ANSWER, or the engine supplies calibrated confidence. Until then, the E3b path must not be the only recognizer for the AI Control notebook |
| E3b-2 | ANSWER lines are removed from `result.blocks` and reported only in `commands`, with no confidence, for the integration to turn into activation events | That route would bypass the detector's checks (standalone, upper case, undecorated, single line, threshold) and their single implementation | Feed adapter commands into the **same** detector path (for example a command-evidence field the detector checks). This is a shared-contract question for Agent 1 and Agent 2; no contract was changed |
| E3b-3 | `possibleCommand` (ANSWER only among alternatives) never triggers | Correct and safe. It could prompt the student ("did you mean ANSWER?") but must never activate | Keep |

**Agent 6 confirmation (G15c):** at `79275a6`, the Agent 2 study path blocks "x = 3 times the square root of two", "x = three root two" and "x = 3 root 2" when the withheld answer is 3√2. Agent 3's hint ladder still keeps them (S6-G15c, Agent 3), so the Agent 2 layer is what keeps the end-to-end result safe. It stays in place.

## 4e. Fourth follow-up: S7-D09 concurrent lock operations (Agent 6 @ `4e8b3bd`, Agent 5 I8-L1)

Agent 6 verified `18cba6a`: S6-I05c is closed. It fails again when the old check is restored.

| Finding | Fix | Own regression |
|---|---|---|
| **S7-D09** (Medium): two lock operations in flight together interleaved, and the write that landed last won, not the call made last. Examples: a PC lock lost to a handwritten unlock (which even returned `unlocked`); a handwritten LOCK AI lost to a PC unlock in flight; a later LOCK lost to an earlier unlock | `lockState.ts`: every lock operation in the process (read, decide, record write, mark write), including reads, runs **one at a time, in call order**, through one promise chain. This holds for every controller, whatever store object or wrapper it was given. A failed operation does not block the next one | `lockConcurrency.test.ts` (7 tests: Agent 6's three sequences, two controllers, two views of one store, failure, serial control). All four race tests fail without the fix |

**Limits:**
- A second **process** (for example a CLI LOCK while the bridge runs) is not ordered. That needs a store-level compare-and-set (OD-P1f-7); until then, one writer process only.
- A store write that never returns holds every later lock operation, reads included. This is the fail-safe direction: nothing proceeds on an unknown lock state.

**Results:**
- Agent 6 @ `4e8b3bd`: 250 pass, 0 fail; S7-D09 passes.
- Agent 5 @ `41729ca`: 93 pass, with the same 5 policy failures. Their TODO `[I8 lock race] two interleaved lock writers…` cannot finish under any one-at-a-time ordering. It holds writer A's put at a gate and waits for writer B's `pcLock()` to finish **before** releasing the gate. With call order, B waits for A, so the test is cancelled when the event loop drains, and the outcome is locked. Agent 6's S7-D09 test, with the release in the right place, passes. The I8 test needs to release the gate before it awaits B.
- Agent 2 focused suite: 960/960.
- Full `npm test`: 1,680 tests, 100 fail. The failures are the same 117 identities as the baseline.

## 5. Open gates (why no readiness claim)

| Class | Items |
|---|---|
| **Owner decisions** (none approved) | OD-1 scope, OD-8 vocabulary, OD-P1f-1 to OD-P1f-11 (`P1F-OWNER-DECISIONS.md`) |
| **Contract-dependent** | Trusted page count source (Agent 1 `expectedPageCount`); the transport claiming the evidence and guarantee issuers (S6-E10, S6-I05c; OD-P1f-9, C-S3-6); reconciliation byte length (H2-5); `keys(ns, prefix)` or index namespace (OD-P1f-6); store compare-and-set (OD-P1f-7); restore signal (OD-P1f-2) |
| **Physical dependencies** | Real handwriting exports and recognition evaluation; Windows store durability and cross-process atomicity (H6-5); tablet upload and reconciliation; laptop measurements under the resource policy; local model via Agent 1's network guard |
| **Other agents' release blockers** | R9-M10, R9-M11, R9-P01 (Agent 3) |
| **Fixture** | Agent 6 S6-I09 `type: 'text'` block (§3) |

## 6. Checkpoints

| # | Commit | Content |
|---|---|---|
| 1 | `89e9d53` | Recognition correctness, activation security |
| 2 | `8b94600` | Response integrity, command safety |
| 3 | `e4d0044` | Hashing and image encoding performance |
| 4 | `b6073ca` | Staged recognition, ledger scalability |
| 5 | `7d1a2c1` | Advanced handwriting, local transport, reasoning, study packs |
| 6 | `9f8e9a2` | Final verification, R9-L02 and S6-G15 fixes, owner decisions, resource policy, documentation |
| 6a | `ddfc903` | Follow-up: Agent 6 S7 findings D08f, E07e, E07f, S8-O1b, S8-O2b (§4a) |
| 6b | `79275a6` | Second follow-up: S6-E10c, E07g, E07h, S8-O1c, E10b, R5 claim (§4b) |
| 6c | `18cba6a` | Third follow-up: S6-I05c, self-declared upload guarantees ignored (§4c) |
| 6d | `66595ac` | Integration review of Agent 1's E3b adapter (§4d); no code change |
| 6e | this commit | Fourth follow-up: S7-D09, lock operations serialized in call order (§4e) |
