# Activation and delivery safety (Agent 2, P1c; P1d remediation)

Status: implemented and tested against mocks and synthetic fixtures only. Nothing here has been
verified on a physical reMarkable. Code: `src/activation/`, `src/ai/delivery.ts`.

## 1. Guarantees (as implemented and tested)

| Guarantee | Mechanism | Tests |
|---|---|---|
| PC and exam locks are authoritative; missing/corrupt lock state = locked | `lockState.ts` | `tests/unit/activation/engine.test.ts` (lock state) |
| Nothing is read while locked except AI Control (UNLOCK only, never during an exam) | `engine.scope` | engine tests |
| LOCK AI wins over ANSWER in the same batch | LOCK processed first | engine tests |
| A new LOCK AI is honoured even without notebook identity | identity-less branch applies the lock | `hardening.test.ts` (locks and identity) |
| Old ANSWER never activates after an unlock | epoch baseline v2 + stroke/cell claims | `hardening.test.ts`, `answerFlow.test.ts` |
| An incomplete or interrupted sweep never arms a notebook | `completeBaselineSweep(epoch, notebooks)` verifies each baseline; the record is written last | `hardening.test.ts` |
| **P1d** A notebook missed by the sweep is never armed empty (S6-D02) | no sweep-based empty baseline; a list of notebooks is required | `engine.test.ts`, `securityRemediation.test.ts` |
| **P1d** An incomplete or empty export never becomes a baseline (S6-D01) | `BatchInput.complete`; empty batches invalid | `securityRemediation.test.ts` |
| **P1d** A LOCK AI is applied before it is claimed; a failed write is retried (S6-D03) | `applyNewLocks` before `claim`; `recover()` applies leftover LOCK AI reservations | `securityRemediation.test.ts` |
| **P1d** A never-seen LOCK AI on a first look locks (S6-D04) | first-look branch applies new locks | `securityRemediation.test.ts` |
| **P1d** A request belongs to its lock epoch (S6-I01) | ledger `epoch`; `engine.authorizedFor` before generation, composition and every upload | `securityRemediation.test.ts` |
| A baseline with any recognition failure is refused | `flow.baseline` recognizes every page; any failure, cancellation or mixed enumeration → `recognition-failed` | `answerFlow.test.ts` |
| One command answers at most once, across restarts, moves, copies and export changes | all identities claimed; shape-based stroke claims | `hardening.test.ts` |
| A lock during generation, composition or delivery wins | re-checks before persisting and before each upload | `answerFlow.test.ts` |
| Crash recovery never regenerates | reserved/processing → abandoned; composed responses persisted | engine and flow tests |
| Ambiguous uploads are never blindly retried | `delivery-unknown` state, reconciliation | `answerFlow.test.ts` (delivery) |
| Retries use the same idempotency key and identical bytes | PDF persisted before the first attempt | `answerFlow.test.ts` |

## 2. Command identity (P1c)

Every command is located with **all** identities available for it:

- **Strokes** (preferred). Each stroke inside the command box is claimed by its
  *translation-invariant shape hash* (points relative to the first point, rounded to 1 px).
  A command is already seen if any of its strokes is claimed. This survives lasso moves,
  copied pages, page insertion/deletion/reordering, new exports and recognition-box jitter.
- **Page cell** (fallback). A trusted stable page key (Agent 1) plus a 48 px cell; the 3×3
  neighbourhood is checked.

A processed command claims **both** identities, and a later command is a duplicate if **either**
is claimed. This closes the P1b gap where a command known only by its strokes could later be
seen by its page cell (an export without strokes) and activate again.

Strokes with fewer than 4 points or smaller than 3 px (dots, specks) have no distinctive shape:
they are claimed by position, so tiny marks never suppress unrelated commands.

## 3. Epoch baseline (v2)

After every unlock, Agent 1 must baseline every watched notebook and then complete the sweep:

```
for each watched notebook: flow.baseline(notebook, fullExport, signal) === 'established'
engine.completeBaselineSweepChecked(epoch, allWatchedNotebooks) === 'complete'
```

A baseline records, for the epoch:
- `fps`: shape fingerprints of every stroke in the notebook;
- `occ`: occupied 48 px cells (any recognized content) per trusted page key;
- `cover`: whether *every* page with content came with strokes (`strokes`) and with a trusted
  page key (`cells`);
- and claims every command found under all its identities.

A later command is judged only through a mode the baseline covered. If it could not have been
seen (for example, the baseline was an image-only export and the command now has strokes), it
is consumed as pre-existing with the note `baseline-incomplete`. Fail closed.

