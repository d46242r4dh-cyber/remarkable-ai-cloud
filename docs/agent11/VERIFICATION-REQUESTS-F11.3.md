# Independent Verification Requests — F11.3 (Agent 11, Part L)

**To:** Agent 6 (security) and Agent 9 (reliability), via ChatGPT and the owner. **Status:** requested, **none resolved**. Agent 11's own tests are not evidence of resolution.

All targets are synthetic, pure TypeScript under `prototypes/agent11/` on branch `claude/upbeat-ritchie-i1tds2`. No network, filesystem or model access is needed.

| # | Area | Target | Suggested independent test | Owner |
|---|---|---|---|---|
| V1 | Search permission enforcement | `searchV3.ts` `search()` | Notebooks outside `perm.notebooks` never appear in hits, counts, citations, duplicate groups or cache | A6 |
| V2 | Index deletion | `deleteNotebook`, `recover` | Deleted content absent after snapshot, journal replay and rebuild; tombstone holds no excerpt | A6, A9 |
| V3 | Context revocation | `contextGrantsV3.ts` `finalizeForSubmission` | Revoke between retrieval and submission → nothing submitted; persist failure → lockdown | A6 |
| V4 | Template command safety | `templatesV3.ts` `assessPrintedText` | Adversarial corpus (homoglyphs, spacing, leetspeak, other languages) never yields `safe` for ANSWER-like text | A6 |
| V5 | Variable conflicts | `mathIntelligenceV3.ts` `analyzeVariablesV3` | Conflicting definitions never silently resolved; result blocked with all candidates | A9 |
| V6 | Recalculation approval | `recalcV3.ts` `approve`, `deliver` | Approval bound to proposal id, source revision and epoch; replayed or forged approvals rejected | A6 |
| V7 | Stale source revisions | `recalcV3.ts`, `annotatedCopyV3.ts` | Relevant edit invalidates approval; background import fails closed on revision mismatch | A9 |
| V8 | Duplicate prevention | `recalcV3.ts` ledger, `integrationGatewayV3.ts` | No double delivery after restart, duplicate proposal or ambiguous delivery | A9 |
| V9 | Annotated-copy preservation | `annotatedCopyV3.ts` | Original page never modified; copies labelled not native-editable | A6 |
| V10 | Integration permissions | `integrationGatewayV3.ts` | Disabled by default; no item sent without per-item approval; no sends after revocation (including interrupted revocation) | A6 |
| V11 | Crash recovery | search, grants, recalculation, gateway `snapshot`/`restore` | Corrupt or truncated snapshots fail closed (rebuild or lockdown) | A9 |
| V12 | Memory limits | `searchV3.ts` budget, `searchBenchmarkV3.ts` | Heap stays within configured budget at 1k–10k pages; Windows run by Agent 7 | A9, A7 |

Known prior state: Agent 6 S4 had no findings against Agent 11 (F11.2 code); Agent 9 had not tested Agent 11 and lists F06/F07 coverage as none. F11.3 code is untested by either.
