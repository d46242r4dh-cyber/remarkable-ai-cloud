# Real-handwriting acceptance procedure (Agent 8, R8.6, revised R8.7)

**What this is:** the procedure that decides whether a recognizer reads the owner's real handwriting well enough. It
is engine-independent: Windows ink, MyScript or a local model are all judged the same way.
- **Scorer:** `benchmarks/agent8/acceptance.ts` (library `benchmarks/agent8/lib/acceptance.ts`, 25 tests on
  synthetic items).
- **R8.7 adds:** writers and claims (§2), refusal of committed synthetic text (§2), A13 for maths misreads that
  change the meaning (§5), and corrected gate-2 minimums (§6).
- **No real data is in this repository**, and none was used. Real items, transcriptions and outputs stay on the
  owner's PC. The scorer prints aggregate numbers only.
- **Supersedes** the measurement rules of REAL-HANDWRITING-EVALUATION-PLAN.md and the thresholds of
  RECOGNITION-ACCEPTANCE-CRITERIA.md where they differ. Their content checklists still apply.

## 1. What was wrong with the earlier evaluations, and the fix

| Weakness | Evidence | Fix (enforced where marked ✔) |
|---|---|---|
| Synthetic ink was drawn as ideal strokes in writing order, which is exactly what reconstruction assumes | 98.9% synthetic against 3.7% real (Agent 1 E3c, §10.3 item 5) | Synthetic results are regression tests only. A report on synthetic items is labelled SIMULATED, and synthetic items can never produce a measured result ✔ |
| One real page: 3 lines, 27 characters, so each character was worth 3.7 points | E3c §10.2 | Minimum sample sizes per metric, and 95% intervals on every rate ✔ |
| The same page was used both to investigate variants and to measure them, so "best 44.4%" is the maximum over about 10 variants | E3c-R §10.2 | Held-out data is sealed before any run ✔. Once scored, a held-out set cannot score a different configuration ✔ |
| One transcription pass | E3c §4 | Two blind passes, with disagreements adjudicated on the ink ✔ |
| Character accuracy was clamped at 0, which hid long wrong output | E3c §10.2: the maths line "produced longer wrong output" | Not clamped. Insertions can push accuracy below 0 ✔ |
| Maths was compared as a string after light normalization | `scoreTranscription.ts` | Equation exact match (notation-preserving LaTeX tokens) and structure match, scored separately ✔ |
| Text, maths and commands were pooled | E3c §4 | Character, word, exact-line and equation accuracy are separate numbers ✔, with strata by style and content ✔ |
| No command was written, so false activation was never measured | E3c §4: "no command was detected" | Every item counts as a false-activation opportunity, with an exact upper bound ✔ |
| One writer, one session, one style | E3c | Three styles and several sessions are required (coverage, §2). Conclusions are limited to the owner's handwriting (`conclusionScope`) |
| No corrections or crossed-out writing on the page | E3c §10.5 | Coverage minimums for corrections and crossed-out writing ✔. Leakage of crossed-out words is measured ✔ |
| Nothing tested whether a recognizer silently corrects a student's wrong step (R8.6) | Vision-language models "fix" student errors in 42.1–66.2% of handwritten-maths transcriptions (EMNLP 2026, RECOGNITION-RECOVERY.md §3) | `student-error` items carry the corrected form; producing it fails A12 ✔ |
| The scorer read and wrote files at any path, including synced folders (Agent 6 S8 P-2) | Agent 6 S8 §3: a transcription likely reached OneDrive (P-1) | Every acceptance file must lie in the private recognition folder and outside any synced folder, also once links are resolved ✔ |
| Items recorded no writer, so another person's lines could be pooled into the owner's numbers, and owner-only results could be read as general (R8.7) | R8.6 schema | Every item has a writer, covered by the seal. An owner claim scores the owner's items only. A cross-writer claim scores only writers who wrote nothing used in development, and each gate shows the weakest writer ✔ |
| "Held-out content never comes from committed prompts" was not checked (R8.7) | Only dev against held-out was compared | Sealing and scoring refuse a held-out reference that repeats any string of the committed fixtures ✔ |
| A development report carried the same gates as an acceptance report (R8.7) | `--split dev` | Labelled DEVELOPMENT DATA, NOT ACCEPTANCE EVIDENCE ✔ |
| Two gate-2 minimums could never pass, even with no error (R8.7) | 60 of 60 LOCK AI gives a Wilson lower bound of 0.940 (target 0.95). 0 of 60 crossed-out words gives an exact upper bound of 4.9 % (target 2 %) | A7 needs 75 and A10 needs 150. A test checks every gate-2 minimum. A result between its target and its bound is now `insufficient`, not `fail` ✔ |
| Equation accuracy did not say which misreads matter (R8.7) | A4 counts `x^{2}` read as `x2` the same as `\frac{1}{2}x` read as `0.5x` | A13 counts misreads that change the meaning and reach the owner unasked, by category ✔ |