Version-1 (P1b) or corrupt baseline records are treated as absent: the next batch establishes a
new baseline and answers nothing. The record is written last, so a crash mid-baseline leaves
none. The sweep marker is refused if the lock or epoch changed, a listed notebook lacks a
current baseline, or a listed notebook has no trusted identity.

P1d (S6-D02): the sweep marker is now a diagnostic record only. With or without it, the first
look at any notebook after an unlock is a baseline; a notebook is never assumed empty. An
incomplete first look (a page failed recognition, `complete: false`) establishes nothing (S6-D01).

## 4. Conservative suppression (known, accepted)

These cases suppress a legitimate command. Each is the safe direction, and each is resolved
by writing ANSWER again by hand:

1. **Shape-identical strokes.** A command whose stroke is point-for-point identical (after
   translation) to an already-claimed stroke, for example a copied-and-pasted ANSWER, is
   suppressed. Real handwriting is never identical at 1 px resolution across 4+ points.
2. **Partial rewrites.** Erasing part of an answered ANSWER and rewriting the rest: any
   surviving old stroke makes it the same command.
3. **Uncovered baseline modes.** After a baseline that lacked strokes or page keys, commands
   identified only through the missing mode are consumed (`baseline-incomplete`). This includes
   a genuinely new LOCK AI in that notebook during that epoch, if it can only be identified
   through the uncovered mode. The PC lock remains available and authoritative.
4. **Page-cell occupancy.** With page-cell identity only, a new command whose centre falls in
   a cell that held any content at baseline time is consumed as pre-existing.
5. **No identity at all.** Nothing activates, except that a LOCK AI is still applied.

Scaled commands (resized with the lasso) change shape. They are treated as new strokes unless
another identity (page cell) catches them. **Open item:** decide with the owner whether scale
normalisation is wanted. It would add more conservative suppression.

## 5. Delivery safety

Ledger: `composed → delivery-pending → delivered`. In addition:
- `delivery-pending → composed` on a definite failure;
- `delivery-pending → delivery-unknown` on an ambiguous outcome;
- `delivery-unknown → composed | delivered` after reconciliation;
- `failed` and `abandoned` from any non-terminal state.

- **Definite failure:** the transport throws an error with `uploadOutcome: 'not-sent'`. The
  upload provably never left the PC. It is retried on later passes, up to `maxAttempts` (3),
  then it fails.
- **Ambiguous outcome:** any other error, including cancellation during an upload, or a
  `delivery-pending` entry found at the start of a pass (a crash mid-upload). The entry
  becomes `delivery-unknown`. It is uploaded again only if one of these holds:
  - `port.reconcile()` returns `absent` (then retried within the attempt limit);
  - the port carries `guarantees.idempotentUploads === true` **issued** by `claimUploadGuaranteeIssuer()` (within the attempt limit). A port's self-declared guarantee is ignored (P1f, S6-I05c);
  - the owner confirms absence (`resolveUnknown(key, 'absent')`).

  `reconcile() === 'present'` or `resolveUnknown(key, 'present')` marks it delivered.
- **Same bytes:** the rendered PDF is persisted (`pdf-<key>`) before the first attempt and reused
  until the entry is terminal. Responses and bytes are deleted when the entry is terminal.
- **Locks:** under a lock, `composed` entries are abandoned. `delivery-unknown` entries are
  held: nothing is uploaded or reconciled while locked.

### What is established and what is not

| Transport | Duplicate prevention |
|---|---|
| Mock device (`tests/mocks/mockDevice.ts`) | **Simulated** (in-memory set of requestKeys) |
| Physical reMarkable | **Not established.** Agent 1 must either provide `reconcile()` (a read-only check that a document for the requestKey exists, for example by a title or metadata marker) or prove duplicate-safe uploads, before declaring `idempotentUploads`. |
| Error classification | Agent 1 must set `uploadOutcome: 'not-sent'` **only** when nothing was transmitted (for example, a connection refused before any request bytes were sent). |

## 6. Remaining physical verification

- Stroke export availability and coordinate stability across moves, copies and re-exports on
  the real device.
- Trusted page-key availability (proposal P-2) and its behaviour under page reordering and copying.
- Whether the device's upload path can be reconciled by requestKey.
- Sweep timing for large libraries (the baseline recognizes every page).

## P1e: historical LOCK AI after an explicit unlock

- A LOCK AI that Agent 1's `CommandProvenance` proves older than the unlock is never applied (note `historical-lock-ignored`).
- When its age cannot be established, the lock applies (fail closed) and the owner is asked to intervene (`lock-age-unknown`). Every command found is consumed, so the next owner unlock is final.
- A LOCK AI written after the first look is honoured immediately.
- `engine.baseline()` follows the same rules (S6-D04b).

Details: [OWNER-DECISIONS-P1E.md](OWNER-DECISIONS-P1E.md) §3.
