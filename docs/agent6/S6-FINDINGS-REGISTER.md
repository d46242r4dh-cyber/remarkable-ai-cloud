# Agent 6 S6 findings register

S6 is remediation verification and production-readiness review. It started from Agent 6 `3057d02`, the accepted S5 milestone. S5 was "a completed independent security verification milestone, not a production security sign-off". Every S5 finding, test, mutation control, gate and checkpoint is preserved. Nothing here authorizes a physical experiment, a model run or production activation.

## 1. S6 cutoff (fixed)

| Agent | S5 final | **S6 cutoff** | New since S5 relevant to Agent 6 |
|---|---|---|---|
| A1 | `909ab35` | **`874e50e`** | `0bb77f9` E2 owner visual acceptance (one synthetic one-page notebook); E3a checkpoints 1–3 (`31604ef`, `8ba73ce`, `874e50e`): bounded PDF parser, vector extraction, stroke reconstruction, rasterization |
| A2 | `66f6b07` | **`a945a1b`** | `dd1199e` academic recognition aids; `73e4584` reasoning and PDF acceptance, overlays; `a945a1b` conformance kit, integration readiness, ledger CAS transition tokens |
| A3 | `a93d30a` | **`db1d9ab`** | Batch 4 C (`5e8a5c4`), D (`81bf1bb`, student-work verification with mistake models), E (`db1d9ab`, connected objects, collisions) |
| A4 | `47ec426` | `47ec426` | — |
| A5 | `e56ebfd` | **`028746d`** | I7 checkpoint 1: `durableFs` power-loss model, `journalStore` delivery journal on the CAS store model |
| A7 | `ffd5964` | `ffd5964` | — (its integrity and segmentation results were already at this head; first reviewed in S6) |
| A8 | `c305a6a` | `c305a6a` | — |
| A9 | `2fc9247` | **`98d3557`** | R9.3 checkpoints 4–5: learning leakage (R9-L02), activation and delivery, endurance |
| A10 | `adefa2b` | **`98b4452`** | UX documents |
| A11 | `1909e84` | **`45a0e18`** | Prototypes |
| main | `ed69d20` | `ed69d20` | — |

Post-cutoff developments are not assessed. Every status below is at the S6 cutoff.

**Old/new verification pairs used in S6:** A2 `66f6b07` → `a945a1b`; A3 `a93d30a` → `db1d9ab`. Agent 9's R9-L02 was re-run on a disposable scratch tree (A2 `a945a1b` + A3 `db1d9ab` `src/subjects`), never pushed.

Status codes are unchanged from S5: IV, PV, OR, CF, SY, CD, WD, PD, UN.

## 2. Independently verified in S6

No Agent 6 finding was closed in S6. **No TODO passed unexpectedly at any of the 11 heads.** Owners' completion reports were not used to close anything.

What S6 did verify (invariants, not closures):

| Area | Verified property | At | Test |
|---|---|---|---|
| Activation | A missing **first** page in the first post-unlock export: its locked-period ANSWER is never executed later | A2 `a945a1b`, `66f6b07` | `s6Activation` |
| Activation | Duplicate page indexes are an incomplete batch, not a baseline (mutation: needs both the contiguity check and `validBatch` removed) | both | `s6Activation` |
| Activation | The unlock baseline recognizes every page afresh; no recognition cache exists. A recognizer cannot bind a stale snapshot id (`recognizePage` binds `snapshot` and `pageIndex` from the input page). | both | `s6Activation` |
| Activation | A moved or copied notebook first seen after unlock: its old ANSWER is baselined; a new ANSWER is answered (control) | both | `s6Activation` |
| Activation | Restart during generation: no model call, no upload, no `processing` or `reserved` entry left (now reads the production `ledger.list`; mutation in `engine.recover` kills it) | both | `s5Activation` |
| Detection | Only an exact standalone upper-case text line activates. Invisible, bidi, look-alike, full-width, soft-hyphen, split, negated, `ANSWER?`, maths-block, multi-line, shared-line and lower-case variants never activate. Thresholds 0.89 and 0.94 do not activate. `validateThresholds({UNLOCK_AI:0.5})` throws. | both | `s6Injection` |
| Rendering | Look-alike, full-width, zero-width and bidi command lines render as `?NSWER` etc. (WinAnsi), never as a command line; the soft hyphen is removed by the defuser | both | `s6Injection` |
| Academic | Batch 4 D: six hand-derived wrong steps are reported as mistakes with a failed check and are never labelled verified; correct steps are accepted (control) | A3 `db1d9ab` | `s6Academic` |
| Tutoring | Digits, fractions, decimals, sums, powers, radicals and "x is four" disclosures are blocked in hint mode; mutation (disable number words) kills it | A2 both | `s6Tutoring` |
| PDF | Agent 1 E3a: orphan page objects are never pages; `/Count` is reported and never trusted; duplicate kid and cycles refused; depth and page limits; callers cannot raise limits; malformed, truncated, encrypted and bad-length files fail closed; no native page identifier is exposed. **5 mutations, all killed.** | A1 `874e50e` | `s6PdfExtraction` |

