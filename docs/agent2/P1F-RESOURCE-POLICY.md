# P1f resource policy (documentation)

Agent 2, P1f section O. This records the owner's policy as given in the P1f brief, and aligns with Agent 7's P7.3 record (`799f5c1`, `docs/agent7/P73-REFRESH-AND-POLICY.md` §3) and Agent 8's resource guard ("owner 300 MB floor, stricter rules win").

**Nothing in P1f ran on the owner's laptop.** All measurements are from the cloud container and are labelled so.

## Policy (laptop)

| Rule | Value |
|---|---|
| Available RAM before testing | **at least 300 MB** |
| Stop | **immediately below 300 MB, or on any instability** |
| Stability before intensive operations | **30 s** of stable observation |
| Heavy operations | **sequential**; never in parallel |
| Models | **one model loaded at a time** |
| After a resource failure | **no automatic retry**; the owner decides |
| Paging | the settled paging requirements are unchanged |
| Superseded | the old 1,000 MB start and 500 MB stop thresholds |

**Per-workload requirement** (Agent 7 §3.2): the free memory required is 300 MB plus the workload's declared peak. The stricter of the two rules always wins. Passing the 300 MB floor alone says nothing about whether a workload fits.

## How Agent 2's code fits the policy

- **Runtime `src` (my areas):**
  - no worker threads and no background loops;
  - no automatic retry after a resource failure (delivery's 3 attempts apply to transport outcomes only, and stop at `needs-owner` or `failed`);
  - every heavy path is sequential: staged recognition, the delivery pass, ledger scans.
- **Allocation bounds added in P1f:**
  - base64: the size is checked before allocation, and output is preallocated once;
  - SHA-256: constant extra memory;
  - recognition cache: entry and character caps;
  - ledger: the steady-state list reads only open entries;
  - outline inference: outline and point caps;
  - study packs: card, topic and character caps.
- **Models:** Agent 2 runs no model. Local transport readiness (`localTransport.ts`) has a mandatory timeout and request and response limits, and pins a single model identity.
- **Measurement scripts** (`tests/fixtures/*/perf*.ts`) are run only in the cloud. On a laptop they would need the owner's go-ahead, the 300 MB + peak preflight and the 30 s stability window, as in Agent 7's `resourcePolicy.ts`. They are not part of `npm test`.
