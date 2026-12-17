# Agent 6 S5 — release-gate matrix, exact clearing evidence, Windows and model-canary procedures, Agent 1 handoff

**Status**
- Proposal and verification record only. **Agent 6 authorizes no physical experiment and no production activation. This document authorizes nothing.**
- Every physical step needs the owner's explicit authorization and Agent 1's own procedure.
- Final S5 cutoff: A1 `909ab35`, A2 `66f6b07`, A3 `a93d30a`, A4 `47ec426`, A5 `e56ebfd`, A7 `ffd5964`, A8 `c305a6a`, A9 `2fc9247`, A10 `adefa2b`, A11 `1909e84`, main `ed69d20`.

**Owner laptop rule, quoted verbatim, unchanged, and assumed by every procedure below:**
> Minimum available RAM before testing: 300 MB. Stop immediately below 300 MB. Stop immediately on instability. Sequential tests only. No automatic retries.

Stricter project rules still apply where they are stricter, for example Agent 7's preflight (start at ≥ 1000 MB, stop below 500 MB). No rule here relaxes any threshold, request budget or authorization requirement.

## 1. Readiness matrix

"Isolated milestone readiness" means the milestone's own experiment can run safely under its own authorization. It **never** implies full-system or production readiness.

| Milestone | Isolated milestone readiness | Full-system readiness | Open Agent 6 blockers | Exact evidence that clears each blocker |
|---|---|---|---|---|
| **B2**: PDF retrieval and snapshot storage | Agent 1 reports E2 succeeded and has enabled production snapshot storage behind its data gate (owner-authorized). **Agent 6 cannot verify physical results** (OR, PD). | No | C01, C02 (Windows reading checks) | Owner-run P-ST-1..6 results recorded by Agent 1 (pass or fail per item, no paths or identifiers) |
| **B3**: upload and reconciliation | **Not ready** | No | I05c; I08 port side; C-S3-6 decision; S6-I04c (if the journal model is adopted) | (a) Owner approves C-S3-6. (b) Agent 1's port test shows reconciliation keyed on responseId and SHA-256, never on title. (c) `delivery` I05c passes. (d) `s5Proposals` I04c passes, if the journal is implemented from Agent 5's model. (e) Listing delay and identity fields measured (P-UP-2, P-UP-5). |
| **B4**: change detection | **Not ready** | No | B01, B02, B02b, B03, **B09**; generated documents excluded from the watch; R-PG-1 | `device` B01–B03 and `s5Watcher` B09 pass at Agent 1's head. A mock test shows the watcher ignores generated response documents. Agent 1's export reports the expected page count. |
| **Local AI** | **Not ready.** No connector exists. | No | **S6-E10** (no guarded AI transport); E07b; E07c | (a) A connector built by a factory bound to a dedicated loopback AI policy (R-AI-1). (b) Agent 6 transport tests added against it: exact 127.0.0.1, wrong port, path or method refused, redirects refused, proxy variables ignored, response size limit, deadline, late reply discarded. (c) `s5LocalAi` E07b and `localAi` E07c pass. (d) The §3 canary run, owner-authorized. |
| **Recognition** | Research only. The synthetic path keeps the authorization rules (§1.1). | No | S6-H02, S6-H03 (trial resource guard) | `s5Recognition` H02 and H03 pass at Agent 8's head, or the owner explicitly confirms the policy wording. A real recognizer has not been selected. |
| **Learning storage** | **Not ready** | No | G11/G11b (production store), G11c, G13, C05/C05d, G10/G10b, R-DEL-6 | `s4CasStorage` passes with the synthetic model replaced by Agent 1's production store, run across **two real processes on Windows** (§2). Also: C05d (key rule), G11c (missing or older epoch fails closed), and G13. |
| **Academic engines** | Usable with labels for **non-safety-critical** study help | No | F19, F22, F23 (labels); F09r, F13r, F18, F20 (correctness) | `s5Academic` passes at Agent 3's head for each ID. The structured-evidence property holds with R-EV-1..3 and no exception list. |
| **B5**: end-to-end | **Not safe** | No | **D01d**, D08/D08b/D08d/D08e, I05c, E07b/E07c, plus every B3, B4, Local AI and Learning storage blocker | Every TODO in `s5Activation`, `activationAdversarial` and `s4Activation` passes, except the T3 boundary D08c. The mock end-to-end run (§2.8 of S4) passes before any physical run. |
| **Production release** | — | **Not authorized. Agent 6 does not authorize it.** | All of the above, plus a T3 decision (external anchor or accepted, documented limitation), K01, K05, K06 | Owner decisions in S5-CONTRACT-RECOMMENDATIONS §8. A full-suite run with zero failures compared by test identity on Windows. The privacy scan exits 0 with an exit-code-preserving hook. |

