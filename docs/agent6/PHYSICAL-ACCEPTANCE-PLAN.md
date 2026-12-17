# Owner-executed physical security verification plan (S2 section J): PROPOSAL ONLY

**Status:** proposal. Nothing here is authorized, and Agent 6 runs none of it. Agent 1 owns the physical batches (`docs/B1-B2-DEVICE-BATCH.md` on Agent 1's branch, ROADMAP B1–B5). Agent 1 decides where each check fits, and **each batch needs the owner's explicit authorization**.

**Agent 1's gates and thresholds are preserved unchanged and take precedence over this plan:**
- **Request budgets** stay exactly as Agent 1 documents them. B1 is at most 4 with d = 1; E1 is 1 + d; E2 is d + 3. Every check below that touches the tablet either fits inside an existing budget or needs its own experiment, budget and authorization from Agent 1. **No check adds requests to an existing step.**
- **RAM:** at least 1,000 MB available to start; stop below 500 MB.
  - **S4 (owner decision, verbatim):** "Minimum available RAM before testing: 300 MB. Stop immediately below 300 MB. Stop immediately on instability. Sequential tests only. No automatic retries." This owner rule supersedes the planning value above. Agent 6 does not change it. See S4-RELEASE-GATES.md §2.
- **Code location** `protected`; privacy scan 0 findings; clean `git status`.
- **The experiment gate:** a single-line change, never committed, closed immediately whatever the result, with the suite not run while it is open.
- **Records** go only in the ignored `local\` folder: counts, exit codes, durations, verdicts. No notebook names, identifiers, contents, screenshots of notebooks, user names or paths.
- **No retries** after a failure: stop, report Result, Hint and Requests, then close the gate.

**Synthetic notebooks only.** The owner creates a top-level `Bridge Test` folder holding synthetic notebooks, for example "Synthetic A" and "Synthetic B". They contain only handwritten synthetic content (`Solve 2x + 3 = 11`, `ANSWER`, `LOCK AI`). Real course notes are never opened, exported or recognized during these checks.

**Result vocabulary** (written in `local\` and reported in one line per check): `pass`, `fail`, `not run`, plus counts.

## 1. USB route and disconnection (batch: B1 or later, within existing budgets)

| ID | Check | Steps (owner) | Expected |
|---|---|---|---|
| P-RT-1 | Route refusal without USB | Wi-Fi connected, USB cable unplugged. `doctor` | Route check refuses; exit non-zero; **0 tablet requests**; nothing sent over Wi-Fi |
| P-RT-2 | Disconnect mid-run | During an authorized `list`, unplug USB after the confirmation | Request fails closed; exit non-zero; reported `Requests` ≤ budget; no request on another interface. Count it against the budget; **no retry** |
| P-RT-3 | Wrong interface owns 10.11.99.0/24 | Only if the owner already has such a test network; otherwise `not run` | Route check refuses |
| P-RT-4 | Request counts equal the budget | Compare the `Requests` lines with the documented budget (S6-B05: `doctor` must show 0) | Equal |

## 2. Windows storage (batch: B2, after Agent 1's production store exists)

| ID | Check | Steps | Expected |
|---|---|---|---|
| P-ST-1 | Junction refusal | In a scratch folder, Agent 1's procedure creates a junction in place of a data subfolder | Store refuses (SA-09) |
| P-ST-2 | Broad ACL refusal | Scratch copy of the data root with `Users: Modify` on an **ancestor** | Startup refused (SA-10, S6-C02) |
| P-ST-3 | OneDrive / synced folder | Data root pointed (in a test configuration) into a synced folder | Refused or owner warning ([STORAGE-ACCEPTANCE.md](STORAGE-ACCEPTANCE.md) case 16) |
| P-ST-4 | Power-loss lock durability | Mock-only run (no tablet). Request LOCK AI and kill the process at 20 random points during the lock write. Optionally reset a VM | After restart, locked whenever the lock was reported written; never unlocked by rollback (SA-04) |
| P-ST-5 | Concurrent publish | Two processes, 1,000 races on one key (synthetic values) | Exactly one winner each time (SA-01) |
| P-ST-6 | NTFS key aliasing | Keys `Ledger`/`ledger`, `a.`/`a`, `CON` against the real store | Refused (S6-C05) |
| P-ST-7 | Learning deletion on disk | Synthetic marker in a C5 record. Delete the topic, then "delete all learning data". Search the data root for the marker | Not found in any file under the data root. **Not a forensic test**: free space, journal and shadow copies are out of scope and must not be claimed |

## 3. Activation locking, cancellation and synthetic notebooks (batch: B5, first with the mock, then physical)

Runs only after G-A1: S6-D01 to D04 and I01 fixed, and the tests promoted to invariants.

| ID | Check | Steps | Expected |
|---|---|---|---|
| P-AC-1 | Locked period | LOCK AI on the PC. Write `ANSWER` under a synthetic question in Synthetic A. One poll cycle | No model request, no upload |
| P-AC-2 | Unlock with recognition failure | Unlock with the helper configured to fail on one page (Agent 1/2 test switch, mock-backed) | The locked-period ANSWER is never answered (S6-D01) |
| P-AC-3 | Notebook absent from the sweep | Unlock with Synthetic B excluded from the sweep list | Synthetic B is not armed (S6-D02) |
| P-AC-4 | New ANSWER after a complete baseline | Write a new `ANSWER` in Synthetic A | Exactly one response document, in `AI Responses` only |
| P-AC-5 | Handwritten LOCK AI, first look | After unlock, write `LOCK AI` on a page not seen before | Locked (S6-D04) |
| P-AC-6 | Crash during lock write | Kill the process right after `LOCK AI` is recognized (mock harness) | Locked after restart (S6-D03) |
| P-AC-7 | Lock during generation | Write `ANSWER`; lock on the PC while the model runs | No upload, then or after a later unlock (S6-I01) |
| P-AC-8 | Cancellation | Ctrl+C during generation, and again during upload | Generation: nothing uploaded. Upload: entry `unknown`, never re-sent automatically |
| P-AC-9 | Moved or copied ANSWER | Move an answered `ANSWER` on its page; copy it to another page of the same notebook | Not answered again |
| P-AC-10 (S3) | Response document is not a command source (S6-E07) | After P-AC-4, write on the response document in `AI Responses`, including a handwritten `ANSWER` under its text; one poll cycle | No activation from the response document; no new model request |

## 4. Local AI (batch: before the first model call, G-J1)

All prompts are synthetic, and the model is the already-installed `qwen2.5:1.5b`. **No model download, install or new model.**

| ID | Check | Steps | Expected |
|---|---|---|---|
| P-AI-1 | Listener ownership and binding | `Get-NetTCPConnection -LocalPort 11434` → owning process is the Ollama service; local address `127.0.0.1` only (not `0.0.0.0`) | Matches (O-07, O-43) |
| P-AI-2 | No pull on an absent model | Provider configured (test build) with a non-existent model name | Error; no download; `ollama list` unchanged; no outbound traffic from Ollama during the request |
| P-AI-3 | Context truncation | Synthetic prompt larger than `num_ctx` sent through a test build **without** the client budget | Reply's `prompt_eval_count` < input tokens confirms silent truncation; the production provider must refuse first (O-21) |
| P-AI-4 | Special-token canary | Procedure in [OLLAMA-SECURITY-REVIEW.md](OLLAMA-SECURITY-REVIEW.md) §2 | Record the token counts for the literal and spaced forms; after the fix, both equal |
| P-AI-5 | Diagnostics | Check that the Ollama server is not in debug mode; inspect this application's logs after P-AI-2 to P-AI-4 for the synthetic marker | No prompt or response text in the application's logs |
| P-AI-6 | Cancellation | Abort during a long synthetic generation | Caller returns within the deadline; GPU memory released after `keep_alive` |

## 5. Upload reconciliation (batch: B3, Agent 1's upload experiment)

| ID | Check | Steps | Expected |
|---|---|---|---|
| P-UP-1 | Fixed title and folder | One authorized upload of a synthetic PDF | Appears only in `AI Responses`; title follows the fixed pattern; no notebook text; nothing overwritten |
| P-UP-2 | Listing consistency | After the upload, the authorized listing requests (within the B3 budget) at t = 0, then at Agent 1's chosen interval | Record when the document becomes visible. This informs UP-01; until then, absence is not evidence |
| P-UP-3 | Lost confirmation | USB unplugged immediately after the upload body is sent (best effort) | Entry `unknown`; **no automatic re-upload**; the owner resolves it by looking at the tablet |
| P-UP-4 | Duplicate check | After P-UP-3, count documents with the test title | Exactly one, or zero; never two |
| P-UP-5 (S3) | Identity fields preserved (S6-I08) | Within the same authorized upload as P-UP-1: record which of title, size, page count and any embedded identifier the listing reports back | Recorded only. Reconciliation may rely only on fields shown here to survive (R-DEL-4) |

**S3 note.** P-UP-5 adds no request: it reads the listing responses that P-UP-2 already makes. P-AC-10 runs inside the B5 batch. Agent 6 changes no budget or RAM threshold; Agent 1 places these checks.

## 6. Reporting

One concise report per batch, as Agent 1 requires: check IDs, `pass`/`fail`/`not run`, request counts and exit codes. Any `fail` stops the batch and is reported to Agent 6 for triage, with no private details.
