# Repository security: boundary tests, cloud scan limits, hooks and metadata (S2 sections H and I)

## 1. Dependency-boundary tests (refined in S2)

`tests/security/agent6/repository.test.ts` now has three layers.

1. **Deny list (S1, extended in S2).** Agent areas are `src/recognition`, `src/context`, `src/activation`, `src/ai`, `src/output/compose`, `src/subjects` and `src/study`. They may not use:
   - built-in modules, bare or `node:`;
   - side-effect imports;
   - `getBuiltinModule`, `process.binding` or `dlopen`;
   - `eval`, `new Function`, `fetch`, dynamic `import()`, `require` or `process.env`;
   - WebSocket, XMLHttpRequest or EventSource.

   **New in S2:**
   - computed access on the global object (`globalThis['fe'+'tch']`);
   - `Reflect.get/apply/construct(globalThis, …)`;
   - the constructor chain (`(()=>0).constructor.constructor(...)`), which reaches `Function`;
   - `WebAssembly`;
   - **any** use of the global `process` object.
2. **Import allowlist (new).** Every import or re-export in an agent area must be a relative path that resolves inside an agent area or `src/contracts`. Device, network, storage, safety, platform and CLI modules are unreachable even through a new built-in that the deny list does not name. Today every agent-area import is relative: 493 local, plus contracts and cross-agent-area imports, across all heads.
3. **Tooling areas (new).** `benchmarks/` (Agents 7 and 8) and `tools/` (Agent 9) legitimately read files and start local Node processes. They must never import `http`, `https`, `net`, `tls`, `dgram`, `http2` or `dns`, call `fetch`, use WebSocket, EventSource or XMLHttpRequest, or spawn with `shell: true`.

**Negative control.** A synthetic file using each evasion form, two out-of-bounds imports and a tooling file importing `node:http` with `shell:true` was placed temporarily in a scratch worktree. **Every rule fired.** The file was deleted, and the worktree is not committed.

**Results:** 9/9 pass on main and on all nine agent heads:
- Agent 1 `eb15e33`, Agent 2 `6f586fc`, Agent 3 `b8cbdf6`, Agent 4 `06c240d`, Agent 5 `79499b5`;
- Agent 7 `c4dfe51`, Agent 8 `88bef2d`, Agent 9 `543855b`, Agent 10 `7564e67`.

**Test defect corrected:** at Agent 3 `b8cbdf6`, the bare-`process` rule fired on the prose string "…for the process.". Quoted-string contents are now blanked for word rules. Template literals stay unblanked, so `${process.x}` is still caught. A negative control was re-run.

**Limits.** These are static text checks. A determined author could still evade them; for example, a string-built property name on an object received from a contract. They catch accidents and plain mistakes, not a malicious agent. Code review stays the control for intent. `tests/unit/boundaries.test.ts` (shared) is unchanged, and S6-K01 stays open until its owner adopts equivalent rules or this file is accepted as the boundary gate.

## 2. Cloud privacy scan: what it can and cannot do

`node scripts/privacyScan.ts` reports `local denylist not present` in every cloud session. That is by design: **the owner's private terms list is intentionally unavailable in the cloud.** Agent 6 did not request it, reconstruct it or approximate it.

| The cloud scan covers | It does not cover |
|---|---|
| Built-in patterns: e-mail shapes (except allowed examples), Windows profile paths with a user name (`C:\Users\<user>`, also in JSON-escaped form, verified in S2 with a synthetic file), secrets and keys of known shapes, forbidden file types | **Private names, course titles, notebook titles and any term on the owner's denylist.** Only the local scan covers these |
| Tracked and staged file contents | **Commit metadata:** author and committer names and e-mails, commit messages, branch names, tag names |
| | Unix home paths (`/home/<name>`), host names, CPU model or RAM figures in benchmark results (S6-K05) |
| | Binary contents (PDFs, images) beyond file-type rules |

**Therefore, a cloud scan with 0 findings is necessary but not sufficient.** The owner's local scan with the denylist must run before any merge to `main` (gate G-M1).

## 3. Git hooks

- **Available in cloud sessions:** none. `.git/hooks` has only samples, `core.hooksPath` is unset, there is no versioned hooks directory, and there are no CI workflows.
- **Documentation discrepancy:** `docs/SECURITY.md` (shared) says "Hooks run it before every commit and push". That is true only on the owner's machine, if they are installed there. It is not true for any cloud agent. The protection in cloud sessions is procedural: each agent runs the scan before each push (Agent 6 did, at every S1 and S2 checkpoint). This belongs to S6-K02; the wording fix is for the document's owner.
- **Agent 6 did not install or change any hook** (shared hooks are out of scope).

## 4. Commit metadata exposure (checked without recording values)

Across all branches at S2: 51 commits.
- 47 have the agent author identity with the Anthropic no-reply address.
- 4 carry a human author name with a GitHub no-reply address.
- 2 distinct committer identities, both no-reply.
- **No personal e-mail address appears in commit metadata.**

The human author names are visible to anyone with access to this private repository, and remain so permanently in history. **Agent 6 does not repeat them.** Recommendations (owner decision):
1. Keep the GitHub no-reply e-mail.
2. Consider a pseudonymous author name for future local commits.
3. The owner's pre-push hook could check `git log --format='%an%n%ae%n%cn%n%ce%n%B' @{u}..` against the local denylist.

History rewriting is **not** recommended: it would need a force-push, which is forbidden.

## 5. Benchmark and tooling outputs (S6-K05, new, Low, potential)

Agent 7's runner (`benchmarks/agent7/run.ts` at `c336baa`) writes `results/*.json` and `*.md` containing:
- CPU model, logical CPU count, total and free RAM, platform;
- for a failed probe import, the error message (up to 200 characters).

Node import errors normally include the absolute path. On the owner's laptop that means `C:\Users\<user>\…`, which would be committed.

**Mitigations already present:** the cloud scan detects Windows profile paths (verified with a synthetic file), and the committed results so far come from the cloud container.

**Remaining exposure:**
- a device fingerprint (CPU model, RAM) once laptop results are committed; low sensitivity;
- paths, if the scan is skipped.

**Recommendation (Agent 7):** redact paths from error messages before writing (keep the module-relative path only), and let the owner review laptop results before committing them.

Agents 8 and 9 tooling: no network use; scoring and diff utilities only.

## 6. Integration security tests (S2 section I)

**No integration branch was created or populated.** The `tests/security/agent6/` suites are designed to run unchanged on one:
- `loadOptional` and `needs` skip a test whose module is absent, and run it when the integration tree contains it;
- `acceptance.test.ts` wires the real activation engine, lock controller, answer flow, response store and delivery coordinator together. On an integration branch it is the end-to-end security acceptance (R-04);
- `delivery.test.ts` uses the coordinator's public `DeliveryPort`. Agent 1's transport can be passed in directly;
- `storage.test.ts` runs against Agent 5's model today. An adapter for Agent 1's store is planned (STORAGE-ACCEPTANCE §5).

When an integration branch is separately authorized for Agent 6 review, the procedure is:
1. Copy nothing: the suites are already in the tree through this branch's merge.
2. Run `node --test --test-concurrency=1 "tests/security/agent6/**/*.test.ts"`.
3. Every test that was a TODO on an agent branch must either still fail for its stated reason, or pass. A pass is promoted only after Agent 6 reproduces the fix independently.
4. Run `npm test` and compare with the baseline (no new failures).
5. Run the privacy scan; the owner runs the local denylist scan.
6. Run a security diff review of `src/safety/`, `src/device/`, `src/storage/` and the network guard.
