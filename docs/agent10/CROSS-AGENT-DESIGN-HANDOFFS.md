# Cross-agent design handoffs (UX10.1 · section U)

**Owner:** Agent 10 · **Status:** **Proposals only.** Nothing here authorizes any change to another agent's implementation, shared contracts or Agent 1's workstream. Contract-affecting items go through Agent 5's process; Agent 1 items go through ChatGPT and the owner.

Branch heads reviewed (remote, 2026-12-15): main `ed69d20` · A1 `agent1/b1-b2-preparation` `eb15e33` · A2 `claude/hopeful-hypatia-airb3y` `1046a27` · A3 `claude/gracious-franklin-mu1roc` `5c2972a` · A4 `claude/cool-johnson-gv6yvt` `06c240d` · A5 `claude/laughing-carson-w2zon4` `ca2438d` · A6 `claude/gracious-ptolemy-diqzze` `2334d59`. Agents 7, 8, 9: no remote branch visible.

Priority: **P1** needed for the first physical ANSWER experience · **P2** first subject releases · **P3** later.

---

## Agent 1 — physical device and local (via ChatGPT + owner only)

| ID | Pri | Request | Why |
|---|---|---|---|
| A1-1 | P1 | Run readability checks R-01…R-12 (ACCESSIBILITY-STANDARDS §7) with synthetic PDFs in the test folder, when the owner authorizes a physical session | No tablet readability claim is possible otherwise |
| A1-2 | P1 | Confirm whether upload can target a parent folder (AI Responses, Study Centre sub-folders), and the list-view title truncation length | Information architecture fallback depends on it |
| A1-3 | P1 | Confirm whether change detection catches up on questions written while disconnected | PC copy for "device disconnected" must not over-promise |
| A1-4 | P1 | Expose user-facing status data for a `bridge status` CLI view (lock state + source, connections, recent requests with stage words, attention items) | PC companion phase C1 |
| A1-5 | P2 | Decide companion delivery: C1 CLI → C2 static HTML file; C3 loopback server only with Agent 6 review | Lightweight, no new heavy framework |
| A1-6 | P2 | Learning-data deletion boundary (K-2) wording: what exactly "deleted" means in the store | Deletion confirmation copy |
| A1-7 | P3 | Physical check that imported reference/setup sheets display correctly; that the owner can write UNLOCK AI in the AI Control notebook next to the imported sheet | First-run experience |

## Agent 2 — recognition, activation, chatbot, composition

| ID | Pri | Request | Mapping |
|---|---|---|---|
| A2-1 | P1 | Typography deltas: min 8 pt (footer 7 → 8), notice 9 pt, display maths 12 pt, margins 36 pt; kicker + meta line on page 1 | Renderer constants; design system §3–4 |
| A2-2 | P1 | Title pattern `AI · <Subject> · <Type> · p<n> · <date time>` (no handwriting/notebook names, unchanged rule) | `responseTitle` |
| A2-3 | P1 | Answer box (1.25 pt) for sections with final-answer role; dashed box for uncertain transcript spans; dotted box for protected notices; 3 pt callout bars | Needs `AnswerSection.role` (A4/A5 proposal) |
| A2-4 | P2 | Natural-language mode cues inside the question ("hint only", "check my work", "full explanation", "next hint", "show the full solution") mapped to `StudyMode` — cues are content, not commands; no change to activation policy | Context analysis |
| A2-5 | P2 | Clarification replies ("I meant (1)") linked to the previous clarification via conversation threading | `context/conversation.ts` |
| A2-6 | P2 | Route study intents ("make flashcards…") to Agent 4 | Integration |
| A2-7 | P1 | Remove technical wording from user-facing notices; replace "Ask for…" with concrete paper actions (CHATBOT-RESPONSE-DESIGN §3.1, §3.9) | `compose.ts` copy |
| A2-8 | P2 | Renderer primitives (R+, no dependency): lines/arrows/polygons/text-at-position for FBDs, Punnett grids, flows, tables; point markers and direct labels on plots | Prototypes 02, 05, 07 |
| A2-9 | P2 | Hint-mode graph rule: omit graphs whose shape reveals a protected value | Design system §16.6 |
| A2-10 | P3 | Optional Times-Italic variables in display maths; ZapfDingbats ✓/✗ | Standard fonts, no embedding |

## Agent 3 — scientific intelligence

