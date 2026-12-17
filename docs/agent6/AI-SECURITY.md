# AI, untrusted content, scientific computation, PDF and local-model security (S1 sections E, F, H, J)

**Reviewed:**
- Agent 2 at `0a9aa26`: `src/context/`, `src/ai/`, `src/output/compose/`, `docs/agent2/LOCAL-MODEL.md`.
- Agent 3 at `fd1e42a`: `src/subjects/`.
- `src/contracts/llm.ts` on `main`.

Findings are in [SECURITY-FINDINGS.md](SECURITY-FINDINGS.md).

> **S2 update:**
> - §J is expanded into a 30-item provider checklist (O-01 to O-44, numbered by group) with the chat-template analysis in [OLLAMA-SECURITY-REVIEW.md](OLLAMA-SECURITY-REVIEW.md).
> - S6-E02 is reproduced at the neutralization level: 114/114 synthetic token forms survive.
> - §F: S6-F01 is fixed and independently verified at Agent 3 `5c2972a`.
> - The S2 verification-evidence invariants hold: a verified result carries a ✓ check and no ✗; a ✗ is never verified.
> - Open in §F: F04b (an unverified number is shown unlabelled), F14 (a boolean is shown as an approximation) and F15 (the evidence category is not machine-readable).
> - Status of all findings: [S2-FINDINGS-REGISTER.md](S2-FINDINGS-REGISTER.md).

## E. Prompt injection and untrusted content

**Trust separation is right in principle.** Notebook text never reaches a tool, the shell, files or configuration: agent areas have no such capabilities, and S6-K01's stricter scan confirms this. The model can only produce text. That text is then:
- parsed;
- size-bounded: 40k characters raw, 12 sections, 8k per section;
- role-checked;
- stripped of data markers;
- **relabelled `general-knowledge`**, so the model can never claim engine or course-material authority (invariant test).

When an engine result exists, the model's own `answer` sections are removed. Non-local providers are refused before any request (invariant test).

| Concern | Status |
|---|---|
| Handwritten or embedded instructions | Delimited data sections; the system prompt says never follow them. **A 1.5B model will sometimes follow them anyway.** The design rightly makes the *structural* filters, not model obedience, the safety control |
| Delimiter forging | Neutralized (invariant test) |
| Chat-template tokens (`<|im_start|>`, `[INST]`) and Unicode look-alikes | **Not neutralized** (S6-E02) |
| Requests to reveal private information | The prompt contains only the current question, nearby context and up to 2 same-notebook turns. There is nothing else to reveal. **Exception:** a run-local handle key could mix notebooks (S6-E03), and withheld hint answers are stored in memory (S6-E06) |
| Instructions to activate tools | No tools exist. **Requirement for F09–F11:** any future tool call must be chosen by code from a fixed list, never by model output, and needs the owner's approval |
| Malformed structured output | Tolerant parse, then one bounded repair turn, then a clean failure |
| Excessive input | Context blocks capped at 24, history at 2 turns, the prompt fitted to the budget. The estimate is optimistic for non-ASCII text (S6-E05) |
| Timeouts and cancellation | **A deaf provider hangs the flow and holds the mutex; late replies are accepted** (S6-E01) |
| Engine text outside delimiters | Neutralized and parser-derived (S6-E04, info) |

## F. Scientific computation (Agent 3)

**There is no unsafe evaluation:** no `eval`, `Function`, dynamic import or `require`, and no regex with nested quantifiers on input. The resource limits hold. Each one was exercised by a synthetic test:
- 2000 characters and 24 lines per request;
- 300 characters, 250 tokens, depth 24 and 400 nodes per expression;
- 120-digit rationals, with power size checked *before* computing;
- polynomial degree 8 and 64 terms;
- matrices up to 4×4;
- graphs with at most 201 points and 6 series, finite values ≤ 1e12;
- user function calls nested at most 8 deep;
- an operation budget on every loop.

**Results:**
- 100,000 nested parentheses are refused in under 1 ms.
- 12,000 fuzz calls produced no uncaught exception; the worst time was 11 ms.
- The slowest input found took about 263 ms, a factorization stopped by the budget.
- The invariant test `science.test.ts` covers 22 hostile inputs across all three solvers, plus a 900-call deterministic fuzz.

