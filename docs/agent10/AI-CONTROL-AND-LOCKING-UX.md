# AI control and locking experience (UX10.1 · section E)

**Owner:** Agent 10 (presentation only) · **Status:** Proposed. Lock semantics are owned by the specification, Agent 2 (engine) and Agent 6 (audit). Nothing here changes them.

## 1. Non-negotiable rules the UX must express [V]

1. Commands: `ANSWER`, `LOCK AI`, `UNLOCK AI` — uppercase, own line.
2. **PC-side lock and unlock are authoritative.** Exam lock cannot be lifted by handwriting (also after expiry the source stays `exam` [V Agent 6]).
3. Missing, corrupt or uncertain lock state = **locked**.
4. Missing or uncertain identity **never** authorizes `ANSWER` or `UNLOCK AI`; a valid recognized `LOCK AI` is still applied [V Agent 2 engine].
5. `UNLOCK AI` only in the AI Control notebook, never during exam lock; it restores **manual** activation only and never produces an answer.
6. Lock wins over `ANSWER` in the same batch; a lock during generation or delivery abandons the response.

**Design rule derived from these:** *No surface may show a state more permissive than the authoritative state.* When the PC cannot confirm a state, it shows the more restrictive one with the word "unconfirmed".

## 2. Where each state can be communicated

The tablet has no live UI for the bridge [V]. The only tablet-side signals are (a) a response document appearing, and (b) static documents the user already has (reference sheet). Therefore:

| State | Meaning | Tablet signal (feasible) | PC companion (authoritative display) | Wording on PC |
|---|---|---|---|---|
| **AI inactive** (default idle) | Unlocked, manual, nothing pending | None (normal notebook) | Neutral status line | "Ready when you write ANSWER" |
| **AI ready** | Unlocked, tablet connected, baseline complete | None | Status line | "Ready · tablet connected" |
| **AI processing** | A request is being handled | None (no live tablet signal) | Stage indicator | "Working on your question from page 3 — reading handwriting" |
| **AI locked** (PC or handwritten) | No answers, no reading except AI Control | None. Absence of responses. Reference sheet explains | Prominent lock banner, source shown | "AI locked · locked by you on the PC at 09:10" / "…by LOCK AI in a notebook" |
| **Exam lock** | Scheduled period; handwriting cannot unlock | None | Lock banner with schedule | "Exam lock until 11:30 · can only be ended on this PC" |
| **Unlock baseline pending** | Unlocked, but notebooks are being baselined; old ANSWERs will not trigger; new ones wait | None | Progress line | "Unlocking · checking notebooks so old ANSWER lines are not answered (3 of 7)" |
| **Recognition incomplete** | A baseline or page could not be fully read | None | Warning line | "Some pages could not be read. ANSWER is paused for this notebook until they can be." |
| **Authorization invalidated** | A request was cancelled because a lock or epoch change occurred | None (no response is the signal) | Request list entry | "Not answered: the AI was locked while this was being prepared" |
| **Response ready** | Composed, validated, waiting to deliver | None | Request list | "Ready to deliver — connect the tablet" |
| **Delivery pending** | Upload in progress | None | Request list | "Delivering…" |
| **Delivery outcome unknown** | Upload may or may not have arrived | Possibly a document (user can check) | Decision card | "We don't know if this arrived. Check the AI Responses folder on your tablet for 'AI · Math · p3 · 14:32'. Did it arrive?  [It is there] [It is not there]" |
| **Device disconnected** | No USB route | None | Status line | "Tablet not connected · questions will be picked up when you reconnect" (only true if change detection supports catch-up; Agent 1 to confirm) |
| **Local AI unavailable** | Ollama not reachable / model not loaded | Optional: a short response "Not answered: local AI was not available" **only if** owner approves notice responses | Status line + guidance | "Local AI is not running. Maths and physics calculations still work; explanations wait." (only if Agent 2 supports engine-only answers) |

**Delivery-unknown decision** wording deliberately makes "It is not there" a confident user statement, mapping to Agent 2's `resolveUnknown(key, 'absent')` [V]. The prompt never offers "Retry" without that confirmation.

## 3. Tablet-side feedback options (owner decisions) [P]

