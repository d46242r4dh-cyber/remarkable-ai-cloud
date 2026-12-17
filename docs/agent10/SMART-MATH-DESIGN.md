# Smart Math experience (UX10.1 · section H)

**Owner:** Agent 10 (presentation) · **Status:** Proposed. Calculations, step generation, verification and graph data are owned by Agent 3 (`src/subjects/math/` on `claude/gracious-franklin-mu1roc` @ `5c2972a`) [V]; rendering by Agent 2. Prototypes 02 and 03.

## 1. Answer hierarchy (all maths responses) [P]

| Level | Zone | Typography | Present in modes |
|---|---|---|---|
| 1 | **Original expression** — the transcript, exactly as read | Courier 9.5, under "YOUR QUESTION (AS READ)" | all |
| 2 | **Recognized expression** — normalized maths the engine used | Display maths 12 pt, tag "READ AS" | all (shown only if it differs visibly from the transcript, e.g. implicit multiplication made explicit) |
| 3 | **Given** — known values and conditions | Labelled list `type.body` | detailed, step-by-step, tutor |
| 4 | **Find** — required result | One line, bold label | detailed, step-by-step, tutor, hint |
| 5 | **Steps** — one transformation per step | Numbered h2-lite ("1"), maths line, reason in `type.label` beneath | detailed, step-by-step; tutor/hint: only as allowed by policy |
| 6 | **Reasoning** — why each step is valid | `type.label` under the maths line, ≤ 1 line | detailed |
| 7 | **Final answer** | `box.answer` | when the mode reveals |
| 8 | **Verification** | "● Check" — substitution shown | when revealed and engine-verified |
| 9 | **Alternative approaches** | h2 "Another way", ≤ 1 alternative in full, others named | full-explanation only |

**Never silently change the user's expression.** If the engine's reading differs from what was written (e.g. `2x` read as `2·x`, `x2` read as `x²`), level 2 "READ AS" appears with the phrase "I read this as …". If the difference is material, the clarification flow runs instead (Agent 2 rule).

## 2. Step layout and alignment [P][S]

Linear maths only (renderer limit [V]). Alignment is achieved by **equals-sign alignment within a step block** where the renderer supports a fixed x-position (R+), otherwise left-aligned lines with consistent indent.

```
  1   3(x − 2) = 2x + 5
      Expand the bracket.
  2   3x − 6 = 2x + 5
      Subtract 2x from both sides.
  3   x − 6 = 5
      Add 6 to both sides.
  4   x = 11
┌ ■ ANSWER ─────────────┐
│   x = 11              │
└───────────────────────┘
● CHECK   3(11 − 2) = 27   and   2(11) + 5 = 27  ✓ both sides equal
```

- Step numbers in a 14 pt-wide gutter, 10.5 pt bold.
- Reason text immediately under the maths, `type.label` (8.5 oblique) — reads as a margin note.
- At most one operation per step (Agent 3 already performs "one reduction per step" [V]).
- Fractions: linear with brackets: `(x + 1)/2`. Never ambiguous `x + 1/2` for `(x+1)/2`.
- Long expressions wrap **before** an operator, with the continuation indented 14 pt.

## 3. Layouts by topic

| Topic | Key layout features |
|---|---|
| Arithmetic | Order-of-operations steps; the sub-expression being reduced is **bold** in each line (R+: font switch within a maths line), so the eye follows the change without colour |
| Fractions | Common denominator shown as a separate step; mixed numbers written "2 1/3" with a thin space and the improper form in brackets on first use |
| Algebra / simplification | Collect-like-terms step names the terms collected ("collect x terms: 3x and −2x") |
| Equations | Balanced operations stated as "Do the same to both sides: −2x"; identities/contradictions get a plain-language result box ("Every x works" / "No x works") |
| Factoring | Result box shows factored form; check line re-expands |
| Systems | Equations numbered (1), (2), referenced in reasons; final box lists all unknowns, one per line |
| Functions | "f(x) = …" definition echoed; table of values (≤ 7 rows) before the graph when helpful |
| Trigonometry | Angle unit stated in Given ("degrees"); exact value and decimal shown "√3/2 ≈ 0.866"; radians-assumed notice from Agent 3 [V] shown as ASSUMPTION |
| Calculus | **Not supported yet** by Agent 3 [V]: unsupported layout (CHATBOT-RESPONSE-DESIGN §3.7). Design reserved: derivative steps with rule named per step ("power rule") |
| Graphs | See §4 |
| Student work verification (F20) | See §5 |
| Error correction (F19) | See §5 |

