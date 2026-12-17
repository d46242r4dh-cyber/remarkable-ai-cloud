# P1f checkpoint 2 — response-record integrity and generated-command safety

Agent 2 (Cloud AI Development Lead). Branch `claude/hopeful-hypatia-airb3y`, on top of checkpoint 1 (`89e9d53`).
Synthetic data only. No shared contract changed (`git diff origin/main -- src/contracts` is empty).
Proposals below are **not approved** unless stated.

## 1. Generated-command safety (S6-E07b, S6-E07c) — defense in depth

`src/output/compose/commandSafety.ts` is now the single neutralizer. The chatbot re-exports it, and
composition and conformance use it.

- **`commandSkeleton(line)`** reduces a line, capped at 400 characters, to the letters that matter.
  1. Strip invisible and format characters: zero-width characters, soft hyphen, word joiner, bidi embeddings, overrides and isolates, tag characters, and the BOM.
  2. Apply NFKC (full-width and mathematical alphanumerics).
  3. Drop TeX control words such as `\text` and `\mathbf`.
  4. Apply NFKD, then drop combining marks.
  5. Map look-alikes: Cyrillic and Greek letters, and digits used as letters (0→O, 4→A, 5→S, 3→E, 1→I).
  6. Keep only A–Z.

  A line whose skeleton is ANSWER, LOCKAI or UNLOCKAI (plus the VV/L-for-I variants) is a command line.
- **`defuseCommandText`** splits on every line terminator: CR, LF, CRLF, U+2028, U+2029, NEL, VT and FF. It
  rewrites only whole command lines, as `the command word “…”`.
  - Academic prose that discusses the words is untouched ("Write ANSWER when ready", "lock-in").
  - A command split across two lines is not reassembled, which matches how the activation detector judges each line.
- **Composition:** `composeResponse` passes every block through `defuseBlocks`. That covers headings, paragraphs, notices, LaTeX, source
  labels and the quoted transcript of the student's own question. It adds the visible warning "A generated
  line that read as an activation command was shown as plain text."
- **Headings:** a plain "Answer" heading becomes "Final answer".
- **Conformance:** a new check, `no-command-lines`, fails a reply whose text, heading or LaTeX contains a command
  line. The only exception is an ASCII "Answer" section heading.
- **Titles:** `isGeneratedDocumentTitle` recognizes the bridge's own output titles after NFKC, so a polling
  layer can skip its own documents.

**Not an authorization boundary.** Activation trusts only handwritten commands, under the approved lock
rules. Neutralizing generated text reduces the chance that a document the bridge wrote is later read back
as a command; it is not what stops that.

Tests: `tests/unit/compose/commandSafety.test.ts` (69).
- 23 disguised forms;
- every separator;
- negative controls (prose and partial words);
- split commands;
- composed PDF neutralization;
- conformance failures;
- layering with the output policy;
- the title filter.

Mutation check: reducing the skeleton to plain A–Z filtering makes 21 tests fail.

## 2. Response-record integrity (Agent 7 S-3)

### Reproduction
Agent 7's method: flip the lowest bit of every byte of a stored response and load it through the public
loader. At P1e, plain JSON accepted 158 of 1,184 altered records.
`responseIntegrity.test.ts` keeps the same method as a negative control, and it still accepts flips on the
unsealed layout.

### Change (no new storage system)
`src/ai/recordIntegrity.ts` seals a record inside the existing PrivateStore value, with no new namespace or
store:

```
{"env":1,"kind":"ai-response","key":"resp-<requestKey>","len":<payload bytes>,"sha256":"<hex>"}\n<payload JSON>
```

`openRecord` never throws. It returns one content-free problem code:

| Code | Meaning |
|---|---|
| `missing` | No record. |
| `truncated` | The length does not match: an interrupted write, truncation or trailing bytes. |
| `header` | The header does not parse or has unexpected fields. |
| `unsupported-version` | The envelope version is not supported. |
| `kind` | A record of another type. |
| `identity` | A record copied from another key. |
| `checksum` | The payload hash does not match. |
| `payload-json` | The payload is not valid JSON. |
| `schema` | A strict schema mismatch, including a changed request identity, corrupted provenance, unknown fields or block types, or damaged composition. |
| `legacy-unverified` | A record written before P1f, with nothing to verify. |

`ResponseStore`:
- `save` refuses an invalid record with a `TypeError`.
- `load` returns only verified, schema-valid records.
- `inspect` (optional) reports why a record cannot be loaded.

### Delivery outcome
- **Corrupt record:** `deliverPending` routes it to `needs-owner` with reason `response-corrupt` and the problem code. The record is never rendered or uploaded. The damaged bytes are kept, not deleted, and the evidence holds only the code, the byte length and the attempt count, never content.
- **Missing record:** routed to `response-missing`. It is never regenerated.
- **Restart:** a new store over the same bytes reaches the same decision.

### Results
`tests/integration/ai/responseIntegrity.test.ts` (10):
- every single-bit flip of a sealed record: **0 accepted**;
- truncation at every 7th length, a partial write and trailing bytes;
- key, kind and version changes, malformed and wrong hashes, extra header fields, a falsified length;
- a record copied from another request, and a record resealed with another identity;
- 7 schema-damage variants;
- a legacy record;
- the delivery path, a missing record, restart, and a positive control that still delivers.

Mutation check: dropping the hash comparison makes 3 tests fail.

### Limits (documented, tested)
- **Not tamper resistance.** A checksum detects accidents. A writer with store access can recompute it; the last test shows such a forged record loading. Resisting tampering needs a keyed MAC whose key lives **outside** the store. Owner and Agent 1 decision **OD-P1f-3**; not implemented.
- **Legacy records.** Records written before P1f become `legacy-unverified`, so they go to the owner rather than being trusted. Owner decision **OD-P1f-4** (proposal): no migration rewrite, because accepting old bytes unverified is exactly the defect.
- **Policy difference with Agent 5.** Agent 5's #36a expects the outcome `failed`. The brief and Agent 5's own OD-8 proposal ask for `needs-owner`. Agent 5 compat now reports #36a as failing; this is recorded as a policy disagreement, not a regression.

## 3. Independent verification (this checkpoint's tree)
- **Focused suite** (activation, recognition, context, ai, compose, integration/ai, boundaries, production safety): 802/802.
- **Agent 6 @ `3057d02`:** 168 pass, 0 non-TODO failures, 197 skipped (other agents' modules), 11 TODO.
- **Agent 5 @ `028746d` compat:** 112 tests, 92 pass, 5 fail.

  | Failure | Classification |
  |---|---|
  | #24b, #36b, #36c | Contract or owner decision; open with Agent 5. |
  | #36a | Policy disagreement above. |
  | `[D-01 polling]` | OD-P1f-1 (late pages), from checkpoint 1. |
