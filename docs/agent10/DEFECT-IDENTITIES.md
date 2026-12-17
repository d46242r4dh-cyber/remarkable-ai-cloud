# Response defect identities: one stable ID per defect (Agent 10, functional implementation sprint, section D)

This is a **proposal for Agent 5**, who keeps the integration defect register (`docs/agent5/DEFECT-REGISTER.md`). It goes
through ChatGPT and the user. Agent 10 renames nothing in other agents' documents.

**Heads read:** A2 `f6cd879`, A3 `b3a0efa`, A4 `5bbe1e6`, A5 `ee8d354`, A9 `31a0fbc`, main `ed69d20`.

## Rule proposed

1. The **canonical ID** is the one in Agent 5's integration register, when it has one. Otherwise it is the earliest ID
   any agent gave the defect.
2. Every other ID is an **alias**. It stays valid in old documents and tests, but new text uses the canonical ID.
3. One defect, one canonical ID. When two IDs describe two different defects, both stay canonical and are cross-referenced as
   *related*.
4. Agent 10's own ID for a defect that has another canonical ID is **retired as a separate defect**. It stays only as an alias.

## Why INT-17 and INT-18 looked inconsistent

- **INT-17** (step indent) and **INT-18** (two answers) are used only by Agent 10. No other agent defines or reuses them, at
  the heads above.
- **INT-18 is not R9-I01.** The two are related but different:
  - R9-I01 (Agent 9) is about curated biology provenance. The curated sections were first dropped; that drop is now fixed (A2
    P1d G). The remaining "label aspect" is still open in Agent 9's report.
  - INT-18 is what the drop fix led to. The curated "Answer" is now kept, and the model's own "Answer" is still added,
    so one response has two answers that can word the same fact differently.
  - Earlier Agent 10 notes treated INT-18 and R9-I01 as one defect. This table separates them.
- **Agent 9 uses R9-I01 for two defects.** Agent 9's register (`docs/agent9/FUNCTIONAL-DEFECTS.md`) defines R9-I01 as the
  curated-biology provenance defect. `tests/reliability/agent9/integration5.test.ts` also names a D4 test "R9-I01: D4 — a
  possible ANSWER below threshold is HELD". The D4 case already has its own IDs (R9-D4a, R9-D4b). Proposal: Agent 9 renames
  that test to R9-D4a. The test name is unchanged at `31a0fbc`. Agent 9 has already moved a retention item that reused
  R9-E01 to R9-K01, and split R9-E01 into its Agent 4 half (fixed) and Agent 2 half (todo).
- **The footer defect had three IDs**: INT-10 (size), INT-19 (ink) and Agent 5's F-R7. It is one defect (the furniture text
  is below the design minimum) with one fix.

## Identity table

| Canonical | Defect | Aliases | Owner | Status at the heads above | Agent 10 work |
|---|---|---|---|---|---|
| **F-R1** | ✓ and ✗ print as "?" in Agent 2's standard fonts | R9-G02 (A9), INT-04 (A10) | A2 | Open | Adapter P1 (display); improved this sprint: a line that starts and ends with ✓ says "Check passed" once |
| **F-R7** | Footer 7 pt and running header 7.5 pt in ink 0.4; small notes 7.5 pt (design minimum 8 pt at ink ≤ 0.35) | INT-10, INT-19 (A10; retired as separate defects) | A2 | Open | **Patch** ([DEFECT-PATCHES.md](DEFECT-PATCHES.md) §1) |
| **I8-F2** | A document with no model labelled "AI-generated" | INT-02 (A10) | A2 | Open | Adapter P4 (display) |
| **R-C1** | An empty practice paper is delivered: no topics (A9) or topics missing from Agent 4's bank (A5) | R9-E01 (A9), INT-06 (A10) | A2 (+A4) | A4 half fixed (`5bbe1e6` refuses with NEEDS_CLARIFICATION and cites R-C1, R9-E01 and INT-06); A2 half fixed at `7153a1f` with A10's wording (not merged; verified by A9 #10 7756765029 and A5 #9 7756504085) | Patch applied upstream; adapter P8 until merge |
| **INT-17** | Indented working lines under numbered steps lose their indent (`render.ts` drops leading spaces) | none | A2 | Open | **Patch** (§2) |
| **INT-18** | A curated "Answer" and a model "Answer" both appear in one response | related: R9-I01 | A2 (A3 informed) | Open | **Patch** (§4) |
| **R9-I01** | Curated biology provenance across A2 × A3 (drop fixed; label aspect open) | none (see the collision above) | A2, A3, A5 | Label aspect open | none |
| **INT-05** | A genetic cross ("Cross Aa x Aa…") is classified as general, so Agent 3's verified biology result is never reached | none | A2 | Open | **Patch** (§5) |
| **INT-09** | Alternative readings cannot reach a response: `RecognizedBlock` has no alternatives, and the answer flow does not use `selectClarification` | related: OD-11 (decimal comma, A5 register) | A2 + owner/A5 (contract) | Open | **Handoff** (§7); the document is ready (`alternativeReadingDocument`) |
| **INT-03** | Section evidence labels: "Verified by the calculation engine" on Key concepts, Notes, Exam tips and About this answer; "rounded" on exact answers | A3 CONTRACT_PROPOSALS 9.4 (A3) | A2 (labels), A3 | Rounding part **fixed by A3** (`c1ed6ee`); section labels open | **Patch** (§6), no contract change |
| **INT-01** | A model heading "Answer" printed as `the command word “ANSWER”` | none | A2 | Open | Adapter P3, corrected this sprint ("The answer") |
| **INT-20** | Inks 0.3 and 0.35 share one of 16 panel levels | none | A2 | Open (low) | none |
| **INT-21** | Documents with no model are titled "AI response" | none | A2 | Open (low) | none (title is document identity) |

INT-07 and INT-13 are cited by Agent 3 (`tests/unit/subjects/responseText.test.ts`). Agent 3 has fixed them in its own text.
They are kept as they are.

## Agent 5's positions (`fcffe28`, CONTINUOUS-INTEGRATION §12.6)

These are positions, not owner decisions.

| Item | Agent 5's position | Effect on Agent 10 |
|---|---|---|
| One ID per defect | Agreed for new entries; Agent 5 cites the owning agent's ID first | The table above is unchanged |
| INT-03 (evidence labels) | Row 9.4: no contract change now; Agent 2 fixes the labels | Patch INT-03 needs no contract change |
| INT-09 (alternative readings) | Row 9.2: deferred until after E3e calibration. When adopted, one shape: Agent 2's block field `alternatives?` (at most 3), through the contract process | `alternativeReadingDocument` stays ready; nothing more until then |
| PI-3 and PI-4 (D4 and D5 inputs) | Not contract fields; Agent 2's local holds API, mapped by Agent 10's adapter | Done at `602ff4f` |

## Machine-readable form

The same table, for scripts, is in `design/agent10/defect-identities.json`.