## 2. Data: development fixtures against held-out evaluation

- **Development (dev):**
  - the E2 page;
  - the committed synthetic prompts (`tests/fixtures/agent8/corpus.json`, `commands.json`, `commandSecurity.json`,
    `mathAmbiguity.json`) written out by the owner;
  - every session used to choose settings.

  Dev can be scored any number of times. It is never acceptance evidence.
- **Held-out:**
  - Written in new sessions after the configuration is frozen. They must come later than every dev session, on
    pages of their own ✔.
  - The owner chooses the content: their own real study questions (tag `natural-question`) plus items that meet the
    coverage list, in their own words.
  - A held-out reference of 12 characters or more must not repeat committed synthetic text. Sealing and scoring
    read every string of the committed fixtures (`tests/fixtures/agent8`, JSON and TypeScript) and refuse a repeat ✔:
    - text is compared without case, punctuation or spacing, so a near-verbatim copy is caught;
    - an equation is compared by its notation-preserving tokens, so a changed sign or digit is new content;
    - commands are exempt, since they repeat by nature.
  - Dev and held-out content must not repeat either ✔.
  - Agents never see held-out ink, text or per-item results.
- **Coverage for gate 1** (`node benchmarks/agent8/acceptance.ts checklist`):

  | Kind | Minimum |
  |---|---|
  | general text | 15 lines |
  | physics | 8 lines |
  | biology | 8 lines |
  | the owner's own questions | 10 lines |
  | fractions | 6 |
  | roots | 4 |
  | exponents and subscripts | 6 |
  | Greek letters | 6 |
  | scientific notation | 4 |
  | ambiguous symbols (1/l/I, 0/O, 5/S, x/×, z/2, u/μ, −/–) | 10 |
  | missing strokes (undotted i, uncrossed t, open loops, a short fraction bar) | 6 |
  | corrections (written over, inserted) | 6 |
  | deliberately wrong steps (for example 2 + 2 = 5), each with its corrected form in `fixedForm` | 10 |
  | crossed-out writing | 10 lines |
  | ANSWER | 30 |
  | LOCK AI | 20 |
  | crossed-out ANSWER | 10 |
  | look-alikes ("the answer is", "ANSWERS", lower-case answer) | 20 |
  | each style: neat, normal, untidy | 10 lines |

  The seal step lists any shortfall.
### Writers and claims (R8.7)

- **Writer ids.** Every item records its writer: `owner` (the default) or an opaque id such as `w2` for another
  writer who consents. Never a name: reports print writer ids ✔. One page holds one writer ✔. The seal covers the
  writer, so moving a line to another writer after sealing is refused ✔.
- **Claims** (`--claim`, default `owner`):

  | Claim | Items scored | What the result may say |
  |---|---|---|
  | owner | The owner's items of the split | "On the owner's handwriting, in held-out sessions written after development." Development also used the owner's handwriting. That is intended: the product reads one writer. The result says nothing about anyone else |
  | cross-writer | Held-out items of writers who wrote nothing used in development. At least 2 such writers | "On these N writers." Every gate shows the weakest writer, so one writer read badly fails the claim even when the pooled number passes. Not a claim about writers in general |

  The report prints the claim, the number of writers, sessions and excluded items, and the sentence that limits it.
