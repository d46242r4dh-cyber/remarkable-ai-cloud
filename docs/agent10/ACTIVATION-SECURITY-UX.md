# Activation and security experience (UX10.3 · section E)

Status: **proposed wording and presentation**. The rules themselves belong to Agents 2, 5, 6 and 8 and are quoted, not changed.
Extends [AI-CONTROL-AND-LOCKING-UX.md](AI-CONTROL-AND-LOCKING-UX.md) (UX10.1) and WORDING-SYSTEM §2. Tags as in
TABLET-INFORMATION-ARCHITECTURE §0. Prototypes: `prototypes/agent10/tablet/G03-commands-reference.svg`,
`prototypes/agent10/companion/security.html`.

## 1. Rules the experience expresses (not changed here)
1. Commands are `ANSWER`, `LOCK AI`, `UNLOCK AI`: handwritten, capitals, on their own line [V Agent 2].
2. The PC lock is authoritative; exam lock cannot be lifted by handwriting, also after its end time [V Agent 6].
3. **A missing or uncertain authorization state is never presented as unlocked.** Absent reads as locked [V Agent 6].
4. `UNLOCK AI` counts only in the AI Control notebook, never during an exam lock, restores manual activation only and never
   produces an answer [V Agent 2].
5. Lock beats `ANSWER` in the same batch; a lock during generation or delivery abandons the response [V Agent 2].
6. Commands written while locked are **baselined, not executed** — they never run later [V Agent 2 I-7, Agent 6].
7. A batch with a missing page is incomplete: no baseline, no command consumed (R-PG-1) [V Agent 6]. ANSWER and UNLOCK need
   page structure `matches-e2`; `unverified` structure is not eligible [V Agent 8].
8. After a restore the AI starts locked and nothing resumes until the owner unlocks explicitly [V Agent 6 S5]; Agent 10's
   wording for this is **subject to the owner's final policy approval** (OD-E1).
9. Ambiguous delivery is never resolved by uploading again automatically; "an absent listing never leads to another upload"
   [V Agent 5]; relaxing "absent is not proof" is not recommended [Agent 9].

## 2. Status display (PC) — always the stricter state
| Underlying state | Headline (word + marker) | Second line | Allowed controls (illustrative) |
|---|---|---|---|
| Unlocked, manual, confirmed | Ready (●) | "Nothing happens until you write ANSWER." | Lock AI · Schedule exam lock |
| Locked by owner on PC | Locked (■) | "Locked by you on this PC at 09:10." | Unlock… |
| Locked by handwritten LOCK AI | Locked (■) | "Locked by LOCK AI on page 4 at 09:12." | Unlock… |
| Exam lock active | Locked · exam (■) | "Exam lock until 11:30. It can only be ended on this PC." | End exam lock… (owner, confirmation) |
| Exam lock time passed | Locked · exam ended (■) | "The exam time has passed. The AI stays locked until you unlock it here." | Unlock… |
| Locked after restore | Locked (■) | "Locked because data was restored on 15 Dec. Nothing will resume on its own." | Review and unlock… |
| State missing / unreadable | Locked (■) | "Status could not be confirmed, so the AI is treated as locked." | Check again · Unlock… (with explanation) |
| Unlocking: baseline in progress | Locked (■) | "Unlocking: checking notebooks so earlier ANSWER lines are not answered (3 of 7)." | Cancel |
| Baseline incomplete | Locked for <notebook> (■) | "Page 5 could not be read, so this notebook is paused. Nothing on it will be answered." | Check again |
Never: a green-style "on", "Ready" while any check is pending, "probably unlocked", a countdown to automatic unlock.

