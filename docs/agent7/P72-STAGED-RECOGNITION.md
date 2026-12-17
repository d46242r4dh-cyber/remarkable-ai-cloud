# P7.2 Part E: secure staged recognition: five processing modes, page streaming and bounded accumulation

**Labels:** see [README.md](README.md).

**Scope and authority:** this is a **resource proposal**. Its owners and the steps it must pass:

| Party | Role |
|---|---|
| Agent 2 | Owns recognition and activation |
| Agent 6 | Security review, required before adoption |
| Agent 8 | Recognition quality |
| Agent 5 | Every contract addition |
| Agent 1 | Export and streaming |

**Hard constraints, which this proposal does not relax:**
- **Cached recognition never establishes a new unlock baseline.**
- **Complete-coverage requirements are never weakened.** Any doubt about coverage means full, fresh recognition, or no answers.

**Correction to P7.1:** `RECOGNITION-FEASIBILITY.md` §3 (stage S3) and conflict C1 suggested that digest-validated cached results could satisfy batch completeness. **That is withdrawn for every baseline path.** Cached results are allowed only in mode 1 below, after a fresh, complete baseline in the same epoch.

## 1. Where things stand (code read at A2 `6f586fc`, A5 `79499b5`, A6 `342a82d`)

- **Normal path [R]:** `answerFlow.ts:169` (`recognizeAll`) recognizes **every page** of the notebook on every change event, then `engine.processBatch` receives the whole batch, with each page's strokes and result.
- **Baseline path [R]:** `flow.baseline()` refuses unless every page is recognized and the counts match. The contract (A5 I2 §4, rule 6) requires the first batch of each epoch to be complete, with `pages.length === expectedPages`.
- **Security status [R]:** Agent 6 S2 lists S6-D01..D04 as open. A2's activation code has not changed since that review (`git diff 4cabfb6..6f586fc -- src/activation` is empty). Agent 7 has **not** re-verified them.
- **Cost [E]**, with a real recognizer at an assumed ≈ 1–2 s per page (to be measured, §6):

  | Notebook | Recognition before the LLM starts |
  |---|---:|
  | 20 pages | 20–40 s |
  | 60 pages | 1–2 min |

  This alone fails the W-6 end-to-end target. Memory: the whole export is held as stroke objects, ≈ 6.8 MB per dense page [M] (see the dense-notebook document), plus every result.

## 2. The five processing modes

