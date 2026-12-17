# Recognition review (UX10.3 · section F)

Status: **proposed**. Extends [RECOGNITION-CLARIFICATION-UX.md](RECOGNITION-CLARIFICATION-UX.md) (UX10.1). Coordinated with
Agent 1 (stroke reconstruction states), Agent 2 (clarification documents), Agent 8 (recognition uncertainty, page structure)
and Agent 11 (line dispositions, clarifications). Prototypes: `prototypes/agent10/tablet/G04-recognition-alternatives.svg`,
`prototypes/agent10/tablet/G05-recognition-gaps.svg` (tablet static responses) and
`prototypes/agent10/companion/review.html` (PC review).

## 1. Layers that must never be confused
| Layer | What it is | Tablet presentation | PC presentation |
|---|---|---|---|
| Original handwriting | The user's ink; the only source of truth | Not reproduced (no page import authorized); referred to by page and line | Crop of the page **only on the owner's PC**, never stored in materials |
| Recognized text | What the reader produced | Courier under "YOUR QUESTION (AS READ)" | Courier, line by line, with line numbers |
| Inferred structure | Grouping into fraction, exponent, root, table, steps | Typeset expression with the words "read as" | Typeset + plain-words description ("a fraction: 3 over x + 1") |
| Alternatives | Other readings materially different in meaning | Numbered list, max 3, each with a plain-words meaning | Side by side, max 3 (Agent 8 proposes ≤ 5) |
| Uncertain characters | Low confidence on a symbol | Dashed [3 2] box + "?" in Courier | Same, plus confidence word ("unclear"), never a percentage on the tablet |
| Uncertain grouping | Where an expression ends | Both groupings typeset | Both, with brackets made explicit |
| Missing content | Strokes not reconstructed, page missing | "[not read]" in the transcript + sentence | Grey hatched region on the crop |
| Crossed-out values | Struck-through ink (Agent 11 disposition `struck`) | Not used; listed as "crossed out, ignored" | Shown struck through, with "ignored" |
| Corrected values | A value written over or next to a struck one | The new value used, with "(you corrected this)" | Both shown; the used one marked "used" |
| Unrecognized diagrams | Drawings not read | "Your drawing on lines 4–9 was not read." | Region outlined; "not read" |

Agent 1 E3a states map as: `reconstructed` → normal; `uncertain` → uncertain characters; `not-reconstructed` → missing content.
Agent 11 dispositions map as: `used` → normal; `prose` → shown as text, not maths; `struck` → crossed out; `unsupported-notation`
→ "this notation is not supported yet"; `ambiguous-token` → uncertain characters; `unparsed` → missing structure;
`domain-declaration`, `equation-system` → shown as read with their role.

## 2. Material differences that always trigger a clarification (never a guess)
| Notation | Example readings (synthetic) | Why it matters |
|---|---|---|
| Fraction extent | `1/2x` → ½·x or 1/(2x) | Different value for every x ≠ ½ |
| Exponent reach | `2^x+1` → 2ˣ + 1 or 2ˣ⁺¹ | Different function |
| Radical extent | `√x+4` → √x + 4 or √(x + 4) | Different domain |
| Units | `5 m s` → 5 m/s or 5 m·s; `ms` → metres per second? milliseconds | Dimension changes |
| Negation / minus | `-3²` → −(3²) = −9 or (−3)² = 9; a dash vs a minus vs a fraction bar | Sign of the result |
| Letter vs digit | 5/s, 1/l, 0/O, z/2, x/× | Different variable or operation |
| Decimal point vs stray mark | `3.5` / `35` | Factor of ten |
Each alternative is shown with its meaning in words. The response gives **no result** until the user chooses.

## 3. Similarity is not equivalence
The review never says two readings "match" because their text is similar. Wording: "These two readings look similar but mean
different things." Comparing the user's answer with a computed one uses Agent 3's equivalence check only; text similarity is
never presented as "equal", "same answer" or "correct".

## 4. Tablet static response (clarification document)
Layout (G04): kicker `SMART MATHS · CHECK YOUR QUESTION` · title "Please check one part of your question" · one-sentence
reason ("We could not read part of your question reliably, so no answer was generated.") · YOUR QUESTION (AS READ) with the
uncertain mark · DID YOU MEAN (1–3 numbered readings with meanings) · HOW TO REPLY in sentences only (ACTIVATION-SECURITY-UX
§5): "Below your question, rewrite the line clearly, or write which option you meant; then write ANSWER on its own line." ·
an illustrated example in grey labelled "Example — printed, not a command" · footer.
G05 shows the other cases: crossed-out value ignored, corrected value used, missing page part, diagram not read.
Rules: at most one clarification document per question; the original page is never changed; the wording asks a concise
question ("Is this 1/(2x) or (1/2)x?"), not a lecture.

## 5. PC review (review.html)
Per question: crop placeholder (owner's PC only) · recognized lines · structure in words · alternatives with radio-style
choices (static) · "Use this reading" / "Rewrite on the tablet instead" · an explicit "Nothing is answered until you choose".
States: Nothing to review · Needs your choice · Chosen (waiting for ANSWER or for sending) · Expired (the page changed).
PC choices never produce an answer on their own: the user still writes ANSWER, unless the owner later approves
"answer after review" (OD-F1). Accessible: every alternative is text; the crop is never the only representation.

## 6. Owner decisions
- **OD-F1** Whether choosing a reading on the PC may itself trigger the answer (Agent 10 recommends no: ANSWER stays the only
  trigger, consistent with Agent 11 "only ANSWER authorizes").
- **OD-F2** (Agent 8) Confidence words on the PC: "clear / unclear / not read" instead of numbers.
