# Future experience concepts (UX10.1 · section Q)

**Owner:** Agent 10 · **Status:** **Future concepts [F]. None of these is a confirmed device capability or an approved implementation step.** Each needs research, owner approval and — where marked — physical verification by Agent 1. Firmware modification, unofficial access (e.g. SSH) and unsupported system changes are **not** recommended here; where the specification mentions them as research options (F08), they remain owner decisions.

| Concept | Feature | Experience vision | Preconditions | Interim (today) |
|---|---|---|---|---|
| **Wireless synchronization** | F08 | Responses arrive without plugging in; PC status shows "Wi-Fi sync" instead of "USB" | Official mechanism research (cloud sync or other), owner approval, privacy review (Agent 6) | USB only |
| **Native inline AI responses** | F15 | Answer appears in a typeset margin card next to the question on the same page, visually distinct (typeset, framed), never altering strokes | Verified, approved way to add content to notebooks; F15 is a permanent goal [V] | Separate response PDF; later **annotated copy** (new document with the original page and a response margin) [V interim plan] |
| **Annotated copy** (near-term) | F15 interim | New PDF: the user's page rendered on the left 60 %, response notes in a right column aligned to the question's vertical position, with a thin leader line | Export of page rendering (B2) + composer support | Not yet |
| **Handwritten variable recognition** | F14 | Variables defined by hand ("m = 2 kg") listed in a "Your variables" block on each response; reused automatically on later pages | Recognition quality (Agent 2/8), engine scopes (Agent 3) | Pattern-based definitions [V] |
| **Live mathematical recalculation** | F12 auto, F16 | When the user edits a value, an updated result document appears (save-triggered, opt-in, **off by default**) | Change detection (B4), explicit opt-in, Agent 6 review of unsolicited behaviour | Manual ANSWER only |
| **Notebook-wide semantic search** | F06 | Write "SEARCH: osmosis" (would be a **new command — owner decision**) or search on the PC; result document lists pages with short excerpts | Index (FTS5 + optional embeddings), command policy | — |
| **Intelligent templates** | F07 | Template documents (Cornell notes, lab report, physics problem frame with Given/Find/Solve boxes, weekly planner) generated as PDFs | Renderer primitives (R+) | Prototype-able now as static PDFs |
| **Cross-notebook context** | F17, F30 | Responses can cite "your Biology notes, page 4" with ◇ tags | Allow-list across notebooks, privacy review | Same-export context only [V] |
| **AI Command Centre integration** | F09 | PC companion panel shows bridge status inside the owner's command hub | Local API contract, approval | — |
| **JARVIS integration** (personal assistant) | F10 | Voice/desktop assistant can ask "what did I study today?" from learning memory with the owner's permission | Local-only API, consent model | — |
| **AI Second Brain integration** (knowledge base) | F11 | Saved study materials and summaries exported to the knowledge base on request | Export format, consent | — |
| **Conversation booklet** | F01 | A thread of follow-ups collected into one regenerated booklet | Agent 2 threading | One document per turn |
| **Flashcard result capture** | F29, F27 | Self-test tick sheet read back to update spaced repetition | Recognition of ticks; Agent 4 | Manual |
| **Embedded fonts and 2-D maths** | all | Stacked fractions, radicals, STIX-like maths typography | Dependency approval (Agent 2 proposal) | Linear maths |

## Design guardrails for all future concepts
1. Activation stays deliberate; anything automatic is opt-in, off by default, and visible on the PC.
2. Locks and exam lock gate every future channel identically.
3. Original handwriting is never altered.
4. Every new channel inherits the provenance and protected-answer rules.