## 3. Scenarios
| # | Scenario | What the system does [source] | Tablet | PC wording |
|---|---|---|---|---|
| 3.1 | ANSWER under a question | Reads the question, answers once [V A2] | New response document | Activity: "Answered page 3 · sent 14:33" |
| 3.2 | LOCK AI | Locks immediately, abandons in-flight work [V A2] | No document (T1 default) | "Locked by LOCK AI on page 4. 1 response in progress was cancelled and not sent." |
| 3.3 | UNLOCK AI in AI Control | Manual activation after baseline [V A2] | No document | "Unlocked by UNLOCK AI in AI Control at 10:02. Earlier ANSWER lines will not be answered." |
| 3.4 | UNLOCK AI elsewhere | Ignored [V A2] | — | Activity (info): "UNLOCK AI on page 2 of another notebook was ignored. It only counts in AI Control." |
| 3.5 | Ambiguous command handwriting | Not executed; uncertain identity never authorizes ANSWER/UNLOCK; a recognized LOCK AI is applied [V A2] | Clarification only if a question was found (RECOGNITION-REVIEW §4) | "A line on page 3 might be ANSWER, but it could not be read clearly, so nothing was done. Rewrite it on a new line." |
| 3.6 | Incomplete baseline | Notebook paused [V A6] | — | §2 last row |
| 3.7 | Missing page in a batch | Batch incomplete; no baseline, no command consumed (R-PG-1) [V A6] | — | "Page 6 was missing when the notebook was read, so nothing on it was acted on. It will be read again when it is complete." |
| 3.8 | Historical commands (written before activation or before unlock) | Baselined, never answered [V A2] | — | "Earlier ANSWER lines are kept as they are and will not be answered." |
| 3.9 | Command written while locked | Baselined, not executed — not later either [V A6, I-7] | — | "ANSWER on page 7 was written while the AI was locked, so it will not be answered. Write it again after unlocking." |
| 3.10 | Backup restored | Starts locked; nothing resumes [V A6] | — | "Data was restored. The AI is locked and nothing will resume on its own. Check the settings below, then unlock if you are sure." (OD-E1) |
| 3.11 | Exam restriction | No answers, materials and marking guides withheld per Agent 4 `releaseMarkingGuide` [V A4] | — | "Exam lock until 11:30. Practice exams and marking guides are not shown until it ends." |
| 3.12 | Cancelled request | Abandoned on lock or epoch change [V A2] | — | "Not answered: the AI was locked while this was being prepared. Nothing was sent." |
| 3.13 | Corrupted record | Treated as unknown → stricter state; damaged response not sent [V A5/A6] | — | "A saved response is damaged and will not be sent. Your notes are unaffected. Ask again if you still need it." |
| 3.14 | Ambiguous delivery | `delivery-unknown`, journal `uncertain` → `needs-owner`; no automatic re-send [V A2, A5] | Perhaps a document | "We don't know whether 'AI · Math · Steps · p3 · 1432' arrived. Look in AI Responses on the tablet." Buttons: "I can see it" · "I can't see it — send again (may create a duplicate)" |
| 3.15 | Owner-required recovery | Any `needs-owner` item [V A5] | — | Listed once in Needs your attention with the one action |
| 3.16 | Explicit reauthorization | After restore, epoch change, or long disconnection | — | "Unlock again to continue. This confirms that the AI may read the chosen notebooks." |
Every row follows: what happened → what was not done → what you can do. No row tells the user to write UNLOCK AI during an
exam lock, and no row describes a past command as "pending" or "will run later".

## 4. Tablet side
No live state exists on the tablet. The default remains T1: locked means nothing happens, explained once by the AI Control
reference document (G03). A notice document is produced only for user-fixable reading problems (T2, owner decision kept from
UX10.1). Nothing is ever delivered **while** locked, including notices.

## 5. Command examples in generated documents must not look executable
Today printed text is not read as handwriting (`textLayer: 'present-not-ink'`, Agent 8) [V]; the rules below are defence in
depth for copying by hand, for future annotated copies with an imported background, and for any later reader.
1. A command word in a generated document appears **only inside a sentence**, never as a line on its own and never as the only
   content of a box. Write: "write ANSWER on its own line below your question". Not: a line reading `ANSWER`.
2. Visual examples of handwritten commands are drawn as **pictures labelled "Example — printed, not a command"**, in grey ink
   0.35, with a hand-drawn-look frame of dash [6 2] — never in black Courier on a line of their own.
3. `UNLOCK AI` appears only in the AI Control reference document, never in responses, study materials, templates or annotated
   copies. Responses that must refer to unlocking say "unlock the AI on the PC".
4. Templates never print command words or reserved words (Agent 11 v3 list; validator M-8).
5. **Implemented by Agent 2 at `e4d0044`** (`commandSafety.ts`, S6-E07b/c) with stronger folding (look-alike letters,
   invisible characters, spacing) — but only inside `composeResponse`. Agent 10 finding F-R8 and fixture pair rem09
   (RENDERER-REMEDIATION-SPEC §6.1) ask for the same step in `renderResponsePdf`, so every producer is covered.
6. **Correction C-28:** Agent 10's own answer-box tag read "ANSWER" (P-ANSWER-BOX; prototypes 01, 02, A04, E01, E04) and A06
   used a heading "Answer". Both are renamed "FINAL ANSWER" / "Final answer", matching Agent 2's rename. Validator rule
   M-14 now fails any standalone command line in a prototype, except labelled printed examples and reproduced handwriting on
   annotated copies.
**Correction C-26:** prototype 15 (UX10.1) shows a reply example whose second line is `ANSWER` in bold Courier. It is
superseded by `prototypes/agent10/tablet/G04-recognition-alternatives.svg`, which follows rule 2. The old file is kept as history.

## 6. Owner decisions and coordination
- **OD-E1** (owner, Agent 6): restore wording in 3.10 and whether reauthorization after restore asks for a typed confirmation.
- **OD-E2** (Agent 2): apply the command-line neutralization at the render boundary too (F-R8).
- **OD-E3** (Agent 5): user-facing names for journal states — Agent 10 maps `uncertain`/`needs-owner` → "Needs your attention",
  `abandoned` → "Not sent", `failed` → "Not done", `delivered` → "Sent", `claimed`/`uploading` → "Sending".
- Agent 8: plain-language name for `unverified` page structure: "page layout could not be confirmed".
