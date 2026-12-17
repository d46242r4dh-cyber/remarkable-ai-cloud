# P7.2 Part K: performance acceptance dashboard

Agent 7, P7.2 checkpoint 6. **All thresholds are unchanged** from `PERFORMANCE-ACCEPTANCE-CRITERIA.md`.

Evidence types:
- **[M]** measured: cloud Linux container, Node v22.23.5, Xeon 2.1 GHz, 4 vCPU, 16 GB;
- **[M-model]** measured on Agent 7's reference model, not on agent code;
- **[R]** code read; **[E]** estimate; **[T]** target only, nothing measured;
- **[U]** unknown.

**Cloud measurements never satisfy a laptop criterion.** No physical measurement was authorized or taken in P7.2.

## Snapshot under test (fetched 2026-12-15 05:02 UTC)

| Agent | Branch | Commit |
|---|---|---|
| 1 | `agent1/b1-b2-preparation` | `be2bd55` |
| 2 | `claude/hopeful-hypatia-airb3y` | `43cd500` |
| 3 | `claude/gracious-franklin-mu1roc` | `d4ac3ea` (code identical to `dfdd3f8`; docs only after it) |
| 4 | `claude/cool-johnson-gv6yvt` | `1590b78` (storage, memory, deck and text code identical to `4e74927`) |
| 11 | `claude/upbeat-ritchie-i1tds2` | `b8e97e1` measured; `8ed6093` (docs) after it |

Result files: `results/cloud-probe-p72-final.*`, `compare-p72-cp1-final.*`, `resilience-{stability,recovery}-p72-final.*`, `resilience-stability-p72-final-ledger5000.*`, `resilience-integrity-p72-final.json`, plus the per-part files named in each row.

## 1. Cloud criteria C-1 … C-15

| ID | Criterion and target | Commit | Method | Observed | Status | Evidence | Uncertainty | Owner | Next action |
|---|---|---|---|---|---|---|---|---|---|
| C-1 | Change detection, 60 dense pages: under a 256 MB heap, ≤ 500 ms | A1 `be2bd55` | p-a1-diff-pages | **OOM at 512 MB** (60 pages); 1,068 ms at 20 pages | **Fail** | [M] | none on the verdict | A1 | Dense proposal P1 (digest instead of string); measured alternatives pass (`P72-DENSE-NOTEBOOK.md`) |
| C-2 | ≤ 1 KB retained per page fingerprint | A1 `be2bd55` | heap delta | string ≈ 0.9 MB per page (`changeDetection.ts` unchanged) | **Fail** | [M] at CP1; code unchanged [R] | — | A1 | P1/P2: 16-byte digest per page [M-model] |
| C-3 | Activation, ledger, context: ≤ 10 ms for 20 pages | A2 `43cd500` | p-a2-activation-batch | **170 ms** at 20 pages (was 3.9 ms at CP1); second batch 4.5 ms at 60 pages | **Fail (regression)** | [M] | The cost is the first-look baseline: pure-JS SHA-256 of every stroke | A2 | Exact pure-JS SHA-256 is 4.8× faster with identical output (`results/a2-sha256.json`). Coverage must stay complete (S6-D02); only the hash speed changes |
| C-4 | Solver normal suite: median ≤ 5 ms, p95 ≤ 25 ms | A3 `d4ac3ea` | p-a3 normal | median 0.70–1.03 ms; p95 ≤ 12 ms | **Pass** | [M] | — | A3 | — |
| C-5 | Solver hostile suite: every case ≤ 250 ms | A3 `d4ac3ea` | p-a3 hostile | sqrt graph **2,009 ms** (2 s `maxMillis` cap); factor composite 217 ms | **Fail** | [M] | — | A3 | F-1 caller deadline; sqrt graph cost (`P72-SCIENTIFIC-VERIFICATION.md`) |
| C-6 | Returns ≤ 150 ms after a 100 ms abort | A3 `d4ac3ea` | p-a3-cancel-100ms, `a3/cancellation.ts` | **2,003 ms**; a full answer can arrive at 678 ms (sqrt-6) | **Fail** | [M] | — | A3 (+A5 contract, +A2 caller) | F-1 deadline in `Budget`; F-2 factor gap; F-3 worker safety net |
| C-7 | PDF ≤ 100 ms and ≤ 4 MB at the maximum document | A2 `43cd500` | p-a2-render-pdf 400 | 51.5 ms (was 37) | **Pass** | [M] | +38 % since CP1, within budget | A2 | watch |
| C-8 | Any flashcard call ≤ 250 ms at 2,000 cards | A4 `1590b78` | p-a4-dedupe, deck-build, review-due | dedupe **7,345 ms**; build 460 ms; review-due 451 ms | **Fail** | [M] | — | A4 | G-1 exact prefix filter (17×, identical merges) and the same index for `findDuplicate` |
| C-9 | Learning-memory record ≤ 1 ms at 2,000 events, O(1) in history | A4 `1590b78` | p-a4-memory-record | **12.1 ms** per record (was 3.5) | **Fail (regression)** | [M] | The cause is the checksum (S-3 fix) | A4 | G-2 fused fingerprint (10×, same output); then segmentation (§3 of `P72-LEARNING-VERIFICATION.md`) |
| C-10 | Memory off: 0 writes | A4 `1590b78` | p-a4-memory-disabled; segmented model | 0 writes (50 calls) | **Pass for `record`**; other paths partial | [M] + [R] | Non-`record` paths not exhaustively probed | A4, A6 | A9 to add a write-count assertion per public method |
| C-11 | Revision plan ≤ 50 ms | A4 `1590b78` | p-a4-revision-plan 40 | 14.8 ms | **Pass** | [M] | — | A4 | — |
| C-12 | CPU path without inference, 40 pages ≤ 100 ms | — | m13 model | 27 ms | **Pass (model only)** | [M-model] | not agent code | A7 | re-measure once A1 to A4 are integrated (integration branch not authorized) |
| C-13 | 1,000 events: retained ≤ 10 MB, no unbounded structure | A1 to A4 final | resilience stability | all 8 real workloads pass: retained ≤ 1.01 MB per 1,000; handle Δ 0; controls behave | **Pass** | [M] | S-1 ledger *latency* grows (not memory) | — | S-1 to A2 |
| C-14 | After each failure class: heap ±5 MB, 0 handles, next valid request works | A2 to A4 final | resilience recovery r01–r11 | 11/11 pass resources. r10: deck corruption always detected, recovery via delete. **A2 response record silently garbled in 23 of 50 cycles** | **Pass (resources)**; behaviour finding S-3 open for A2 | [M] | — | A2 | S-3: checksum A2 response records |
| C-15 | Each limit at 10× is refused in ≤ 10 ms | A2, A3 final | r02, A3 hostile, A4/A11 limits | A3 refuses in ≤ 0.6 ms; r02 passes; A4 `LIMIT_EXCEEDED` and A11 limits refuse instantly | **Partly**: no contract-level limits suite yet | [M] | Agent 5 limits not finalized | A5, A9 | A9 to add a 10× limits suite once A5 limits are final |