**The real problem is the confidence of answers, not resource exhaustion.** Several paths emit a false `verified: true`, or report a "certain" mistake when the student's work is correct (S6-F01, F03–F08, F10). SPEC §6 makes the engine authoritative over the model, so these errors carry straight into answers. Agent 3 should add a project-wide rule: **`verified: true` only when an independent check actually ran and agreed, and any domain, overflow or limit outcome is `verified: false`.**

Cancellation cannot interrupt a synchronous run (S6-F12). The operation budget bounds the run instead, which is acceptable for now. Agent 1's worker or timeout wrapper must still bound wall time.

## H. PDF and document security

The renderer (`render.ts`) is hand-built with no dependency:
- **Passive.** No `/JavaScript`, `/JS`, `/OpenAction`, `/AA`, `/Launch`, `/URI`, `/EmbeddedFile` or `/SubmitForm`; no external references or links. Hostile text such as `) /OpenAction << /S /Launch >> (` stays inside an escaped string literal (invariant test).
- **Escaped.** All strings are ASCII-only literals, and `(`, `)`, `\`, control and non-ASCII characters become octal escapes (invariant test).
- **Bounded.** At most 40 pages and 4 MB; plots at most 4 series and 2000 points.
- **Metadata.** A generic title, no timestamps, no producer string, no notebook name.
- **Gap:** extreme finite plot values put `NaN` into the content stream (S6-H01). Viewers may reject the page, but no code runs.
- **Not yet built, so the requirement goes to Agent 1** (gate G-U1):
  - safe upload filenames: fixed pattern, no notebook text;
  - output only to the `AI Responses` folder;
  - never an overwrite of an original;
  - the stored response hash re-checked before upload (S6-I04).

**Hidden answer content.** In hint mode, sections withheld by the guard never reach the PDF. They are still written to conversation memory (S6-E06).

## J. Local AI provider (Ollama)

**Current state:** there is **no Ollama transport on any branch**. The network guard permits only the tablet. The `LlmProvider` contract has a `local` flag, which the chatbot enforces. All controls below are therefore requirements, not verified properties (S6-J01). Before Agent 1 enables the first model call (gate G-J1), the provider must meet every requirement below and be tested on loopback fixtures:

1. **Endpoint.** Fixed `http://127.0.0.1:11434`, built in code. Hostname `localhost` must not be resolved, to avoid IPv6 and DNS surprises. Reached through a new frozen guard policy, never a free-form URL. Configuration may not change the host.
2. **Methods and paths.** Only `POST /api/chat`, plus `GET /api/tags` for a health check. **`/api/pull`, `/api/create`, `/api/delete`, `/api/copy` and `/api/push` are refused by the guard.** No model download without separate approval. The model name is a fixed allowlist (`qwen2.5:1.5b`).
3. **Redirects** are refused. There is no proxy, as with the existing `assertNoProxyConfiguration`. Use a fresh agent per request, as the tablet transport already does.
4. **Response handling.**
   - Streaming off, or a bounded stream reader.
   - Byte cap on the response, for example 256 KB.
   - `Content-Type` check.
   - JSON schema check: `message.content` must be a string.
   - `done_reason` checked, so a truncated reply counts as malformed.
5. **Request options.**
   - `num_ctx` = 4096 and `num_predict` = 512, as in Agent 2's profile.
   - `keep_alive` bounded, so the 4 GB of VRAM is released.
   - Temperature fixed.
   - `prompt_eval_count` compared with the estimate (S6-E05).
6. **Timeout and cancellation.** Destroy the socket on abort, and enforce the abort on the caller's side as well (S6-E01).
7. **Context isolation.** One request per call. Send no `context` parameter, the legacy KV-state reuse. No cross-notebook history (S6-E03).
8. **Port-squatting.** Another local process can listen on 11434 and receive notebook text. Same-user processes are out of scope (accepted limitation). On the PC, Agent 1 should check, without killing anything, that the listener belongs to the Ollama service, or at least document this.
9. **Special tokens.** Verify on the PC whether Ollama tokenizes `<|im_start|>` inside message content (S6-E02).
10. **Capability limits.** The model is not trusted for arithmetic, structure or hint discipline. Agent 2's conformance kit is structural only, and its pass rate must be measured before any answer is shown (N ≥ 5 runs per case).
