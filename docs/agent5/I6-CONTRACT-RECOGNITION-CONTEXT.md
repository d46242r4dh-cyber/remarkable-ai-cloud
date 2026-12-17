# I6: recognition and context contract proposal (Part J)

Status: **PROPOSED**. Agents: 2 (recognition integration, context assembly), 7 (budgets and resource
protocol), 8 (recognition accuracy), 11 (wider context).

Executable form: `tests/agent5/models/contextAssembly.ts` with 12 tests in
`tests/agent5/contextAssembly.test.ts`. A mutation check showed that each rule is load-bearing.

**Not enabled:** automatic equals answers and automatic recalculation. Both stay proposals that need
the ANSWER command or an owner action.

## 1. Recognition result (additive to P1)

```ts
interface RegionResult {
  regionId: string;                       // stable within a snapshot
  bbox: BBox;
  kind: 'handwriting' | 'math' | 'printed' | 'drawing' | 'unsupported';
  content: string | null;                 // null when unsupported
  confidence: number;                     // calibrated: see §2
  alternatives: { content: string; confidence: number }[];   // ≤ 5, sorted, never silently dropped
  provenance: { recognizer: string; recognizerVersion: string; epoch: string; fresh: boolean }; // C7-E2
}
interface PageRecognition {
  pageKey: string | null;                 // P3 / I6 identity
  coverage: number;                       // share of ink area inside recognized regions, 0..1
  regions: RegionResult[];
  unsupportedRegions: number;             // counted, never hidden
}
```

- **Region coverage.** `coverage < 1` means the page is partially recognized. It is not eligible
  for activation (I-6). As context it is included only with a disclosed warning (R-5).
- **Unsupported content** (drawings, tables that cannot be parsed) is reported as a region of kind
  `unsupported`. It never becomes an empty string that looks like "no content".
- **Printed text** (`kind: 'printed'`) is never a command (Agent 8 line 29; I6-ACTIVATION §3).
- **Alternatives.** A result-changing alternative (Agent 8 catalogue, for example the decimal comma
  or 1 vs 7) leads to a clarification that shows the readings (OD-11). Confidence alone never decides
  between look-alikes.

## 2. Confidence calibration (Agent 8)

- Thresholds: commands ≥ 0.9 for a clean LOCK and ≥ 0.95 for a clean UNLOCK in AI Control. A
  plausible LOCK is 0.5–0.9 (OD-4).
- Calibration is per recognizer version: the reported confidence must match the measured accuracy
  on Agent 8's synthetic dataset within a tolerance Agent 8 sets.
- A new recognizer version invalidates cached results for baselines (Agent 7 withdrawn item: cached
  results never satisfy a baseline).
- Over-locking is fixed by a better recognizer, never by a lower threshold (A8 P7).

## 3. Context assembly

| Rule | Text | Test |
|---|---|---|
| R-1 | The question is never truncated. If it alone exceeds the input budget, the request is refused | question too long |
| R-2 | Window 4,096 (OD-6, provisional) − 512 output − system prompt. At most 24 blocks. Counted tokens, never characters. An overflowing block is excluded whole | budget; 24 blocks |
| R-3 | Other notebooks need `crossNotebook` permission. Learning memory needs memory on. Previous responses only as the **shown** text (D-06 memory rule) | permissions; shown-only |
| R-4 | Every block carries provenance: source, notebook key, page key, coverage, confidence | positive control |
| R-5 | Partial coverage in included context is disclosed | partial coverage |
| R-6 | Conflicting definitions of the same handwritten symbol give a clarification naming both. Readings below 0.9 and blocks not included never contribute a definition | conflicts (3 tests) |
| R-7 | A trailing `=` is a proposal; an edit to an answered calculation is a recalculation proposal. Neither answers by itself | equals; recalculation |

Agent 7 figures: input budget 3,520, 24 blocks, 2 history turns, `num_predict` 512, KV cache about
115 MB at 4k. The 3,520 figure is the window minus the output minus Agent 7's system-prompt
allowance. The reference model's default system prompt (64) is only illustrative.

## 4. Handwritten variables (Agent 11 F11.x, A11→A5-1 `AnswerRequest.definitions?`)

- Add `definitions?: { symbol: string; meaning: string; source: Provenance }[]` to the answer request,
  as an additive proposal.
- A definition comes only from a confident reading in permitted, included context (R-6).
- A conflicting definition is a clarification, not a choice.

## 5. Agent 7 proposals C7-E1..E4

| ID | Proposal | Agent 5 position |
|---|---|---|
| C7-E1 | Streaming baseline `begin`, `addPage`, `commit` | Compatible with I-6, **if** `commit` checks `pages === expectedPages`, all pages fresh, and the epoch unchanged, and if a LOCK seen in any `addPage` applies at once, not at commit |
| C7-E2 | Page provenance `{epoch, recognizerVersion, fresh}` | Adopt (included in §1) |
| C7-E3 | `ChangeEvent.reason` and `expectedPages` | Adopt. `expectedPages` makes the a2 #4 page-0 gap detectable |
| C7-E4 | Per-page export | Compatible. The snapshot id (I-8) must still bind the full ordered page list |

## 6. Open items

- Agent 1: does the export expose per-page ink, so coverage can be computed? (handoff §7)
- Agent 8: calibration tolerance and the dataset version.
- Owner: OD-6 confirmation after Agent 7's measurement on the target laptop.