**Agent 3 Batch 4 D (not an Agent 6 finding):** at `a93d30a` the same wrong steps were "could not be fully verified"; at `db1d9ab` they are named mistakes. Neither head labelled them verified, so this is improved detection, not a closed defect.

## 3. Partial fixes (status at the S6 cutoff)

| ID | Verified part | Residual |
|---|---|---|
| S6-E07 | Latin command lines defused (S5) | **S6-E07d (new)**, E07b, E07c (now Low/Info, see §5) |
| S6-F09 | Overflow at a point (S5) | ∞−∞ and ∞÷∞ still "undefined" at `db1d9ab` |
| S6-F12 | 2 s wall-time bound; post-call abort honoured | Mid-run abort still only bounded by the 2 s budget at `db1d9ab` |
| S6-F13 | Definite integrals | Derivative values and limits beyond 1e12 still answered at `db1d9ab` |
| S6-I08 | Reconcile request carries identity (S5) | Port side (Agent 1), C-S3-6 |

## 4. New findings in S6

| ID | Severity | Owner | Summary | Category | Test (fails for its stated reason at the S6 head) |
|---|---|---|---|---|---|
| **S6-I09** | **Medium** | 2 | **Stored response records have no integrity check.** `createResponseStore.load` validates only shape (`v`, `requestKey`, `title`, `blocks`). 146 of 275 single-bit flips of a stored response load as a different valid response (Agent 7 measured 186/310 on its own record). **S6-I09b:** the PDF is rendered from the stored response at first delivery, so a record corrupted between composition and first delivery is rendered, uploaded and reported `delivered`. The I04b substitution check cannot see it: it compares the stored PDF with a re-render of the *already-corrupted* response. Independent reproduction of Agent 7's `resilience-integrity` finding. Present at `66f6b07` too. | UN | `s6Integrity` (2 TODOs; 3 controls) |
| **S6-E07d** | Low-Medium | 2 | Command defusing runs on text, but `linearizeLatex` turns `\mathrm{ANSWER}`, `\text{LOCK AI}`, `\mathrm{UNLOCK}\ \mathrm{AI}` and `\textbf{ANSWER}` into a standalone command line drawn by `layoutMath` in the response PDF. Confirmed in the PDF content stream. Present at `66f6b07`. | UN | `s6Injection` |
| **S6-D01e** | Low (proposal) | 5 | Agent 5's activation model counts a batch as complete when `pages.length === expectedPages` and indexes are distinct, without checking the index range: indexes `[0, 5]` with `expectedPages` 2 is "complete". | CD (proposal) | `s6Activation` |
| **S6-G15** | Low-Medium | 2 | Hint-mode guard: "x **is** four" is blocked, but "x **=** four", "x=FOUR", the full-width digit "x = ４" and "The roots are two and three" are shown unchanged. **S6-G15b:** "x is the square root of two" and "x = root two" are shown while √2 in any symbol form is blocked. Present at `66f6b07`. | UN | `s6Tutoring` (2 TODOs) |
| **S6-F24** | Low | 3 | Check-my-work says "Your work is correct ✓" for `(x^2 - 1)/(x - 1)` → `x + 1` and `x/x` → `1` with no excluded value (x ≠ 1, x ≠ 0). Not labelled verified (`unverified`), but the "About this answer" note says "exact arithmetic". | UN | `s6Academic` |
| **S6-K07** | Low | 1 | Agent 1 E3a: a duplicate object definition silently replaces an earlier one (last wins, xref ignored, no warning). A later empty stream with the same number removes a page's ink without any signal. Legitimate in incremental updates, but the export path should report it. | UN | `s6PdfExtraction` |
| **S6-H04** | Low-Medium | 8 | Owner policy (S6): "Observe stability for 30 seconds before intensive operations". `guardRun` starts on a single preflight reading. | UN (policy alignment) | `s6Resource` |
| **S6-H03b** | Low | 8 | Stale or out-of-order readings (timestamps 0, 5, 3 or repeated) are accepted as monitoring. Same root as H03. | UN | `s6Resource` |
| **S6-H05** | Low | 8 | `enqueue` never drops a LOCK candidate, so a malformed page with 10,000 lock candidates grows the queue to 10,000. The safe overflow is to fail closed (apply LOCK AI at once) rather than grow without bound. | UN | `s6Resource` |

**ID correction.** Checkpoint 1 (`cf3df18`) labelled the response-integrity finding "S6-I08". That ID already belongs to an S5 reconciliation finding, which is fixed. It was renamed **S6-I09** in checkpoint 2 before any document used it. The tutoring finding uses **S6-G15** (study-guard series); S6-I09 is used only for response integrity.

## 5. Re-classified

