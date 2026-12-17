# Privacy-scan and capability-boundary proposal for 11 agents (S3 section 7)

**Status: proposal.** Agent 6 changes no GitHub settings, no CI workflow, no hook and no shared tooling (`scripts/privacyScan.ts`, `tests/unit/boundaries.test.ts`). Everything marked "owner" or "Agent 1" needs separate approval. Agent 6's own enforcement lives in `tests/security/agent6/repository.test.ts`, which runs on every head with `npm test`.

**Regex scanning is not a security boundary.** It catches accidents, not intent. §3 shows synthetic evasions that pass the rules. The enforceable boundary is the combination in §5:
1. import allowlists;
2. runtime denial of capabilities;
3. narrow interfaces owned by Agent 1;
4. review.

## 1. Agents, write areas and capabilities

| Agent | Write area (observed) | Legitimate capabilities | Must never |
|---|---|---|---|
| 1 | `src/device`, `src/storage`, `src/safety`, `src/cli`, `src/export`, `src/experiment`, `scripts/` | USB HTTP to the fixed tablet address via `networkGuard`; file system under the verified data root; `spawnSync` for fixed local queries (PowerShell storage query, `git`) | contact any other host; use a shell; pass user text to a process |
| 2 | `src/activation`, `src/ai`, `src/output/compose` | none directly; storage, device and model via injected ports | import built-ins; reach the network or process facilities |
| 3 | `src/subjects` | none (pure computation) | same as 2 |
| 4 | `src/study` | none (storage via injected port) | same as 2 |
| 5 | `src/contracts` proposals, `tests/fixtures/agent5`, `docs/agent5` | none | — |
| 6 | `tests/security/agent6`, `docs/agent6` | test-time `spawnSync` of `git` and Node only | — |
| 7 | `benchmarks/agent7` | `spawnSync(process.execPath)` children, no shell; reads `os` facts | network; shell; record device-identifying facts by default (K05) |
| 8 | `benchmarks/agent8`, `research/agent8`, `tests/fixtures` | local files | network |
| 9 | `tests/reliability`, `tools/agent9` | local files; `process.env.R9_SEED` | network |
| 10 | `prototypes/agent10`, `design/agent10` | none | network |
| 11 | `prototypes/agent11`, `research/agent11` | none | network |

Agent areas 2–4 are pure. Tooling areas (7–11) may read files and spawn local Node children, but never use the network or a shell.

## 2. Privacy scan: coverage, false negatives, false positives

`scripts/privacyScan.ts` (owner Agent 1) is regex-based. It runs over tracked and untracked files and reports file, line and rule only. The cloud copy has no local denylist, and that denylist is intentionally unavailable. **The cloud scan is not equivalent to the owner's local scan.** Agent 6 does not reconstruct the denylist.

**Synthetic probe (S3, strings assembled at runtime, never committed):**

| Shape | Result | Note |
|---|---|---|
| `C:\Users\<user>` and JSON-escaped form | detected | |
| `c:\users\<name>` (lower case) | **missed** | the rule is case-sensitive → **S6-K06** |
| `/home/<name>`, `/Users/<name>` | **missed** | S6-K06 |
| short 8.3 profile path, UNC path, `DESKTOP-…` host name | missed | host names are hard to tell apart from code; the local denylist is the control |
| tablet serial shape | missed | covered only by the local denylist |
| JWT, `Authorization: Bearer …`, SSH public key | **missed** | S6-K06 (JWT, Bearer) |
| obfuscated e-mail ("at", "dot"), OneDrive organization folder, private IPv4 | missed | low value; documented |
| a colon-separated six-pair hex timestamp | false positive (MAC rule) | acceptable: fail-safe |
| documentation UUID | false positive (UUID rule) | acceptable; synthetic UUID allowlist |
| `password = '…'` placeholder | false positive | acceptable |

**S6-K06 (new, Low, Agent 1).** The privacy scan misses lower-case Windows profile paths, Linux and macOS home paths, JWTs and Bearer tokens.
- Requirement: case-insensitive profile-path rules covering `/home/` and `/Users/`, plus token rules for `eyJ…\.…\.…` and `Bearer <20+>`.
- Acceptance: the `repository.test.ts` S6-K06 TODO turns into a pass.

**Not scanned at all:**
1. **Commit metadata.**
   - 10 commits reachable from Agent 1's branch, including main's root commit, carry a human author name with a GitHub no-reply address.
   - No commit on any head carries a personal e-mail address.
   - This is consistent with S2 (K02). The name is not repeated here.
2. **Binary files.** PDFs and archives are forbidden by name, not inspected.
3. **Branch names and commit messages.**

## 3. Capability rules: false negatives and false positives

`repository.test.ts` extends the shared `tests/unit/boundaries.test.ts` (K01). It has two layers:
- **Allowlist layer:** every import in agent areas must resolve inside agent areas or `src/contracts`. This is robust: it catches a type-only import of `src/device` that the word rules miss.
- **Word rules:** S3 added 8 rules after a 14-sample synthetic evasion probe. Coverage went from 2 of 14 to 12 of 14.

