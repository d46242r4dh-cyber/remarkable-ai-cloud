# End-to-end latency budget (J)

**All targets are provisional [T].** Stage costs are labelled [M] cloud-measured, [R] read from code, [H] historical, [E] estimate or [U] unknown. Security checks are never shortened, skipped or reordered for speed.

## 1. Flow and per-stage budget

User writes a question → writes `ANSWER` → change detected → export → recognition → context → scientific reasoning → AI explanation → PDF → authorized delivery.

| # | Stage | Compute | Memory | Dependencies | Best | Typical | Difficult | Evidence | Bottleneck / opportunity | Physical measurement needed |
|---|---|---|---|---|---:|---:|---:|---|---|---|
| 0 | Tablet persists the edit and updates metadata | tablet | — | firmware | ? | ? | ? | [U] | Unknown when `ModifiedClient`/version changes (on page turn, close or periodically?) | **Yes**: time from writing `ANSWER` to the metadata change |
| 1 | Wait for the next poll | idle | — | A1 poll schedule: ≥ 15 s, back-off ×2 to 600 s after failures [R] | 1 s | 7.5 s (half of 15) | 15 s (+ back-off) | [R] | **Largest controllable wait.** See §3 | Poll cost on USB |
| 2 | Listing `GET /documents/` and metadata diff | trivial | KBs | USB route check per request [R] | 0.1 s | 0.2 s | 0.5 s | [E]; diff ≤ 3.4 ms at 10k [M] | — | Yes |
| 3 | Lock and exam-lock check | trivial | — | lock state (persistent) | ≈ 0 | ≈ 0 | ≈ 0 | [R] | **Never moved or skipped** | — |
| 4 | Export of the changed notebook (tablet renders the PDF, USB transfer) | tablet | streamed | A1 B2 (gated) | 1.5 s | 4 s | 15–30 s (large notebook) | [U]/[E] | Export only changed notebooks; strokes instead of rendered PDF if available (A2 recommendation 0) | **Yes**: per-page render time and size |
| 5 | Parse, per-page digest, changed pages | low | packed ≈ 0.76 MB per dense page | A1 | 0.02 s | 0.1 s | 0.3 s | [M] digest 2.5 ms per dense page | Use a digest, not string fingerprints (F1) | Yes |
| 6 | Command candidates on changed pages (S1) | CPU | recognizer | lock checked first | 0.1 s | 0.5 s | 1.5 s | [E] | Recognize only isolated short lines | Yes |
| 7 | Ledger reservation and journal (`putIfAbsent`, durable) | trivial | — | private store | 0.01 s | 0.02 s | 0.1 s | [M] model ≈ 2 µs per op in memory; fsync on disk [E] | **Never skipped** | Yes (fsync cost) |
| 8 | Question and context recognition (S2/S3) | **CPU heavy** | 0.6–2 GB recognizer | approved recognizer | 1 s | 4 s | 15 s | [E] | Staging, routing, cache for unchanged pages (C1) | **Yes** |
| 9 | Release the recognizer; admit the LLM | — | — | memory check | 0 s | 0.2 s | +6.3 s cold load | [H] | Bounded `keep_alive` | Yes |
| 10 | Context assembly and prompt fitting | trivial | KBs | A2 | < 0.01 s | < 0.01 s | < 0.01 s | [M] m01 0.055 ms | — | — |
| 11 | Scientific engines | ms | < 50 MB | A3 | < 0.01 s | < 0.01 s | ≤ 1 s (target cap) | [M] 0.5–0.8 ms; hostile up to 2.15 s today | Deadline in `Budget` (F3) | — |
| 12 | LLM prefill | GPU | KV ≈ 112 MB | Ollama | 0.3 s | 1 s | 2 s | [E] | Stable prompt prefix; 4k context | **Yes** |
| 13 | LLM generation | GPU | — | Ollama | 2 s (≈ 150 tokens) | 4.5 s (≈ 350 tokens) | 6.5 s (512 tokens) + 6.5 s repair | [E] from [H] 80 tokens/s | Bounded `num_predict`; constrained JSON to avoid the repair round-trip | **Yes** |
| 14 | Validation and PDF composition | ms | ≤ 4 MB | A2 | 0.01 s | 0.03 s | 0.1 s | [M] 1–32 ms | — | — |
| 15 | Upload, reconciliation listing, journal completion | USB | PDF | A1 B3 (gated) | 1 s | 2 s | 5 s | [U] | Idempotent flow; **never skipped** | **Yes** |
| 16 | Tablet shows the new document | tablet | — | firmware | ? | ? | ? | [U] | — | **Yes** |

