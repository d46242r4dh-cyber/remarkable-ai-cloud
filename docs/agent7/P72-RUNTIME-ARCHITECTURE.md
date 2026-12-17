# P7.2 Part M: revised runtime resource architecture

> **P7.3 update (resource policy):** the general 1,000 MB start / 500 MB stop thresholds quoted below are **superseded** by the owner's general policy: ≥ 300 MB available before testing, 30 s stability observation, stop below 300 MB or on instability, sequential, one model at a time, no automatic retries, settled paging. A workload must also fit its own declared peak. See [P73-REFRESH-AND-POLICY.md](P73-REFRESH-AND-POLICY.md) §3. The text below is kept as the P7.2 record.

Agent 7, P7.2 checkpoint 6. This revises `PERFORMANCE-ARCHITECTURE.md` and `LOW-MEMORY-STRATEGY.md` with P7.2 evidence. It is a **proposal**:
- the runtime belongs to Agent 1;
- pipeline and response lifecycle to Agent 2;
- engines to Agents 3 and 4;
- contracts to Agent 5;
- security to Agent 6;
- user-facing wording to Agent 10.

## 0. Invariants (no part of this architecture may weaken them)

1. **Lock precedence and fail-closed activation.** The lock state is checked before any recognition. When locked, only the AI Control notebook is examined, and only for `UNLOCK AI`. Exam lock admits no handwritten unlock.
2. **Complete baselines.** Every stroke is covered by the baseline (S6-D02). Cached recognition never establishes a new unlock baseline (`P72-STAGED-RECOGNITION.md`).
3. **One response per command** (ledger). Never duplicate, never answer stale.
4. **Learning memory off by default; zero writes while off.** Deleted learning data is never restored by a stale writer.
5. **Cloud AI disabled.** No fallback sends anything off the machine.
6. **Explicit user authorization for every response.** No fallback creates a response the user did not request with `ANSWER`.

**No fallback in §6 may bypass any of these.** A fallback may *reduce* what is produced (deterministic answer, defer, stop). It may never widen what is processed or authorized.

## 1. Sequential processing with one admission gate

```
watch ──► detect ──► [mutex] ─► lock check ─► S1 command candidates ─► ledger reserve
                                  │                                         │
                                  └─ (locked: only AI Control / UNLOCK AI)  ▼
                      recognition (staged, page-at-a-time) ─► context ─► engines (deadline) ─► LLM (admitted) ─► PDF ─► deliver
```

- **One request at a time** (the existing request mutex). Background jobs (§7) run only when the mutex is free, and yield to it.
- **One heavy resident component at a time:**
  - recognizer, *or* LLM, *or* embedder;
  - co-residency only if L5 shows that ≥ 1,000 MB stays available (unchanged rule);
  - admission before each heavy stage: estimate + 1,000 MB ≤ available, else the ladder in §6.

## 2. Bounded queues and backpressure

| Queue | Bound [T] | When full |
|---|---|---|
| Detected commands awaiting the mutex | 8 per notebook, 32 total | keep the newest per page cell; older detections stay `detected` in the journal and are re-derived from the notebook. The ledger is never dropped |
| Pages awaiting recognition, within a request | the pages in the change set (staged: S1 candidates first) | stop recognition at the request deadline; answer with what is complete or defer (§6). **Never** reduce baseline coverage |
| Delivery retries | Agent 2's `maxAttempts`; pending set indexed (S-1 proposal) | `needs-owner` state |
| Background jobs | 1 running, ≤ 1,000 pages per batch | paused while any request runs; paused below the preflight thresholds |

Backpressure is applied **at detection** (poll interval ≥ 15 s; no extra exports), not by dropping authorized work.

## 3. Page streaming

**Change detection:**
- per-page digests (P1), never whole-notebook strings;
- page-at-a-time stream (P3, `streamDigests`): measured flat RSS 140–144 MB for 200 dense pages, against OOM at 60 today.

**Recognition:**
- staged (C7-E1…E4): command candidates first; full recognition only of pages the request needs;
- one page raster in memory at a time; rasters encoded with `Buffer`, not pure-JS base64 (H-1: 343 ms → 2.5 ms).

**Baseline establishment:**
- streams over pages with the same complete coverage;
- the per-stroke hash is made faster (exact SHA-256, 4.8×), never sampled.

## 4. Model lifecycle

| Event | Action |
|---|---|
| Before recognition, when the LLM is resident and memory is short | explicit unload (`keep_alive: 0`), then re-check admission (ladder level 1) |
| LLM admission | `num_ctx` sent explicitly (4,096 provisional); `num_predict` per Agent 2's profile; `OLLAMA_NUM_PARALLEL=1` (owner approval) |
| Between requests | bounded `keep_alive` chosen from L4 (I-2 reload cost vs I-9 idle cost) |
| Session end, or idle beyond `keep_alive` | the model unloads; verify VRAM returns to baseline (I-8) |

