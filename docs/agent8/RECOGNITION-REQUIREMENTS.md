# Recognition requirements (Agent 8, R8.1 §A)

**Status:** Proposal for review by Agents 2, 3, 5 and the owner. Nothing is measured here. This document says *what must be read, and how exactly*, not how to build it (Agent 2 owns the implementation).

## 1. Two classes of requirement

| Class | Meaning | Consequence of an error | Default decision when uncertain |
|---|---|---|---|
| **Exact** | Each character or notation token carries meaning. One substitution changes the content | A wrong answer, a wrong unit, a wrong sequence, or a false activation | **Clarify** (or suppress, for commands). Never auto-correct |
| **Tolerant** | Words give context. Small errors do not change the request | A slightly worse prompt for the answer engine | Accept, but keep the reading **flagged as uncertain** and visible in the response transcript |

"Tolerant" never means "silently fixed". A tolerant item may be normalized for search or prompting. The transcript shown to the user always keeps the original reading and its uncertainty.

## 2. Requirements by content type

| Content | Class | What must be captured | Notes and typical failure |
|---|---|---|---|
| Ordinary English questions | Tolerant | Words, question mark, line order | A misread word rarely changes the question. A misread **number** inside a question is exact (see the next row) |
| Numbers inside prose ("question 4", "36 g") | Exact | Digits, decimal point, unit | 0/O, 1/l/7, 5/S confusions |
| Multi-line questions | Tolerant words, **exact line order** | Line breaks, list numbering, which lines belong to one question | Reading order across a wrapped line; a margin note spliced in |
| Mathematical expressions | **Exact** | Every token and its 2-D position: baseline, superscript, subscript, fraction, radical | A reading can be mathematically equivalent and still wrong (see MATHEMATICAL-RECOGNITION.md) |
| Fractions | Exact | Numerator and denominator extent, nesting | Fraction bar vs minus; how far the bar extends |
| Exponents | Exact | Raised position, extent of the exponent | `x^2` vs `x2`; `e^{-0.5t}` extent |
| Square and n-th roots | Exact | Radical extent and index | `\sqrt{x}+1` vs `\sqrt{x+1}` |
| Equations and inequalities | Exact | Relation symbol, both sides, trailing `=` | `≤` vs `<`; a trailing `=` is a request marker (F12, disabled by default) |
| Calculus notation | Exact | d/dx, ∫ with limits, lim with subscript, Σ with limits, primes, ∂ | ∫ vs S or f; Σ vs E; prime vs apostrophe vs 1 |
| Greek letters | Exact | Letter identity and case | ν vs v, ρ vs p, ω vs w, θ vs 0: they change the physics |
| Handwritten variables | Exact, **case-sensitive** | Letter, case, subscript (v₀, F_net) | V (voltage) vs v (velocity); x vs × |
| Scientific units | Exact | Prefix, unit symbol, exponent, product and quotient | m/s² vs m/s; kΩ vs k0; mL vs ml is a style variant, not an error (Agent 3 decides equivalence) |
| Scientific notation | Exact | Mantissa, ×, 10, exponent **sign** | A lost minus sign changes magnitude by 10^38 for 10^-19 |
| Physics formulas | Exact | As maths, plus vectors (arrow, bold, hat) and subscripts | Vector arrow lost; subscripts flattened |
| Biology terminology | Exact spelling for terms, tolerant for surrounding prose | Domain terms (mitochondria, chloroplast, meiosis) | A lexicon may *propose* a correction; it must be shown, not silently applied |
| DNA / RNA sequences | **Exact, character by character** | Every base, direction markers (5′, 3′) | One substitution is a different sequence; U vs V; G vs C |
| Genetics notation | Exact | Allele case (B vs b), cross sign "x" vs variable x | Case is the whole meaning |
| Labels and annotations | Exact for labels (they name parts), tolerant for free annotations | Text and **what it points to** | Recognizing the word is not knowing the part it labels |
| Tables | Exact cells | Rows, columns, header, cell text | Cell boundaries from hand-drawn lines; merged cells |
| Graphs | Labels exact; geometry **not transcribed** | Axis labels, units, tick values, curve labels | Curve shape needs structured interpretation, not OCR (see SCIENTIFIC-RECOGNITION.md) |
| Scientific diagrams | Labels exact; structure out of scope for R8 | Label text and leader-line targets | Free-body, circuit and cell diagrams need specialized interpretation |
| Mixed text and maths | Per region | Correct **region split** and reading order | Maths read by a text model is the most common silent failure |
| Crossed-out work | **Must be excluded** | Strike marks and what they cover | A recognizer that ignores strike-through reads withdrawn work, and withdrawn commands |
| Corrections | Exact | The replacement and what it replaces | Partly-scribbled words are ambiguous: clarify |
| Multi-page context | Tolerant words, exact references | Which page and region a "see above" or "Q3" refers to | Never splice content from another page silently |
| Activation commands | **Exact, uppercase, standalone** | `ANSWER`, `LOCK AI`, `UNLOCK AI` only | False positives matter far more than misses (COMMAND-RECOGNITION-EVALUATION.md) |

## 3. Cross-cutting requirements

1. **No invention.** A region that cannot be read is reported as missing or unsupported, never filled in. A page with a missing region is reported `partial`, never `complete`.
2. **Uncertainty travels with the text.** Confidence and alternatives (where the recognizer provides them) stay attached to each region through context assembly. See UNCERTAINTY-STRATEGY.md.
3. **Recognized text is untrusted input** (SECURITY.md). Recognition output never becomes an instruction, a file path, or a tool call.
4. **Recognition never authorizes.** A recognized command is evidence. Agent 2's policy and Agent 1's lock decide.
5. **Faithful transcription first, interpretation second.** Normalization for equivalence (Agent 3) happens on a copy. The faithful reading is kept for the transcript and for clarification questions.
6. **Notation subset is explicit.** Anything outside the supported subset (MATHEMATICAL-RECOGNITION.md §5) is reported as unsupported.

## 4. Where exact transcription is required vs where uncertainty is tolerable

- **Exact, and clarify on any doubt:** maths, units, scientific notation, variables, Greek letters, DNA/RNA sequences, genetics notation, table cells, labels, corrections.
- **Exact, and suppress on any doubt (no clarification):** `ANSWER` and `UNLOCK AI`. A doubtful command is treated as no command.
- **Exact, and do not lose it on doubt:** `LOCK AI`. A doubtful lock should be surfaced to the user (for example "possible LOCK AI seen, not applied: lock from the PC?"). Whether to lock anyway is an owner decision (Agent 5 S-08). The PC lock stays authoritative.
- **Tolerant, but flagged:** prose questions, free annotations, multi-page context.
- **Out of scope for transcription:** graph geometry, diagram topology. These are reported as "not understood", never guessed.
