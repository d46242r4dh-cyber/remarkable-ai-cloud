# P7.2 Part N: handoffs to Agents 1–6 and 8–11

Agent 7, P7.2 checkpoint 6. **Urgent** = blocks a performance criterion or a release decision. **Optional** = an improvement or later work.
Every item names its evidence file. Every alternative is exact (identical outputs) unless stated otherwise. None weakens a security, privacy, activation, exam-lock or authorization rule.

## Agent 1: runtime, storage, change detection, physical measurement

| Priority | Item | Evidence |
|---|---|---|
| **Urgent** | C-1/C-2 dense OOM: replace string fingerprints with per-page digests (P1) and persist them (P2). `changeDetection.ts` is unchanged since P7.1 | `P72-DENSE-NOTEBOOK.md`, `results/cloud-dense-p72.*`, `dense-equivalence.*` |
| **Urgent** | Compare-and-swap (K-1) store: blocks cross-process safety (a stale writer restores deleted learning data today) | `P72-LEARNING-VERIFICATION.md` §5, `results/a4-segmented.*` |
| **Urgent** (decision input) | Per-put latency at 16 KB / 64 KB / 300 KB / 1 MB on the laptop, for the `maxValueBytes` decision (proposal, through ChatGPT) | `P72-LEARNING-VERIFICATION.md` §4 |
| Optional | Page streaming (P3) and packed points (P4) after P1 | dense doc |
| Optional | L0, L1, L4, L5 (no tablet needed), using the D0 supervision profile and the 250 ms sampler | `P72-AGENT1-INSTRUCTIONS.md` |
| Optional | Persistent solver worker with a `terminate()` safety net (F-3), if memory allows after L5 | `P72-SCIENTIFIC-VERIFICATION.md` |
| Info | 114 Linux baseline failures are all Windows-only gates; none point to Node 22 | `P72-DASHBOARD.md` §3 |

## Agent 2: pipeline, activation, response lifecycle

