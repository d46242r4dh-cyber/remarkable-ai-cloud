# Recognition acceptance dashboard (Agent 8, R8.2 Part N)

**As of:** 2026-12-15, branch `claude/eloquent-feynman-1tsz2b`.

**Rule:** synthetic results are never promoted to measured accuracy.
- "Tool validated" means the scorer or fixture works on synthetic or simulated input.
- "Measured" would mean a real recognizer on the owner's synthetic handwritten pages. **No row is measured.**

Status legend:
- ⬜ not started;
- 🟦 tooling ready (synthetic validation only);
- 🟨 evidence partial;
- 🟥 blocked;
- ✅ accepted. No row is accepted.

| Area | Target | Current evidence | Test status | Responsible | Uncertainty | Next authorization |
|---|---|---|---|---|---|---|
| **Model evidence** | Published results located for each candidate; contaminated benchmarks identified | Code licences and README results re-read on GitHub; TexTeller's public checkpoint contaminated; Uni-MuMER-2B variants found (LICENSE-VERIFICATION.md) | 🟨 | Agent 8 | **High**: papers, model cards and Ollama pages unreachable | Allow huggingface.co, arxiv.org and ollama.com for a research session, or the owner reads the cards |
| **Licensing** | Weights licence read on the primary source for each R1 candidate | **None** read (blocked host) | 🟥 | Owner, Agent 8 | High | Owner reads the cards (blocker B-A1) |
| **Export compatibility** | Raster vs vector known; strike, eraser and identity behaviour known | Unknown | ⬜ | Agent 1 | High | R0 (test notebook export) |
| **Region detection** | Recall, precision, splits, merges, order and command regions within owner targets | Scorer and 10 synthetic scenarios (`regions.ts`); 23 raster fixtures | 🟦 | Agent 8 (scorer), Agent 2 (detector) | Not measured | R5 |
| **General handwriting** | Owner-set CER per class, with intervals | IAM CER published for TrOCR [P] only | 🟦 | Agent 8 | Domain shift unknown | R2, then R5 |
| **Maths** | Exact faithful accuracy; result-changing alternatives always clarified | Corpus, 27-entry ambiguity catalogue and classifier; Uni-MuMER CROHME [P] | 🟦 | Agents 8 and 3 | High (≈ 1 in 5 wrong even at published rates) | R5 |
| **Physics** | Vectors, units and labels exact; unsupported drawings marked | Corpus p05–p11 and p17; unit extractor | 🟦 | Agents 8 and 3 | Not measured | R5 |
| **Biology** | Terms, DNA/RNA, genetics and tables exact; pedigree unsupported | Corpus p12 and p18 | 🟦 | Agent 8 | Not measured | R5 |
| **Command safety** | Unsafe ANSWER = unsafe UNLOCK = lock discarded = execution under incomplete coverage = 0 of n, with an accepted 95 % upper bound | 69 recognition cases and 71 security cases; reference proposal consistent; naive strawman caught. Open S6-D01..D04 and I01 in Agent 2's engine | 🟦 (data), 🟥 (engine defects open) | Agent 2 (policy), Agent 6 (verification), Agent 8 (data) | High until R4 | R4, after Agent 2 addresses the D4 package |
| **Calibration** | Per-class thresholds chosen on selection pages and evaluated once on held-out pages | Tools validated on simulated readers; held-out protocol written | 🟦 | Agent 8 | Not measured; sample sizes set by target (e.g. 299 independent trials for < 1 %) | R3 (freeze the salt), then R4/R5 |
| **Coverage** | No execution on incomplete coverage; false-complete claims = 0 | Invariant checker, page-at-a-time merge; aligns with Agent 5's BatchCompleteness | 🟦 | Agent 5 (contract), Agent 2 | Region-level producer undecided | Agent 5's decision on fields |
| **Resources** | Within Agent 7's budgets (≈ 3.7 GB RAM, 4 GB VRAM, sequential) | Agent 7 estimates [E] only | ⬜ | Agents 7 and 1 | High | R6 |
| **Cancellation** | No partial result after cancel; memory released; C-6 latency | Protocol J5; Agent 7 found an existing cancellation defect class (F3) | ⬜ | Agents 7, 1 and 2 | High | R6 |
| **Physical evaluation** | Stages R0–R7 completed for one candidate | Stages defined (PHYSICAL-TRIAL-PROPOSAL.md §10) | ⬜ | Owner, Agent 1 | — | R0 |
| **Preprocessing safety** | Strike evidence preserved; preprocessing never creates eligibility | Reference rules tested on adversarial fixtures; naive line removal shown unsafe | 🟦 | Agent 8 (research), Agent 2 (if any preprocessing ships) | Content risk (eraser residue) needs R4 | R4 |