| # | Mode | Trigger (fail toward the safer mode) | Pages recognized | Cache allowed? | Completeness rule | On failure | Answers allowed |
|---|---|---|---|---|---|---|---|
| 1 | **Normal incremental** | Same epoch; this notebook has a fresh, complete baseline in this epoch; change detection reports specific pages; export complete; nothing in modes 3–5 applies | **Changed pages only**, plus bounded context pages | **Yes**, for unchanged context pages only, under the rules in §4 | The changed pages must all be recognized. Unchanged pages are already covered by this epoch's baseline | The failed page joins a per-notebook **dirty set**, retried next pass. Its commands stay pending: not consumed, not answered | Yes, for commands on successfully recognized changed pages |
| 2 | **Mandatory complete baseline** | First look at a notebook in an epoch; sweep after unlock; notebook first seen after the sweep | **Every page, fresh** (recognized in this epoch by the current recognizer) | **No** | `pages === expectedPages`, unique indexes, every page recognized, epoch unchanged at commit | `baseline-incomplete`: no baseline, retried next pass from scratch | **None** until committed. A confident `LOCK AI` is still applied (A5 rule 1) |
| 3 | **Recovery after recognition failure** | A page failed in mode 1 (dirty set) or in mode 2 | Mode 1 failure: the dirty pages (and any newly changed ones). Mode 2 failure: **the full mode 2 again** | Mode 1: as mode 1. Mode 2: **no** | As the mode being recovered | Bounded retries with back-off (Agent 1's poll back-off). After *K* consecutive failures, the PC reports "page *k* unreadable: baseline cannot be established" and the notebook stays non-answering (fail closed) | As the mode being recovered |
| 4 | **After unlock** | Every unlock (new epoch) | Mode 2 for **every watched notebook**, AI Control first (so handwritten locks are seen first), then the rest, **sequentially, one page at a time** | **No**, including results from before the unlock | A5 rule 7: the sweep is complete only when every watched notebook is baselined. Notebooks never baselined in the epoch answer nothing | Per notebook, as mode 2 | None per notebook until its baseline commits |
| 5 | **Unknown or incomplete coverage** | Change detection `unknown` (missing metadata); page count ≠ `expectedPages`; a page that cannot be parsed or compared (digest null); restart with no persisted coverage state; recognizer or model version changed; epoch mismatch; dirty-set state lost | Treated as **mode 2** (full, fresh) for that notebook | **No** | As mode 2 | As mode 2. If the **export** itself is incomplete: no answers, retry. Lock still applied | None until mode 2 commits |

**Invariants across all modes (regression requirements, §7):**
- Lock precedence first: lock state is checked **before** any recognition work, and a lock applied during processing wins (A2's existing `stillUnlocked`/epoch checks).
- Exam lock: no handwritten unlock, ever.
- A page is never "covered" by inference. It is covered by a fresh result in this epoch (modes 2–5), or by an unchanged digest **and** a fresh baseline in this epoch (mode 1).

## 3. Page streaming and bounded accumulation (resource design)

The baseline must see every page. It does **not** need to hold every page at once.

| Design element | Today | Proposed | Bound |
|---|---|---|---|
| Export | Whole notebook array, stroke objects | **One page at a time** (dense-notebook proposal P3): fetch or parse page *i*, recognize, summarize, drop | 1 page in flight (≤ 7 MB dense as objects [M]; ≤ 1.5 MB packed [M]) |
| What the engine accumulates per page | Strokes and the full result | A **page summary**: command candidates with their stroke-derived identities and claims, occupied cells, and the recognized blocks needed for context (≤ the A2 context limits) | ≤ 16 KB per page [E] → 200 pages ≤ 3.2 MB |
| Batch commit | `processBatch({pages: all})` | **Streaming baseline API** (proposal C7-E1, via A5 to A2): `begin(notebook, epoch, expectedPages)`, `addPage(summary)`, `commit()`. `commit` refuses unless the count equals `expectedPages`, indexes are unique, there are no failures, the epoch is unchanged and every summary is marked fresh | Fail closed by construction |
| Queue | None (sequential loop) | **Bounded queue of 1–2 pages** between export and recognizer. Backpressure: the next page is not fetched until a slot is free | No unbounded growth |
| Cancellation | Signal checked between pages | The same, plus the recognizer helper's own per-request timeouts (A2 `HELPER_LIMITS` 1–60 s) | A cancelled baseline counts as incomplete (never committed) |

**Why this is security-neutral:**
- Completeness is enforced at `commit()` exactly as today, by counting what was really recognized.
- The engine still sees every page's claims before any answer.
- Only the raw strokes and page images are released earlier.

**Agent 6 must confirm** that the page summary contains everything the engine's claim logic needs. Today `processBatch` reads the strokes for `commandIdentities`, `strokeClaimId` and `strokesInBox`. The summary would carry the **outputs** of those functions, computed per page.

## 4. Mode 1 cache rules (the only cache use permitted)

- **Key:**
  - the page content digest: the same 128-bit or SHA-256 digest as change detection (dense-notebook proposal P1);
  - the recognizer id and model version;
  - an options digest (scale, thresholds).

  Any component differs: miss.
- **Validity:** used only when (a) this notebook has a committed baseline **in the current epoch**, (b) the page digest is unchanged since that baseline, and (c) the entry was **created in the current epoch**.
- **Never used:**
  - in modes 2–5;
  - for the changed page that carries the new command;
  - for any command decision about `UNLOCK AI` or `LOCK AI`. Command lines are always freshly recognized, which is cheap: 1–3 short lines [E].
- **Storage default: in memory only.**
  - It is bounded (≤ 2,000 pages and ≤ 32 MB, LRU) and lost on restart. A restart is then mode 5 anyway.
  - This avoids storing recognized notebook text at rest.
  - A persisted cache in the `recognition` namespace would need Agent 6 privacy approval, deletion on notebook removal, retention limits, and the integrity envelope from the stability-and-recovery document (finding S-3).
- **Cleared on:** lock or unlock (new epoch), recognizer change, notebook removal, memory pressure (L-levels).

## 5. Expected effect [E], to be confirmed by the §6 protocol

| Situation | Today | Proposed |
|---|---|---|
| ANSWER on page 18 of a 20-page notebook, same epoch | 20 × r (20–40 s) | changed page + ≤ 2 context pages, from cache: ≈ 1–3 × r (2–6 s) |
| After unlock, 3 notebooks × 20 pages | 60 × r, all in memory | 60 × r (**unchanged, mandatory**), memory ≈ 1 page. The PC app shows progress *k*/60 |
| 60-page dense notebook, any mode | All strokes held (≈ 400 MB as objects [M]) | ≈ 1 page in flight + summaries (≈ 10 MB [E]) |
| Recognition failure on one page, same epoch | Whole notebook re-recognized next event | Dirty page only |

**Mode 2 cost stays unchanged** because the security requirement demands it. The proposal reduces only its memory, not its time. To keep the time acceptable:
- recognize pages sequentially with a single loaded recognizer, then unload before the LLM (architecture §M);
- show progress on the PC;
- let the owner limit the watched notebooks.

## 6. Measurements needed (synthetic in the cloud now; laptop only with approval, through ChatGPT)

- **Cloud, possible now:** time and memory of streaming vs whole-batch baselines with A2's synthetic recognizer, using the `resilience/a2pipe.ts` wiring extended to N pages. This only becomes meaningful once A2 offers a streaming baseline API. Until then the dense-notebook numbers (d05 vs d02) are the proxy.
- **Laptop (protocol in [P72-RECOGNITION-RESOURCE-PROTOCOL.md](P72-RECOGNITION-RESOURCE-PROTOCOL.md)):** *r* per page and per command line, which turns the §5 estimates into measurements.

## 7. Regression requirements (owners A2 and A6; tests by A9; Agent 7 measures resources)

1. An `ANSWER` written while locked is never answered after unlock, under every failure combination in modes 2–5: page failure, cancellation, export short by one page, restart mid-baseline, recognizer version change mid-baseline.
2. A baseline commit with any page result that is not fresh in the epoch (cache, earlier epoch, other recognizer version) is **refused**.
3. Mode 1 with a cached context page answers identically to a run with fresh recognition on the same synthetic notebook. Output digest equality, as in `compare.ts`.
4. `LOCK AI` is applied during an incomplete baseline (A5 rule 1).
5. Resources:
   - baseline peak memory independent of page count within ±10 %, from 5 to 60 pages (synthetic);
   - accumulation ≤ 16 KB per page;
   - queue ≤ 2 pages;
   - C-13 and C-14 still pass with the streaming path.
6. A dirty page is retried, its commands are answered exactly once after it is recognized, and it never blocks other notebooks.

## 8. Contract items for Agent 5 (proposals, not decisions)

| Id | Proposal | Needed by |
|---|---|---|
| C7-E1 | Streaming baseline: `begin`, `addPage(summary)`, `commit` with fail-closed completeness | Mode 2 memory bound |
| C7-E2 | Page results carry provenance: `{ epoch, recognizerVersion, fresh: boolean }`. The engine checks it at commit | Rule 2 enforceable in code, not by convention |
| C7-E3 | `ChangeEvent.reason` and `expectedPages`: already proposed by A5 (SHARED-CONTRACT-PROPOSAL items 3 and 5); Agent 7 supports them | Mode 5 detection |
| C7-E4 | Per-page export (`pageCount` plus `exportPage(i)`, or an async iterable) | Streaming (dense-notebook P3) |
