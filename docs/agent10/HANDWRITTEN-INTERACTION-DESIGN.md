# Handwritten AI interaction (UX10.1 · section D)

**Owner:** Agent 10 (experience design) · **Status:** Proposed · Activation policy is owned by Agent 2 and the owner's specification and is **not changed** here.

## 1. Fixed policy this design builds on [V]

From `docs/SPECIFICATION.md` §4 and Agent 2 `ACTIVATION-SAFETY.md` / `CONTEXT.md`:

- AI inactive by default; `ANSWER` uppercase on its own line triggers **exactly one** response, then the system returns to inactive.
- The question is the handwriting directly above `ANSWER`, back to the first of: an earlier command line, a separator drawn as a line, a vertical gap > 180 px, or the top of the page.
- Up to two earlier pages of the same export are context; crossed-out lines are ignored.
- Uncertain recognition that matters (maths, digits, defined symbols, or > ⅓ of the question) produces **one clarification response** and no model call.
- Responses arrive as **new PDF documents** (interim; F15 native inline answers remain the goal). Upload to the tablet is **not yet physically verified** (B3).
- Commands are never inferred from lowercase or decorated look-alikes; uncertain means nothing happens.

## 2. The core workflow (feasible path, subject to B1–B5) [P]

```
 USER (tablet)                    BRIDGE (PC)                           USER sees
 ─────────────                    ───────────                           ─────────
 1 Write question naturally
 2 (Optional) draw a short line
   above the question
 3 Write ANSWER on its own line ─► 4 Change detected (tablet connected)
                                   5 Lock check (lock wins)
                                   6 ANSWER verified, ledger reserved
                                   7 Question recognized + context
                                   8 Subject + study mode chosen
                                   9 Engine / AI / study service
                                  10 Response PDF composed + validated
                                  11 Upload to AI Responses ──────────► New document
                                                                         "AI · Math · p3 · 14:32"
                                  12 Ledger: delivered; idle            PC companion: "Delivered"
```

The user's mental model is deliberately tiny: **write the question, write ANSWER, a reply appears in AI Responses.** Everything else is optional refinement.

### 2.1 Making it understandable without extra commands [P]

| Need | Design answer | Why no new command |
|---|---|---|
| Where does my question start? | The **region rule** is taught by one picture on the AI Control reference sheet (prototype 14): "everything above ANSWER, up to a line you draw or a clear gap". | Uses an existing boundary signal (separator / gap) [V] |
| What did the AI think I asked? | Every response quotes the question **as read** at the top, in typewriter font, with uncertain parts marked. | Visible confirmation removes the need for a preview step |
| How do I ask for a hint / full solution / work check? | Write it as part of the question in plain words: "hint only", "check my work", "full solution". These are **natural-language cues** read as question content, not commands. | Mode cue handling belongs to Agent 2 (context) and Agent 4 (policy); proposal only — see handoff A2-4 |
| What is the default style? | Adaptive with hints first [V]; changeable on the PC companion. | Settings live on the PC where they are safe from mis-recognition |
| Did it work? | A response document appears. If nothing appears, the PC companion says why (locked, tablet not connected, unreadable…). | The tablet cannot show live status [V: no native UI access] |

### 2.2 Writing guidance shown to the user (reference sheet copy) [P][S]

1. Write your question as you normally would. Equations on their own lines read best.
2. If there is other writing just above, draw a short horizontal line above your question.
3. On a new line underneath, write **ANSWER** in capital letters, nothing else on that line.
4. Wait — the reply appears as a new document in **AI Responses** while the tablet is connected to the PC.
5. Your page is never changed. To ask again, write a new question and a new ANSWER.

## 3. Scenario designs

For each case: what the user does, what the system does (policy owner in brackets), what the user sees.

### 3.1 Single question
- **User:** one line, `ANSWER` below.
- **Sees:** response with "Your question (as read)" → response sections → answer box (if allowed by mode) → one NEXT suggestion. Prototype 01.

### 3.2 Multi-line question
- **User:** several lines (problem statement plus "find a and F").
- **System:** whole region is the question [V]; multiple parts `(a)`, `(b)`, `1.`, `2)` are detected and each answered [V Agent 2].
- **Sees:** transcript preserves line breaks; response mirrors the user's part labels as h2 headings ("Part (a)", "Part (b)") with an answer box per part. Prototype 04.

### 3.3 Follow-up question
- **User:** writes the follow-up below the earlier `ANSWER` and a new `ANSWER`. Because the earlier command line bounds the region [V], the follow-up is the new question and the earlier exchange is context.
- **Sees:** meta line "Follow-up · continues your question from 14:32"; a one-line recap of the earlier topic in `type.label`; then the response. No repetition of the full earlier answer.
- **Dependency:** conversation threading exists in Agent 2 `src/context/conversation.ts` [V]; whether the earlier *response document* content is available as context is Agent 2's decision.

