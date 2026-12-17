# Branch refresh — F11.3 (2026-12-15)

Read-only review (`git fetch`, `log`, `diff`, `show`, `grep`; nothing checked out, nothing modified) of every agent
branch, from the head recorded in `BRANCH-REFRESH-F11.2.md` to the current head. The F11.1 and F11.2 refresh records
are preserved unchanged; where this refresh corrects them, §3 says so explicitly. Line references are to files at the
new heads.

## 1. Reviewed heads

| Agent | Branch | F11.2 head | **F11.3 head** | Commits | Agent 11 mentioned? |
|---|---|---|---|---|---|
| 1 | `agent1/b1-b2-preparation` | `be2bd55` | `be2bd55` (2026-12-14) | 0 — unchanged | — |
| 2 | `claude/hopeful-hypatia-airb3y` | `3157df8` | `43cd500` | 2 (P1d CP5–6) | no |
| 3 | `claude/gracious-franklin-mu1roc` | `03a3231` | `d4ac3ea` | 6 (Batch 3) | no |
| 4 | `claude/cool-johnson-gv6yvt` | `0b4ae66` | `fa4f4d1` | 8 (batch 4) | no |
| 5 | `claude/laughing-carson-w2zon4` | `3821dcb` | `e56ebfd` | 7 (I5 CP5–6, I6 CP1–5) | **yes — extensive** |
| 6 | `claude/gracious-ptolemy-diqzze` | `fee2c9f` | `eaf9729` | S3 final + S4 | **yes** |
| 7 | `claude/beautiful-hawking-43ub15` | `ed7ca0b` | `5283820` | P7.2 CP3–5 | **yes — measured A11** |
| 8 | `claude/eloquent-feynman-1tsz2b` | `f6d0940` | `c305a6a` | R8.3 A–K | **yes** |
| 9 | `claude/eager-meitner-t259yf` | `a6ec2e0` | `f3019c7` | R9.2 CP3–6 | recorded only |
| 10 | `claude/friendly-fermi-u5mlzi` | `7564e67` | `7564e67` | 0 — unchanged | — |
| main | `main` | `ed69d20` | `ed69d20` | 0 | — |

## 2. Per-agent findings relevant to F11.3

**Agent 1 — B2 export progress.** None pushed. `docs/B1-B2-DEVICE-BATCH.md:3` still states "B2 is not authorized";
Agent 8's `EXPORT-FORMAT-INTEGRATION.md` §1 calls E2 "prepared, not authorized". Physical page identity, export format
and background-page behaviour therefore remain unverified for every Agent 11 design that depends on them.

**Agent 2 — recognition, rendering, context.** New `src/output/compose/evidence.ts` (section labels engine-verified /
engine-unverified / check-failed / no-result / undefined-result / curated); `docs/agent2/CONTRACT-COMPATIBILITY.md`
(P-1..P-13 vs Agents 5 and 6); a physical-rendering pack (fixtures only); extended conformance kit
(`EXTENDED_CONFORMANCE_CASES`, `budgetReport`, `runConformanceCase`, num_ctx 4096); `hintProblem`; Δ now carries an
invisible text copy (render mode 3); unknown LaTeX commands keep visible braces. **Still no image/XObject/page-background
support and no context-grant API.**

**Agent 3 — academic engines.** Batch 3 adds limits, inverse projectiles, applied-force inclines, internal resistance,
`resolveReadings()` / `ReadingResolution` (`math/shared/recognition.ts`) distinguishing "changes-answer" from "none",
learning signal v2. **No exported variable environment, no Greek/subscript naming API, dimension checks limited to the
requested-unit check (R9-P05).** Subject suite 593/593; full `npm test` 1,334 tests, 100 pre-existing Agent 1 failures.

**Agent 4 — learning and storage.** `src/study/casStorage.ts` (`createCasLearningStore`, `CAS_LIMITS` retries 4 / deck
2,000 / profile 500, deletion-epoch protocol against a locally declared `ProposedVersionedStore`), "PREPARATION ONLY".
Many new study modules. Its dotted mixed-case keys (`meta.epoch`, `deck.<scope>`) conflict with Agent 5 ST-10 and Agent 6
S6-C05d key rules.

