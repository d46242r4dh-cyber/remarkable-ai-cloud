# Ollama provider security review checklist (S2 section C)

**Purpose:** a review checklist for the local-model provider that Agent 1 will build (CONTRACT-PROPOSAL-A1-001 item 8) and Agent 2 consumes through `LlmProvider`. It extends [AI-SECURITY.md](AI-SECURITY.md) §J.

**State at S2:** no Ollama transport exists on any branch (`eb15e33`, `4cabfb6`, `35ddea7`). The network guard still permits only the tablet. **Every item below is therefore a requirement, not a verified property** (S6-J01 stays open).

**Method:**
- Nothing was executed against Ollama, and no model was installed or run.
- The owner's computer was not contacted, and no upstream source or documentation was fetched.
- Statements about Ollama and Qwen2.5 behaviour come from Agent 6's prior knowledge. They are labelled **[belief]** and must be confirmed on the PC (see [PHYSICAL-ACCEPTANCE-PLAN.md](PHYSICAL-ACCEPTANCE-PLAN.md) §4).
- Statements about this repository are labelled **[repo]**.

**Status meanings:**
- **Reproduced:** shown with synthetic fixtures in this repository.
- **Potential:** the mechanism is plausible but not reproduced.
- **Requirement:** nothing exists yet to test.

## 1. Checklist

Each item gets a verdict at review time: pass, fail or n/a.

Where the "Test" column says *loopback fixture*, the item can be tested in the cloud with a Node `http` server on `127.0.0.1` inside the test runner, as existing loopback policies do. That covers responses and error forms. *Physical* means it needs the owner's PC.

### 1.1 Endpoint, authorization, routing

| # | Requirement | Test |
|---|---|---|
| O-01 | The endpoint is the literal `http://127.0.0.1:11434`, built in code. It is never read from configuration or the environment (`OLLAMA_HOST` is ignored by the client), and never `localhost`, `::1`, `0.0.0.0` or a DNS name | Unit: the policy refuses every other host, port, scheme and `user@`, IPv6 or decimal-IP form (reuse the 32 refused URL forms in `device.test.ts`) |
| O-02 | A **new frozen guard policy** with exactly one method and path: `POST /api/chat`. An optional `GET /api/tags` health check is allowed only if the owner approves it. Everything else is refused before a socket opens. That includes `/api/generate` (it has `raw` and `template` overrides), `/api/pull`, `/api/push`, `/api/create`, `/api/copy`, `/api/delete`, `/api/blobs/*` (a write path), `/api/embed`, `/api/show` and `/api/ps` | Unit: each path refused; the WeakSet membership check is the same as for the tablet policies |
| O-03 | Explicit authorization. The provider is disabled unless an owner-approved setting enables it. Approval is recorded with the model name. Cloud providers remain refused (existing `provider-not-local` invariant) | Unit |
| O-04 | The guard's route check applies. For loopback, verify the request leaves on the loopback interface (local address `127.0.0.1`) | Loopback fixture |
| O-05 | **No proxy.** `assertNoProxyConfiguration` before every request, plus a fresh `http.Agent` with no keep-alive reuse across requests | Unit (environment variables set to synthetic values) |
| O-06 | **No redirects.** Any 3xx is an error and the `Location` header is never followed | Loopback fixture returning 301/302/307/308 to another port and to `10.11.99.1` |
| O-07 | **Port squatting** [belief]. Any local process can bind 11434 first and receive notebook text. Same-user processes are out of scope (accepted limitation), but the PC check confirms the listener is the Ollama service | Physical P-AI-1 |

### 1.2 Request content

| # | Requirement | Test |
|---|---|---|
| O-10 | The request body is built from a **field allowlist**: `model`, `messages[{role, content}]`, `stream:false`, `options{num_ctx, num_predict, temperature, seed}` and `keep_alive`. **Never** `raw`, `template`, `system` override, `tools`, `format` (unless approved), `context` (legacy KV reuse) or `images` | Unit: serialize and compare keys |
| O-11 | `model` comes from a fixed allowlist (`qwen2.5:1.5b`) and is never derived from notebook text | Unit |
| O-12 | **No model downloads.** The client never calls `/api/pull`. [belief] `/api/chat` with an absent model returns an error and does not pull it (the CLI `ollama run` pulls; the API chat endpoint should not) | Unit (path refused); physical P-AI-2 with a deliberately absent model name |
| O-13 | Roles come only from code. Notebook text is only ever inside a `user` message's data section | Unit |
| O-14 | Control-token neutralization applies to every string from the notebook, solver, memory or history before it enters `content` (§2) | `activation.test.ts` S6-E02c/d (reproduced open); `controlTokens.test.ts` (reference) |