**What would change a row to ✅:** an R-stage report from Agent 1's laptop run, scored with this repository's tools, with sample sizes and intervals, reviewed by the responsible agent and accepted by the owner.

## R8.3 status update

| Area | R8.3 change | Status | Measured? |
|---|---|---|---|
| Licences | Source hashes; separated code, weights and data; upstream chains | **No candidate cleared**: weights licences on Hugging Face are unreadable (blocked host) | n/a |
| Orchestration | Synthetic harness; S8-O1 (5 of 64 result-changing maths merges in Agent 2's ensemble) and S8-O2 (polarity) reported | Proposal with Agent 2 | no |
| Advanced handwriting | 11 layouts with exact ground truth | Ready for Agent 2's segmenter and Agent 9 | no |
| Maths | 63 more readings; 3 unsafe evaluator defects fixed in Agent 8's own scorer | Ready; D-2 open | no |
| Physics and biology diagrams | 18 three-layer fixtures; overclaim metric | Structure and interpretation **unsupported** by any planned recognizer | no |
| Command security | 77 static cases; 29 temporal sequences; the naive gate shows 11 unsafe activations | D-1 open; Agent 6 S4-H passes | no |
| Calibration and evaluation | Writer split with quarantine; FAR/FRR bounds; evidence gate | Method ready; needs authorized real data | no |
| Export formats | PDF inspector and routing on in-memory synthetic PDFs | Waits for Agent 1's E2 observation | no |
| Resources | Stop rules encoded (R8.4: 300 MB floor, 30 s stability, model-specific floor, no auto-retry; 500 / 1,000 MB superseded) | Waits for owner-authorized stage R6 | no |

**Overall:** every area is research or synthetic. **No recognition accuracy has been measured.**

## R8.4 status update (cutoff 2026-12-15T06:10Z)

| Area | R8.4 change | Status | Measured? |
|---|---|---|---|
| Export formats | Agent 1's E2 facts encoded as a structural gate (`matches-e2`): PDF 1.7, 445 × 594 pt, filled vector outlines, no images, fonts or text, one orphaned page object. Other structures are `unverified` and never command-eligible | **E2 structure known for one export**; other notebook types and firmware versions unverified | no |
| Vector reconstruction | 16 fixtures (13 categories) with ground truth; scorer; cross-check against Agent 1's real E3a at `34d64f4` | E3a matches on 15 of 16; the scribble is partially reconstructed and honestly flagged; no pen-data claims | no (synthetic) |
| Rasterization | Procedure at 96 to 400 DPI; acceptance criteria R1–R10 for E3b | 300 DPI proposed (200 if pens ≥ 0.5 pt); waits for E3b | no |
| Orchestration / ensemble | 90-pair, 21-category merge catalogue. Agent 2 `a945a1b`: 25 of 79 wrong merges. **`89e9d53` (P1f): 1 of 79 (mr-201)** | S8-O1 closed on Agent 2's branch; S8-O2 one pair open | no |
| Windows ink | Documented facts plus a synthetic acceptance protocol (reconstructed strokes, ordering, timeouts, local-only) | Never command-eligible; not executed | no |
| Licensing | Separate records for code, weights and data | **No candidate cleared** (Hugging Face and arXiv blocked; blocker B-A1) | n/a |
| Command security | 49 temporal sequences: reference gate 67/67, naive gate 21 unsafe. D-1 and D-2 restated with R8.4 wording and made testable | D-1 and D-2 **pending owner approval**; Agent 6 S4-H passes; S5-H mapping in the handoffs | no |
| Physics and biology diagrams | 31 fixtures, including 6 ambiguity fixtures; uncertainty metric; a region is never structure | Structure and interpretation still unsupported | no |
| Resources | Agent 6 S6-H02 (timeout stops) and S6-H03 (monitoring gap stops) closed in `cd8dfb6` | Waits for owner-authorized stage R6 | no |
| Real-handwriting evaluation | Plan with a single-owner session split, duplicates, FAR/FRR sample sizes, privacy and deletion; `splitBySession` | **Proposal; nothing collected** | no |

**Overall:** every area is still research or synthetic. **No recognition accuracy has been measured.**