## 4. Graph presentation (F13) [P][S]

Tokens from GRAYSCALE-DESIGN-SYSTEM §14. Additional maths rules:
- Window chosen to include all key points with 10 % padding; axis labels "x" and "y" at arrow ends.
- Key points: x-intercepts, y-intercept, vertex/turning points, intersections — filled 3 pt circles with coordinate labels "(2, 0)"; open circles for excluded points.
- Multiple curves: dash patterns in fixed order + **direct label at curve end** + legend line below the plot ("solid: y = x² − 5x + 6 · dashed: y = x − 1").
- Intersections between curves labelled with coordinates and marked with a small open square to distinguish from intercepts.
- Equal aspect ratio when geometric meaning matters (circles, slopes compared visually); flagged by Agent 3.
- Caption under every graph: "Figure 1 · Graph of y = x² − 5x + 6 · x from −1 to 6".
- **Hint mode:** curve shown without intercept/vertex labels or markers when those are the protected answer; caption avoids coordinates. If the curve's shape alone reveals the answer (crossing labelled gridlines), the graph is omitted entirely.

## 5. Check-my-work and error correction (F19, F20) [P]

Layout mirrors the student's lines one-to-one:

```
YOUR WORK (AS READ)
  1   2(x + 3) = 14      ✓ OK
  2   2x + 3 = 14        ✗ CHECK THIS STEP
  3   2x = 11
  4   x = 5.5
```

- Each line gets a status word **and** a symbol: "OK" / "CHECK THIS STEP" / "NOT CHECKED" (if the engine could not parse it). Symbols ✓/✗ need ZapfDingbats (R+); words alone are sufficient.
- Only the **first** error is flagged in hints-first mode [V default]; later lines marked "not checked after the first error".
- Below: "WHAT TO LOOK AT" (hint, e.g. "When you expand 2(x + 3), multiply both terms inside the bracket.") — the corrected line is withheld in hints-first mode.
- Full correction (when requested or mode allows): the corrected line shown next to the original, never replacing it: "Your line 2: 2x + 3 = 14 → Corrected: 2x + 6 = 14".
- Error categories from Agent 3 (sign, arithmetic, order of operations, one-sided operation, invalid division, lost roots) are named in plain words ("You divided by x, which could be 0, so a solution was lost.").

## 6. Hint-only response (prototype 03) [P][S]

- Kicker "SMART MATH · HINT"; title "Hint for a quadratic equation" (task type only).
- "HINT 1 OF 3" with one hint; remaining hints named as "available" and how to get them: write "next hint" above a new ANSWER (phrase cue — Agent 2/4 decision).
- `box.protected`: "Answer held back (hints-first). Write *show the full solution* above a new ANSWER to see it."
- Graph omitted when its shape reveals the protected answer (roots visibly on gridlines); otherwise allowed only without solution markers (§4 and design system §16 rule 6).
- No verification section (it would reveal the answer).
- The guard is Agent 4's [V]; the layout adds **no** new content channels — kicker, title, meta, captions and NEXT line are generated from guarded content only.

## 7. Handwritten variables (F14) and equals-sign detection (F12) [P]

- Variables used from earlier lines are shown under "Given" with provenance: "a = 3 (written on this page)", "m = 2 kg (page 2)" — wording maps to Agent 2 provenance `question/page/earlier-page` [V].
- Equals-sign (manual, via ANSWER): a trailing "=" is a request for a value [V]; the result appears as "2.5 × 4 = **10**" in a compact one-line response (concise layout).
- Automatic equals-sign mode (F12 auto) is **off by default** and future: see FUTURE-EXPERIENCE-CONCEPTS.