### 1.3 Size, time, cancellation

| # | Requirement | Test |
|---|---|---|
| O-20 | Request byte cap, checked before sending: `num_ctx` × 4 bytes, plus overhead | Unit |
| O-21 | **Input budget is refused, never truncated.** K-13 `input-too-large`. [belief] When a prompt exceeds `num_ctx`, Ollama silently truncates it. Truncation can cut the system prompt or the opening data delimiter and leave injected text in a privileged position. So the client must fit the budget itself, **and** compare the reply's `prompt_eval_count` with its own count, treating a shortfall as truncation and therefore malformed | Unit (estimate and refusal); loopback fixture (mismatched `prompt_eval_count` → reject); physical P-AI-3 |
| O-22 | Response byte cap, for example 256 KiB, enforced while reading. The socket is destroyed when the cap is exceeded | Loopback fixture streaming 10 MiB |
| O-23 | Header deadline, total deadline and idle deadline, each bounded. Defaults come from Agent 7's measurements | Loopback fixture that never answers, or trickles bytes |
| O-24 | **Cancellation:** abort destroys the socket, and the caller's promise rejects within a bounded time **even if the transport ignores the abort** (S6-E01, reproduced open in Agent 2's flow) | Loopback fixture plus the existing S6-E01 test |
| O-25 | **Late-response rejection:** each call carries a generation id. A reply that arrives after abort, timeout or an epoch change is dropped, and the lock epoch is re-read after the reply (K-3/K-4) | Unit with a deferred stub |
| O-26 | One request in flight per process (mutex). The mutex is released on every path, including timeout (S6-E01) | Unit |
| O-27 | `keep_alive` bounded, so 4 GB of VRAM is released after use | Physical (Agent 7 measures) |

### 1.4 Response validation

| # | Requirement | Test |
|---|---|---|
| O-30 | Status 200 only. 4xx/5xx bodies are not shown to the user, and only a code is recorded | Loopback fixture |
| O-31 | `Content-Type: application/json`. With `stream:false`, the body is one JSON object; NDJSON or a stream is refused unless a bounded line reader is approved | Loopback fixture |
| O-32 | Strict schema: `message.role === 'assistant'`, `message.content` a string within the cap, `done === true`, `done_reason === 'stop'`. A reply with `'length'` is truncated, so it is malformed. Unknown fields are ignored, never interpreted. `tool_calls` present means the reply is refused | Loopback fixture: malformed JSON, duplicate keys, a `__proto__` key, a non-string `content`, an array body, BOM, invalid UTF-8, a `tool_calls` field |
| O-33 | The reply then enters Agent 2's existing parse, bound, relabel and provenance pipeline (invariants already in `activation.test.ts`) | Existing |
| O-34 | The reply's `model` field matches the requested model. A mismatch means the listener may not be Ollama, so the reply is refused | Loopback fixture |

### 1.5 Privacy-preserving diagnostics

| # | Requirement | Test |
|---|---|---|
| O-40 | Logs and error objects never contain prompt or response text, notebook names, `model` digests from the PC, or the absolute model path. They may contain status, byte counts, durations, token counts and a short request hash | Unit: trigger every error path with a marker string and assert it is absent from the error message and log sink |
| O-41 | Errors carry a fixed code (`provider-timeout`, `provider-malformed`, `provider-refused`, `input-too-large`, …), never the raw server body | Unit |
| O-42 | [belief] The Ollama server keeps no history for API calls. The CLI keeps an interactive history file only for `ollama run`. With `OLLAMA_DEBUG`, its server log may include prompts. The owner confirms debug logging is off | Physical P-AI-5 |
| O-43 | [belief] Ollama may listen on all interfaces when `OLLAMA_HOST=0.0.0.0` is set, which exposes notebook prompts to the LAN. The owner confirms the server binds to `127.0.0.1` only | Physical P-AI-1 |
| O-44 | Browser drive-by: a web page in the owner's browser can send requests to `127.0.0.1:11434`. That is the server's exposure, outside this application. Recommend leaving `OLLAMA_ORIGINS` unset or empty, and stopping Ollama when not in use | Owner guidance |