## 5. Cancellation and deadlines

1. **One request deadline** (W-13: abandon at 180 s), split into per-stage budgets (LATENCY-BUDGET).
2. **Engines:**
   - a caller deadline enforced inside `Budget.spend` (F-1), because a timer-based `AbortSignal` cannot fire while a synchronous engine runs;
   - every poll gap ≤ 10 ms (F-2).
3. **Hard stop as a safety net:**
   - the engine runs in a persistent worker;
   - `terminate()` + respawn if the deadline is missed by more than 250 ms (F-3; measured ≤ 7 ms to stop; ≈ 110 ms respawn).
4. **LLM:** abort the HTTP request (Agent 1's provider must honour the signal; S-4). The chatbot timer is cleared when the call settles.
5. **Recognizer helper:** kill the process tree on abort (W-15: exit ≤ 2 s).
6. **What a cancelled request produces:** no partial upload; the ledger entry stays consistent (Agent 2's lifecycle); nothing is delivered after the deadline.
   - A `Promise.race` timeout is **not** evidence that work stopped (C-6 evidence).

## 6. Memory checks and the low-memory ladder (revised)

| Level | Trigger | Action | User-facing effect |
|---|---|---|---|
| 0 Normal | admission passes | full pipeline | none |
| 1 Unload idle model | estimate + 1,000 MB > available before recognition | unload the LLM; re-check once | slower (cold load later) |
| 2 Smaller or CPU tier | GPU OOM, or VRAM unavailable | only a tier the **owner configured**; response labelled with the model used | label (Agent 10 wording) |
| 3 Deterministic answer without an AI explanation | the LLM cannot be admitted **and** an engine fully solves the question | deliver the verified engine result with an explicit notice that the explanation is unavailable because of low memory | **changes what the user receives.** Proposal only: needs Agent 2 and owner approval, and Agent 10 wording. Not enabled silently |
| 4 Defer | nothing can be admitted | journal stays `detected`; report on the PC; retry at the next idle check; still one response per command | delayed answer |
| 5 Stop | available < 500 MB at any point | cancel the running stage, release buffers and helpers, fail closed | error notice on the PC |

**Additions in P7.2:**
- memory checks run **between pages** in streaming stages, not only per stage;
- background jobs (§7) are the first thing paused, before level 1.

## 7. Caches, storage and background work limits

| Item | Limit [T] | Evidence |
|---|---|---|
| Page digests | 16 B per page persisted (P2) | dense research [M-model] |
| Recognition cache | only mode 1 (unchanged page, same recognizer version, unlocked). Never used for a new unlock baseline | `P72-STAGED-RECOGNITION.md` |
| Search index in the bridge process | ≤ 50 MB (≈ 620 k postings); beyond that, on disk | Part J [M] |
| Store values | per-namespace `maxValueBytes`. **64 KiB does not fit** current `study` and `learning-memory` records (299 KB scope, 722 KB deck) | Part G §4 [M] |
| Ledger | pending-index for delivery (S-1); terminal entries kept (not compacted) | CP2 [M] |
| Learning records | checksummed (S-3 closed for Agent 4; Agent 2 response records still open) | [M] |
| Background index update | ≤ 20 ms CPU per page; yields to requests; never during lock or exam mode | Part J §3 |

## 8. Recovery

- **Every failure class** (C-14, 11 classes) returns to baseline memory and handles in the cloud proxy [M].
- **Corrupt records:**
  - detected and refused, never silently overwritten;
  - recovery is explicit deletion by the user (Agent 4 path, measured in r10);
  - Agent 2's response record must reach the same standard (S-3).
- **Interrupted processing:** the journal and ledger are re-derived on restart; an interrupted baseline leaves no record and is re-established (Agent 2's `establish` writes last [R]).

## 9. Open decisions for owners

| Decision | Owners | Agent 7 input |
|---|---|---|
| Level 3 deterministic answer without explanation | A2, owner, A10 | proposal only |
| `maxValueBytes` per namespace | A5 with A1, A4, A6 | 64 KiB too small for `study` and `learning-memory` today |
| Caller deadline field for engines | A5, A3 | F-1 |
| Staged recognition contract (C7-E1…E4) | A5, A2, A6, A8 | CP3 |
| `keep_alive`, `num_ctx`, `OLLAMA_NUM_PARALLEL` | A1, owner | after L4 |
