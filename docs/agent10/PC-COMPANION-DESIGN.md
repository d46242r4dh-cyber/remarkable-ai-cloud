# PC companion concept (UX10.1 · section P)

**Owner:** Agent 10 (concept only) · **Status:** Proposed concept; **not** a production application. Agent 1 owns Windows infrastructure, the CLI (`src/cli/`) and any future local UI decision. Prototype 16 (`prototypes/agent10/16-pc-companion-dashboard.html`) is a static picture with no working controls.

## 1. Constraints [V]
- 8 GB RAM laptop, one Ollama model at a time, no daemon/UI framework/dev server today; CLI first; a small `watch` command later (`ARCHITECTURE.md` §1).
- Network guard allows only the tablet and localhost Ollama; a local UI server would be a **new boundary** needing owner approval and Agent 6 review.

## 2. Delivery options (lightest first) [P]

| Option | What | Cost | Recommendation |
|---|---|---|---|
| C1 **CLI status output** | `bridge status` prints the dashboard as plain text (same information architecture as below) | ~0 MB extra | **Phase 1** — fits today's architecture; Agent 1 decision |
| C2 **Static HTML status file** | The bridge writes a self-contained HTML snapshot (no JS) into the private data folder; user opens it in their browser; actions remain CLI commands | ~0 MB, no server | Phase 2 candidate |
| C3 Local loopback page with actions | Tiny `node:http` server on 127.0.0.1 with buttons | New boundary (CSRF, binding, auth) | Only after owner + Agent 6 approval |
| C4 Desktop framework (Electron etc.) | — | 150 MB+ RAM | **Rejected** for this hardware |

Prototype 16 shows the **information design**, valid for C1–C3. Controls drawn in it are labelled as illustrations.

## 3. Information architecture of the dashboard [P][S]

Order = priority. The first screen answers "Is the AI on, and is anything waiting for me?"

1. **AI status (top, always visible)** — Locked / Unlocked (manual) / Exam lock until … / Unconfirmed → shown in words + padlock outline. Primary action: **Lock AI** (always available). Secondary: Unlock AI (two-step), Schedule exam lock.
2. **Needs your attention** — only when non-empty: delivery outcome unknown (decision card), clarifications waiting, recognition failures that pause a notebook, storage nearly full.
3. **Connections** — Tablet: connected over USB / not connected · Local AI: running (model name allowed here) / not running · Last check time.
4. **Recent requests** — last 10: time, page, subject, type, stage or outcome in words (Delivered · Not answered: locked · Held: prepared before exam lock · Waiting: tablet not connected). Never handwriting text by default; optional "show question" reveals the transcript on the owner's screen only.
5. **Learning memory** — On/Off, Review, Reset, Delete (LEARNING-MEMORY-UX).
6. **Settings** — default study mode, answer detail, hints first, worksheet writing column side (left/right), cloud AI (off; per-request approval), backup activation (off).
7. **Storage** — used / limit for the private data folder, snapshot count, cached responses; "Clean up delivered responses" (user-approved maintenance).
8. **Diagnostics (collapsed)** — doctor results, versions, last errors in plain language, "copy diagnostic summary" (privacy-safe: counts only, no names [V privacy rules]).

## 4. Request stage vocabulary (maps to Agent 2 ledger states) [P]

| Ledger / journal state [V] | User-facing stage |
|---|---|
| detected / reserved | Question found |
| processing | Reading handwriting → Answering |
| composed | Ready to deliver |
| delivery-pending | Delivering |
| delivery-unknown | **Check needed: did it arrive?** |
| delivered / confirmed / completed | Delivered |
| abandoned (lock) | Not answered: AI was locked |
| failed | Not answered: <plain reason> |
| clarification composed | Delivered: we asked you to check your question |

## 5. Maintenance operations [P]
All maintenance is explicit, user-initiated, described before it runs, and never touches tablet notebooks: clean delivered response cache, compact learning store (if supported), re-run doctor, re-baseline (only via Unlock flow). No operation deletes or modifies tablet documents.

## 6. Accessibility of the PC view
System font, ≥ 14 px body, 4.5:1 contrast minimum (grayscale design carries over), full keyboard operation (C3), status announced with text not colour, no animation; respects OS reduced-motion and high-contrast settings.