### 3.4 Multiple separate questions on one page
- **User:** Q1, `ANSWER`, Q2, `ANSWER`.
- **System:** two commands → two responses, each bounded by the previous command line [V].
- **Sees:** two documents, titles differ by time; meta line names the page. If both arrive together the PC companion lists them in order.
- **Guidance:** to get one combined document, write both questions as parts (a), (b) above a single ANSWER.

### 3.5 Ambiguous handwriting
- **System:** material uncertainty → single clarification response, no model call [V].
- **Sees:** "Check your question" document (prototype 15): the line as read, the uncertain part in a dashed box, up to 2–3 candidate readings when the recognizer supplies them, and the reply method (rewrite the line clearly above a new ANSWER, or write "I meant option 2" above a new ANSWER — the latter is a proposal for Agent 2).
- **Non-material uncertainty** (an ordinary word): the question is answered and the word is marked "(uncertain)" in the transcript [V].

### 3.6 Missing information
- **System:** Agent 3 never invents a missing quantity [V]; Agent 2 asks on unresolved references [V].
- **Sees:** "More information needed" response: what was understood (Given), what is missing ("the mass of the cart"), and why it matters ("needed for F = ma"). Partial results that do not depend on the missing value may be shown with a clear label. No answer box for the dependent part.

### 3.7 Unsupported question
- **System:** solver returns *Not supported* with reason [V Agent 3]; medical/lab-protocol requests refused [V Agent 3 biology].
- **Sees:** "Outside what I can answer yet" response: one-sentence reason, the nearest supported alternative ("I can solve linear and quadratic equations; integration is not supported yet"), and, where policy allows, a general AI explanation clearly tagged △ not checked. Never an error code.

### 3.8 Corrections
| Situation | Design |
|---|---|
| User crossed out part of the question before ANSWER | Crossed-out lines are ignored [V]; transcript shows "1 crossed-out line ignored". |
| User wants to correct a misread after a response | Rewrite the corrected line with "correction:" (an existing redefinition cue [V]) above a new ANSWER. Response meta: "Re-answer with your correction". |
| User redefines a variable (x = 3 then x = 4) | Conflict is not resolved silently; clarification asks which value [V]. |
| User partially erases and rewrites an old ANSWER | Will be suppressed as the same command (accepted conservative behaviour [V]). Guidance: always write ANSWER fresh, on a new line. |

### 3.9 Continued conversation
- Each turn is one question → one ANSWER → one document. There is no "chat window"; continuity is shown through meta lines ("Follow-up 2 · topic: quadratic equations") and through consistent titles.
- **Future [F]:** a combined "conversation booklet" document that collects a thread, regenerated on request from the PC companion.

## 4. Command placement rules (visual teaching) [P][S]

| Correct | Incorrect (nothing happens — by design) |
|---|---|
| `ANSWER` alone on a line, capitals | "answer" lowercase · "ANSWER please" on the same line · ANSWER inside a sentence · decorated or boxed ANSWER (may not be recognized) |
| `LOCK AI` alone on a line, anywhere in a watched notebook while unlocked | "lock ai" lowercase |
| `UNLOCK AI` alone on a line **in the AI Control notebook only** | UNLOCK AI in any other notebook (ignored — by design) |

The reference sheet states plainly: **"If the bridge is unsure, nothing happens. That is intentional."**

## 5. Timing and expectations [P][U]

No live progress is visible on the tablet. Expectations are set honestly:
- The reference sheet says the reply arrives "after the PC has processed it, while the tablet is connected by USB", without promising seconds.
- The PC companion shows the current stage (Detected → Reading → Answering → Preparing document → Delivering → Delivered).
- Agent 7 to supply realistic duration ranges per stage on the target laptop; until measured, no timing claims appear in user-facing text.

## 6. Left- and right-handed writing [P]

- Response documents are single-column with symmetric margins: annotation space works for both hands.
- Worksheets with a writing column put it on the **right** by default; a PC setting may mirror it to the left for left-handed users (R+, Agent 2 renderer option).
- `ANSWER` can be written anywhere horizontally; guidance never requires a specific margin.
- Writing lines on practice exams are full-width to avoid hand-over-text smudge concerns (no smudge on e-paper, but the hand covers text: full-width lines keep the prompt above the hand).

## 7. What this design does not assume

Native overlays, live inline answers, clickable PDF links, in-PDF navigation, real-time detection, wireless delivery, automatic answering. Each appears only in [FUTURE-EXPERIENCE-CONCEPTS.md](FUTURE-EXPERIENCE-CONCEPTS.md).
