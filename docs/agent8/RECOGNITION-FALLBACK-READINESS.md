# Recognition fallback readiness (Agent 8, R8.7)

**Status:** implementation-ready reference code and a final recommendation. Nothing was installed, downloaded or run,
and no handwriting was used. Every engine in the code is synthetic. This revises the fallback in
RECOGNITION-RECOVERY.md (R8.6) §1 and §5. The installation steps are in
[INSTALLATION-APPROVAL-PACKAGE.md](INSTALLATION-APPROVAL-PACKAGE.md).

**Labels:** as in RECOGNITION-RECOVERY.md: [P] published and read, [S] secondary, [3P] third-party code read,
[R] measured on the owner's laptop by another agent, [E] estimate, [U] unknown.

**Branches read on 2026-12-15:** A1 `8cc92cc`, A2 `a7070af`, A3 `c6ecef8`, A5 `84723ee`, A6 `226cd8a`,
A7 `107e515`, A11 `362d745`.

## 1. Final architecture for the 8 GB laptop

**Admission rule** (owner policy, Agent 7): a helper may start only when available memory ≥ 300 MB floor + 50 MB for
the bridge + its declared peak. Engines run one at a time, with no retries. `memoryAdmission` in
`adapter/processRunner.ts` implements the rule. The three levels below are Agent 7's RH levels of available memory.

| Role | Engine | Input | Declared peak until measured | Starts when available ≥ | 700 / 950 / 1,200 MB | Status |
|---|---|---|---|---|---|---|
| **Primary**: text and maths | **MyScript iink 4.6**, headless Recognizer API: one job per line, `"Text"` or `"Math"` [P] | Native strokes | 500 MB [E] | 850 MB | no / yes / yes until measured | Package A, not installed |
| **Text fallback** and commands | **Windows ink** | Native strokes | 250 MB (measured 182–187 MB [R]) | 600 MB | yes / yes / yes | Built (Agent 1 E3b); D3 |
| **Maths fallback**, only where justified (below) | **UniMERNet-T**, int8 ONNX on the CPU | Maths lines rendered from native strokes | 450 MB [E] | 800 MB | no / yes / yes | Package C, conditional |
| **Maths with no maths engine** (the default) | None. The line is unread, and the PC asks the owner to type or rewrite it | — | 0 | — | yes | Implemented (`adapter/router.ts`) |
| Not on this laptop | Uni-MuMER 2B, Ollama on the GPU | Rendered maths | 900 MB host [E] plus 2.2–3.2 GB of video memory | 1,250 MB | no / no / no | Package D: only once its declared host peak (measured + 25%) is 850 MB or less, or on a 16 GB machine |

**Why:**
1. **Native strokes come first.** They hold the exact pen points, order and direction, so no outline reconstruction
   is needed (R8.6 §2).
2. **MyScript** is the only candidate that reads both text and maths from strokes, offline, on the CPU.
   - Its NuGet package targets .NET Framework 4.8.1 x64 and has no dependencies [P].
   - MyScript's own sample shows recognition of already collected strokes "without any user interface" [P].
3. **Windows ink** reads text and commands, is built, and was measured. It cannot read maths. The router never
   sends maths to it, because x² would come back as x2 (R8.6 §1).
4. **A lightweight maths model is justified only when both hold:**
   - MyScript is refused, or fails A4, A5 or A13 on dev data;
   - the owner prefers a reader to typing maths lines.

   UniMERNet-T is then the strongest lightweight dedicated candidate:
   - it has a published handwritten result: 61.9% ExpRate@CDM [P];
   - its code is Apache-2.0 [P];
   - it runs on the CPU, so the video memory stays with the chat model.
5. **Uni-MuMER 2B** has much stronger published maths results: CROHME 2014/16/19 at 83.98/81.17/80.15% [P]. It is
   still demoted from R8.6's fallback:
   - Its 900 MB host estimate needs 1,250 MB available, which is more than this laptop has.
   - Its packaging for Ollama is unverified [U].
   - Ollama residency control (`keep_alive: 0`) is not implemented yet (Agent 7 RH §7.3).
6. **Not used:**
   - TrOCR and other image text readers: Windows ink already reads text from the strokes themselves;
   - TexTeller: 1.19 GB [P];
   - general vision-language models: they "fix" student errors [S];
   - image OCR of exports.

### 1.1 The strongest fallback candidates

