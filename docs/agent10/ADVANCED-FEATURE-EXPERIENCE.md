# Advanced feature experience (UX10.2 · section K)

Status: experience design for advanced features, coordinated on paper with Agent 11's prototypes at `8ed6093`
(search v2, variables, recalculation workflow, annotated copies, notebook grants). No feature here is enabled,
and no activation policy changes. FUTURE-EXPERIENCE-CONCEPTS.md (UX10.1) stays unchanged; this document refines it.

Reference pages: `prototypes/agent10/advanced/A01…A06.svg`. Every page carries a "CLASS: Future capability — prototype only" band.

## 1. Status classes

| Class | Meaning | Visual marker on prototypes |
|---|---|---|
| **Supported** | Implemented and tested in another agent's branch (still subject to physical verification where it touches the tablet) | No band |
| **Proposed** | Designed and prototyped by an agent; needs owner approval and integration | Grey band "Proposed — prototype only" |
| **Future** | Needs research, a verified device capability or an owner decision first | Grey band "Future capability — prototype only" |

## 2. Feature table

| Feature (F-id) | Class | Prototype | Experience summary | Hard rules |
|---|---|---|---|---|
| Search results and provenance (F06) | Proposed (Agent 11 search v2 in its branch; not integrated) | A01 | The result document lists notebook, page and a short excerpt for each hit, with a match-strength word ("exact phrase", "same words", "related"). Results come from indexed notebooks only | Lists only notebooks the owner allowed; no excerpts from locked or exam-locked time; "No matches in the notebooks you allowed" when empty |
| Handwritten variables (F14) | Proposed | A02 | A "Your variables" block lists each variable with value, unit, source page and status word: defined, derived, missing, conflict, uncertain (Agent 11 statuses) | `uncertain` and `conflict` are never used in a calculation without confirmation; circular/blocked/unit-error are shown as "can't be used: …" |
| Variable corrections (F14) | Proposed | A02 (correction row) | A corrected value appears as a **new** definition on a later page; the block shows "replaces m = 2 kg (page 5)" | The original handwriting is never edited; the old definition stays visible in the history |
| Recalculation proposals (F16) | Proposed, opt-in | A03 | After a correction, the PC shows a proposal: proposed → previewed → approved, expiring after 15 minutes. The page says "Nothing has changed yet" | **Automatic recalculation stays disabled.** Approval happens on the PC only; one new document per approval |
| Outdated-answer indicators (F16) | Proposed | A04 | The new response begins with "This replaces the answer from 14:32, which used m = 2 kg". The PC list marks the old document "Out of date" | The old document is never edited, renamed or deleted automatically |
| Annotated page copies (F15 interim) | Future (Agent 1's E2 export of one synthetic page was physically verified on 2026-12-14; Agent 2's overlay primitives at `73e4584` are experimental and cannot yet import the page background, which is an owner decision; delivery B3 is not verified) | A05 | A new document with the page image and generated notes in grey dashed [6 2] frames tagged "GENERATED"; footer "Annotated copy, original unchanged" | Never written into the original notebook; the dash differs from uncertain [3 2] and protected [1 2] |
| Cross-notebook permissions (F17, F30) | Proposed (Agent 11 grants) | A06 | The response cites "Biology notes, page 4" with ◇ course-material wording; a grant covers ≤ 5 notebooks for ≤ 30 minutes (default 10) and ≤ 5 uses (default 1), per Agent 11 `GRANT_LIMITS` at `8ed6093`, and ends at AI lock or exam lock | Grants are made on the PC only; "Your sources disagree" notice when notes conflict |
| Integrations: command hub, assistant, knowledge base (F09–F11) | Future | PC companion text only | The PC shows a "Connected apps: none" row; each integration needs its own consent | Local only; memory is shared only on an explicit per-request approval |
| Wireless (F08) | Future (official mechanism not verified) | PC companion status vocabulary | The status word changes from "USB" to the verified channel name; nothing else changes | No unofficial access methods |
| Native inline answers (F15) | Future, permanent goal | — (A05 is the interim) | A typeset margin card next to the question | Never alters strokes; needs a verified, approved write path |
| Equals-sign activation (F12) | Manual supported (ANSWER); automatic **disabled** | — | Not shown as an option on any page. The PC settings row reads "Answer when I write '=': Off (not available)" | **Automatic equals-sign activation stays disabled.** It is not turned on by any prototype |

## 3. Activation and safety constraints (all advanced features)
1. Nothing starts from writing alone except the three existing commands (ANSWER, LOCK AI, UNLOCK AI). Search, recalculation and grants are started on the PC.
2. AI lock and exam lock stop every advanced feature, including expiring grants and pending recalculation proposals. A proposal that was pending at lock time shows "Expired: the AI was locked".
3. **Never overwrite originals.** Every output is a new document. The words "updated", "replaces" and "out of date" describe document relationships, never edits.
4. No prototype shows a more permissive state than the system can establish. When the lock state is unknown, every advanced feature is treated as locked and the PC shows "AI help is locked (status could not be confirmed)" (WORDING-SYSTEM §2.2).
5. Every generated item carries its provenance wording (ADVANCED-MATH-DESIGN §1).

## 4. Review of Agent 11's advanced prototypes (from the Agent 10 side)
- **Agreed:** status words for variables; the 15-minute proposal expiry; the grant bounds; new-document-only outputs.
- **Asks (through ChatGPT and the user):**
  - (a) Use "Out of date" consistently on the PC; avoid "stale" (glossary).
  - (b) Grey dashed frames for generated content must use [6 2], so they cannot be confused with uncertain readings [3 2].
  - (c) Search result excerpts should be ≤ 160 characters and never cross a protected tutoring answer (VISUAL-ANSWER-PROTECTION V07).
  - (d) Annotated copies wait for page-background import (owner decision, Agent 2) and verified delivery (B3); no workaround. Agent 2's experimental overlay uses grey 0.35 dashed frames, consistent with A05.

## 5. Caveats
- The A05 handwriting uses a fallback cursive font; this is cosmetic only.
- The generator script for A01–A06 was a one-off scratch tool; the committed SVGs are the source of truth.