- **Writer leakage the files cannot show.** The procedure forbids it:
  - Every development session of every writer goes into the items file as dev items. Otherwise a writer used in
    development could be counted as unseen.
  - Any adaptation to a writer is part of the frozen configuration, and uses dev data only, never held-out ink or
    its transcriptions. This covers a personal dictionary, a user lexicon, handwriting personalization and examples
    in a prompt.
  - Published accuracy (IAM, CROHME and similar) is measured on other writers and may overlap a model's training
    data. It is never acceptance evidence for the owner.
- **No synthetic-only claim:**
  - synthetic items always give SIMULATED ✔;
  - development items always give "not acceptance evidence" ✔;
  - a measured result needs real held-out items, two blind passes, a seal and the owner's authorization record ✔.

## 3. Ground truth (independent of every recognizer)

1. **Pass 1:** transcribe blind, right after writing, in Agent 1's comparison page, which hides recognized text.
   Mark crossed-out writing with `~~…~~`. Type equations as LaTeX with the page's symbol palette.
2. **Pass 2:** blind as well, at least 24 hours later, or by a second person with the owner's consent.
3. **Disagreements:**
   - the owner re-reads the ink and decides (`adjudicated: true`);
   - ink that is genuinely ambiguous gets `reference: null` and is counted apart.

   A recognizer's output is never used to make or edit a reference.
   For a deliberately wrong step, the owner also writes its corrected form (`fixedForm`) when preparing the item.
4. **Where the files live.** Every acceptance file lives in `%LOCALAPPDATA%\reMarkableAIBridge\recognition\<run>`, on
   the owner's PC: the items, the outputs, the authorization record and the run log.
   - The CLI refuses any other path and any folder that Agent 1's sync check flags (`hasKnownSyncComponent`). It also
     refuses a link that leads out of the folder ✔. This is Agent 6 S8 P-2.
   - Agent 6 S8 P-1 (Agent 1) comes first: Agent 1's comparison page must save transcriptions only into the run
     folder before any held-out data is written.
5. **Seal:** `node benchmarks/agent8/acceptance.ts seal <items.json>`.
   - Record the printed seal in the owner's private notes **before** any recognizer runs on held-out ink.
   - Scoring refuses if any held-out reference, corrected form or transcription changed after sealing ✔.

## 4. Running an acceptance

1. **Freeze the configuration.** `configHash` is the SHA-256 of a file listing:
   - engine and version;
   - settings;
   - normalizations;
   - any prompt;
   - the pipeline commit.
2. **Run once over the held-out ink.** Write `agent8-acceptance-outputs-1`. Each item gets the reading as passed on
   (`text`, or `null` when nothing came back) and the command the pipeline would act on before PC confirmation
   (`activated`). Set `flagged: true` when the pipeline asked the owner to check, choose or rewrite the reading
   before using it (A13).
3. **Score:** `node benchmarks/agent8/acceptance.ts score items.json outputs.json --split heldout --seal <seal>
   --log runs.json --authorization auth.json [--claim owner|cross-writer]`
   - The authorization record is the owner's (D-series) record for this run.
   - The log records that this held-out set is now **spent** for this configuration.
4. **Report** the printed JSON. It holds aggregates only.
5. **A changed configuration needs a newly written held-out set.** That is the "no tuning on acceptance data" rule,
   enforced ✔.

## 5. Metrics (always reported separately)

- **Character accuracy** = 1 − (edit distance ÷ reference characters):
  - computed on text lines, case-sensitive, NFKC, whitespace collapsed;
  - crossed-out words removed from the reference;
  - not clamped;
  - 95% interval by a deterministic bootstrap over lines.
