# Security audit S1: overview, device communication and repository security (sections B and K)

**Agent:** 6, Chief Cybersecurity and Privacy Lead. **Branch:** `claude/gracious-ptolemy-diqzze`, based on `main` `ed69d20`.
**Write scope:** `docs/agent6/`, `tests/security/agent6/`. No production code, shared contract, configuration or other agent's file was modified. Nothing was merged. No pull request was opened.

## 1. Scope and method

| Tree | Branch | Commit(s) |
|---|---|---|
| main | `main` | `ed69d20b5e7b30c51cff6b55499d39675a03b780` (verified equal to the expected baseline) |
| Agent 1 | `agent1/b1-b2-preparation` | `9b552bf` (reported) → `84c5fc5` (current; adds the option S data root) |
| Agent 2 | `claude/hopeful-hypatia-airb3y` | `b50783f` (reported) → `b37fdb5` (reviewed) → `0a9aa26` (re-verified) |
| Agent 3 | `claude/gracious-franklin-mu1roc` | `8f90121` (reported) → `7526181` (reviewed) → `fd1e42a` (re-verified) |
| Agent 4 | `claude/cool-johnson-gv6yvt` | `6b21ae3` (reported) → `01bef9a` (reviewed) → `c2a773f` / `5f3840c` (re-verified) |
| Agent 5 | `claude/laughing-carson-w2zon4` | `31bfd31`: architecture audit and test strategy only; read to avoid duplicating contract-gap work |

**Method.**
- Code reading.
- Synthetic proof scripts, run outside the repository in a scratch directory and not committed.
- Pure-function and loopback-only checks.
- The full test suite on every branch.

**Not used:** the tablet, real notebooks, the owner's PC, credentials, external hosts, scanners or offensive tools.

**Area documents:**
- Threat model: [THREAT-MODEL.md](THREAT-MODEL.md).
- Activation and delivery: [ACTIVATION-SECURITY.md](ACTIVATION-SECURITY.md).
- Storage: [STORAGE-SECURITY.md](STORAGE-SECURITY.md).
- AI, science, PDF and Ollama: [AI-SECURITY.md](AI-SECURITY.md).
- Privacy: [PRIVACY-AUDIT.md](PRIVACY-AUDIT.md).
- Findings: [SECURITY-FINDINGS.md](SECURITY-FINDINGS.md).
- Tests: [SECURITY-REGRESSION-PLAN.md](SECURITY-REGRESSION-PLAN.md).
- Gates: [SECURITY-ACCEPTANCE-GATES.md](SECURITY-ACCEPTANCE-GATES.md).

## 2. Overall verdict

- **Device foundation (`main`):** strong. **No high or medium finding.** It is the most mature part of the system.
- **Activation and delivery (Agent 2):** sound architecture with **two high findings**. Both let a command written while locked activate after an unlock. There are also four medium findings about lock ordering, delivery epochs and hung providers.
- **Learning privacy (Agent 4):** good isolation and fail-closed settings, but **decks escape memory controls and deletion**, and retention is lazy.
- **Scientific engines (Agent 3):** resource-safe. Their main risk is **false confidence** (`verified: true` on wrong results).
- **Local AI (Ollama):** **not built**. All controls are requirements (gate G-J1).
- **Repository:** the boundary test has bypass gaps (S6-K01). A stricter invariant now covers them. The privacy scan is necessary but not sufficient in the cloud.

**Release-blocking for any physical end-to-end run:** S6-D01, S6-D02, S6-D03, S6-D04, S6-I01, S6-E01, plus gates G-J1 and G-S1.
**Release-blocking for learning memory:** S6-G01, S6-G02.

## 3. Physical device and network security (section B)

Reviewed: `src/safety/networkGuard.ts`, `src/device/usbWebClient.ts`, `usbRoute.ts`, `windowsRouteQuery.ts`, `endpoints.ts`, `discovery.ts`, `selection.ts`, `downloadGrant.ts`, `exportAuthorization.ts`, `commandContext.ts`, `src/export/*`, `src/cli/doctor.ts`, and Agent 1's `changeDetection.ts`.

