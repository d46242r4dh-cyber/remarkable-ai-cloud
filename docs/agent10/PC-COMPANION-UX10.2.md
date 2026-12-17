# PC companion experience, expanded (UX10.2 · section J)

**Owner:** Agent 10 (concept) · **Status:** Static HTML prototypes only; **no production controls**. Extends [PC-COMPANION-DESIGN.md](PC-COMPANION-DESIGN.md) (UX10.1, kept as history; prototype 16 kept unchanged). Agent 1 owns any implementation decision.

## 1. Constraints carried forward [V]
- Laptop with about 8 GB RAM; heavy work only with ≥ 1,000 MB free and stop below 500 MB (Agent 1); idle bridge ≤ 120 MB (Agent 7 W-2).
- No desktop framework, no background service beyond the bridge's own approved `watch` loop, no dependency. Delivery path unchanged: C1 CLI status text → C2 static HTML file written by the bridge (no JavaScript, no server) → C3 loopback page only after Agent 6 review.
- Every screen in this document can be produced as a **static snapshot**; actions remain CLI commands in C1/C2. Controls in the prototypes are labelled "(illustration)".

## 2. Prototype pages (`prototypes/agent10/pc/`)

| Page | Covers | Key design decisions |
|---|---|---|
| `01-overview.html` | Connection, activation status, pending requests, generation and delivery stages, storage, local model, resource warnings | Lock state first. "Waiting for the next tablet check (every 15 seconds or longer)" explains the biggest wait (Agent 7). Backlog lists each attention item **once** with count and age (Agent 9 finding). Low-memory and slow-model warnings in plain words |
| `02-locked-exam.html` | Exam lock, held responses, possible-LOCK notice | Exam lock banner with end time; "can only be ended on this PC"; "Held: prepared before the exam lock"; OD-4 notice wording from WORDING-SYSTEM §2.2 |
| `03-delivery-decisions.html` | Ambiguous delivery, owner-controlled retry, needs-owner items, history | "Did it arrive?" card with the exact title; re-send only after "It is not there" **and** explicit duplicate-risk acceptance (Agent 5 OD-7/8); damaged stored copy is never sent |
| `04-memory-and-materials.html` | Memory controls, study materials | Two separate panels: *Learning memory (automatic)* and *Saved study materials (you asked for these)*; each with its own delete control (see STUDY-MATERIALS-AND-MEMORY-UX10.2) |
| `05-delete-flows.html` | Deletion confirmations | Three static dialogs; Cancel is default; delete-everything needs typed DELETE |
| `06-notebooks-and-backup.html` | Notebook permissions, backup restoration, diagnostics | Watched notebooks with answers / search index (opt-in) / context permission (off; Agent 11 grants ≤ 5 notebooks, 30 min); "Restore detected" locks AI help (Agent 6 C-S3-1); diagnostics show counts only |

## 3. Information hierarchy (all pages)
1. AI status (lock state, source, unconfirmed marking).
2. Needs your attention (backlog; empty state "Nothing needs your attention").
3. Requests (stage words from WORDING-SYSTEM §3).
4. Connections and resources (tablet, local AI, cloud off, memory, storage).
5. Learning memory / study materials.
6. Notebooks and settings.
7. Diagnostics (collapsed; counts only).

## 4. Owner-controlled retry flow
```
Delivery uncertain ──► "Check needed: did it arrive?"
   ├─ [It is there] ──► Delivered (recorded)
   └─ [It is not there] ──► "Send it again? If the first copy did arrive, you will have two copies."
                               ├─ [Cancel] ──► stays in "Needs your attention"
                               └─ [Send again] ──► Delivering (same document, same title)
While AI help is locked: "Waiting: nothing is delivered while AI help is locked." (no buttons)
```

## 5. Resource warnings (thresholds from Agent 1 / Agent 7)
| Condition | Wording | Effect shown |
|---|---|---|
| Free RAM < 1,000 MB | Low memory: 620 MB free. Answers wait until more memory is free. | Requests show "Waiting for memory" |
| Free RAM < 500 MB during work | Stopped to protect this PC: memory ran low. Nothing was sent. Ask again later. | Request "Not answered" |
| Local model slow | Local AI is slow on this PC: answers contain calculations only and say so. | Engine-only label on documents |
| Storage ≥ 90 % | Storage for the bridge is nearly full. | Link-free hint to clean up delivered responses |

## 6. Accessibility of the PC view
Unchanged from UX10.1 §6: system fonts ≥ 14 px body, contrast ≥ 4.5:1, words + shape for state, no animation, keyboard operation in C3.