**Agent 5 — contract proposals (highest priority for Agent 11).** `docs/agent5/I6-ADVANCED-INTEGRATION.md` reviews
A11 `59772f5`: search ≈ 165 MB at 10k pages; SQLite FTS5 **not approved** (:13); index keyed by I6 `pageKey`, class
`learning` (OD-12, :14, :20; namespace `search-index`, excerpt ≤ 160, `aiProcessingAuthorized: false`); templates and
annotated copies upload as **new** documents with `origin: 'bridge-generated'` (:21–22); `AnswerRequest.definitions?`
(:23); `recalculationProposal` identity = request key + input digest (:24); wider-context sources (:25); integrations are
**outbound read-only file export** only (:26); build the index only when no model is resident (:37).
`I6-CONTRACT-IDENTITY.md`: `pageKey = HMAC(installationSecret, kind|deviceId)`; a missing page id is `unidentified` and
fails closed (no fallback); :38 "`pageKey` is the key Agent 11's search index uses". `I6-CONTRACT-STORAGE.md`:
`PrivateStore` with `maxValueBytes 65536`, key pattern `^[a-z0-9][a-z0-9_-]{0,127}$`, ST-5b keeps only the current
revision of learning data. `I6-CONTRACT-RECOGNITION-CONTEXT.md`: R-3 `crossNotebook` permission, R-6 conflicting
definition → clarification and readings < 0.9 unused, R-7 trailing `=` and edits are proposals only, §4 handwritten
`definitions?: {symbol, meaning, source}[]`, budget 3,520 tokens / 24 blocks. `I5-AGENT11-REVIEW.md` (reviews
`d2cc2a6`): no SQLite/native writes/wireless/integrations (:9); `annotated-v1` form key (:29); own `kind: 'EQUALS'`,
automatic not authorized (:31); gates G-F06, G-F14/F16, G-CTX, G-F15, G-INT, G-W recorded as **future gates only**
(:51); Agent 11 ownership accepted (:59). `I6-VERIFICATION.md:82`: "A11 alone | 810 | 698 | 100 | 12 | 0".