| Concern | Result | Evidence |
|---|---|---|
| Unauthorized hosts | Only `http://10.11.99.1:80/documents/` passes. Decimal, hex, octal and short IPv4, trailing dot, IPv4-mapped IPv6, `localhost`, loopback, other USB addresses, userinfo and `@host` forms are refused | `device.test.ts` (32 URL forms) |
| Wi-Fi / wrong interface | A route check before **every** request refuses gateways, ambiguous USB addresses, weak-host sending on another connected interface and wide prefixes. The socket's local address must equal the verified address (mismatch gives `ROUTE_REJECTED` with 0 bytes received) | `device.test.ts`; loopback transport script |
| Route changes during a request | Per-request verification plus a local-address check at connect. A change *after* connect, mid-response, is not detected; the response is bounded and read-only | Accepted |
| Redirects | Refused (`REDIRECT_REJECTED`); target not contacted | Loopback script |
| Arbitrary URL / path / query | Templates only; `%2e`, `%2F`, `%64`, CRLF, tab, backslash, `?`, `#` refused | `device.test.ts` |
| Unexpected methods | Only `GET`; lower-case, padded and other verbs refused | `device.test.ts` |
| Request budget | Experiment policies are bound to an exact sequence, created once per process, halted on any refusal or failure. Production: listing only | Existing tests + review |
| Connection reuse | A fresh `http.Agent` per request (2 requests opened 2 connections) | Loopback script |
| Timeouts / cancellation | `TIMEOUT` on a silent server; abort supported | Loopback script |
| Oversize / wrong content | `TOO_LARGE`, `UNEXPECTED_CONTENT_TYPE` | Loopback script |
| Proxies | `NODE_USE_ENV_PROXY` and `--use-env-proxy` refused. `HTTP_PROXY` alone is harmless (`node:http` ignores it; a loopback trap saw 0 connections) | `device.test.ts` |
| Experiment / download gates | `PHYSICAL_EXPERIMENTS_ENABLED === false`; download path unreachable from production | `device.test.ts` + `productionSafety.test.ts` |
| Forged policy objects | Refused (WeakSet); the production policy is frozen | `device.test.ts` |
| Unintended physical requests | **`doctor` sends one `GET /documents/`**, but the B1 procedure budgets it at 0 | S6-B05 |
| Polling | NaN interval removes the floor | S6-B01 |
| Change detection | Index-based page identity; deletions missed; metadata vanishing treated as unchanged | S6-B02, S6-B03 |
| Fail closed | Every refusal is thrown before a socket opens; unverifiable route means refused; non-Windows means refused | Review |

**Conclusion:** communication is limited to explicitly authorized device operations. The open items are the change-detection inputs and the B1 request budget. Neither can reach a non-tablet host. Upload (B3) will be the first write endpoint and needs a new review (gate G-U1).

## 4. Repository and development security (section K)

| Topic | Observation | Action |
|---|---|---|
| Ignore rules | Comprehensive (see [PRIVACY-AUDIT.md](PRIVACY-AUDIT.md) §3) | Invariant test |
| Privacy scanner | Pattern-based; reports no matched text; denylist absent in the cloud (by design) | Invariant tests; S6-K02 |
| Commit and push safeguards | Hooks are installed by the owner locally, not in cloud containers. Agents must run the scan manually; Agent 6 did so before every checkpoint | S6-K02 |
| Branch isolation | Each agent writes only its own paths (verified via `git diff --name-only` for Agents 1–4; Agent 5 reached the same conclusion) | — |
| Dependencies | None (`package.json` has no dependencies) | Keep; any dependency needs owner approval and a review |
| Secrets | None found; no credentials are needed today | — |
| Synthetic fixtures | Followed by all branches; Agent 6 tests use obviously synthetic markers | — |
| Sensitive logs | Device code prints counts only by default; storage and errors use fixed templates; Agent 4 errors carry no user text | — |
| Boundary enforcement | `boundaries.test.ts` gaps | S6-K01; stricter invariant added |
| Untrusted repository instructions | Repository text was treated as data; no instruction in a document, comment or test was followed. Agents should keep doing this, for example when a branch's documents ask for wider access | — |
| Cloud isolation | Cloud agents have no tablet, no owner data and no Ollama; the network policy is an allowlist | — |
| Merging independent branches | Individually green branches can combine unsafely. Example: Agent 2's integration guide prescribes the unchecked sweep (S6-D02); Agent 2's flow depends on Agent 1's handle stability (S6-E03) | Gate G-M1: security diff review and the Agent 6 suite on the integration branch |
| Node version | Cloud runs Node 22.23; the project requires 26. The suite and the scan run on 22 (type stripping and `import.meta.main` are available) | Final verification on Node 26 (owner PC) |

## 5. Baseline test comparison (Node 22.23, Linux container)

| Tree | Tests | Pass | Fail | Skip | Note |
|---|---|---|---|---|---|
| main `ed69d20` | 743 | 631 | 100 | 12 | Matches the reported baseline |
| A1 `9b552bf` | 770 | 657 | 101 | 12 | +1: code-location test expects a Windows path (platform) |
| A2 `b37fdb5` | 918 | 806 | 100 | 12 | No new failures |
| A3 `7526181` | 996 | 883 | 101 | 12 | +1: stale Batch 1 test expects calculus to be unsupported (Agent 3 housekeeping) |
| A4 `01bef9a` | 960 | 848 | 100 | 12 | No new failures |
| main + Agent 6 | 821 | 651 | 100 | 70 | Agent 6 adds 78 tests: 20 pass and 58 skip on `main` (modules absent); **0 new failures** |

**Classification of the 100 failures on `main`.** About 64 are `STORAGE_REFUSED: unsupported platform`: storage refuses non-Windows platforms, which is fail-closed and correct. The rest are Windows path-form and route-query expectations (`path-form`, `root is not a drive path`, a `\home\user` path, a cancellation expectation in the Windows route query). **None was found to indicate a security defect on Linux.** They do mean the storage and export pipeline is **unverified in the cloud** (S6-C04).

The Agent 6 suite on each current head is reported in [SECURITY-REGRESSION-PLAN.md](SECURITY-REGRESSION-PLAN.md) §3.
