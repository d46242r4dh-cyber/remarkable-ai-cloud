# F01–F30 Feasibility Matrix — F11.2 Update (Agent 11)

**Created:** 2026-12-15 · **Supersedes nothing:** the F11.1 matrix ([`FEATURE-FEASIBILITY-MATRIX.md`](FEATURE-FEASIBILITY-MATRIX.md)) is preserved as history; this table records what F11.2 changed.
**Classes:**
1. verified
2. officially documented
3. isolated prototype
4. plausible but physically unverified
5. research
6. needs unauthorized device access
7. infeasible

**Evidence tags:**

| Tag | Meaning |
|---|---|
| **[S]** | synthetic functionality |
| **[M-cloud]** | measured in this cloud container |
| **[M-win]** | measured on the owner's Windows laptop (none by Agent 11) |
| **[P]** | physical evidence (Agent 1 only) |
| **[Prop]** | proposed capability |
| **[U]** | unverified assumption |

All 30 original features are preserved as project goals. No classification here enables anything.

| # | Feature | F11.1 class | F11.2 class | What changed in F11.2 (evidence) |
|---|---|---|---|---|
| F01 | Handwritten AI chatbot | 4 | 4 | No change (Agent 2) |
| F02 | Note summarization | 4 | 4 | No change |
| F03 | Study guide generation | 4 | 4 | No change |
| F04 | Mathematical explanations | 4 | 4 | Variable report could feed explanations [S][Prop] |
| F05 | Practice exam generation | 4 | 4 | Practice-paper template, multi-page with an owner-written marking key [S] |
| F06 | Intelligent notebook search | 3 / 5 semantic | **3** / 5 semantic | Search v2: phrase, variables, terms, filters, excerpts, provenance, opt-in, rebuild, duplicate detection, memory bound [S]. Benchmarks at 100 to 10,000 pages: keyword p95 13 ms and heap 165 MB at 10k [M-cloud]. SQLite FTS5 proposal [Prop]; `node:sqlite` and FTS5 on Node 26 Windows [U] |
| F07 | AI-generated templates | 2+3 PDF / 4 upload / 6 native | **3** generation / 4 delivery / 6 native | 12 academic templates, multi-page, writing regions, command-word guard, PDF content operators [S]. Visual examples as SVG. Delivery needs upload (Agent 1) [U] |
| F08 | Wireless connectivity | 2 / 5 / 6 | 2 / 5 / 6 | Re-verification blocked; uncertainty preserved. **Correction:** SDK not Paper-Pro-only (official repo read). "USB only" not officially confirmed [U] |
| F09 | Command hub integration | 3 / 5 | 3 / 5 | Gateway v2: disabled by default, per-item approval, outbox, versions, recovery [S]. Target app and transport [U] |
| F10 | Personal assistant integration | 3 / 5 | 3 / 5 | As F09; inbound assist requests become owner-queued, never activating [S] |
| F11 | Knowledge base integration | 3 / 5 | 3 / 5 | As F09; per-item approved summaries only [S] |
| F12 | Equals-sign detection | 4 manual / 3 / 5 auto | 4 manual / **3** / 5 auto | Classifier v2: comparisons, approximations, chemistry, scientific notation, struck, repeated [S]. Automatic mode would be its own `EQUALS` kind, never ANSWER [Prop]. Agent 3 D-07 fixed (trailing `=` stripped) |
| F13 | Mathematical graphing | 4 | 4 | Graph-paper template with light grid ink and recognition hints [S] |
| F14 | Handwritten variables | 3 / 4 | **3** / 4 | Variable report: provenance per line, alternatives never substituted, per-class thresholds (provisional), cross-page coverage, dimension checks, prose guard [S]. Greek/subscript binding bug fixed |
| F15 | Live inline answers | 4 / 5 / 6 | 4 interim / **3 layout, 4–5 copy** / 6 native | Annotated-copy layout prototyped [S]. Producing copies is blocked by page export (E2 not authorized) and PDF page import (Agent 2 has no XObject) |
| F16 | Automatic recalculation | 3 / 5 / 6–7 | **3 owner-approved workflow** / 5 save-triggered / 6–7 live | State machine: preview, bound approval, cancel, lock, duplicate, stale, new-copy delivery [S]. Automatic recalculation **remains disabled** |
| F17 | Context-aware understanding | 4 (wider R3) | 4 / **3 wider context** | Explicit, expiring, revocable grants over search v2; citations, conflicts, quarantine, budget [S] |
| F18 | Automatic subject recognition | 4 | 4 | Search v2 subject filter only [S] |
| F19 | Mathematical error detection | 4 / 5 | 4 / 5 | Dimension checks and stale written results in the variable report [S] |
| F20 | Step-by-step work verification | 5 | 5 | No change |
| F21 | Adaptive AI tutor | 4 | 4 | No change |
| F22 | Physics problem solving | 4 | 4 | Physics problem template: Given/Find/Relations/Diagram/Working/Result/Units [S] |
| F23 | Units and dimensional analysis | 4 | 4 | Variable report flags inconsistent dimensions [S] |
| F24 | Scientific diagrams | 4 / 5 | 4 / 5 | Science-diagram and biology-notes templates [S] |
| F25 | Biology assistant | 4 | 4 | Biology notes template; scientific term synonyms in search [S] |
| F26 | Multiple study modes | 4 | 4 | No change |
| F27 | Learning memory | 4 | 4 | No change |
| F28 | Targeted practice | 4 | 4 | Exam-revision tracker template [S] |
| F29 | Flashcard generation | 4 | 4 | Flashcard sheets with mirrored duplex backs [S] |
| F30 | Curriculum and class-note awareness | 4 / 3 indexing | 4 / **3 indexing** | Search v2 source filter (class notes) and date filters [S]; grants can include class-note notebooks |

**Unchanged blockers:**
- Physical upload path and export format (Agent 1, E2 not authorized).
- PDF page import in Agent 2's writer.
- Calibrated recognition thresholds (Agent 8).
- Owner scope decisions: wider context, integrations, SQLite approval.
- Windows measurements (Agent 7).