**Agent 6 — independent security.** S4 cutoff = A11 `59772f5`. `S4-FINDINGS-REGISTER.md:64` / `S4-REPORT.md:136`:
Agent 11's equals prototype never assists without ANSWER under the current policy; `tests/security/agent6/
s4Recognition.test.ts` exercises `prototypes/agent11/equalsClassifier.ts`. A11 `59772f5`: 37 pass / 242 TODO / 3 skip,
0 failures (:202); post-cutoff sweep of A11 `f9ac8ab`: 0 failures (:256). **No finding filed against Agent 11.** New
findings D08b, D08c, G11c, G13, C05d, I08b, G14, F16, F17, F07r; no open High/Critical. C-S3-3 (:55): key names must not
contain content — applies to index keys. The 100 baseline failures are attributed to Windows-only storage checks.

**Agent 7 — resources.** `docs/agent7/P72-ADVANCED-FEATURES-RESOURCES.md` measured A11 `b8e97e1`
(`benchmarks/agent7/advanced/a11.ts`): `maxPostings` 6M reached at 12,061 records, 464 MB settled heap, 675 MB RSS;
`estimateBytes` ≈ 2× low; query 66 ms; churn +0.26 MB; graph/recalc 3.8–6.5 ms at 200 symbols; templates ≤ 28 KB; context
selection 6.0 ms. Recommendations J-1 (≤ 50 MB budget ≈ 3,700 pages), J-2 (disk beyond: SQLite FTS5 with approval, or
per-notebook shards), J-3 (background-only indexing, ≤ 20 ms/page, never during lock/exam), J-4 (laptop measurement — not
executed). `P72-LEARNING-VERIFICATION.md` §4: do not adopt 64 KiB `maxValueBytes` for learning data. **No Windows
measurements; no node:sqlite investigation.**

**Agent 8 — recognition datasets.** Calibrated thresholds still unavailable (`CROSS-AGENT-HANDOFFS.md:287`); provisional
thresholds may not go below Agent 2's. Agent 11 section :285–289: fixtures `mathAmbiguity.json`,
`mathAmbiguityR83.json` (32 entries, 18 topics); `=` never authorizes (`tmp-28`); S8-O1 "never recalculate from a
reading that has an unresolved result-changing alternative"; :185 replace raw 0.6/0.85 thresholds, carry
`ambiguityClass`, require complete coverage for cross-page references. S8-O1: Agent 2 `mergeCandidates` still merges
5/64 result-changing pairs at `43cd500`. S8-O2 polarity merges ("not/now") affect search and recall. New datasets
`scienceDiagrams.json`, `commandTemporal.json`, `strokes/advanced.manifest.json`; `inspectPdf` classifies pages vector /
raster / mixed; owner decisions D-1 (crossed-out LOCK), D-2 (decimal comma); 300 MB resource floor.

**Agent 9 — reliability.** A11 `adb06bc` recorded only; **no Agent 11 prototype tested** (`R92-FINAL-REPORT.md:33`).
Acceptance matrix: F06/F07 coverage "none"; F08–F11, F15, F16 out of scope. R9-X02 simultaneous equations ending
`y = n` treated as conflicting definitions; R9-X03 two columns merged; R9-X04 `[diagram]`/`[table]` placeholders treated
as read; R9-G02 ✓ ✗ and subscripts become "?" in PDFs (13/13). R9-P01, R9-M07 release-blocking. 2,000-request endurance
with 47 restarts correct. 114 Windows-only test identities.

**Agent 10 — experience.** No new commits; F11.2 template coordination notes remain current.

## 3. Corrections to Agent 11 assumptions (history preserved)

| # | Earlier Agent 11 assumption | Corrected position (F11.3) | Source | Effect in F11.3 |
|---|---|---|---|---|
| C-1 | `estimateBytes` approximates heap | ≈ 2× low; real ≈ 80–118 B/posting | A7 P72 :14; this refresh's v3 bench | `SearchServiceV3` budgets from a measured 120 B constant; default 50 MiB |
| C-2 | Default 6M-posting cap is acceptable | 464 MB at cap breaks W-2 (≤ 120 MB idle) | A7 :13 | default budget 50 MiB; beyond → disk-backed design |
| C-3 | Index keyed by notebook/page ids | keyed by I6 per-installation HMAC `pageKey`; missing id → `unidentified`, fail closed | A5 I6-CONTRACT-IDENTITY :38 | all v3 designs use opaque `pageKey`; no fallback key |
| C-4 | Store values unconstrained | proposed 64 KiB `maxValueBytes`, key `^[a-z0-9][a-z0-9_-]{0,127}$` (A7 argues against 64 KiB for learning) | A5 ST, A7 §4 | SQLite design and snapshot chunking respect both until decided |
| C-5 | Raw thresholds 0.6/0.85 usable provisionally | must be replaced; no calibrated values exist | A8 :185, :287 | variable v3 uses `ambiguityClass` + material/non-material, thresholds marked provisional |
| C-6 | Agent 2 may soon render backgrounds | no image/XObject/background support; no context-grant API | A2 `43cd500` diff | annotated copies remain a proposed import interface (Part H) |
| C-7 | Agent 3 may expose a variable environment | none exported; only `resolveReadings()` | A3 `d4ac3ea` | variable intelligence stays a pre-engine layer handing `definitions?` to A5's contract |
| C-8 | SQLite needs a dependency | `node:sqlite` is built into Node 22/24 here; still **not approved** | this refresh [M-cloud]; A5/A6/A7 | readiness design + benchmark only; no production database |
| C-9 | Simultaneous equations are conflicts | they are a system, not conflicting definitions | A9 R9-X02 | variable v3 distinguishes equation systems from redefinitions |
| C-10 | B2 evidence may exist | none anywhere | A1, A8 | all physical rows of the matrix stay unverified |
