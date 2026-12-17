# P1f: recognition ensemble correctness and activation security (Agent 2)

Synthetic development only. Nothing here was measured on real handwriting or on a tablet. Verdicts on
other agents' findings are **candidate fixes**; the finding stays open until its owner verifies it
independently.

Reviewed heads (2026-12-15):

| Agent | Branch | Head |
|---|---|---|
| 1 | `agent1/b1-b2-preparation` | `874e50e` |
| 3 | `claude/gracious-franklin-mu1roc` | `db1d9ab` |
| 4 | `claude/cool-johnson-gv6yvt` | `47ec426` |
| 5 | `claude/laughing-carson-w2zon4` | `028746d` |
| 6 | `claude/gracious-ptolemy-diqzze` | `3057d02` |
| 7 | `claude/beautiful-hawking-43ub15` | `ffd5964` |
| 8 | `claude/eloquent-feynman-1tsz2b` | `c3641a2` |
| 9 | `claude/eager-meitner-t259yf` | `98d3557` |
| 10 | `claude/friendly-fermi-u5mlzi` | `98b4452` |
| 11 | `claude/upbeat-ritchie-i1tds2` | `25e4a2c` |

## 1. Ensemble agreement (Agent 8 S8-O1, S8-O2)

`src/recognition/ensemble.ts`. Readings merge only on **conservative identity**; similarity is never evidence of agreement.

- **Maths (`mathKey`).**
  - Removes only presentational differences:
    - spacing, `\left`/`\right` and thin spaces;
    - `\dfrac`/`\tfrac`, and multiplication and minus synonyms;
    - `\lvert`/`\rvert`, the backslash on function names, and `\le`/`≤`;
    - single-token script and accent arguments (`x^2` ≡ `x^{2}`, `\vec v` ≡ `\vec{v}`, `\frac12` ≡ `\frac{1}{2}`).
  - Unicode scripts become `^{…}`/`_{…}` *before* NFKC, so `x²` never becomes `x2`.
  - Every other brace, parenthesis, bar, sign, letter case and token is kept. Keys must be equal.
- **Text (`textAgree`).** Readings are compared word by word, with the same number of words. A word may differ only by:
  - the capitalisation of its first letter; or
  - one spelling slip in a word of at least 6 letters (at most one slip per 8 words). The slip may not add a prefix or suffix, change a digit or symbol, or be a listed confusable pair (ion/iron, absorb/adsorb, neuron/neutron…).
  
  A negation word on either side never agrees, and nor does a case change beyond the first letter (CO/Co, mW/MW).
- **Drift.** A candidate is compared with the group's *first* reading, so a chain of small slips cannot drift.
- **Unequal readings.** Readings that are not provably identical stay as competing readings. When close in confidence, they are a conflict, capped at `CONFLICT_CONFIDENCE`, and the student is asked to clarify. Confidence never rises for them.
- **Mathematically equal but differently written** readings (`\frac{3}{2}` vs `1.5`, `\arcsin` vs `\sin^{-1}`) are **not** merged. Text similarity never proves equivalence, and no solver is used (no competing academic solver).

**Evidence:** `tests/unit/recognition/ensembleCorrectness.test.ts`, 83 tests.
- **Agent 8 catalogues:** both are copied verbatim from `c3641a2` to `tests/fixtures/recognition/agent8/`, all 59 entries. Every `result-changing` and `unsupported` reading stays separate and is surfaced as a conflict. Every `exact` reading still merges.
- **Reported pairs:** the five S8-O1 pairs are covered.
- **Brief categories:** there are 59 synthetic pairs covering every category in the P1f brief, among them:
  - fraction scope, exponents, grouping and radicals;
  - negative signs, inverse trigonometry and reciprocal functions;
  - derivatives, subscripts, scientific notation and decimal separators;
  - inequalities, absolute values, vectors, units and chemical formulas;
  - negation, reversible/irreversible, conserved/not conserved, and corrected or crossed-out values.
- **Positive controls:** 16 presentational variants still merge.
- **Negative control:** the pre-P1f rule demonstrably merges catalogue pairs.
- **Mutation check:** restoring the old similarity rule fails 32 tests.

**Limits.**
- The confusable list is small; a curated science term list from Agent 4 would improve it.
- A one-edit slip between two real words not in the list (for example two long technical terms) can still merge.
- Agent 8 S8-O3 (the agreement bonus assumes independent errors) needs real calibration data and is not addressed.

## 2. Notebook baselines (Agent 6 S6-D01d and related)

`src/activation/engine.ts`.

### Rules
- **Coverage rules:**
  - A baseline batch must have page indexes exactly `0..n-1`. A missing first or middle page is an `index-gap`, and duplicate indexes are an invalid batch.
  - Pages served from cached recognition (`BatchPage.cached`) never establish or extend a baseline. Cached recognition may serve incremental work on pages already covered.
