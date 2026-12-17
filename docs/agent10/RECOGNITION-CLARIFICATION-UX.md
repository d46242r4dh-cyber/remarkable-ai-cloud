# Recognition uncertainty and clarification (UX10.1 · section O)

**Owner:** Agent 10 (presentation and workflow) · **Status:** Proposed. Agent 2 owns production recognition and the material-uncertainty rule; Agent 8 owns recognition evaluation. No recognition technology is proposed here.

## 1. Principles [P]

1. **Quote, don't correct.** The user's question is always shown *as read*. The system never silently changes a mathematical expression.
2. **Point to the place.** Uncertainty is located ("line 2, after the equals sign"), not described generally.
3. **One clarification, cheap to answer.** The clarification asks the smallest possible question and offers candidate readings when available, so the user can reply in a few strokes.
4. **No guess, no answer.** When uncertainty is material [V rule], no answer is produced — and the document says so plainly: "Nothing was guessed."
5. **Never shown as verified.** Uncertain transcription is never typeset in the answer box or in bold result lines.

## 2. Uncertainty types and presentation

| Type | Detection (owner) | Presentation | Answer produced? |
|---|---|---|---|
| Uncertain handwriting (word) | Agent 2 confidence < 0.6 [V] | Word in transcript followed by "(uncertain)"; one-line notice under transcript | Yes, if not material [V] |
| Ambiguous maths symbol (5/s, 1/l/7, x/×, 0/o, z/2, −/=) | Agent 2 material rule [V] | Dashed box around the token; "Did you mean" list with candidates rendered large (12 pt) | **No** → clarification |
| Missing region (unreadable area) | Agent 2 | Transcript shows `[unreadable]` placeholder in its position | No if material |
| Unrecognized word | Agent 2 | `[?]` placeholder [V] | Depends on materiality |
| Incomplete page / question | Agent 2 incomplete-question rule [V] | "Your question seems to stop after 'and' on line 3." | No → clarification |
| Conflicting interpretations (x = 3 and x = 4) | Agent 2 redefinition conflict [V] | Both values listed with where they appear ("page 2" / "this page") | No → clarification |
| Unsupported diagram | Agent 2 `diagram` block | "Your drawing was noticed but can't be read yet. Describe it in words above ANSWER." | Depends |
| Low-confidence transcription overall | > ⅓ blocks uncertain [V] | Short message + suggestion to rewrite in larger, separated characters | No |
| Crossed-out content | Agent 2 struck regions [V proposal P-6] | "1 crossed-out line ignored" in transcript footer | Yes |

## 3. Clarification document layout (prototype 15) [P][S]

```
AI RESPONSE · CHECK YOUR QUESTION
We couldn't read part of your question
Response to page 2 · 15 Dec 2026, 09:17
──────────────────────────────────────────
We could not read part of your question reliably,
so no answer was generated. Nothing was guessed.

YOUR QUESTION (AS READ)
  line 1   solve for x
  line 2   ┆5┆ = x² − 4          ← dashed box, "? CHECK THIS READING"

DID YOU MEAN
  (1)  5 = x² − 4
  (2)  s = x² − 4

HOW TO REPLY (on your page)
  Rewrite line 2 clearly, then write ANSWER on a new line.
  or write  "I meant (1)"  then ANSWER on a new line.   ← proposal

Your page is unchanged.
```

Rules:
- Candidates only if the recognizer provides alternatives (Agent 8/2 capability); otherwise the "Did you mean" section is omitted and only "rewrite the line" is offered.
- At most **3** candidates; never more than one uncertain location described in detail (others listed as "also unclear: line 4").
- Candidate rendering must not reveal a computed answer (it is the question, not the answer).
- Fixed sentences only (Agent 2 uses fixed clarification sentences [V]); quoting is limited to the uncertain span and a short symbol name [V].

## 4. Reply workflow [P]

| User reply | Requirement | Owner decision |
|---|---|---|
| Rewrite the line, new ANSWER | Works with today's design [V] | — |
| "I meant (1)" + ANSWER | Agent 2 context must link the reply to the previous clarification (conversation threading) | Agent 2 (handoff A2-5) |
| Write "correction:" line | Existing cue [V] | — |
| Ignore | Nothing happens; PC lists the clarification as "waiting for you" for 7 days, then just history | Agent 2 / PC |

## 5. Tips that reduce future uncertainty (shown at most once per document, on the reference sheet otherwise)
- Write each equation on its own line.
- Leave a small gap between symbols in exponents (x², x³).
- Cross a z (ƶ) and a 7 to separate them from 2 and 1 — **only** as an optional tip; never required.
- Use `×` or brackets for multiplication instead of a dot near a decimal point.

## 6. Agent 8 interface needs (proposal) [P]
For good clarification UX, the recognition result would ideally carry, per uncertain span: position (line index, character offset or bbox), up to 3 alternatives with relative ranking, and a class (symbol/word/region). Current contract `RecognizedBlock` has `content`, `confidence`, `bbox` only [V]. Additive proposal routed via Agent 5 (handoff A5-4).