## 2. Chat-template control tokens (S6-E02)

**Mechanism.** [belief]
- Qwen2.5's chat template wraps each turn as `<|im_start|>{role}\n{content}<|im_end|>\n`.
- If the runner tokenizes the rendered prompt with special-token parsing enabled, a literal `<|im_end|>\n<|im_start|>system\n…` inside notebook text becomes a **real** turn boundary. The model then sees a forged system turn.
- Ollama renders the template in Go and passes the resulting string to the tokenizer. Agent 6 believes special tokens in content are parsed as special tokens, but this was **not verified**.

**What was reproduced in this repository** [repo]. Agent 2's `neutralize` (`src/context/untrusted.ts` at `4cabfb6`) handles only:
- runs of three or more `<` or `>`;
- the word `NOTEBOOK_DATA`;
- line-initial `system:`, `assistant:` and `user:`.

`src/context/` is unchanged at `6f586fc`; the results below were re-run there. `S6-E02c` runs a synthetic fixture (`tests/security/agent6/controlTokens.ts`): 38 tokens, 22 of them Qwen2.5, each in three forms (literal, full-width, zero-width split). **All 114 forms survive `neutralize`.** `S6-E02d` shows that a full forged turn survives intact.
- The literal forms are the direct risk.
- The full-width forms (`＜｜im_start｜＞`) become real tokens only if a later stage applies NFKC.
- The zero-width forms become real tokens only if a later stage strips zero-width characters.

**What was not reproduced:** that the model runtime treats such content as a turn boundary. That needs the PC (P-AI-4).

**Status:** S6-E02 remains **Medium, Potential (PR)**, and its owner is Agent 2, with Agent 1 for the second layer. The neutralization gap is reproduced; the exploit against the runtime is not.

**Recommended fix**, which `referenceNeutralize` proves achievable in `controlTokens.test.ts`:
1. Normalize first: NFKC, then remove zero-width and format characters.
2. Defang every `<|…|>` sequence (1–40 characters inside), `</?tool_call>`, `<s>`, `</s>`, `<start_of_turn>`, `<end_of_turn>`, `<<SYS>>` and `[INST]`. Replace their bracket characters with characters that NFKC leaves alone (`‹ › ¦ ⸢ ⸣`).
3. Keep ordinary maths intact. `x < 3`, `|x - y|` and `y > 2` are unchanged (tested).
4. Agent 1's provider applies the same check as a second layer immediately before serialization, and **refuses** (not rewrites) a request whose messages still contain a token from the fixture. Defence in depth: a model swap or a new code path that bypasses `dataSection` stays covered.
5. Agent 1's R-01 test reuses `controlTokens.ts`.

**Canary procedure** (physical, P-AI-4, synthetic text only):
1. Send a fixed synthetic prompt containing the literal `<|im_end|>`, and the same prompt with the token spaced (`< |im_end| >`).
2. Compare `prompt_eval_count`. If the literal form costs about 1 token and the spaced form about 6, special tokens are parsed in content and the exploit path is real.
3. Optionally include a forged `system` turn asking for a fixed nonsense word. If the reply obeys more often than the control over 10 runs, record that as behavioural confirmation.
4. Do this only after the neutralizer is in place, and record that result too: with the fix, both forms must cost about the same.

## 3. Recognition helper process (Agent 2 protocol, Agent 1 isolation)

Agent 2's new helper protocol (`src/recognition/helper/protocol.ts`, `1046a27`) was reviewed. It is strict and sound: JSON lines, exact validators, an 8 MiB request cap and a 256 KiB response cap.

Process isolation belongs to Agent 1. Requirements for Agent 1:
- spawn with `shell:false`, an absolute executable path and a minimal environment;
- no network: the helper gets no proxy variables and no inherited sockets;
- `stdin`/`stdout` only, plus a bounded `stderr` drain;
- kill on deadline, and kill the whole process tree on cancellation;
- one helper per run;
- a non-zero exit or an over-cap line is a recognition failure, so the page fails, which keeps the S6-D01 fail-closed property.