- **Trusted page-count adapter** (`ActivationConfig.pageCount`, for Agent 1). It reports `{count, source}`, with the source `device-metadata` or `device-api` only.
  - The export's own PDF page-tree count is **not** evidence, and is treated as unknown (`trustedPageCount`).
  - Malformed values, errors and out-of-range counts are unknown.
  - With trusted evidence, a count mismatch defers the baseline (`page-count-mismatch`). A matching count proves completeness, so pages added later are genuinely new.
- **Without trusted evidence**, a baseline cannot prove it saw the **last** page. A page first seen after the baseline is therefore baselined on first sight (`pages-baselined-late`):
  - commands already on it never activate;
  - a LOCK AI on it is honoured, as on a first look (`lock-age-unknown`, or `historical-lock-ignored` when provenance proves it is older);
  - new writing on it afterwards activates normally.
- **Record changes.** Baseline records now carry `pages` and `countTrusted`. Records written before P1f are treated as absent: a fresh baseline is established, and nothing is answered.

### Policy conflict (owner decision OD-P1f-1)
- **The conflict.** Without trusted evidence, a page missing from the first export and a brand-new page whose question and ANSWER are first seen together look identical. This engine fails closed: the new page's ANSWER is not answered, and the student writes ANSWER again.
- **Effect on Agent 5.** Agent 5's positive control `[D-01 polling]` (a2polling.compat) expects such a new page to be answered, so it now fails. This is a documented policy disagreement, and I did not change their test.
- **The fix.** It disappears once Agent 1 supplies the page-count adapter. A page-creation proof would also work; that would be a new provenance method, and is only a proposal.

**Evidence:** `tests/unit/activation/baselineCoverage.test.ts`, 20 tests. Two mutations are each detected: disabling late pages (7 failures) and removing the gap check (3 failures).

## 3. Lock-record rollback and ordered epochs (S6-D08, D08b, D08d; C-S3-1)

`src/activation/lockState.ts`. No change to `src/contracts`.

- **`seq` field.** Every lock write carries a strictly increasing integer `seq`, an additive field of version 2: `max(previous + 1, mark + 1, time in ms)`.
- **Epochs.** An unlock's epoch is that `seq`, so epochs are decimal and ordered. Even after the records are lost, a new epoch exceeds the old ones unless the clock also goes back.
- **High-water mark.** `activation/lock-hwm` is written after each lock record. A lock record below the mark (a single-record restore) or a corrupt mark reads as **locked** (`fail-closed`). Handwriting cannot lift it; a PC unlock starts a new, higher epoch.
- **Write order.** A failed record write changes nothing. A failed mark write is not a rollback.
- **Limit (S6-D08c):** restoring the record *and* the mark together (a whole-store restore) is undetectable from inside the store. That needs a mark held outside the store (Agent 1 / Agent 5 storage).

**Evidence:** `tests/unit/activation/lockRollback.test.ts`, 9 tests.

## 4. Ledger compare-and-set tokens (section K, also fixes an Agent 6 S5 regression)

`src/activation/ledger.ts`.

- **Location.** Transition tokens moved to the `activation` namespace (`cas-…`) and are wrapped as `{cas:1, entry}`.
  - **Why:** the P1e tokens lived in `ledger` and parsed as entries. Agent 6's S5 test "a crash during generation is not re-generated…" enumerated them, found a stale `processing` state, and failed.
- **Binding.** A token key binds the **exact bytes** of the entry it replaces (a SHA-256 prefix), not only its revision.
  - After a deletion and fresh reservation, an old token does not apply.
  - After a restored older record, the tokens replay the recorded transitions, so a single-record restore cannot roll the lifecycle back.
- **Simulated atomicity.** The tests use the in-memory store's atomic `putIfAbsent`. Production safety depends on Agent 1's real store (C-S3-5) and has **not** been verified.

**Evidence:** `tests/unit/activation/ledgerCas.test.ts`, 15 tests. They cover:
- concurrent transitions (8 processes);
- process death after the token was created;
- an interrupted roll-forward;
- a refused write that withdraws its token (S6-I03);
- deletion and re-reservation, and a restored older record;
- corrupted and forged tokens;
- concurrent cancellation and reconciliation;
- authorization epochs.

## 5. Independent suites (measured with checkpoints 1 and 2 together)

- **Agent 6 @ `3057d02`:** 168 pass, 0 non-TODO failures (197 skipped: modules of other agents). These TODOs now pass in this tree and are candidates for Agent 6 to verify: **D01d, D08, D08b, D08d, E07b, E07c**. Still open: D08c (limit), I05c (contract), K06 ×3 (shared privacy scan).
- **Agent 5 @ `028746d`:** 112 tests, 93 pass, 4 fail.
  - **Now passing:** `[I6 D-08 rollback]`.
  - **Policy disagreements:** #24b (OD-1: a cancelled *pass* is not a cancelled *request*), #36b/#36c (`needs-owner` wording, Agent 5 OD-8), and `[D-01 polling]` (OD-P1f-1 above).
