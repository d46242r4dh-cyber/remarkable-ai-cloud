# P1f checkpoint 3 — activation hashing and recognition image encoding

Agent 2. Sections G (Agent 7 P7.2) and H (Agent 7 H-1).

**All numbers come from the shared cloud container** (Node v22.23.5, about 15 GB free at measurement time).
They are **not laptop measurements**. They show the relative improvement only; nothing here claims laptop
latency. Laptop measurement waits for the owner, under the resource policy (300 MB free, 30 s of stability,
sequential heavy work, no automatic retry after a resource failure).

Scripts (synthetic data, no network, no dependencies):
- `tests/fixtures/activation/perfSha256.ts`
- `tests/fixtures/recognition/perfBase64.ts`

Run them with `node --expose-gc <script>`.

## G. SHA-256 for activation fingerprints

**Change:** `src/activation/sha256.ts` streams the 64-byte blocks directly from the input.
- The message schedule, state and a 128-byte tail are reused module-level buffers.
- The hex output reuses one code buffer.
- Extra memory is constant whatever the input size. The old version copied the whole padded message and built hex strings byte by byte.
- The public API (`sha256`, `sha256Hex`) and every digest are unchanged.
- Non-`Uint8Array` input now throws a `TypeError` where the old version silently mis-hashed it.
- No skipped strokes: what is hashed is still the full claim text from `strokeHash`. Only the hash function changed.

**Identity evidence:** `tests/unit/activation/sha256.test.ts` (9).
- FIPS 180-4 vectors;
- every length from 0 to 320;
- block boundaries up to 4 MiB + 7;
- subarray views;
- calls do not affect each other, and the input is not mutated;
- Unicode equality with the verbatim legacy implementation (`tests/fixtures/activation/sha256Legacy.ts`);
- `strokeHash` equal to the legacy computation.

The whole activation suite passes unchanged.

**Measurements:** claim texts of 300 strokes per page; latency and memory are reported separately; two runs.

| Pages | Legacy (ms) | P1f (ms) | Identical | P1f array-buffer delta |
|---|---|---|---|---|
| 1 | 5.7 / 3.8 | 1.7 / 0.9 | yes | ≤ 45 KB |
| 20 | 89.9 / 74.9 | 16.9 / 14.3 | yes | ≤ 58 KB |
| 60 | 278.7 / 231.4 | 43.6 / 45.7 | yes | ≤ 85 KB |
| 200 | 873 / 772 | 191 / 141 | yes | ≤ 65 KB |

**Heap deltas** before garbage collection are mostly garbage from building the claim strings. They vary between
runs, from 0.3 to 6.8 MB, and are not a property of the hash.

**Engine baseline,** end to end (recognition stub, ledger, lock): 1, 20 and 60 pages took 9.3, 55.8 and 149.6 ms in the first run and 6.7, 35.6 and 96.2 ms in the second.

## H. Base64 for recognition helper images

**Change:** `base64(bytes, { signal?, maxBytes? })` in `src/recognition/helper/protocol.ts`.
- **Allocation:** writes ASCII codes into one preallocated `Uint8Array` and decodes it once. The old version concatenated strings per byte.
- **Validation:** a non-`Uint8Array` input raises a `TypeError`. Input above `maxBytes` raises a `RangeError` before any allocation; `models.ts` passes the helper's maximum image size.
- **Cancellation:** an aborted signal is honoured before any work. The function is synchronous, so a mid-call abort is not meaningful and is not claimed.

**Identity evidence:** `tests/unit/recognition/base64.test.ts` (7).
- RFC 4648 vectors;
- every length from 0 to 400, all byte values, and the maximum 2048 × 2048 bitmap, byte-identical to the verbatim legacy encoder (`tests/fixtures/recognition/base64Legacy.ts`) and to `Buffer`, which is used in the test only as an oracle;
- subarray views;
- malformed input, the size limit (exact limit accepted, one byte over refused), and a pre-aborted signal.

**Measurements:** two runs; heap and external memory are shown separately.

| Image | Legacy | Chunked | **P1f** | Buffer (reference only) |
|---|---|---|---|---|
| 1024² | 41 ms / 40 MB heap | 17 ms / 19 MB | **3.8 ms / 1.3 MB heap + 1.3 MB ext** | 0.1 ms |
| 2048² | 261 / 222 ms, 160 MB heap | 81 / 65 ms, 27 MB | **17.7 / 16.4 ms, 5.3 MB heap + 5.3 MB ext** | 0.4–0.5 ms |

- **Agent 7's target was 2.5 ms at 2048².** Only `Buffer` reaches it. Runtime `src` modules may not use Node APIs under the boundary rule, so using `Buffer` would need an owner or Agent 1 boundary approval (**OD-P1f-5**, proposal only). Otherwise `Buffer` could be used in Agent 1's adapter layer, which already has Node access, passing a string to the helper protocol.
- The P1f encoder is a 13–16× latency reduction with roughly 30× less heap churn. No dependency was added.

## Not done here
- No hashing shortcut. Skipping strokes or sampling would change activation identity.
- No worker threads. They would need Node APIs; out of scope.
- No laptop run, and no model execution.