| ID | Was | Now | Why |
|---|---|---|---|
| S6-E07c | Low | **Low / Info (defence in depth)** | The response renderer encodes WinAnsi plus Symbol maths only. Cyrillic, Greek, full-width, zero-width and bidi characters print as `?`, so "АNSWER" prints `?NSWER`. Re-open to Low if fonts gain Unicode coverage. |
| R9-L02 (Agent 9) | — | **Reproduced at the S6 heads** | Agent 9's 9 TODOs fail at A2 `a945a1b` + A3 `db1d9ab` with "the withheld answer was shown in hint mode: F = 10 N". Agent 9 owns the ID and the severity (High). Agent 6 concurs that it breaks an approved study-mode guarantee. |
| S8-O1, S8-O2 (Agent 8) | — | **Independently reproduced** | At A2 `a945a1b`: 5 maths pairs whose grouping changes meaning (e.g. `\frac{1}{2}x` vs `\frac{1}{2x}`), and 2 text pairs whose polarity changes, merge as agreeing readings, and confidence rises from 0.80 to 0.85. Agreement must not raise confidence when competing readings change meaning. Tracked under Agent 8's IDs in `s6Injection`. |

## 6. Carried findings: status at the S6 cutoff

| ID | Severity | S6 status | Evidence |
|---|---|---|---|
| **S6-D01d** | **Medium** | **Open** at `a945a1b`. Agent 2's flow notes it needs Agent 1's expected page count. Agent 1's E3a page list cannot supply it: `/Count` comes from the same untrusted file, and a consistent truncation is undetectable (`s6PdfExtraction`). | `s5Activation` |
| **S6-E10** | **Medium**, release blocker | **Open.** No connector at any head. Acceptance kit ready (§F of the report). | `s5LocalAi`, `s6LocalAiAcceptance` |
| K01 | Medium | Open, compensated | — |
| C05 (+b, c) | Medium | Open; Agent 1 store not shipped | `s4CasStorage` |
| D08, D08b | Low-Medium | Open (CD C-S3-1) | — |
| D08e | Low-Medium | Open in the A5 model at `028746d` | `s5Proposals` |
| I05c | Low-Medium | Open (CD C-S3-6) | — |
| G11 / G11b | Low-Medium | Open in production. Agent 7's A4 comparison: a stale writer after `deleteScope` restores 11 events (`restored: true`). Agent 7's segmented model refuses it. | `s4CasStorage`; A7 `a4-segmented.md` |
| G11c, G13, C05d | Low-Medium / Low | Open (`casStorage.ts` unchanged at `47ec426`) | `s4CasStorage` |
| G10 / G10b | Low-Medium | Model-level only (A5) | `s5Proposals` |
| H02 | Low-Medium | Open at `c305a6a` | `s5Recognition` |
| F19 | Low-Medium | Open at `db1d9ab` | `s5Academic` |
| I04c | Low | Open; **also applies to Agent 5's new I7 journal** (`Coordinator.create` binds `sha(bytes)` of the bytes given) | `s5Proposals` |
| D08d, E07b, H03, B09, F09r, F12r, F13r, F15b, F18, F20, F22, F23, G13, C05d, B01–B03, B08, C01, C02, K02, K05, K06 | Low | Open, unchanged owner code | S5 tests |
| D08c | Info | Boundary (T3) | — |

## 7. Count by severity at the S6 cutoff

- **Medium:** K01, C05, S6-D01d, S6-E10, **S6-I09** (new).
- **Low-Medium:** D08/D08b, D08e, I05c, G11/G11b, G11c, G10/G10b, H02, F19, **S6-E07d**, **S6-G15**, **S6-H04**.
- **Low:** D08d, I04c, I08 port side, E03, E05, D05, E07b, G13, C05d, F09r, F12r, F13r, F15b, F18, F20, F22, F23, B01–B03, B08, B09, H03, C01, C02, K02, K05, K06, **S6-D01e**, **S6-F24**, **S6-K07**, **S6-H03b**, **S6-H05**.
- **Low/Info:** E07c (re-classified).
- **Info:** D08c (T3 boundary), C04, J01.
- **Cross-agent, owned elsewhere:** R9-L02 (A9, High), S8-O1, S8-O2 (A8).

## 8. Known semantic limits (documented, not findings)

The hint guard is deterministic and syntactic. These disclosures pass at `a945a1b` and **no guard of this kind can be expected to catch all of them**. Agent 6 does not claim universal answer-leak prevention.

- **Description:** "x is the number of sides of a square".
- **Bracketing:** "x lies between 3.9 and 4.1".
- **Substitution check:** "Check: 2(4) + 3 = 11".
- **Factorization:** "(x − 2)(x − 3) = 0", which is often a legitimate hint step.
- **Roman numerals:** "IV".
- **Unevaluated forms:** "sqrt(16)".
- **Partial disclosure:** "one root is 2" when 2 also appears in the question; values in the question are excluded to avoid false positives.
- **Multi-turn:** disclosure spread over several turns is not tested. It is single-turn only.
