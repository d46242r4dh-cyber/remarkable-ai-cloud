# Adaptive learning experience (UX10.3 · section J)

Status: **proposed presentation** of Agent 4's model (reviewed at `47ec426`, unchanged since UX10.2). Every name in
`code` is Agent 4's; the plain words are Agent 10's proposal. Prototypes: `prototypes/agent10/tablet/G10-learning-report.svg`,
`prototypes/agent10/tablet/G11-daily-review.svg` and the Study pages of the PC companion (`prototypes/agent10/companion/study.html`).

## 1. Principles
1. **Estimated mastery is not a grade.** Every mastery statement says "estimate, based on n answers"; no letters, percentages
   presented as marks, ranks or comparisons with other people.
2. **Speed is never a measure of ability** (Agent 4: "Speed is never used"). No timers, "fast", "slow" or time-per-question.
3. **Every recommendation shows its evidence**: `ProfileAction.evidence[]` and `reasoning` are printed under it ("Why:").
4. **The learner stays in control**: skip, restore, move earlier, undo the last decision, reset the pathway (Agent 4 pathway
   operations). Nothing is hidden for good; skipped steps stay listed as "skipped (you can restore it)".
5. Not enough evidence is a state, not a failure: "Not sure yet".
6. No gamification: no streaks, points, badges, confetti or "level up".

## 2. Dimensions and statuses
| `MasteryDimension` | Plain words | `DimensionStatus` | Plain words |
|---|---|---|---|
| `conceptual` | Understanding the idea | `secure` | Secure (estimate) |
| `procedural` | Using the method | `developing` | Developing |
| `calculation` | Calculating accurately | `needs-work` | Needs work |
| `retention` | Remembering over time | `insufficient-evidence` | Not sure yet (fewer than 3 answers) |
| `transfer` | Using it in new kinds of question | | |
Thresholds shown on request: at least 3 answers (`minEvidence`), "secure" from 80 % of recent answers (`secureRate 0.8`),
retention checked after 7 days (`retentionGapDays`), at most 3 suggestions at once (`maxRecommendations`).

## 3. Misconceptions and confidence
| Agent 4 state | Plain words | Shown with |
|---|---|---|
| `repeated-active` | "Happened more than once recently" | the two most recent examples (page and date) |
| `single-occurrence` | "Seen once" | the example; no alarm |
| `improving` | "Happening less often" | last occurrence date |
| `corrected` | "Not seen since <date>" | — |
| `CalibrationState` `well-calibrated` | "Your confidence matched your results" | — |
| `over-confident` | "You were sure more often than your answers were right" | counts, never a judgement of the person |
| `under-confident` | "You were right more often than you expected" | counts |
| `insufficient-evidence` | "Not enough confidence ratings yet" | — |
Trend words: `improving` "getting better", `declining` "fewer right recently", `stable` "about the same".

## 4. Recommendations (`ProfileAction`)
| Action | Plain heading | Example "Why:" line (from `evidence[]`) |
|---|---|---|
| `correct-misconception` | Fix a recurring mistake | "Sign error when moving terms, pages 3 and 7" |
| `rebuild-concept` | Go back to the idea | "Understanding: needs work (2 of 5 right)" |
| `practise-method` | Practise the method | "Method: developing" |
| `practise-accuracy` | Practise careful calculation | "Calculation slips in 3 of the last 5" |
| `check-units` | Check units | "Unit missing or wrong twice" |
| `review-after-gap` | Review after a break | "Last practised 9 days ago" |
| `try-harder-or-mixed` | Try harder or mixed questions | "Secure on the last 6" |
| `check-confidence` | Compare confidence with results | "Over-confident on 4 of 6" |
| `gather-evidence` | Answer a few more to get a clearer picture | "Only 1 answer so far" |
| `maintain` | Keep it fresh | "Secure; next review in 7 days" |

## 5. Pathways, review and plans
- **Pathway steps** (`re-entry-review`, `fill-gap`, `remediate`, `learn`, `progressive-practice`, `return-to-mastered`,
  `mixed-revision`) are listed in order with a plain name and the reason. Controls (PC): Skip · Restore · Move earlier ·
  Undo last change · Reset pathway (with confirmation "Your answers are kept; only the order is reset").
- **Prerequisite remediation**: "Before quadratics: factorising (needs work)" with "Skip this" always available.
- **Daily review** (G11): due cards by topic, a fixed small number, no time pressure. **Flashcard correction** (`correctCard`):
  "You marked this card wrong earlier; the card was corrected on 15 Dec" with old and new text.
- **Retention forecast**: "Likely to need review by Friday" when predicted recall < 0.8 (`atRisk`); never a precise percentage
  on the tablet; shown as a forecast word ("likely").
- **Study plans**: `daily`, `weekly`, `exam-countdown`; the countdown counts days to the exam date, not speed.
- **Exam preparation and after the exam**: post-exam actions `review-prerequisite-first`, `targeted-revision`,
  `finish-review`, `retry-harder` with the evidence; marking guide release follows `releaseMarkingGuide`: `released`,
  `exam-restriction` ("Marking guide available after the exam lock ends"), `not-submitted` ("Submit your answers first").

## 6. Where it appears
Tablet: learning report (G10) and daily review (G11) as **saved study materials only**, generated when the owner asks and
memory is on. PC: Study dashboard with dimensions, recommendations, pathway controls and plans. With learning memory off
nothing in this document is produced; the Study page says "Learning memory is off" and offers no suggestions.