| | UniMERNet-T (maths fallback) | Uni-MuMER 2B (alternate) | Windows ink (text fallback) |
|---|---|---|---|
| Licence | Code Apache-2.0 [P]: repository README and PyPI `unimernet` 0.2.3. Weights card [U]: huggingface.co is blocked here. Training-data licences [U] | Code Apache-2.0 [P]. Base Qwen3.5-2B Apache-2.0 [S]. Card [U] | Part of Windows |
| Parameters, files | 107 M [P]. Checkpoint 441 MB [P]. int8 ONNX ≈ 110–160 MB [E] | 2.2 B [P]. BF16 ≈ 4.2–4.4 GB, Q4 ≈ 1.9–2.7 GB [E] | — |
| Expected memory | 200–450 MB on the CPU [E] (Agent 7's range for a small maths model) | 450–900 MB host, 2.2–3.2 GB video memory [E] | 182–187 MB [R] |
| Published handwritten maths | 61.9% ExpRate@CDM, UniMER-Test handwritten set [P] | CROHME 2014/16/19 83.98/81.17/80.15%; MathWriting 51.84% [P] | None: no maths |
| Runtime on the laptop | ONNX Runtime 1.32.0 (C# API) in a .NET Framework 4.8.1 x64 helper. No Python | Ollama on the GPU. GGUF [U] | Windows API |
| One-time preparation | Export to ONNX and int8 in a disposable environment with Python, never on the laptop | GGUF conversion or `ollama create` [U] | None |
| Agent 2 protocol v1 model id | **None fits** (`ModelId` lists `trocr-handwritten`, `texteller`, `stroke-native`, `local-vlm`). Agent 2 decides | `local-vlm` | `stroke-native` |

Nothing here is measured on the owner's writing. Every published figure is on other writers and may overlap the
models' training data. Only the held-out acceptance (§6) decides.

## 2. Routing, alternatives, confidence and refusal

Code: `benchmarks/agent8/adapter/` (Node built-ins only, erasable TypeScript, 14 tests).

**Routing** (`router.ts`, `planPage`):

| Agent 2 region kind | Route | Engine |
|---|---|---|
| `writing` | text | The first text engine: MyScript, else Windows ink |
| `struck` | text, marked struck | The same. Agent 2 wraps it as `~~…~~` |
| `math` | maths | MyScript, else the maths model. **Never Windows ink.** With no maths engine, the line is unread |
| `table`, `graph`, `diagram` | structure | None. A diagram line with no candidates |

Strokes go to the engine in **drawing order**, one region per job. Agent 2's `classifyRegions` sorts them by left
edge (I9-R1), so the router sorts them back.

**Alternatives:**
- **Words** (`engines.ts`, `textLine`): each word keeps its engine-ranked candidates, top first. Separator words are
  dropped. An unread word leaves its list empty, and an alternative is never promoted to replace it.
- **Lines:** up to 5 line candidates, each built by swapping one word.
- **Maths** (`mathLine`): candidates are written out by `prepareMath` (2ˣ becomes `2^{x}`) and merged only when
  their meaning key is equal.
- **Review** (`reviewLine`): every alternative is classified (§3). The review returns the questions for the PC (D4).

**Confidence:**
- A score is passed on only from an engine with real probabilities (`scored: true`).
- MyScript and Windows ink expose none, so their lines reach Agent 2 unscored. Agent 2 holds them at 0.5, below
  every threshold, which means PC confirmation (D4).
- The source reports `calibrated: false` until a map is fitted on dev data. Thresholds are unchanged.

**Refusal:** the line is unread, never guessed, when the reading is:
- empty, or longer than 2,000 characters;
- unparseable LaTeX;
- holding an unread-symbol mark (U+FFFD or □);
- using an unsafe command (`\href`, `\url`, `\input`, `\include`, `\write`, `\def`, `\newcommand`, `\csname`, …);
- carrying an invalid score;
- the wrong kind (a maths reading for a text region).

The line is also unread when:
- no engine serves the route;
- the helper fails. Every line of that engine is then unread, with the reason (`helper timeout`, `helper failed`, …).

**Questions for the PC (D4):**
- An unread line: "This maths could not be read. Please type it or rewrite it." (or the text version).
- An alternative that changes the meaning: `Exponent: "x^{2}" or "x2"?`, with the category first.
- An ambiguity inside one reading (§3).
- Maths read as text.
- A command lookalike: `Did you write the command LOCK AI?`. The review also searches word alternatives, which
  Agent 2 does not see (D5, §5).

**Recognition never authorizes a command on its own.** Agent 2's strict top-1 reading, D4 confirmation and D5 apply
unchanged.

## 3. Disagreements that change mathematical meaning

Code: `lib/mathMeaning.ts` (`compareMeaning`, `intrinsicAmbiguities`). Fixtures: `tests/fixtures/agent8/meaningPairs.ts`
(58 pairs, 7 text unit cases, 18 ambiguity cases). The R8.2 and R8.3 catalogues (118 readings) give 0 mismatches.

| Topic | Example disagreement | Verdict |
|---|---|---|
| Exponent | `x^{2}` against `x2`; `e^{-x}` against `e^{x}` | Meaning changed |
| Fraction | `\frac{1}{2}x` against `\frac{1}{2x}` | Meaning changed |
| Root | `\sqrt{2gh}` against `\sqrt{2}gh` | Meaning changed (root) |
| Sign | `-3` against `+3`; `\pm 3` against `+3` | Changed; ± against + is not evaluable, so it is treated as changed |
| Scientific notation | `1.6\times10^{-19}` against `1.6\times10^{-18}` | Meaning changed |
| Units | `9.8\text{ m s}^{-2}` against `9.8\text{ ms}^{-2}`; `2 MW` against `2 mW` | Changed |
| Notation only | `\frac{1}{2}x` against `0.5x`; `2\times3` against `2\cdot3`; `3.0\times10^{8}` against `3\times10^{8}` (same value) | Notation only |
| Not evaluable | an unknown command | Undetermined, treated as changed |

**Ambiguities inside one reading**, each with a question:
- `ms^{-1}`: metres per second, or per millisecond;
- `30^0` or `30^o`: a degree sign, or a power of zero;
- `1\frac{1}{2}`: a mixed number, or a product;
- `1/2x`: where the denominator ends;
- an unbraced script: where the power ends.

**Fixed in my own code during R8.7:**
- **Tiny values.** `lib/equivalence.ts` treated every value below 10⁻⁹ as equal, so 1.6×10⁻¹⁹ and 9.1×10⁻³¹ were
  "equivalent". The tolerance is now relative only.
- **Run-together letters.** `2gh` was read as gram-hours. Bare letters run together are now a unit only when they
  form one prefixed symbol (5ms, 2kg).

**Found in Agent 2's ensemble (`a7070af`)** by `pipeline/crossCheckMeaning.ts`: 73 checks, with 9 merges that change
the meaning. Agent 2 owns the fix (handoffs):
- NFKC folds scripts into the baseline, so `2ˣ` and `2x` merge, and so do `aₙ` and `an`. This happens in both
  `mathKey` and `textWords`.
- Whitespace is stripped from maths, so `m s` and `ms` merge.
- In text, first-letter case is folded and `UNIT_TOKEN` misses `! : ? "`, so `2 MW!` and `2 mW!` merge.

Both lines that should have stayed apart were confirmed end to end in `readingToBlocks`: each kept 0.92 next to a
0.88 alternative.

## 4. Bounded process interface

**Runner** (`processRunner.ts`):
- one helper at a time: a second call returns `busy`. The runner stays busy until the helper has exited, so two
  engines never hold memory at once;
- only an absolute, normalized helper path (on Windows, a drive path to an `.exe`), started in its own folder;
- no shell, a hidden window, and an environment built here (`SystemRoot`, `WINDIR`, `TEMP`, `TMP` only);
- stderr is counted, never kept, since it may hold recognized text (Agent 6 S8 P-3). More than 1 MiB stops the
  helper;
- a deadline and an abort signal both kill the helper. The outcome comes once it has exited (kill and wait);
- `close()` and `closed()` match Agent 7's `RecognizerProcess`. `close()` ends the live helper and resolves only once
  it has exited; repeated calls share one wait. `closed()` is true only when no helper is alive. A helper that has
  not exited within the wait (2 s) is killed with SIGKILL. Its outcome then says it had not exited, `closed()` stays
  false and `close()` stays pending until the exit;
- stdout is capped at 16 MiB and 2,000 lines;
- output must be strict UTF-8 and end with a newline;
- a non-zero exit fails every line;
- memory admission as in §1.

**Protocol** (`helperV1.ts`): Agent 2's helper protocol v1. Several requests go in one run. Every id must be answered
exactly once, in any order, or nothing from the run is used. Duplicate request ids are refused.

**Synthetic engines** (`syntheticEngine.ts`): an oracle helper with fault modes: sleep, flood, garbage, wrong id,
extra line, crash, stderr, stderr flood, partial output, non-zero exit after output, environment, working-folder and
stroke echo, and ignoring SIGTERM. Every mode is tested.

**Agent 6's S9 helper kit**, run against this runner from a scratch copy (not committed):
- At Agent 6's `10c9032`, all 11 checks pass as written (H1 to H6 and the control).
- That kit version's fake helper exits when its input closes, as a one-run-per-document helper does. The earlier
  `6a06900` fake never exited, so there the control and H6 timed out, while H1 and H2 passed on the helper's records.
- Each runner fix was removed in turn, and a test failed each time.
- One deviation from Agent 6's wording ("settle only on the exit event"): a killed helper that has not exited within
  2 s still gets its outcome, and the runner stays busy until the exit, so a second helper cannot start.

## 5. Integration check against Agent 2 (`a7070af`)

`pipeline/crossCheckAdapter.ts` ran Agent 2's real code from a disposable worktree:
- `readingToBlocks` and `createReadingProvider` accepted every adapter output:
  - an unread maths line became `[unreadable]` at 0;
  - a struck line became `~~…~~`;
  - unscored lines got 0.5;
  - a structure region became `[diagram]`.
- `classifyRegions` listed 3 of 4 regions out of drawing order (I9-R1). The router restores the order with the same
  strokes.
- `classifyRegions` classed 2 of 3 plain synthetic sentences as maths. With Windows ink alone, those sentences are
  unread. This used a synthetic font; it is unmeasured on real writing.
- **D5 gap:** a struck "LOOK AI" whose word alternative is "LOCK" is not visible to Agent 2 as a plausible LOCK AI.
  The review flags it.

## 6. Held-out acceptance

[REAL-HANDWRITING-ACCEPTANCE.md](REAL-HANDWRITING-ACCEPTANCE.md), revised in R8.7:
- **Writers.** Each item has one, covered by the seal.
- **Owner claim** (the default): scores the owner's items only, and says the result applies to no one else.
- **Cross-writer claim:** needs at least two writers who wrote nothing used in development. Every gate shows the
  weakest writer.
- **No repeated prompts.** Held-out content may not repeat committed synthetic text.
- **Development reports** say they are not acceptance evidence.
- **A13:** maths misreads that change the meaning and reach the owner unasked.
- **Two gate-2 minimums fixed.** They could never pass, even with no error.
- **Private files (Agent 6 S9-P2a/b/c, closed):**
  - a file is never written through a link or into a second name;
  - a write goes to a new temporary file, renamed over the target;
  - a failed write gives a fixed refusal, with no path;
  - a held-out run is recorded before any result is shown.

  Agent 6's three tests failed before the fix and pass after it.

Agent 1's P-1 privacy issue still blocks real acceptance data.

## 7. Coordination

Details are in CROSS-AGENT-HANDOFFS.md, R8.7.

| Agent | What |
|---|---|
| A1 | Runner reference for the helpers; one helper per document; package A steps; P-1 still blocks real data |
| A11 | Strokes in drawing order per region; synthesized timing labelled |
| A7 | Admission at 300 + 50 + declared peak; the new declared peaks; Uni-MuMER refused on this laptop |
| A2 | The meaning merges (§3); optional confidence; word alternatives for D5; I9-R1; a model id for a maths model |
| A6 | S9-P2a/b/c closed, and your tests pass; the runner meets S9-H1 to H5; stderr is counted, never kept |
| A3 | The `ms^{-1}` ambiguity and the tiny-value tolerance, for answer verification |

## 8. Owner decisions

1. **Maths with no maths engine.** Default: unread, and the PC asks for it to be typed (recommended). The
   alternative, reading maths as text with Windows ink, loses structure (x² becomes x2).
2. **Package A, MyScript:** account, terms, download, activation window (INSTALLATION-APPROVAL-PACKAGE.md §1).
3. **Package C, the maths fallback:** only once its trigger is met (§1, reason 4).
4. **Package D, Uni-MuMER:** not on this laptop now.

## 9. Limits

- Nothing is measured on the owner's writing or this laptop: MyScript's memory and accuracy, UniMERNet-T after
  int8, and the time per line.
- MyScript's asset sizes and hashes, and the UniMERNet-T weights card, could not be read: download.myscript.com and
  huggingface.co are blocked here. Both are recorded at download (package §0).
- The region classifier's maths and text split is unmeasured on real writing.