**Totals: 7 pass, 7 fail, 1 partly.**
- Pass: C-4, C-7, C-11, C-13, C-14 (resources), C-10 (`record`), C-12 (model only).
- Fail: C-1, C-2, C-3, C-5, C-6, C-8, C-9.
- Partly: C-15.

### Changes since CP1

| Change | Criterion | Cause |
|---|---|---|
| **New fail (regression)** | C-3 | A2 SHA-256 baseline |
| **Worse** | C-9 | A4 checksum |
| **Built and passing** | C-13, C-14 | new in P7.2 |
| **Improved, still failing** | C-5 | 2,284 → 2,009 ms |
| **Improved, still failing** | C-6 | runaway now capped at 2 s |

## 2. Laptop criteria W-1 … W-19

**No laptop measurement exists for any W-criterion.** "Cloud proxy" is indicative only, and its verdict is never applied to W.

| ID | Criterion and target [T] | Status | Best current evidence | Uncertainty | Owner | Next action (L-step, §L of `P72-AGENT1-INSTRUCTIONS.md`) |
|---|---|---|---|---|---|---|
| W-1 | Startup to ready ≤ 1.5 s | Not measured | — | [U] | A1 | L1 |
| W-2 | Idle bridge working set ≤ 120 MB | Not measured | Cloud: search index at its cap would be 464 MB alone (Part J) | high | A1, A11 | L0/L1; J-1 index budget |
| W-3 | ≥ 3.0 GB available with the model resident | Not measured | [E] 1.3–1.7 GB VRAM, 0.3–0.8 GB host for the model | high | A1 | L4 (I-9) |
| W-4 | Available never < 1,000 MB end to end | Not measured | Agent 1's rules unchanged | high | A1 | L5, L7 |
| W-5 | Peak VRAM ≤ 3.2 GB | Not measured | [E] 1.5–1.9 GB for 1.5B at 4k | medium | A1 | L4 (I-11) |
| W-6 | Recognition: typical question ≤ 6 s; per line p95 ≤ 2 s | Not measured; no recognizer chosen | [E] by class (Part J §4) | high | A8, A1 | L6 after the A8 trial |
| W-7 | 0 false activations | Not measured on the laptop | A2 activation tests (cloud, synthetic) [R] | — | A2, A8 | L6 |
| W-8 | Cold load ≤ 10 s | Not measured | [H] 6.3 s on other hardware | medium | A1 | L4 (I-1) |
| W-9 | Warm ≤ 8 s median, ≤ 12 s p95 | Not measured | [E] 2–7 s | medium | A1 | L4 (I-3) |
| W-10 | ≥ 50 tokens/s on the GPU | Not measured | [E] 70–110 | medium | A1 | L4 (I-3) |
| W-11 | Calculation ≤ 50 ms median, ≤ 1 s worst | Not measured | cloud proxy: median ≈ 1 ms, **worst 2.0 s** (capped) | the worst case will be slower on the laptop | A3 | F-1, then L1 |
| W-12 | PDF ≤ 200 ms | Not measured | cloud proxy 51 ms at maximum | low | A2 | L1 |
| W-13 | End to end: best 15, typical 30, difficult 90 s; abandon at 180 s | Not measured | LATENCY-BUDGET estimates | high | A1 (all) | L7 |
| W-14 | 40 pages within W-4 | Not measured | C-1 fails at 60 dense pages (cloud) | high | A1 | after P1 |
| W-15 | Cancellation: exit ≤ 2 s; helpers and Ollama terminated | Not measured | cloud: worker terminate ≤ 7 ms; engine itself does not honour abort (C-6) | medium | A1, A2, A3 | L7 fault injection |
| W-16 | 30 consecutive `ANSWER`s: growth ≤ 10 %, 0 duplicates | Not measured | cloud proxy C-13 passes; S-1 latency growth | medium | A1, A2 | L7 |
| W-17 | 4 h `watch`: no growth > 50 MB | Not measured | cloud C-13; no long-run test exists | high | A1 | L7 (after `watch` exists) |
| W-18 | Recovery to idle ± 50 MB within 30 s | Not measured | cloud proxy C-14 passes; S-4 timer held until timeout if the provider ignores abort | medium | A1, A2 | L7 |
| W-19 | Development coexistence (informational) | Not measured | Part L levels | high | A1 | L0 and every step (record the level) |