## 2. Provisional end-to-end targets (from the `ANSWER` metadata change to the uploaded document)

| Scenario | Definition | Sum of stages 1–15 | **Target [T]** |
|---|---|---:|---:|
| **Best case** | Model resident, short question (≤ 3 lines, no formula), small notebook, poll right after the change | ≈ 7 s | **≤ 15 s** |
| **Typical** | Model resident, 3–5 lines including 1 formula, 10–20-page notebook, average poll wait | ≈ 24 s | **≤ 30 s** |
| **Difficult** | Cold model, multi-formula question, 40-page notebook, maximum poll wait, one repair round-trip | ≈ 70 s | **≤ 90 s** |
| Hard ceiling | Any request | — | **Abandon and report at 180 s**, with no partial upload. A2's chatbot timeout is 120 s for the LLM portion [R] |
| Engine-only answer (degraded, level 3) | No LLM | ≈ 10–20 s | ≤ 25 s |

**Excluded from these targets:** stage 0 (tablet persistence) and stage 16 (tablet display), until measured.

## 3. Shortest safe path to a usable handwritten response

**Priority order for effort:**
1. Correctness gates.
2. The largest waits.
3. Everything else.

| # | Lever | Saves (typical) | Safe? | Owner / approval |
|---|---|---|---|---|
| 1 | **Warm model** within an active session (bounded `keep_alive`) | 6 s per request after the first | Yes | A1 + owner (Ollama setting) |
| 2 | **Staged recognition plus a page-digest cache** (recognize the changed region and context misses only) | 10–30 s on multi-page notebooks | Yes, if completeness is preserved (C1) | A2 + A6 review |
| 3 | **Poll cadence:** keep A1's 15 s floor. Propose an adaptive schedule: 15 s while the tablet is connected and a change was seen in the last 10 min; slower when idle. **Going below 15 s needs Agent 1 and owner approval** (request budget, tablet load) | ≈ 0–7 s | Yes | A1 + owner |
| 4 | **Export only changed notebooks** (already the design) | proportional | Yes | A1 |
| 5 | **Constrained JSON decoding** to avoid repair round-trips | ≈ 5 s whenever a repair would happen | Yes | A2 + A1 + A5 (contract) |
| 6 | Output length bound (`num_predict` ≤ 512; adaptive detail) | 0–3 s | Yes | A2 |
| 7 | Engine deadline (F3) | protects against seconds-long stalls | Yes | A3 |
| 8 | Streaming digest instead of string fingerprints (F1) | 1 s+ on large notebooks; prevents OOM | Yes | A1 |

**Not acceptable** (never proposed):
- skipping the lock, exam-lock or ledger checks;
- answering from a cached response;
- uploading before validation;
- silent cloud fallback.

## 4. Measurement methodology (for L-criteria and the Agent 1 handoff)

Timestamp each stage boundary in the operation log, as **durations only**, with no content or identifiers:

`t_meta_change, t_poll, t_list_done, t_export_done, t_parse_done, t_s1_done, t_ledger_reserved, t_recog_done, t_llm_admitted, t_prefill_done, t_generate_done, t_pdf_done, t_upload_confirmed`

Report the median and p95 over ≥ 10 runs for each of the three scenarios, and the cold/warm state.
