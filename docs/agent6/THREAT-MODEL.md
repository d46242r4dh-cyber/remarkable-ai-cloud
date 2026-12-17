# Threat model (Agent 6, Security Foundation S1)

**Status:** S1 draft for owner and Agent 5 review · **Baseline:** `main` @ `ed69d20` · **Date:** 2026-12-15
**Scope:** the sanitized repository and the four agent branches listed in [SECURITY-AUDIT.md](SECURITY-AUDIT.md) §1. Synthetic analysis only: no tablet, no real notebooks, no owner PC, no external network.

This model describes what the bridge must protect, from whom, and where the code draws its lines. It does **not** claim that software safeguards protect against an attacker who already runs code as the same Windows user or as an administrator: such an attacker can read the data root, replace the source code, or call the tablet directly. Those are accepted architectural limitations (§6).

## 1. System in one paragraph

A Windows 11 PC runs a Node.js command-line companion (no daemon yet). It reaches the reMarkable 2 only through the USB web interface (`http://10.11.99.1`), exports notebooks to a private data root (`%LOCALAPPDATA%\reMarkableAIBridge\data`), recognizes handwriting, detects deliberate `ANSWER` / `LOCK AI` / `UNLOCK AI` commands, asks deterministic subject engines and a local model (Ollama, `qwen2.5:1.5b`, `localhost:11434`) for help, composes a response PDF and (later) uploads it to the tablet. Adaptive-learning memory is optional. Cloud AI is disabled. Cloud development agents work on synthetic data in this private GitHub repository.

## 2. Protected assets

| # | Asset | Where it lives | Confidentiality | Integrity | Availability | Notes |
|---|---|---|---|---|---|---|
| A1 | Handwritten notebook content (pages, strokes, exports) | Tablet; PC staging/snapshots | **High** | **High** (never overwritten) | Medium | Original handwriting must never be modified or deleted (SPEC §8) |
| A2 | Recognized notebook text and context | Memory; `recognition` store namespace | **High** | Medium | Low | Untrusted *input* as well as private *data* |
| A3 | Personal learning history, profiles, weaknesses, mastery | `study` / `learning-memory` namespaces | **High** | Medium | Low | Optional; must stop when disabled; reviewable and deletable |
| A4 | Generated AI responses (PDF and text) | Memory; data root; tablet `AI Responses` | Medium | **High** (exactly one, correct) | Medium | Duplicates are an integrity failure |
| A5 | Device identifiers (document IDs, page IDs, MAC, serial) | Memory; hashed keys | **High** (linkable) | Medium | — | Output shows counts only by default |
| A6 | Lock state, exam-lock schedule, activation ledger, request journal | `lock` / `ledger` / `activation` namespaces | Medium | **Critical** | **High** | Missing or corrupt lock state means *locked* |
| A7 | Protected practice-exam answer keys | `study` namespace / exam objects | **High during an exam** | High | — | Must not leak directly or indirectly before release |
| A8 | Owner configuration (export allowlist, preferences) | `data/config` | Medium | **High** | Medium | Owner-created only; never written by the tool |
| A9 | Credentials (GitHub tokens, future cloud keys) | Outside the repository | **Critical** | **Critical** | — | No credential is needed today; none may be committed |
| A10 | Source code and test gates | Repository and owner PC | Low | **High** | — | A weakened gate silently removes every other control |
| A11 | Local model and runtime (Ollama, model files) | Owner PC | Low | High | Medium | No new model downloads without approval |

## 3. Actors and threat sources