| ID | Pri | Request |
|---|---|---|
| A3-1 | P2 | Section roles on outputs (`given`, `find`, `step`, `final-answer`, `check`, `assumption`, `alternative`) — aligns with A4 proposal B2/A5 |
| A3-2 | P2 | Per-step short reason string (≤ 90 characters) separate from the maths line |
| A3-3 | P2 | Graph metadata: key points with type (intercept, vertex, intersection, excluded), `equalAspect` flag, suggested window |
| A3-4 | P2 | Flag on any graph/diagram element that equals a protected value, so the presentation layer can suppress it in hint modes |
| A3-5 | P2 | Diagram data templates: FBD (forces with direction, magnitude, application point), process flows (stages ordered), Punnett (gametes, cells, ratio), comparison (rows) — data only, no rendering |
| A3-6 | P2 | Distinguish curated biology knowledge from LLM text in output provenance (already internal: `curated-knowledge`) so the ▢ tag can show |

## Agent 4 — adaptive learning

| ID | Pri | Request |
|---|---|---|
| A4-1 | P2 | Confirm display names: Instant answer · Full explanation · Step by step · Tutor · Hint · Check my work · **Exam practice** (for `exam-preparation`) · Adaptive |
| A4-2 | P2 | Mastery → display-word mapping for 5 words (Not started, Learning, Practising, Secure, Mastered) plus an uncertainty flag |
| A4-3 | P3 | Flashcard self-test result capture (future) |
| A4-4 | P2 | Key-leak check also applied to auxiliary text the layout adds (titles, captions, headers) |
| A4-5 | P2 | Human-readable counts for deletion scope dialogs (topics, mistakes, attempts per subject) |

## Agent 5 — integration and contracts (proposal routing)

| ID | Request |
|---|---|
| A5-1 | Track `AnswerSection.role` (already proposed by A4 as B2/A5) as a presentation dependency; Agent 10 supports the role list in A3-1 |
| A5-2 | Optional presentation hints on `AnswerSection`: `kind?: 'lead' \| 'step' \| 'assumption' \| 'next'`, `reason?: string` (additive) |
| A5-3 | Distinguish curated reference from LLM general knowledge (e.g. additive `origin?: 'curated' \| 'llm'` under `general-knowledge`) |
| A5-4 | Additive uncertainty detail on recognition: per-span alternatives (≤ 3) and span location (RECOGNITION-CLARIFICATION-UX §6) |
| A5-5 | User-facing request-stage vocabulary mapping to ledger states (PC-COMPANION-DESIGN §4) as a documented integration convention, not a contract change |
| A5-6 | Information architecture dependency: upload target folder naming (`AI Responses`, Study Centre sub-folders) |

## Agent 6 — security and privacy

| ID | Request |
|---|---|
| A6-1 | Review state-presentation rule "never show a more permissive state than authoritative; unknown → restrictive + 'unconfirmed'" |
| A6-2 | Review option T3 (lock/unlock receipts — recommended **off**) and T2 notice documents |
| A6-3 | Review PC companion C2/C3 (static file vs loopback server) before any implementation |
| A6-4 | Review exam-lock copy: "cannot be ended early from here" and the "Held: prepared before exam lock" state (S6-I01) |
| A6-5 | Review deletion wording (no forensic claim; backups excluded) |

## Agent 7 — performance (no branch yet)

| ID | Request |
|---|---|
| A7-1 | Confirm vector-only PDFs, ≤ 201-point series, template diagrams stay within render time/memory budgets on the target laptop |
| A7-2 | Provide stage duration ranges so the PC companion can set honest expectations (no timing claims until measured) |
| A7-3 | Evaluate C2 static HTML status regeneration cost (should be negligible) |

## Agent 8 — recognition research (no branch yet)

| ID | Request |
|---|---|
| A8-1 | Evaluate frequency of ambiguous symbol pairs (5/s, 1/l/7, z/2, x/×, 0/o, −/=) to prioritize clarification candidates |
| A8-2 | Report whether recognizers can supply ranked alternatives per span (needed for "Did you mean") |
| A8-3 | Evaluate the optional writing tips (RECOGNITION-CLARIFICATION-UX §5) for measurable benefit before they are shown to users |

## Agent 9 — reliability and testing (no branch yet)

| ID | Request |
|---|---|
| A9-1 | Adopt U-01…U-14 and AC-X1…AC-X5 as user-oriented acceptance scenarios where automatable on mocks |
| A9-2 | Document presentation reliability checks: page count ≤ 40, all text ≥ 8 pt, no title with handwriting, footer on every page, answer key never in exam document, protected values absent from hint documents (text + PDF `/Title`) |
| A9-3 | Same-bytes-on-retry and single-document-per-ANSWER from a user perspective (already in A2 tests [V]) included in end-to-end runs |