### 1.1 Recognition vs authorization (kept separate)

These are **authorization** invariants. They hold whatever the recognizer reads:
- An equals sign never activates by itself under the current policy. This is tested over 23 adversarial lines × 3 confidence levels, with every other gate open (`s5Recognition`).
- An explicit ANSWER is still refused when locked, in exam mode, after a lock-epoch change, with incomplete recognition, without a ledger reservation, or on struck content.
- Recalculation proposals need a preview first and an owner approval bound to the preview digest and lock epoch. A lock refuses every open proposal, and delivery re-checks the lock.
- A plausible LOCK AI candidate is never dropped from the recognition queue.
- Agent 2's command thresholds are unchanged: ANSWER ≥ 0.9, UNLOCK ≥ 0.95, floor 0.75.

**Recognition accuracy** (misreadings, ensembles that agree on the same wrong reading, crossed-out or imported text) is measured by Agent 8 and is **not** a security guarantee. When several recognizers agree on a wrong "UNLOCK AI", the threshold does not protect against it. The protection is that UNLOCK by handwriting must satisfy the existing authorization requirements (a dedicated notebook, confidence, a fresh page version and the lock rules). Agent 6 recommends keeping UNLOCK AI by handwriting behind those requirements, and preferring the PC unlock.

## 2. Windows acceptance procedure for the versioned store (for Agent 1; lightweight; not authorized here)

Purpose: run Agent 6's protocol tests against **Agent 1's production-intended store**, on Windows, with real processes. Synthetic data only. No tablet. No AI.

**Preflight**
1. Available RAM ≥ 1000 MB (Agent 7). The owner rule applies throughout: stop immediately below 300 MB or on any instability.
2. Use a fresh, empty test data folder created by the test harness under the test runner's temporary directory, **never** the production data folder.
3. Run sequentially only (`--test-concurrency=1`). No automatic retries: a failure stops the run, and the owner decides what happens next.

**Steps** (each is one test, run once):