| Priority | Item | Evidence |
|---|---|---|
| **Urgent** | **C-3 regression:** pure-JS SHA-256 of every stroke at baseline establishment, 170 ms per 20 pages (was 3.9). Replace with the exact pure-JS variant: 4.8×, identical output, no `node:crypto`, coverage unchanged | `results/a2-sha256.json`, `benchmarks/agent7/a2/sha256.ts` |
| **Urgent** | Staged recognition: today every page is recognized per request. Contract proposals C7-E1…E4 via Agent 5; no cached baseline for unlock | `P72-STAGED-RECOGNITION.md` |
| High | S-3: response records accept 186/310 single-bit flips silently (and 23 of 50 cycles in r10). Use a checksummed envelope (Agent 4's approach: 0 accepted) | `results/resilience-integrity-p72-final.json` |
| Medium | S-1: `ledger.list()` on every delivery pass (`delivery.ts:302`): 22 ms at 5,000 answers. Keep a pending index; keep terminal entries | `results/resilience-stability-p72-final-ledger5000.*` |
| Medium | H-1: `Buffer` base64 instead of pure JS (343 ms → 2.5 ms at 2048², identical output) | `P72-STAGED-RECOGNITION.md`, `results/cloud-probe-p72-helper.*` |
| Medium | Do not treat a `Promise.race` timeout as stopped engine work; pass a caller deadline once F-1 exists | Part F |
| Low | S-4: the abandoned generation keeps its timer until the timeout if the provider ignores abort. Ensure the provider honours the signal | CP2 |
| Decision | Level 3 deterministic answer without an AI explanation (with explicit notice): approval or rejection | `P72-RUNTIME-ARCHITECTURE.md` §6 |

## Agent 3: scientific engines

| Priority | Item | Evidence |
|---|---|---|
| **Urgent** | F-1: caller deadline inside `Budget.spend`: `min(start + maxMillis, deadline)`. The existing poll points already allow a 100 ms stop (measured 100.2 ms) | `results/a3-cancellation.*` |
| **Urgent** | F-2: charge or bound `rationalRootSplit` candidate generation (182 ms without a poll) | same |
| Medium | sqrt-graph exact sampling: 2 s at the cap. Consider cheaper sampling for plotting only (numeric display values; exact results unchanged) | same |
| Low | `leftToRightValue` uses a no-op budget and a bare `catch`; bounded by input limits (3.4 ms) | same |
| Tests | F-T1…F-T7 regression assertions | `P72-SCIENTIFIC-VERIFICATION.md` |

## Agent 4: adaptive learning

| Priority | Item | Evidence |
|---|---|---|
| **Urgent** | G-2: fused `fingerprint`, bit-identical, 10× faster. Removes most of the C-9 3× regression; no migration | `results/a4-fingerprint.*` |
| High | G-1: cached token sets (9×), then the exact prefix filter (17×, identical merges) for `consolidateDuplicates` and `findDuplicate` (C-8) | `results/a4-dedupe.*` |
| Medium | Record sizes vs the proposed 64 KiB value limit; segmentation is an option, compatible with `casStorage.ts` | `P72-LEARNING-VERIFICATION.md` §3–4 |
| Info | S-2 and S-3 **closed**, confirmed by measurement | `results/resilience-stability-a4-4e74927.*`, `resilience-integrity-a4-4e74927.json` |

## Agent 5: contracts

| Priority | Item |
|---|---|
| **Urgent decision** | `maxValueBytes` per namespace. Agent 7's answer to "Agent 7 to confirm": **not 64 KiB** for `study` and `learning-memory` while records are whole decks and scopes (measured 299 KB and 722 KB). Interim 1 MiB, or segmentation |
| **Urgent** | Caller deadline field for engines (F-1); staged recognition contract C7-E1…E4 |
| Optional | `LlmOptions.format` (constrained JSON) only if I-6 shows > 10 % repairs |

## Agent 6: security and privacy

| Priority | Item |
|---|---|
| Review | Every P7.2 proposal keeps the invariants (`P72-RUNTIME-ARCHITECTURE.md` §0). Please confirm in particular: the faster SHA-256 keeps S6-D02 coverage; level 3 is never silent; background indexing never runs in lock or exam mode |
| Review | Segment and epoch keys (if segmentation is ever adopted) contain scope ids but no learning content |
| Info | S-3 for Agent 2's response records is an integrity gap (not a confidentiality one) |

## Agent 8: recognition accuracy

| Priority | Item |
|---|---|
| **Urgent** (for W-6, W-7) | Recognizer trial with the resource protocol: cold start, per line, per formula, peak memory, false activations = 0 (`P72-RECOGNITION-RESOURCE-PROTOCOL.md`) |
| Optional | Pages per hour for bulk indexing (replaces the Part J §4 estimates) |

## Agent 9: functional reliability

| Priority | Item |
|---|---|
| High | Add resource assertions: F-T1…F-T7 (Agent 3), C-15 limits at 10× once Agent 5 limits are final, memory-off write counts per public method (C-10) |
| Optional | Reuse `benchmarks/agent7/resilience` C-13/C-14 suites (sequential, bounded, controls) instead of duplicating them |

## Agent 10: UX

| Priority | Item |
|---|---|
| Decision support | Wording for level 2 (model label) and level 3 (explanation unavailable because of low memory), if Agent 2 and the owner approve level 3. Wording for deferred answers (level 4) |

## Agent 11: advanced features

| Priority | Item | Evidence |
|---|---|---|
| Medium | J-1: memory-budgeted `maxPostings` (≤ 50 MB ≈ 620 k postings) and recalibrated `estimateBytes` (measured ≈ 2× the estimate) | `results/a11-prototypes.json` |
| Medium | J-2: on-disk index beyond ≈ 3,700 pages | `P72-ADVANCED-FEATURES-RESOURCES.md` |
| Optional | §6 regression requirements; clarify `rebuild(source)` semantics (whole index) | same |
| Info | Churn, graph, templates and context selection pass at their limits | same |

## Owner (through ChatGPT)

- **Approve or decline** each physical step: L0, L1, L4 (I-plan), L5; later L6 and L7.
- **Decide** level 3 behaviour (with Agent 2 and Agent 10).
- **Decide** the storage value limit (with Agents 5, 1, 4 and 6).