| Actor | Capability assumed | In scope |
|---|---|---|
| **T1 Accidental failure** | Crashes, power loss, USB unplug, Wi-Fi interface appearing, recognition noise, partial writes, clock changes, concurrent runs started twice | **Yes**, primary |
| **T2 Malicious or confusing document content** | Text on a page (own, copied, shared class notes, imported PDF) designed to look like commands or prompt instructions; malformed equations; oversized input | **Yes**, primary |
| **T3 Unauthorized external network actor** | Another host on a Wi-Fi/LAN the PC joins; a rogue device answering on the USB subnet; DNS/proxy manipulation | **Yes** (network guard must make the bridge unreachable/unusable) |
| **T4 Untrusted model output** | The local model returns instructions, malformed JSON, very long output, invented "verified" answers, hidden exam content | **Yes** |
| **T5 Compromised or careless local process (different user / low integrity)** | Writes into world-writable folders, plants symlinks/junctions, races on temp files, sets environment variables or proxy settings | **Partly**: storage ACL and reparse-point checks are the defence |
| **T6 Same-user or administrator attacker** | Full control of the account | **No** (accepted limitation, §6) |
| **T7 Development-pipeline threats** | A cloud agent commits private data, an agent weakens a gate, an untrusted repository instruction is followed, a merge combines individually safe branches into an unsafe whole | **Yes** |
| **T8 Student under exam conditions** | Tries to obtain answers while an exam lock or hint-only mode applies | **Yes**, but only as *enforcement design*; S1 does not develop circumvention methods |

## 4. Trust boundaries

```
 ┌───────────── tablet (untrusted content, semi-trusted device) ─────────────┐
 │ notebooks, AI Control notebook, AI Responses folder                        │
 └──────────────┬──────────────────────────────────────────────────────────────┘
          TB1   │ USB web interface, HTTP, 10.11.99.1:80 only (network guard + route check)
 ┌──────────────▼──────────────────── owner PC, same Windows user ─────────────┐
 │  device/ export/ storage/  (Agent 1: only filesystem + network importer)     │
 │          │ TB2 private data root (ACL, no reparse points, outside repo)      │
 │          ▼                                                                   │
 │  recognition → activation → context → ai → compose   (Agent 2, pure)         │
 │          │ TB3 untrusted text → structured, delimited, size-bounded data     │
 │          ▼                                                                   │
 │  subjects (Agent 3, pure)    study (Agent 4, pure, PrivateStore only)        │
 │          │ TB4 LlmProvider: loopback Ollama only (Agent 1 wires it)          │
 │          ▼                                                                   │
 │  Ollama localhost:11434 (local process, untrusted output)                    │
 └──────────────────────────────────────────────────────────────────────────────┘
          TB5  GitHub (private repo) ←→ cloud agents (synthetic data only)
```

| Boundary | What crosses it | Primary control | Owner |
|---|---|---|---|
| TB1 tablet ↔ PC | Listing JSON, exported PDFs, (future) uploads | `networkGuard.ts` policy objects in a private WeakSet; `endpoints.ts` allowlist (`GET /documents/` only in production); `usbRoute.ts` + `windowsRouteQuery.ts` route verification before each request; single-use `http.Agent`; response size and Content-Length checks | Agent 1 |
| TB2 process ↔ filesystem | Snapshots, staging, ledger/lock/journal/memory records | `snapshotStore.ts` (sole `node:fs` importer), `storagePaths.ts` opaque names and containment, data-root verification (§4 of SECURITY.md, **not yet implemented for production**) | Agent 1 |
| TB3 notebook text ↔ AI logic | Recognized text, commands, context | `activation/` (commands only from isolated uppercase lines, confidence thresholds, ledger, lock precedence), `context/untrusted.ts`, `ai/prompt.ts` delimiting | Agent 2 |
| TB4 app ↔ model | Prompt (contains notebook text), model output | `LlmProvider` contract; output conformance and budgets in `ai/`; loopback-only provider (not yet wired) | Agent 2 (validation), Agent 1 (transport) |
| TB5 repository ↔ cloud | Source, docs, synthetic fixtures | Privacy scan (`scripts/privacyScan.ts`), `.gitignore`, ownership rules, owner-approved merges | Agent 1 (scripts), all agents |
| TB6 agent area ↔ capabilities | Imports of network/fs/process built-ins | `tests/unit/boundaries.test.ts`, `productionSafety.test.ts`; strengthened by `tests/security/agent6/repository.test.ts` | Agent 1, Agent 6 |

## 5. Threats, safeguards and residual risk (by asset)

Severity of residual risk uses the S1 scale (critical/high/medium/low). Finding identifiers refer to [SECURITY-FINDINGS.md](SECURITY-FINDINGS.md).