| Option | What it is | Feasible now? | Recommendation |
|---|---|---|---|
| T1 Absence + reference sheet | Locked = nothing happens; reference sheet explains how to check the PC | Yes (static PDF imported manually) | **Default** |
| T2 "Not answered" notice documents | A short PDF when a request is refused for a user-fixable reason (unreadable, unsupported) | Yes after B3 — Agent 2 already composes clarifications [V] | Recommended for readability/unsupported cases only |
| T3 Lock/unlock receipts | A PDF confirming LOCK AI / UNLOCK AI took effect | Technically after B3 | **Not recommended by default.** Producing documents while locked conflicts with "no responses while locked"; an unlock receipt risks implying answers resumed. Owner + Agent 6 decision |
| T4 Status page in AI Control | Bridge-regenerated status PDF | Needs overwrite/replace of a document → not allowed [V: never overwrite] | Rejected for now; future only via new documents |

## 4. Interaction flows

### 4.1 Locking (handwritten)
1. User writes `LOCK AI` on its own line in any watched notebook.
2. Bridge applies the lock (lock wins; applied even without notebook identity [V]).
3. Tablet: nothing appears. PC: banner "AI locked · by LOCK AI in a notebook · 10:02".
4. Any pending response is abandoned before upload [V]; PC lists it as "Not answered: AI was locked".

**Copy on the reference sheet:** "LOCK AI works in any notebook. After locking, nothing is read except your AI Control notebook. To be sure, check the PC — the PC lock is always in charge."

### 4.2 Locking (PC) — the always-available path
A single, always-visible **Lock AI** control on the PC companion (no confirmation needed: locking is the safe direction). Unlock requires a deliberate second step (see 4.4).

### 4.3 Unlocking (handwritten)
1. User opens the **AI Control** notebook and writes `UNLOCK AI` on its own line.
2. Bridge accepts only if: not exam-locked, source of lock permits handwritten unlock, identity certain, AI Control notebook verified.
3. Baseline sweep runs ("Unlock baseline pending"). Old ANSWER lines anywhere will never fire.
4. Tablet: nothing appears (UNLOCK never answers). PC: "Unlocked · manual mode · ANSWER works again for new questions".
5. If refused (exam lock, uncertain): PC shows reason; tablet shows nothing. The reference sheet warns: "If UNLOCK AI does not seem to work, check the PC: an exam lock or a PC lock cannot be lifted by handwriting."

### 4.4 Unlocking (PC)
Two-step: choose **Unlock AI** → confirmation panel stating exactly what changes ("ANSWER will work again for new questions. Questions written while locked will not be answered.") → confirm. During exam lock the control is replaced by the schedule and the sentence "Exam lock can't be ended early from here" — **unless** the owner specifies an early-end procedure (owner decision; Agent 6 review).

### 4.5 Exam lock
- Scheduled on the PC: start, end, label (for example "Biology test"). Shown as a calm banner with the end time.
- Student-facing documents produced before the exam are not delivered after a later unlock if the epoch changed (S6-I01 fix [V finding, fix pending Agent 2]). PC wording: "Held: prepared before the exam lock."
- The Study Centre's **exam-preparation** mode is a study style only and never changes locks [V Agent 4]; the UX keeps the words distinct: "Exam lock" (control) vs "Exam practice" (study mode). The word "exam mode" is avoided as ambiguous.

## 5. Visual treatment on the PC [P][S]
- Lock state is the **first** element on the dashboard, in words plus a shape (closed/open padlock drawn as simple outline), never colour alone.
- Unconfirmed states use the word "unconfirmed" and the more restrictive presentation.
- Lock history (last 10 changes, local only) supports trust: "Locked by LOCK AI · 10:02", "Unlocked on PC · 15:40".

## 6. Acceptance criteria (UX) — see also [USABILITY-ACCEPTANCE-CRITERIA.md](USABILITY-ACCEPTANCE-CRITERIA.md)
- No screen or document ever displays "Unlocked" or "Ready" while the authoritative state is locked, unknown or exam-locked.
- Every refusal path has a PC explanation in plain language within one status refresh.
- The reference sheet explains all three commands and fail-closed behaviour on one page at ≥ 9 pt body.
