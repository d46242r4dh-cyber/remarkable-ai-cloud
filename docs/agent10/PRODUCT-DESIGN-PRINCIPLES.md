# Product design principles (UX10.1 · section A)

**Owner:** Agent 10 · **Status:** Proposed · Evidence labels: see [GRAYSCALE-DESIGN-SYSTEM.md](GRAYSCALE-DESIGN-SYSTEM.md).

## Design philosophy

> **The notebook stays a notebook. The AI is a careful study partner you call on by name, who answers on a separate sheet of paper.**

The reMarkable 2 is valued because it is quiet: no notifications, no colour, no feeds. The bridge must keep that quality. Every design decision is tested against one question: *does this make the paper experience calmer and more useful, or does it make the tablet feel like a screen?*

## The ten principles

| # | Principle | What it means in practice | What it rules out |
|---|---|---|---|
| 1 | **Paper first** | Responses are documents that look like well-typeset handouts: printed-page hierarchy, generous margins, nothing that implies a touch UI. | Buttons, "tap here", fake checkboxes that claim to do something, app-style chrome |
| 2 | **Silent until asked** | Nothing appears unless the user wrote `ANSWER` (or an approved future opt-in). The absence of a response is a normal, expected state. | Unsolicited corrections, "it looks like you are solving…" prompts, automatic answering |
| 3 | **Your writing is yours** | Original notebooks are never edited, renamed, moved or deleted. Generated material lives in clearly separate, clearly labelled documents. | Inline edits to originals, auto-organising the user's library |
| 4 | **Academic clarity** | The hierarchy *question → reasoning → answer → check → next step* is identical in every subject. A student who learns to read one response can read them all. | Subject-specific layouts that reorder the hierarchy |
| 5 | **Show where it came from** | Every section says whether it was calculated and checked, taken from course material, curated reference, or AI-generated and unchecked. | Unlabelled AI prose presented as fact |
| 6 | **Honest uncertainty** | What the system read is quoted back, and uncertain readings are visibly marked. If uncertainty matters, the system asks instead of guessing. | Silently "correcting" a student's expression; confident tone over uncertain input |
| 7 | **Predictable and in the user's control** | One command, one response, always in the same place, always the same layout. The PC lock is always in charge, and locking is always easy. | Hidden modes, surprise behaviour, states that look successful when they are not |
| 8 | **Learning over answer-getting** | Hints-first and tutoring modes protect the learning moment: withheld answers stay withheld in every channel (text, title, graph, metadata). | Answer leakage through captions, axis labels or titles |
| 9 | **Private by default** | Learning memory is off until switched on, stays on the PC, and can be reviewed and deleted. Documents carry no technical metadata about the user or the system. | Diagnostics or identifiers on student-facing pages |
| 10 | **Light on the machine** | Static vector PDFs, a lightweight PC page, no animation, no background polling beyond what the pipeline needs. | Heavy desktop frameworks, raster-heavy documents, decorative effects |

## Tone of voice

- **Plain and calm.** Short sentences, second person ("Your question", "Write ANSWER again"). No exclamation marks, no praise inflation ("Great job!!"). Encouragement is factual: "Steps 1–3 are correct."
- **Specific over general.** "Line 2 could be 5 or s" — not "There was a recognition problem."
- **Actionable.** Every error or limitation ends with what the user can do on paper or on the PC.
- **No blame.** "We could not read…", never "You wrote it badly."
- **Consistent words.** One term per concept (see the glossary in [ACCESSIBILITY-STANDARDS.md](ACCESSIBILITY-STANDARDS.md) §8): *response document*, *AI Responses folder*, *AI Control notebook*, *PC companion*, *learning memory*, *saved study materials*.

## Design quality bar

A generated page should be indistinguishable in calm and quality from a carefully typeset university handout, and a student should be able to find the answer on the page within three seconds without reading anything else.

## Decision rules when principles conflict

1. Safety and authorization (locks, exam rules, privacy) beat convenience.
2. Honesty (uncertainty, provenance) beats brevity.
3. Learning policy (Agent 4) beats completeness of the displayed answer.
4. Readability beats density.
5. Feasible today beats elegant later — but the later design is recorded, never dropped.