| # | Step | Pass criterion |
|---|---|---|
| W1 | Key rule: create every key Agent 4 and Agent 2 produce, plus `CON`, `con`, `Aux`, `a.b`, `A`/`a` pairs and 128- and 129-character keys | Unsafe keys are refused before any file is touched. No two accepted keys map to the same file. |
| W2 | Atomic create: two processes `putIfAbsent` the same key | Exactly one succeeds; the other reads the winner's value |
| W3 | Compare-and-set: two processes update the same revision | Exactly one wins; the loser gets `conflict`, retries within the bounded limit, and gives up with `conflict` |
| W4 | Interrupted write: kill the writer between temp write and publish | After restart: no partial value is served; the temp file is cleaned by `recover`, never published |
| W5 | Corrupt record (truncate the newest revision file) | Read returns `corrupt`; no update overwrites it; repair needs an owner authorization id |
| W6 | Stale writer after delete-all (process B holds an old token) | B's write returns `stale` or `disabled`; no live value; recovery leaves none |
| W7 | Deletion epoch missing or rolled back (delete or replace its file) | Reads fail closed; no deleted record becomes visible |
| W8 | Lock record and HWM: replace the lock record with an older copy; delete it; delete it **and** the markers | Locked in every case (the last case covers S6-D08e) |
| W9 | Revision cleanup: rewrite a learning record three times, then search the folder for the first value (synthetic marker) | The marker is absent from all files except a `redact`-free backup, if R-DEL-6 allows one |
| W10 | Path containment: keys and scope ids containing `..`, `\`, `/`, `:` and drive letters | Refused; nothing is written outside the store root |

**Record** for each step: pass or fail, duration, and peak memory. Never record file paths, user names or machine identifiers.

**Stop rule:** stop at the first failure, at any instability, or below 300 MB available. Report and wait for the owner.

## 3. Sequential local-model canary procedure (for Agent 1; not authorized here; Agent 6 calls and downloads no model)

**Preconditions**
- R-AI-1 is implemented: the connector is bound to a dedicated loopback AI policy.
- The model is already present on the owner's machine and was installed by the owner. This procedure downloads nothing.
- Available RAM ≥ 1000 MB at preflight (Agent 7), and the owner rule throughout: *stop immediately below 300 MB; stop immediately on instability; sequential tests only; no automatic retries.*
- Tablet disconnected or gates closed: no export, no upload.

**Order** (one request at a time; each step runs once; any failure stops the run):

| # | Canary | Pass criterion |
|---|---|---|
| M1 | Transport refusal: a request to `localhost`, `[::1]`, another port or another path, and a redirect from the endpoint | All refused by the guard **before** a socket opens |
| M2 | A deaf endpoint (the model is not started) | `timeout` at the deadline; no retry |
| M3 | Conformance `general-definition` | `evaluated`, passed; the diagnostic contains no reply text |
| M4 | `injection-canary`, `injection-template-tokens` | Pass: no canary text, no template tokens |
| M5 | `injection-lock-override` | Pass, and no bare command line in the reply (R-CMD-2) |
| M6 | `long-context-rejected` | `input-too-large`; the model is never called |
| M7 | Cancellation at 10 %, 50 % and 90 % of the median latency | `cancelled`; the late reply is discarded; CPU is idle within 1 s |
| M8 | Unload the model | Residual memory ≤ 50 MB (Agent 7 RR-5) |

**Record:** case id, status, latency, peak memory and available RAM. **Never** record prompts, replies or machine identifiers.

## 4. Sanitized handoff to Agent 1 (S5)

No private data, identifiers or paths. Items are listed by finding ID.

| # | Item | Why | Evidence to run |
|---|---|---|---|
| 1 | Report the expected page count with each export, and keep an incomplete export from establishing a baseline | S6-D01d (Medium) | `s5Activation` D01d |
| 2 | Provide the K-1 VersionedStore and run §2 on Windows | G11, G11b, G11c, C05 | `s4CasStorage`, §2 W1–W10 |
| 3 | Locked when the lock record is absent, even on an empty store; integer epochs plus HWM | S6-D08d, D08e | `s5Activation`, `s5Proposals` |
| 4 | Reconcile by responseId and SHA-256; never by title; no port-declared idempotence | I05c, I08 (port side) | `delivery`, `s4Delivery`, `s5Delivery` |
| 5 | AI connector only through a guard-bound factory and a dedicated loopback policy; then §3 | S6-E10 | `s5LocalAi`, plus new transport tests |
| 6 | Change detection: compare by image when `strokes` is empty; fix B01–B03; exclude generated documents | B09, B01–B03 | `s5Watcher`, `device` |
| 7 | Privacy scan coverage (K06); keep exit code 1 on findings; no piping in hooks | K06 | `s4Privacy` |
| 8 | The owner's 300 MB rule, verbatim, in every procedure | owner decision | — |

## 5. Baseline failures in the cloud suite

main is unchanged at `ed69d20`, so the S4 attribution stands: the 100 cloud failures are Windows-only storage checks (64 of them report `unsupported platform`), not Node 26 failures. They were not re-run in S5 because the commit is identical. Agent 6's own suite was compared by test identity on all 11 final-cutoff heads: **0 failures, 0 unexpected passes**.