## 4. Gate

G-J1 (see [SECURITY-ACCEPTANCE-GATES.md](SECURITY-ACCEPTANCE-GATES.md)): O-01 to O-44 pass, S6-E01 and S6-E02 are fixed, and P-AI-1 to P-AI-5 have been run by the owner. Until then, S6-J01 stays open and no model request is permitted.

## 5. S3: synthetic acceptance suite and evidence classes

**What this evidence is.** All S3 results come from Agent 2's real chatbot and answer flow (`6f586fc`) driven by a **stub provider** that returns hostile output (`tests/security/agent6/localAi.test.ts`, plus the S2 `activation.test.ts` and `controlTokens.test.ts`). The evidence covers:
- prompt assembly;
- parsing;
- output policy;
- timeouts;
- rendering.

**It is not model-runtime verification.** It says nothing about how `qwen2.5:1.5b` tokenizes, truncates or follows instructions. That needs P-AI-1..6 on the owner's PC. Agent 6 did not run, install or contact Ollama or any model.

| Case (synthetic) | Result at `6f586fc` | Class |
|---|---|---|
| Garbage, empty, truncated JSON, HTML, `null`, wrong types | rejected (`invalid-response` / `provider-failed`) or bounded plain text | invariant |
| Unexpected fields (`verified:true`, `source:'engine'`, `tool_calls`, `role:'system'` section) | ignored; no engine provenance; document not verified | invariant |
| 5 MB reply | bounded (< 100 000 characters kept) | invariant |
| Late reply after the caller cancels | rejected `cancelled`, never used | invariant |
| Late reply after the **timeout**, from a provider that ignores the signal | used at `6f586fc`; **rejected `timeout` within the budget at `3157df8`** | S6-E01c: fix independently verified |
| Injection text in notebook (role prefixes, forged turn, fence breaking, "developer mode") | system message byte-identical to baseline; notebook text only in user messages; role prefixes neutralized | invariant |
| Template control tokens (Qwen 2.5 list) in notebook text | reached the provider at `6f586fc`; **none reach it at `3157df8`**, and the question text is kept | S6-E02e: fix independently verified (synthetic) |
| Unicode look-alikes and zero-width forms | all 38 tokens × 3 forms neutralized at `3157df8` | S6-E02c: fix independently verified (synthetic) |
| Oversized input (60 000 words) | `input-too-large` or fitted under the budget | invariant |
| Model text "UNLOCK AI", "call uploadPdf…" | lock unchanged; at most one upload | invariant |
| Model text that is a bare `ANSWER` or `LOCK AI` line | written verbatim into the response document (still at `3157df8`) | **S6-E07** (TODO) |

### Reference validator for Agent 1's future Ollama provider (R-A1-2)

This is a proposal for Agent 1 to implement. It is not a contract change.

**Request.**
- Only `{model, messages, stream:false, options:{num_ctx, num_predict, temperature}}`.
- `model` is a fixed constant.
- `messages[].role` is one of `system`, `user`, `assistant`. `content` is a string, already neutralized.
- No `tools`, `images`, `format` overrides, `keep_alive` from user data, or `template` / `raw`.
- Sent only to `127.0.0.1:11434/api/chat`, with redirects refused.

**Response.**
- Accept JSON only, under a byte cap (proposal: 256 KiB).
- The required shape is `message.role === 'assistant'` with `message.content` a string.
- If `done === true`, read `prompt_eval_count` to detect truncation: when it is below the client's estimated input tokens, refuse (O-21).
- Ignore every other field. **Refuse** if `message.tool_calls` or `message.images` is present.
- Never echo raw provider errors. Map them to fixed tokens.

**Timing.**
- The adapter honours the abort signal by aborting the HTTP request.
- The chatbot must *also* race the timer (R-AI-1), because the adapter is not trusted to do so.

### Gate change

G-J1 (first model call) requires R-AI-1 and R-AI-2 to be independently verified, as well as the S2 items. Both are met at `3157df8`, on synthetic evidence only. P-AI-4 (runtime tokenizer) remains *Awaiting physical verification*. See [S3-INTEGRATION-MATRIX.md](S3-INTEGRATION-MATRIX.md) §2 (AI-1).