**Totals: 0 of 19 measured.** Nineteen are pending physical measurement. Proposals go to the owner through ChatGPT (§L).

## 3. Open performance findings register (P7.1 and P7.2)

| Id | Finding | Owner | Severity for the release | Status at the final snapshot |
|---|---|---|---|---|
| P7.1-A1 / C-1, C-2 | Dense change detection OOM | A1 | **Blocker** (40-page target W-14) | open; proposals P1–P5 |
| P7.1-A2 | All pages recognized per request (`answerFlow.ts`) | A2 | High | open; staged recognition C7-E1…E4 (via A5) |
| **NEW C-3** | Baseline SHA-256 cost: 9 ms per typical page | A2 | High | open; exact 4.8× fix |
| H-1 | Pure-JS base64 of large images: 343 ms at 2048² | A2 | Medium | open (CP3) |
| S-1 | Ledger `list()` per delivery pass: 22 ms at 5,000 answers | A2 | Medium | open |
| S-3 (A2) | Response record silently accepts 186/310 bit flips | A2 | Medium (integrity) | **open** |
| S-3 (A4) | Deck and scope bit flips | A4 | — | **closed** (0 accepted) |
| S-4 | Abandoned generation keeps its timer until the timeout | A2 | Low | open; depends on the provider honouring abort |
| S-2 | Expired sessions block new sessions | A4 | — | **closed** |
| F (C-5, C-6) | Caller deadline not honoured; 182 ms factor gap | A3 | **Blocker** for C-6 | open; F-1, F-2 |
| G-1 / C-8 | Dedupe O(n²): 7.3 s | A4 | High | open; exact 17× |
| G-2 / C-9 | Checksum cost: 3× slower writes | A4 | Medium | open; exact 10× |
| G (§4) | 64 KiB proposed value limit vs 299 KB scopes and 722 KB decks | A5 (+A1, A4, A6) | **Decision needed** | open |
| Cross-process stale write | Restores deleted events | A4, A1 | High once a second process exists | open, documented by A4 (S6-G11) |
| J-1 | Search index memory at its cap: 464 MB | A11 | Medium (prototype) | open |
| Baseline test failures | 114 on Linux (was 100), all Windows-only storage and path gates | A1 | Info | not Node 22 (see below) |

### Agent 1 baseline failures (Part A follow-up) [M]

`node --test` on `be2bd55` in this Linux container gives 812 tests, 686 pass, **114 fail**:

| Test file | Failures |
|---|---:|
| storageRoot | 38 |
| snapshotStore | 30 |
| exportPdf | 28 |
| remediation1c7a | 5 |
| experimentRun | 5 |
| cliCommands | 5 |
| productionGate (new) | 2 |
| codeLocation (new) | 1 |

- Every failure message is a Windows-only gate: "unsupported platform", "root is not a drive path", a `^[A-Za-z]:\\` path expectation, or the Linux refusal order in the storage verifier.
- The rise from 100 comes from new tests in the same Windows-gated files.
- **No failure points to Node 22.** These results say nothing about Windows behaviour. Only a Windows run (Agent 1) can.