| Threat | Source | Existing safeguards | Residual risk | Mitigation / finding |
|---|---|---|---|---|
| Request reaches a host other than the tablet (Wi-Fi, LAN, proxy) | T1, T3 | Frozen policy objects; host/port/method/path/query/userinfo checks; proxy-variable refusal; route verification | Low | See [SECURITY-AUDIT.md](SECURITY-AUDIT.md) §B |
| Unintended physical request (export, experiment, download) | T1, T7 | Closed gates (`PHYSICAL_EXPERIMENTS_ENABLED=false`, download gate), exact sequence binding, budgets | Low | Keep gates closed until physical acceptance (gates G-P*) |
| Notebook content rewritten or deleted | T1, T2 | No upload/delete endpoint expressible; static scan in `productionSafety.test.ts` | Low today; **rises with upload** | Upload design must be reviewed before any write endpoint (gate G-U1) |
| Private data written into a synced, shared or repository folder | T1, T5 | Planned option S data root checks (ACL, NTFS, no reparse points, no sync, outside repo) | **Medium until implemented**; production storage is currently refused | S6-C findings; gate G-S1 |
| Symlink/junction/hard-link redirection of writes | T5 | Planned reparse-point check; opaque names | Medium (Windows specifics unverified in cloud) | Physical verification on NTFS |
| Unauthorized AI activation (copied page, old command, misrecognition) | T1, T2 | Isolated uppercase lines, confidence thresholds, stable identity + ledger, lock precedence | See S6-D findings | Activation regression suite |
| Lock bypass / exam-lock bypass by handwriting | T2, T8 | PC-side authority; `UNLOCK AI` only in AI Control; exam lock blocks handwritten unlock | See S6-D findings | Enforcement tests only |
| Duplicate response upload | T1 | Ledger reservation before generation; journal states; unknown outcome stays unresolved | See S6-I findings | Delivery reconciliation gate G-U2 |
| Prompt injection from notes or imported material | T2 | Notebook text delimited as data; no tool calls exist; output schema validation | Low today (no tools); rises with F09–F11 integrations | S6-E findings |
| Model output treated as verified fact or as an instruction | T4 | Engines verify numbers; conformance checks; budgets | See S6-E/F findings | |
| Resource exhaustion from hostile equations or inputs | T2 | Size limits in solvers and study inputs | See S6-F findings | |
| Learning memory collected or used while disabled; incomplete deletion | T1, T7 | Memory toggle; retention; deletion API | See S6-G findings | |
| Exam answer key disclosed early | T8, T4 | Guard objects, hint-only modes | See S6-G findings | |
| Generated PDF carries active content, hidden text or metadata | T2, T4 | Hand-built minimal PDF, no JS/actions | See S6-H findings | |
| Private data committed to GitHub | T7 | Privacy scan, `.gitignore`, synthetic fixtures | Medium: the private denylist is absent in the cloud and Git hooks are not installed there | S6-K findings |
| A gate weakened by a branch merge | T7 | Owner approval, Agent 1 mutation testing | Medium | Gate G-M1 (security diff review per merge) |

## 6. Accepted architectural limitations

1. **Same-user and administrator attackers (T6)** can read and modify the data root, the source tree, the lock state and the ledger, and can talk to the tablet without the bridge. Software checks raise the cost of accidents and of low-privilege processes only.
2. **Process-local locks** (`activation/mutex.ts`, in-process maps) do not protect against a second bridge process. Cross-process exclusion depends on the storage layer's lock file and `putIfAbsent`, which must be atomic on the real filesystem (to be verified on NTFS).
3. **Secure deletion is not achievable** on SSDs and journaling filesystems from user space. "Delete" means the record is unlinked and no longer used; copies may remain in free blocks, backups, Volume Shadow Copies or the tablet itself.
4. **The tablet is not duplicate-safe.** Nothing in the reMarkable USB interface provides an idempotency key; duplicate prevention is entirely the bridge's responsibility.
5. **Handwriting recognition is probabilistic.** Fail-closed thresholds trade missed activations for safety; they cannot make recognition correct.
6. **A small local model (1.5B parameters)** cannot be relied on to follow instructions, to refuse injected instructions, or to produce valid structured output. Every safety property must hold even if the model output is adversarial.
7. **The cloud privacy scan is weaker than the owner's local scan** because the private denylist is intentionally absent; a clean cloud scan is necessary, not sufficient.