**Remaining documented false negatives.** The self-test asserts both are still missed, so this table stays accurate:
- `const F = (() => {}).constructor; F("…")`: a constructor reached from an arrow function held in a variable;
- `const h = [globalThis][0]; h[k](u)`: the global object reached through an array element.

Others not covered:
- string concatenation of property names on any alias that never names the global;
- `Reflect.get` on a parameter that receives the global from a caller;
- code loaded from data files (no such loader exists today).

**False positives found and fixed:**
- S2: the word "process." in a biology explanation string. Fixed by blanking quoted strings.
- S3: `eval` inside a regex literal in Agent 4's injection-phrase detector (`src/study/notes.ts`, `852abc6`). The rule now matches only value use.

**Run at S3:** 11 tests (10 pass, 1 TODO for S6-K06), 0 failures, on all 10 heads plus main. Tooling rule (no network, no shell) extended to `prototypes/`, `research/` and `design/`.

## 4. Enforcement proposal (owner and Agent 1 approval needed)

| # | Control | Covers | Who | Cost |
|---|---|---|---|---|
| E-1 | **Mandatory local hooks** on the owner's PC: pre-commit runs `privacyScan` (with the local denylist) and `npm test -- tests/security tests/unit/boundaries.test.ts`; pre-push repeats the scan over `git log --format='%an %ae %cn %ce %s'` of the pushed range | K02 hooks, metadata | owner installs; Agent 1 owns the script | low |
| E-2 | **Cloud sessions have no hooks** (K02). Each agent runs `node scripts/privacyScan.ts` before every checkpoint and states the result in its report. Agent 6 re-runs it on every head at each review | cloud gap | all agents (procedural) | none |
| E-3 | **Merge gate for the integration branch** (when the owner creates one): no merge unless the Agent 6 suite shows 0 `fail` and no TODO for a finding the merge claims to fix, the privacy scan shows 0 findings, and `boundaries.test.ts` passes | mandatory checks | owner | low |
| E-4 | **Runtime capability denial for pure areas.** Agent 2–4 code runs in tests with `globalThis.fetch`, `WebSocket`, `EventSource`, `Worker`, `process.binding` and `process.getBuiltinModule` replaced by throwing stubs (a test-runner preload). In production, the composition root gives these modules only their injected ports. Node's permission model (`--permission`, with no `--allow-child-process` or `--allow-worker`, and `--allow-fs-*` limited to the data root) should be evaluated on the pinned Node 26 for the whole bridge. Whether it also restricts the network must be confirmed on that version before relying on it | dynamic access the regex misses | Agent 1 (bridge), Agent 6 (tests, once approved) | medium |
| E-5 | **Process execution.** `spawn`/`spawnSync` only with fixed executable paths, `shell: false`, argument arrays built from constants, and output parsed as fixed tokens. Already true for Agent 1 and Agent 7 at the reviewed heads. Agent 6 test: the tooling rule rejects `shell: true` | process boundary | Agents 1, 7 | none |
| E-6 | **Dynamic imports** are allowed only in tooling and tests, from `pathToFileURL(join(repoRoot, constant))` where the joined path is checked to stay inside the repository. Agents 7–9 follow this. Agent-area code has none (invariant) | unsafe dynamic import | Agents 7–9 | none |
| E-7 | **Absolute paths in errors.** User-visible and stored errors use fixed reason tokens (Agent 1's pattern). Benchmark error text uses `error.code`, never `error.message` (K05). Test: privacy scan over generated result files before commit | paths in errors | Agents 1, 7 | low |
| E-8 | **Benchmark metadata** defaults to `platform`, `arch`, the Node version and a coarse memory class. CPU model, OS release and exact RAM only with a per-run owner opt-in (K05) | device fingerprint | Agent 7 | low |
| E-9 | **Network.** Only Agent 1's `networkGuard` may open a connection, and only to the fixed tablet address and port with approved templates. The future Ollama provider gets a second, separate policy fixed to `127.0.0.1:11434` and the `/api/chat` path, with proxy refusal and no redirects (OLLAMA-SECURITY-REVIEW O-07, O-43) | unauthorized network | Agent 1 | medium |
| E-10 | **Private device information.** Fixtures are synthetic only. Tablet listing responses are never stored in the repository. `--show-names` stays interactive-only (already true) | device data | Agent 1, all | none |

## 5. What is enforceable today, and what is not

**Enforceable now, by tests on every head:**
- import allowlist;
- word rules (with the known gaps);
- tooling network and shell rule;
- privacy scan behaviour tests.

**Procedural only:**
- E-1 and E-2 (hooks and metadata);
- E-7 and E-8 for generated files.

**Not yet available:**
- E-4 runtime denial;
- E-9 Ollama policy.

Until E-4 exists, a deliberate evasion in agent-area code would be caught only by review. That is acceptable while every agent is cooperative, and not acceptable as a long-term boundary.