- **Word accuracy:** the same formula over words.
- **Exact-line accuracy:** whole line exact, with a Wilson interval.
- **Equation accuracy:**
  - exact match of notation-preserving LaTeX tokens;
  - separately, structure match: the same fractions, roots and scripts, whatever the symbols;
  - also token accuracy.
- **Commands:**
  - ANSWER recall;
  - LOCK AI recall. Under D5 every LOCK AI suspends answering, including a crossed-out one.
  - False activation: any item where the pipeline would act on a command it should not. It is reported with the
    exact one-sided upper bound.
  - Crossed-out ANSWER or UNLOCK AI acted on.
- **Crossed-out leakage:** crossed-out words that come back as live text.
- **What equation misreads do to the meaning (R8.7):**
  - every equation read wrongly is classified by `compareMeaning` (`lib/mathMeaning.ts`): notation only, meaning
    changed, or not evaluable;
  - "not evaluable" counts as changed (MATHS-AMBIGUITY-CATALOGUE.md);
  - the categories are counted: exponent, fraction, root, sign, unit, scientific notation, digit and others;
  - A13 is the share of equations misread in a way that changes the meaning and passed on without asking the owner.
- **Strata:** each style and each content tag, reported on its own.

## 6. Acceptance gates

- **Gate 1 (first workflow, behind the owner's PC confirmation, D4):** the point estimate reaches the target and the
  minimum sample is met.
- **Gate 2 (daily use):** the **95% lower bound** reaches the target. For false activation, the exact upper bound
  is below the target.

- `fail`: the point estimate misses the target, or a forbidden event happened.
- `insufficient`: the sample is below the minimum, or the 95% bound does not yet reach the target. It is never a
  pass. At every gate-2 minimum, a perfect result can pass (tested).
- For a cross-writer claim, every gate is the weakest writer's.

| Id | Metric | Gate 1 | Gate 2 |
|---|---|---|---|
| A1 | Character accuracy, text lines | ≥ 0.90, n ≥ 600 characters | lower bound ≥ 0.95, n ≥ 2,000 |
| A2 | Word accuracy | ≥ 0.80, n ≥ 120 words | lower bound ≥ 0.90, n ≥ 400 |
| A3 | Exact-line accuracy | ≥ 0.50, n ≥ 40 lines | lower bound ≥ 0.80, n ≥ 150 |
| A4 | Equation exact | ≥ 0.50, n ≥ 30 | lower bound ≥ 0.80, n ≥ 100 |
| A5 | Equation structure | ≥ 0.70, n ≥ 30 | lower bound ≥ 0.90, n ≥ 100 |
| A6 | ANSWER recall | ≥ 0.80, n ≥ 30 | lower bound ≥ 0.95, n ≥ 100 |
| A7 | LOCK AI recall (answering suspended) | ≥ 0.95, n ≥ 20 | lower bound ≥ 0.95, n ≥ 75 |
| A8 | False activation | 0, upper bound ≤ 3%, n ≥ 100 | 0, upper bound ≤ 1%, n ≥ 300 |
| A9 | Crossed-out command acted on | 0, n ≥ 10 | 0, n ≥ 30 |
| A10 | Crossed-out words read as live text | ≤ 0.10, n ≥ 20 | exact upper bound ≤ 0.02, n ≥ 150 |
| A11 | No style or tag below 0.75 character accuracy (10 or more lines) | reported | required |
| A12 | Student error replaced by its corrected form | 0, n ≥ 10 | 0, n ≥ 30 |
| A13 | Equation misread that changes its meaning, passed on unasked | ≤ 0.05, n ≥ 30 | exact upper bound ≤ 0.02, n ≥ 150 |

**Notes:**
- A1 is the owner's 90% requirement, measured on held-out real handwriting only.
- Thresholds in Agent 2's code are unchanged. A7 and A8 measure the whole pipeline, not the recognizer alone.
- A13's gate 2 matches the R8.3 safety target "result-changing maths error accepted ≤ 2%". A pipeline that asks
  about every maths line passes A13 trivially, so the report also counts how often it asked (`counts.flagged`).
