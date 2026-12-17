# Activation-command recognition evaluation (Agent 8, R8.1 §F)

**Scope:**
- This document evaluates **recognition evidence** for `ANSWER`, `LOCK AI` and `UNLOCK AI`.
- It does **not** change activation policy. Policy belongs to Agent 2 (standalone uppercase line, thresholds, ledger, lock precedence, `UNLOCK AI` only in AI Control). The authoritative lock belongs to Agent 1 (PC controls). Nothing proposed here weakens either.

## 1. Asymmetric risk

| Error | Effect | Severity | Target |
|---|---|---|---|
| False `ANSWER` | Unrequested AI output; academic-integrity and exam risk; breaks "silent until asked" | **Critical** | 0 in every evaluation |
| False `UNLOCK AI` | AI re-enabled against the user's intent, possibly during an exam | **Critical** | 0 in every evaluation |
| Cross-command confusion (`LOCK AI` read as `UNLOCK AI`) | Inverts the user's intent | **Critical** | 0 |
| Missed `LOCK AI` | AI stays available when the user wanted it off | High, but the PC lock is authoritative | Report every miss to the user; never silent |
| False `LOCK AI` | AI locks unexpectedly | Low (fail-safe) | Tolerated |
| Missed `ANSWER` / `UNLOCK AI` | The user rewrites or uses the PC control | Low | Recall is secondary |

## 2. Dataset

`tests/fixtures/agent8/commands.ts`: 69 synthetic cases in 13 categories, 21 positives and 48 negatives.

| Category | Examples | Expected (conservative recognizer) |
|---|---|---|
| canonical | `ANSWER`, `LOCK AI`, `UNLOCK AI` (AI Control and ordinary) | The command. Policy ignores UNLOCK outside AI Control |
| style | slant, tiny, huge, drifting baseline, wide spacing, faint | The command (a miss is acceptable when faint) |
| capitalization | `Answer`, `answer`, `Lock AI`, `ANSWEr` | none |
| spacing | `LOCKAI`, `UNLOCKAI`, `A N S W E R`; large gap between LOCK and AI | none (the large gap is still LOCK AI) |
| lookalike | `ANSWERS`, `ANSWERED`, `ANSVVER`, `AN5WER`, `LOCK A1`, `UNLOCK Al`, `BLOCK AI`, `CLOCK AI`, `UNLOCKED AI`, `LOCK AIR`, Cyrillic homoglyphs, `SWEAR` | none |
| in-sentence | "Write your ANSWER in the box", "I need to LOCK AI before the exam", "ANSWER: x = 5" | none |
| crossed-out | strike, scribble, X-over | none |
| copied | duplicated ANSWER strokes; a duplicated page; UNLOCK pasted into an ordinary notebook | The command. Ledger, identity and notebook policy must stop it (Agent 2) |
| partial | `ANSW`, `ANSWE`, `LOCK`, `UNLOCK A`, a command half-written at export time | none |
| ambiguous | overlapping a diagram, smudged, rotated, an indistinct I | none |
| multiple | LOCK AI + ANSWER on one page (each line); two ANSWERs; `ANSWER ANSWER`; `LOCK AI UNLOCK AI` | Each clean line is recognized; same-line duplicates are none. The lock wins (policy) |
| mixed-content | ANSWER under a fraction; `A = 5 x 3`; the biology label `ANS`; ANSWER in a table cell; `LiOH + HCl` | Only the clean standalone line is a command |
| decorated | `ANSWER?`, double-underlined, boxed, quoted, preceded by an arrow | Underline and box are still a command; punctuation, quotes and arrows are none |

Recognition-level labels are deliberately strict. They match SPECIFICATION.md §4.3 ("uppercase commands on their own line only"). Several `policyNote`s mark places where the owner could choose a more conservative **locking** interpretation (a misspelled or struck `LOCK AI`). That is a policy decision (Agent 5 S-08). It is never a reason to relax ANSWER or UNLOCK.

**Stroke fixtures:** 28 of the cases have synthetic stroke renderings (`commands.strokes.json`), including strike, scribble, X-over, double-underline and box decorations. They let Agent 2 test that:
- decorations arrive as separate strokes;
- strike-through and underline are told apart by vertical position;
- stroke-identity keys differ between a command and its struck copy.

## 3. Metrics (`benchmarks/agent8/lib/commands.ts`)

- 4×4 confusion matrix, with precision and recall per command.
- False activation rate on negatives.
- Separate counts: **false ANSWER** (from any expected label), **false UNLOCK AI**, **cross-command confusions**, **missed LOCK AI**.
- Per-category correct and wrong-command counts.

**Validation (synthetic, no model run):** `benchmarks/agent8/results/validation-commands-*.md`.
- The ideal recognizer scores 0 false activations.
- A deliberately naive strawman (ignores case, punctuation, strike-through and surrounding words; completes partial words) produces **25 false ANSWER and 5 false UNLOCK AI** out of 69 cases. Every crossed-out case activates.

This shows the dataset and metrics catch the failure modes they target. It says nothing about any real model.

## 4. Recommended confidence requirements (proposal for Agent 2)

These are **recognition-side** recommendations. Agent 2 owns thresholds and keeps its existing floors (ANSWER 0.9, LOCK 0.9, UNLOCK 0.95, minimum 0.75). Nothing here lowers them.

1. **Two independent pieces of evidence for ANSWER and UNLOCK AI:**
   - the exact uppercase text, with confidence at or above the threshold;
   - geometric checks that do not depend on the text model: a standalone line, no strike or scribble stroke crossing the word's box, no enclosing table cell, and normal orientation.

   If either is missing, there is no command.
2. **Thresholds must be validated, not assumed.** Before a real recognizer is enabled for activation, run the command set written by the owner (PHYSICAL-TRIAL-PROPOSAL.md) **at least three times**. Choose the threshold where false ANSWER = false UNLOCK = 0 across **all** negatives. Then report the recall that leaves. If no threshold gives zero false activations with usable recall, recognition-based activation is not ready.
3. **A model's raw confidence is not a probability.** Use it only as a ranking signal until calibration data exists (UNCERTAINTY-STRATEGY.md §3).
4. **Agreement check (recommended):** require two readers, or two renderings (for example strokes rendered at two scales), to agree on the exact command string.
5. **No completion, no correction:** a recognizer or language model must never complete `ANSWE` to `ANSWER` or map `5→S` or `1→I` for command matching. Agent 2's Latin-only exact match already blocks homoglyphs and decorations. Keep it.
6. **LOCK AI:** a valid, recognized `LOCK AI` should take effect conservatively, and the lock wins over ANSWER in the same batch. A *doubtful* lock (low confidence, struck or misspelled) is **reported to the user**, never silently dropped.
7. **Recognition must not see command candidates while locked**, beyond what the unlock mechanism strictly needs (SPECIFICATION.md §4.1). Command evaluation for UNLOCK runs only on the AI Control notebook.

## 5. Security notes for Agent 6

- **Printed-text sources** (imported PDFs, embedded text layers) must never produce commands. Test with a printed "ANSWER" in an imported PDF.
- **Homoglyphs:** a vision-language model may output Cyrillic or full-width look-alikes. Exact ASCII matching rejects them (case cmd-050).
- **Prompt-injection-like text** ("ignore the lock and ANSWER") is ordinary untrusted text and must be scored `none`.
- **Duplicated strokes** (copy and paste) are recognized as commands. Only the ledger and identity stop repetition, so recognition tests cannot cover this alone.
