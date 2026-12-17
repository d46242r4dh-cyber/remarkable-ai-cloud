# I8: core application integration, the first working version

Goal: the first complete workflow from a handwritten question to a response PDF on the device. In
this document that workflow is called **the first version**.

Status: **PROPOSAL and evidence.** It authorizes nothing:
- no merge, pull request, integration branch or change to `main`;
- no shared-contract change;
- no tablet, laptop or physical step;
- no model call or download, and no new dependency.

Sources: synthetic data only. The I7 documents are preserved. This document replaces none of them
except where §2 shortens the I7 order for the first version.

The combined tree is a disposable scratch merge of all 11 heads on `main`. It was never pushed.

## 1. Heads (fixed cutoff)

| Agent | I8 head | New since I7 | Relevant to the first version |
|---|---|---|---|
| A1 | `34d64f4` | 4 | E3a CP5: end-to-end extraction, acceptance tests, `docs/E3A-HANDOFF.md` |
| A2 | `89e9d53` | 2 | P1f: integer lock epochs and high-water mark (S6-D08); baseline coverage; tokens moved to `activation` |
| A3 | `33a1f32` | 4 | Contract evidence categories. D-29, R9-M10, R9-M11 and R9-P01 unchanged |
| A4 | `660d551` | 3 | K-1 storage preparation, deletion generations (not wired) |
| A6 | `820ed35` | 3 | S6 release-gate matrix |
| A7 | `799f5c1` | 1 | Owner resource policy (300 MB + declared peak) |
| A8 | `daec287` | 8 | R8.4: resource guard on the corrected owner policy; temporal command security; ensemble regression catalogue |
| A9 | `cda66b4` | 3 | R9.4 defect closure; end-to-end acceptance |
| A10 | `9ab9638` | 5 | UX10.3: design system and renderer acceptance; onboarding and activation review |
| A11 | `5c8549e` | 5 | Integration adapters to A1, A2, A3 and A5 |
| A5 | `0c242fb` | — | I7 checkpoint 4 (this batch builds on it) |
| main | `ed69d20` | — | — |

No branch touches `src/contracts`, `tests/mocks`, `package.json` or Agent 5 paths. All 11 heads
merge without conflict.

**Combined suite:** 4,401 tests: 4,040 pass, 134 fail, 140 skipped, 87 todo.
- 117 of the 134 failing identities are the I7 set, unchanged. All are Windows-dependent A1 and
  `main` identities, which remain "unverified", never "passing".
- The other 17 are cross-head; §4.4 explains each.

## 2. Shortest integration sequence for the first version

Each stage below is real code today, except the stand-ins named in its row. The acceptance test in
§7 runs all six stages together in the combined tree, with these stand-ins.

| # | Stage | Real component (owner) | What works now (combined tree) | Missing for the first version | Stand-in in §7 |
|---|---|---|---|---|---|
| 1 | PDF retrieval | A1 snapshot store; `DeviceClient.exportPages` | Snapshot publish (Windows only) | Read-back API with checksum check; `DeviceClient` | S1, S6 |
| 2 | Handwriting extraction and recognition | A1 `extractNotebook`; A2 region classifier, helper protocol, ensemble, validation | Extraction of A1's synthetic ink. A2 finds exactly A1's two lines (16 and 10 strokes) | Point-to-page-unit conversion (CC-1); helper process and model (E3b, unauthorized) | S2, S3 |
| 3 | ANSWER detection | A2 activation engine, lock, ledger | Detection, idempotence, lock epochs | Trusted notebook identity; trusted page count (OD-P1f-1) | S7 |
| 4 | Academic reasoning | A3 solvers through A2's chatbot | `3x - 5 = 7` gives x = 4, verified by the engine | Local `LlmProvider` (owner approval); A3 correctness defects (§4) | S4 |
| 5 | Response PDF generation | A2 compose and renderer | One-page response, 12,473 bytes, opened by A1's PDF reader | Renderer defects F-R1 and R9-G02 (§4) | none |
| 6 | Secure storage and delivery | A2 ledger and delivery; A1 store and upload | One upload; byte-identical to the render; no second upload | Windows `PrivateStore` (§3); real upload | S5, S6 |

### Sequence

Each step replaces one stand-in. Integration may proceed to the next step only when the §7 test
still passes with that stand-in replaced by the real component. Where a component exists only on
Windows, that run happens on Windows under the laptop rules.

1. **W0. Owner approvals for the first version.** These are the only ones needed:
   - CC-1 and CC-2 (§6);
   - the local `LlmProvider` (Ollama, qwen2.5:1.5b at num_ctx 4096, per Agent 2's conformance
     procedure);
   - E3b, a local recognition model behind the helper;
   - OD-1 as implemented (durable `cancel`);
   - OD-P1f-1 (new pages, §4.1).

   Other decisions stay where I7 placed them.
2. **W1. Storage (A1).** A `PrivateStore` meeting §3. Every later step persists through it.
3. **W2. Device (A1).** A `DeviceClient` that:
   - reads back snapshots;
   - converts units (CC-1);
   - supplies a trusted identity and page count;
   - uploads, throwing `uploadOutcome: 'not-sent'` only when no bytes left the PC.

   This replaces S1, S2, S6 and S7.
4. **W3. Recognition (A1, model E3b).** A helper process behind A2's `HelperTransport`. The §7 fake
   helper is its executable specification: one request line in, one validated response line out,
   with region-relative stroke input. This replaces S3.
5. **W4. Language model (A1).** An `LlmProvider` that passes:
   - Agent 2's conformance kit;
   - Agent 6's local-AI acceptance (S6-E10).

   This replaces S4.
6. **W5. Composition root (A2 with A1).** The wiring in §7 `workflow()` is Agent 2's documented
   wiring (`docs/agent2/INTEGRATION.md`):
   - `recover`, then deliver;
   - check the scope before export;
   - full exports only;
   - a checked baseline sweep.

   Agent 2 owns the root and Agent 1 hosts it.
7. **W6. First Windows run, then physical.** Synthetic notebook, AI locked by default, owner
   unlock. This follows I7 stages 13–14 and Agent 6 S4 §2.8, including its fail-stop rules.

**Parallel, not blocking W1–W5:** A3 correctness (§4) and A2 renderer fixes. **Both must be done
before any student use.**

**Order rationale.** Storage comes first because activation, ledger and delivery all persist
through it. The device comes before recognition because recognition consumes the converted export.
The language model comes last because the engine answers verified maths without it. The stub LLM
is called only for the explanation section.

## 3. Minimum storage and compare-and-set requirements for Agent 1 (advisory)

The first version needs **no new store method and no compare-and-set method**. Agent 2 uses only
the five `PrivateStore` methods and builds its transitions on `putIfAbsent` tokens. A real store
must make these semantics true on Windows:

1. **`putIfAbsent`:** atomic exclusive create, with exactly one winner across processes. Durable
   (file and directory flushed) before it resolves `true`. Never a partly written value. It carries
   the reservations, claims, transition tokens, attempt tokens and cancellation markers.
2. **`put`:** atomic, durable replace (temporary file, flush, replace, directory flush).
3. **`get`:**
   - returns the exact bytes, or `null` only when the key is absent;
   - **throws** on an unreadable or corrupt value, so the caller fails closed;
   - a per-record checksum lets the store detect corruption. This also narrows S6-I09 at the store
     layer, but does not replace Agent 2's fix.
4. **`delete`:** durable. **An absent key succeeds**: Agent 2 deletes `att-1`..`att-12`
   unconditionally.
5. **`keys`:** complete records only; never temporary files.
6. **Keys:**
   - opaque, case-sensitive strings of 1–256 characters (the mock's bound). Agent 2 uses
     `[a-z0-9-]`, up to about 112 characters;
   - never used as file names directly. Encode or hash them, or refuse keys outside C-S3-2, so
     `.`, `..`, `CON` and case-colliding keys are safe (C05/C05b/C05c).
7. **Values:**
   - at least 4 MiB, with a typed error above that;
   - a one-page response PDF is 12,473 bytes, and the renderer allows at most 40 pages.
8. **Location:** under the verified private root, behind the snapshot store's root gates; never in
   the repository.
9. **One bridge instance:** an instance lock. Cross-process `putIfAbsent` atomicity is still
   required, because a CLI command may run beside the bridge. Agent 2 writes the lock record and
   its high-water mark with plain `put`, so the bridge must be their only writer process. Within
   it, lock operations run one at a time, in call order: read, decide, write the record, write the
   mark. One controller instance is not enough (Agent 6 S7-D09). Agent 2 enforces this order from
   `109d12a`, within one process only. A second writer process still needs compare-and-set
   (OD-P1f-7). At the post-cutoff heads nothing else writes the lock record (§11, S1; §11.1,
   `a2lockrace.compat.test.ts`).
10. **Startup recovery:** removes temporary files only, never a complete record.
11. **Namespaces used by the first version:** `lock`, `ledger` and `activation`.

**Acceptance:**
- Agent 5's `store.compat` without skips (2 pass, 9 skipped, 2 todo today);
- Agent 2's `securityRemediation` I-2, I-3 and I-8, with two real processes on Windows;
- Agent 6's two-process storage kit, `s7StoreKit.test.ts` (A6 `1d71bb2`; Agent 1 sets
  `A6_STORE_ADAPTER` to a module exporting `openStore(dir)`).

**Not needed for the first version:**
- compare-and-set, revisions or generations. Before a second process (for example, a PC lock or
  unlock command) writes the lock record, Agent 2 puts those writes on compare-and-set: an
  exclusive token per write, or P2 (OD-P1f-7);
- backups, retention classes or repair;
- an anchor outside the store (S6-D08c, whole-store restore, stays a documented limit).

The `VersionedStore` proposal (P2, I6/I7), with compare-and-set revisions and intent-first
deletion (Agent 6 S1 and S3), is still required before Agent 4's study storage and before
multi-process use beyond `putIfAbsent`. Agent 4's `ProposedVersionedStore` and Agent 2's
compatibility notes agree on this.

## 4. Release-blocking defects, consolidated by existing owner

The **First** column records whether the defect blocks the first version.
- **yes:** the workflow cannot run or would print something wrong.
- **use:** it blocks any student use, but not the first test run.
- **later:** it blocks release, but not the first version.

"Reproduced" means reproduced by Agent 5 at the I8 heads. Severities are the reporters'.

### 4.1 Agent 1 (components; the owner authorizes each)

| Item | First | Note |
|---|---|---|
| `PrivateStore` (§3), including C05/b/c key safety | yes | No real store exists |
| `DeviceClient`: read-back, CC-1 conversion, upload with `not-sent` semantics | yes | Snapshot store has no read-back API |
| Trusted identity (`notebookKey` from tablet metadata) | yes | Without it nothing activates (by design) |
| Helper process and transport; local recognition model (E3b) | yes | E3b not authorized |
| Local `LlmProvider` | yes | Needs owner approval; also closes S6-E10 with A2 |
| Trusted page count (`device-metadata`) | use | OD-P1f-1: a question on a page first seen after the unlock is not answered. S6-D01d needs it too. `a2polling.compat` 8/9 |
| S6-K07 duplicate PDF objects (Low); K01 boundary test (Medium) | later | R-PDF-1 |
| Dense change detection runs out of memory at 60 pages (A7) | later | |

### 4.2 Agent 2

| ID | Severity | First | Status |
|---|---|---|---|
| Composition root | — | yes | Missing. §7 `workflow()` is its shape |
| F-R1 / R9-G02: characters outside WinAnsi (✓, ✗) print as `?` | P1 (A10); Medium (A9) | yes | Open at 89e9d53. The §7 response's check line "✓ Substitution…" prints as "? Substitution…" |
| S6-I09/I09b: stored response checked for shape only | Medium | use | Open (A6 reproduced; A7 S-3) |
| S6-E10: `local: true` accepted by declaration | Medium | use | Open; closes with a connector passing the kit |
| R9-C01: warnings not rendered | Medium (A9) | use | Open at 89e9d53 |
| R9-C02: no "no answer" notice | Low (A9) | use | Open at 89e9d53 |
| R9-L02: physics hint leak in guided modes | High (A9) | use | Open; `src/ai/study.ts` unchanged. Guided modes wait for it |
| C05: guided modes drop "Could not read the question" | Medium-High (A9) | use | Open |
| Context gap fixed at 180 units, not calibrated on real layouts (A9 blocker 3) | — | use | Open; `src/context` unchanged. Works at 40 pt in the fixture. A blank line between question and ANSWER (80 pt, about 252 units) gives "No question was found above ANSWER" (fail-safe) |
| S6-E07d: `\mathrm{ANSWER}` becomes a standalone command line in the response | Low-Medium | later | Open |
| S6-D08/D08b/D08d | Low-Medium | — | **Fixed at 89e9d53**: `a2activation.compat` 8/8, including `[I6 D-08 rollback]`. Agent 6 to verify. D08c (whole-store restore) remains a documented limit |
| #24b and #36b/#36c compatibility divergences | — | — | Accepted as the integration baseline (§9) |
| CAS tokens never removed (A7 S-5; 4 per delivered answer) | — | later | Retained for the first version (§9) |
| **I8-F2:** the fixed "could not read" reply is labelled AI-generated; no model was called | Low | use | New. `composeClarification` uses source `general-knowledge`. Same class as R9-I01's open label part. §7 todo test |
| **I8-O1** (observation): A2 classifies the command line `answer` as a **math** region | — | — | Classified on A1-reconstructed ink, with a script cue. ANSWER is detected only if the helper returns kind `text`. A math-only model would print `\mathrm{ANSWER}`, and the command would silently not fire (fail-safe). A2 routing, A8 measurement, and the A1 helper requirement in §2 W3 |

### 4.3 Agent 3

| ID | Severity | First | Status at 33a1f32 |
|---|---|---|---|
| R9-M10: "Convert 180 degrees to radians" gives 180, `verified-exact` | High | use | Reproduced |
| R9-P01j/h: "momentum change" gives p = 20, `verified-checked` (correct: 12) | High | use | Reproduced (also kinetic energy: 49 instead of 40) |
| R9-M11: linear system plus a wrong student answer gives "no solution", verified | High | use | Reported by A9; `answers.ts` unchanged |
| D-29: stated drag answered drag-free | High | use | Reproduced (`a3science` 5/6, `a3academic` 10/12) |
| Physics labelled `verified-checked` | — | use | Owner decision OD-10. Agent 5's recommendation is unchanged: `rule-based` until D-29 and P01 are fixed. Agent 3 asked Agent 5 to decide; the decision is the owner's |
| **I8-F1:** "solve 3x - 5 = 7" read as **one math block** gives "Not supported" | Medium (functional; fail-safe) | yes | New. The same text as a text block, or `3x - 5 = 7` as maths, is solved and verified. A2 classifies such a line as math, and a real helper may too. Fail-safe. Owner A3 (maths input accepts an instruction word); A2 informed. §7 todo test |

### 4.4 Agents 4, 6, 7, 8, 9, 10 and 11

| Agent | Item | First | Note |
|---|---|---|---|
| A4 | Flashcards saved automatically while memory is on (`service.ts:489`); G11/G11b; G13 | later | Study features are not on the first-version path. OD-5/OD-9 and the P2 store apply |
| A6 | Re-verify at the I8 heads: S6-D08 closure; Agent 5 fixes D08e, I04c and D01e | use | Verification, not a defect |
| A6 | 6 `s4CasStorage` failures: the non-vacuity guards no longer hold at A4 `660d551` | — | Cross-head. A4 now encodes keys at the store boundary (`meta.epoch` is stored as `meta-pepoch`), so faults injected by the logical key hit nothing. The tests target A4 `b9eef59..4e74927`. Re-target. No regression is shown; the properties are unverified at `660d551` |
| A6 | 2 resource tests expect `RAM.AGENT7_STOP` 500/1,000 MB | — | Cross-head: Agent 8 moved these to `SUPERSEDED_R83` under the owner's corrected policy (A7 P73). Re-baseline |
| A7 | Caller deadline F-1 (A3); performance items S-1, H-1, G-1, G-2 | later | Resource policy applies to every W-step run on the laptop |
| A8 | D-1/D-2 await the owner; superseded requests (tmp-48/49) for A2 | later | |
| A9 | 9 endurance failures: `activation` keys = 4 + 4n | — | Cross-head: A2 P1f moved the never-removed CAS tokens into `activation`, and Agent 9's bound (≤ 4) predates that. Every duplicate, terminal and settled-state assertion before it passes; the total-key bound after it is not reached. Re-baseline once A2 sets the retention rule |
| A10 | F-R1, F-R2, F-R7 and R9-G02 via A2 | yes (F-R1, G02) | |
| A11 | none | — | §5 |

### 4.5 Agent 5 (own)

| ID | Severity | Status |
|---|---|---|
| S6-D01e: the activation model accepted out-of-range page indexes as a complete batch | Low | **Fixed in I8** (`tests/agent5/models/activation.ts`). Regression test `[I8 S6-D01e]`; the mutant without the range check fails it |
| S6-D08e, S6-I04c | Low-Medium, Low | Fixed in I7 (`i7ModelFixes`). Awaiting Agent 6 (H6-6) |
| Agent 6 S7 R4: S6-I04c was still open in the I7 journal model. `Coordinator.create` bound the digest of whatever bytes it was given | Low | **Fixed in I8 CP4** (`tests/agent5/models/journalStore.ts`). `createVerified` binds only a deterministic re-render of the stored composition, and `send` starts a transport only with exactly the bound bytes; anything else goes to `needs-owner`. Two `[I8 S6-R4]` tests; 5 mutants caught. `create` is kept, so the I7 behaviour stays reproducible |

## 5. Agent 11 adapters (`prototypes/agent11/integrationAdapters.ts`)

**None is needed for the first version.** It delivers a plain response PDF from Agent 2's composer
and touches no other data.

| Adapter | Purpose | Needed when |
|---|---|---|
| `recognitionToRecord`, `indexRecognition` | Search index records | F06 search (I7 stage 10; OD-12) |
| `templateToWritePdfArgs` | Templates into A2 `writePdf` | F07 templates |
| `extractionToSourcePage`, `planToOverlayPages` | Annotated copies via A2 `renderOverlayPdf` | Overlay features (I7 stage 8+) |
| `questionBoxFromBlocks` | Question box from blocks | Overlay placement |
| `withoutTemplateInk` | Removes printed bridge-template ink that A1 reads as handwriting | **The first page with a bridge template.** Until then the first version is validated on blank pages. A lined or template page is out of its acceptance scope |

Agent 11's requests stay deferred and unchanged:
- A1 calls the mask;
- A2 renders overlays inside delivery;
- OD-12 search namespace;
- an A1 CLI search command.

## 6. Shared-contract proposals for owner approval

The first version needs **no type change**. Two documentation-only clarifications remove the
remaining ambiguity. They need the owner's approval and Agent 1 to apply them (Agent 1 owns
`src/contracts`); Agent 5 changes nothing.

**CC-1: one coordinate system.**
- `BBox` (recognition) and `ActivationEvent.bbox` use the units of `Stroke.points`: reMarkable 2
  page coordinates, 1404 × 1872, origin top-left, y down.
- A producer that reads PDFs converts points with one uniform factor, k = 1404 / page width in
  points, and clamps to the page.
- This answers Agent 1's E3a open question: **page units, not points**. Agent 2's thresholds already
  assume these units: 180-unit context gap, 100-unit segment gap, 48-unit identity cell, and boxes
  no larger than the page + 4.

**CC-2: `PrivateStore` semantics.** The comment block in `store.ts` states §3 items 1–6:
- what is atomic and what is durable;
- `get` throws on corrupt data;
- deleting an absent key succeeds;
- keys are opaque and case-sensitive;
- callers use keys that match C-S3-2, `^[a-z0-9][a-z0-9_-]{0,127}$`, and are not a Windows
  reserved name. The store still encodes keys and never uses them as file names. Added in I8 CP4
  for Agent 6's S1 (§11). Agent 2's and Agent 4's keys already comply.

**Not essential now** (kept where I7 placed them):
- `ActivationConfig.pageCount` (Agent 2's own type);
- `ReconcileRequest.byteLength?`;
- A1-001/A1-002 and the RC-* recognition fields;
- Agent 2's P-1..P-13 (P-10 struck, alternatives).

**Agent 1's other E3a questions** (advisory; Agent 2 decides recognition details):
- **Crossed-out words** reach Agent 2 as plain strokes. Agent 2's classifier marks struck regions,
  and a struck `~~ANSWER~~` can never be a command.
- **Corrections as alternatives** wait for P-10.
- **The ledger key** is computed by Agent 2 from strokes. Agent 1 hashes nothing.

## 7. Combined-tree end-to-end acceptance test

`tests/integration/agent5/firstWorkflow.test.ts`. It skips on any tree without the modules (all
branches, including this one) and runs in the scratch combined tree.

**Chain:**
1. A1 fixture PDF.
2. A1 `extractNotebook`.
3. S2 converter.
4. Mock device export.
5. **The real A2 region classifier, helper wire protocol (`createHelperRegionRecognizer`,
   `stroke-native`) and ensemble**, with S3 behind `HelperTransport`.
6. A2 recognition validation, activation, context and chatbot, with A3's `createScienceSolvers()`.
7. A2 compose, `renderResponsePdf`, ledger and delivery.
8. Mock device upload.

**What it adds to Agent 9's e2e:** Agent 9's test uses an oracle `createSyntheticRecognizer` and
a scripted port. This test adds:
- the real recognition path and helper protocol;
- the shared `isRecognitionResult` check at the seam;
- delivery to the mock device with byte identity;
- Agent 1's PDF reader opening the response;
- durable cancellation;
- the unreadable-question path.

It does not repeat Agent 9's endurance or fault tests, or Agent 6's security tests.

| Test | Result (Node 22 and 24) |
|---|---|
| One verified answer (x = 4): composed, labelled MOCK, delivered once, byte-identical to the render, opened by A1's reader; a second look and delivery change nothing; page untouched | pass |
| Cancelled before delivery: never uploaded; ledger `abandoned` | pass |
| Helper cannot read the question: no model call, nothing solved, "Could not read the question" delivered | pass |
| I8-F1 mixed line as one math block | todo (fails as documented) |
| I8-F2 "could not read" reply not labelled AI-generated | todo (fails as documented) |

**Mutation check** in the scratch tree: each mutant was applied, then the file restored.

| Mutant | Caught |
|---|---|
| Cancel of a composed entry does nothing | yes |
| Helper input absolute, not region-relative | yes |
| Uploaded bytes differ from the response render | yes |
| `delivered` never recorded | yes |
| ANSWER threshold 0.99 | yes |
| Helper error turned into a guess | yes |
| Ensemble guesses an unreadable region | yes |
| Cancel marker ignored | **survives, equivalent:** a composed entry is already `abandoned` by the ledger. The marker guards concurrent coordinators only |

**Also green in the combined tree:**
- Agent 2 `securityRemediation` 53/53 (I-1..I-10);
- Agent 9 `e2e` 5/5;
- Agent 1 `e3aAcceptance` 6/6;
- Agent 2 `conformanceP1e` 10/10.

| Stand-in | Replaced by (owner) |
|---|---|
| S1 in-memory fixture PDF | Snapshot read-back (A1) |
| S2 converter | `DeviceClient` conversion per CC-1 (A1) |
| S3 fake helper | Helper process + model (A1, E3b) |
| S4 stub LLM | Local `LlmProvider` (A1, owner approval) |
| S5 memory store | Windows `PrivateStore` (A1) |
| S6 mock device | `DeviceClient` (A1) |
| S7 identity from the handle | Trusted identity (A1) |

## 8. What each agent must finish before integration proceeds

| Agent | Before the first version can be integrated | Before student use | Not on the first-version path |
|---|---|---|---|
| A1 | W1 store (§3); W2 `DeviceClient` with conversion, identity and upload semantics; W3 helper transport; W4 `LlmProvider` (after approval); host the composition root | Trusted page count; resource-checked Windows run | A11 requests; search CLI |
| A2 | Composition root (with A1); F-R1/G02 glyphs; I8-O1: a command word in a math-classified region reaches a text reading (A2 routing, or the W3 helper requirement) | I09, E10, C01, C02, C05, R9-L02, I8-F2 | E07d; token retention rule (with A6 and A9) |
| A3 | I8-F1 (instruction word in a maths block) | R9-M10, R9-M11, R9-P01h/j, D-29; OD-10 labels per the owner | — |
| A4 | — | — | Auto-save (OD-9); P2 store adoption; G11/G13 |
| A6 | — | Re-verify at the I8 heads; re-target `s4CasStorage` and the resource tests; verify the A1 store (two processes) and the LLM connector (E10) on delivery | — |
| A7 | Declared peak memory for the helper and the LLM before W3/W4 laptop runs | F-1 deadline | Other performance items |
| A8 | — | I8-O1 measurement on realistic ink once a recognizer exists | D-1/D-2 (owner) |
| A9 | — | Re-baseline the endurance bound at A2 P1f; reliability on the integrated tree | — |
| A10 | Confirm the renderer fixes (F-R1, G02) | F-R2, F-R7 | Onboarding as designed |
| A11 | — | — | All adapters (§5) |
| A5 | Re-run §7 and the combined tree at each A1 or A2 delivery; keep the stand-in table current | — | — |

## 9. Answers to Agent 2's P1e handoff questions

1. **#24b (pass-level cancellation) and #36b/#36c (`needs-owner` vocabulary):** accepted as the
   integration baseline, pending the owner's OD-1 and OD-8. No safety property is lost:
   `cancel(key)` is durable, and §7 covers it.
2. **CAS tokens:** retained for the first version.
   - Measured growth is 4 tokens per delivered answer (Agent 9 endurance, exactly 4 + 4n).
   - Before release, Agent 2 proposes a pruning rule that can never re-enable a transition, for
     example deleting only tokens whose entry has moved past them. Agent 6 verifies it, and Agent 9
     re-baselines its bound.
   - Agent 2's P1e handoff still names `ledger/cas-…`; P1f moved the tokens to `activation`.
3. **What the integrated tree runs:**
   - Agent 2's I-1..I-10;
   - this §7 test;
   - Agent 5's compatibility suites. At the I8 heads:

     | Suite | Result |
     |---|---|
     | `a2` | 32 pass, 3 fail (the divergences above) |
     | `a2activation` | 8 pass, 2 todo |
     | `a2polling` | 8 pass, 1 fail (OD-P1f-1) |
     | `a2study` | 22/22 |
     | `a3academic` | 10 pass, 2 fail (D-29) |
     | `a3science` | 5 pass, 1 fail (D-29) |
     | `authorization` | 10/10 |
     | `hintpolicy` | 21/21 |
     | `hintpolicy-i6` | 8/8 |
     | `store` | 2 pass, 9 skipped |

`readiness-gates.json` is unchanged since I7. Its new evidence is recorded here, not there:
- S6-D08 fixed at A2 `89e9d53`;
- the §7 test;
- I8-F1, I8-F2 and I8-O1.

## 10. Post-cutoff developments (reported separately; the cutoff in §1 is unchanged)

Eight branches moved after the cutoff. Their changes were checked on a second scratch merge of the
latest heads (no conflicts; never pushed), using:
- the §7 test;
- Agent 5's compatibility suites;
- the §4 probes.

The full combined suite was **not** re-run.

| Agent | Head | What changed for the first version |
|---|---|---|
| A2 | `7d1a2c1` (P1f CP2–CP5) | Response-record integrity and generated-command safety (CP2). Local-transport **readiness checks** R1–R10 (`src/ai/localTransport.ts`, not a connector). Proposal OD-P1f-9. **F-R1/G02 still open** (the PDF still prints "? Substitution"). CAS tokens still 4 per answer. Agent 6 should verify CP2 against S6-I09 and E07d |
| A3 | `1c2da8d` | R9-M10 and R9-P01h/i/j now give correct results in Agent 5's probes: "180° = π rad"; Δp = 12 kg·m/s; ΔE_k = 40 J. Agent 9 to verify. Physics is still `verified-checked` (OD-10). **D-29 open** (`a3science` 5/6, `a3academic` 10/12). **I8-F1 open** (a maths block with "solve" is still "Not supported") |
| A9 | `a5608b6` | Handoff to Agent 5 (`R94-HANDOFFS.md` §4) |
| A11 | `3c8ee28` | Patches for Agents 1, 2 and 5 |
| A4, A7, A8, A10 | `6fbfcba`, `f130023`, `541c6f4`, `ab0592f` | Not on the first-version path. A8 reports S6-H02 and S6-H03 closed in its resource guard (not verified here) |

**Results on the latest heads:**
- §7 test: 3 pass, 2 todo (I8-F1 and I8-F2 still open).
- `a2` compat: 31 pass, 4 fail. The new failure is **#36a**: a corrupt stored response now ends
  `needs-owner`, not `failed`.
  - The safety property holds: nothing is rendered or uploaded, and the entry stays `needs-owner`
    on the next pass.
  - #36a joins #36b and #36c under D-16 and OD-8.
  - The historical assertion is kept, as in I7.
- Every other compatibility suite is unchanged.

**Agent 9's handoff to Agent 5.**
- Its seven blockers match §2 (W1–W5) and §4. Its e2e tests E2E-1..5 remain the mandatory gate,
  alongside §7. Both use the same stand-in replacement rule.
- **OD-8 is the owner's decision.** Agent 5's I7 recommendation is unchanged: `needs-owner`.
- The template-ink report (Agent 11) is covered by the blank-page scope in §5.

**Agent 11's `agent5.patch`: received, not applied.**
- It adds a `search` namespace to `src/contracts/store.ts`. That is a shared-contract change for
  F06 (OD-12): it needs owner approval and Agent 1, and the first version does not need it.
- Its test `a11search.compat` imports `src/agent11/*`, which no branch contains (Agent 11's "Step
  0"). It would fail to load in every tree today.
- Both wait for I7 stage 10. Agent 5 will then add the test in a skip-if-absent form.

**For W4** (Agent 1's local `LlmProvider`): Agent 2's R1–R10 are the concrete transport
requirements:
- loopback by literal address;
- pinned model name and digest;
- no model-management endpoints;
- size limits and a mandatory timeout;
- late responses discarded.

## 11. Agent 6's minimum security requirements (S7): Agent 5's response

Received after the cutoff, as a session message from Agent 6 (A6 `4af06b7`,
`docs/agent6/S7-STATUS.md`). Checked against primary sources in the scratch tree `combo8c`: the §10
post-cutoff heads plus A6 `4af06b7`, never pushed.

| Item | Agent 5 | Change to Agent 5's proposals |
|---|---|---|
| S1: security records on compare-and-set with a revision; C-S3-2 keys | **Agree** as the target. Agent 2's ledger transitions are compare-and-set built on `putIfAbsent` tokens, and its keys comply. The lock record and the high-water mark use plain `put` (`lockState.ts`). That is safe only with one writer. In the post-cutoff tree only `lockState.ts` writes the `lock` namespace | §3 item 9 and "Not needed" state the single-writer condition. CC-2 adds the caller key rule |
| S2: fail closed (absent or corrupt lock record, corrupt mark, corrupt or misfiled response) | **Agree.** Agent 5's lock models already read an absent or corrupt record as locked | None |
| S3: deletion intent first, then a new epoch | **Agree.** Agent 4's study storage; not on the first-workflow path | None |
| S4: content-free evidence | **Agree** | None |
| R1, R2: envelope; a checksum, not a MAC | **Agree.** A keyed MAC is an owner decision after the first run | None |
| R3: uploaded bytes are the rendering of the stored composition | **Agree.** The §7 golden path checks byte identity with `renderResponsePdf` | None |
| R4: I04c open in Agent 5's I7 journal | **Accepted; fixed in I8 CP4** (§4.5) | None |
| B1: integer sequence; mark written after the record | **Agree.** Agent 5's I7 OD-4b wording differs: mark first, and a record above the mark also locks. Both fail closed on a restored older record. The only extra case the I7 wording catches is a record restored with an older mark, which B4 already excludes. Agent 5 accepts Agent 2's design for OD-4b | None. Every lock-record write takes a new number, as Agent 2's does. Agent 5's power-loss model reuses the epoch for LOCK (`durableFs.lockInEpoch`), and a restored pre-LOCK record reads unlocked there (probe). It is not a template for sequencing |
| B2: S6-D08f, a sequenced record with an absent mark reads locked | **Agree.** Agent 5's models already lock: a record at epoch ≥ 1 with no mark reads `ahead-of-mark`. Their explicit epoch-0 baseline matches B2's legacy exception. Still open at A2 `7d1a2c1` (Agent 6 todo). Owner A2; not on Agent 6's blocker list | None |
| B3, B4 | **Agree** | None |

**Agent 6 tests among the 134 combined-run failures at the I8 cutoff:** 8, all cross-head (I8-X2,
I8-X3).
- `s4CasStorage` (6):
  - "a corrupt epoch record fails closed: no read returns data and no write succeeds";
  - "a corrupt record is reported, never overwritten by an update, and still removable by
    deletion";
  - "conflict recovery is bounded: a permanently contended key gives up with "conflict"";
  - "two processes adding cards concurrently keep both additions (G11b at protocol level)";
  - "a stale writer (another process) that finishes after delete-all cannot make its data visible
    (G11 at protocol level)";
  - "a write racing a memory-off switch is compensated: no new live data, earlier data untouched".
- `s5Recognition` (1): "the 300 MB floor and the stricter 500 MB stop are never relaxed;
  instability and missing readings stop at once".
- `s6Resource` (1): "control: stricter workload thresholds are allowed, never looser than the
  300 MB owner floor; paging stops".

**At A6 `4af06b7` over the post-cutoff heads** (`combo8c`, Node 22 and 24):
- the six `s4CasStorage` tests pass under the same titles;
- the two resource tests are retitled for the current owner policy and pass;
- file totals: `s4CasStorage` 18 pass, 1 todo; `s5Recognition` 10 pass, 2 todo; `s6Resource`
  4 pass, 5 todo.

I8-X2 and I8-X3 are resolved by Agent 6's update.

**Agent 6's workflow gate:**
- `s7Workflow` W1–W12: 12/12 in `combo8c` (Node 22 and 24). It is the security gate for the first
  workflow, beside §7 and Agent 9's E2E-1..5. §7 does not repeat it.
- `activationAdversarial`: 21 pass, 1 todo (D08f).

### 11.1 Agent 6's second message (A6 `1d71bb2`): reconciliation with §3

Agent 6 verified the I7 and I8 model fixes and set five conditions for "no compare-and-set in the
first version". Checked at A2 `79275a6`, which contains the `ddfc903` that Agent 6 cites.

| Point | Agent 5 |
|---|---|
| 1. Model fixes verified; info: a lock record of the wrong shape returned `locked: undefined` | **Fixed in I8 CP5.** `effectiveLockStrict` and `durableFs.lockDecision` read any other shape as corrupt (locked). Two `[I8 lock shape]` tests; 4 mutants caught |
| 2a. `putIfAbsent`: one winner across processes, durable before `true` | **Confirm** (§3 item 1) |
| 2b. Atomic, durable `put`; exact `get`, `null` only when absent, throws on corruption | **Confirm** (§3 items 2–3) |
| 2c. Keys refused or encoded, never used directly as file names | **Confirm.** §3 item 6 now says "or refuse" |
| 2d. "The sequence number and the high-water mark make a lost update between processes fail closed" | **Object to the wording.** They make three cases read as locked: an older record, a sequenced record without its mark, and an unreadable mark (Agent 6, at A2 `ddfc903`). They do not serialize writers. At A2 `79275a6`, a handwritten UNLOCK interleaved with a PC LOCK ends **unlocked**. The later write puts its lower sequence number into the mark (2000 → 1000), and the record then matches the mark. In either serial order the AI stays locked. `tests/agent5/compat/a2lockrace.compat.test.ts` reproduces it: the control passes and the property is a todo. In a scratch copy, a mark that is never lowered makes it pass, so the test tracks the mechanism. **Proposed §3 text instead:** item 9, one lock writer, one write at a time |
| 2e. Compare-and-set with revisions and intent-first deletion before Agent 4's study storage | **Confirm.** Added to the P2 sentence in §3 |
| 3. Two-process kit `s7StoreKit.test.ts` | Named in the §3 acceptance |
| 4. `storeRenderedVerified` as the rule | **Already the rule:** I7 OD-8 and `I7-HANDOFFS.md` §4 name it. The journal model's `createVerified` (CP4) applies the same rule. In the first version Agent 1 binds nothing: Agent 2's delivery coordinator renders, binds and uploads (W5), and Agent 1's device client sends the bytes it is given |
| 5. S6-F15b, S6-G10, S6-G10b open in Agent 5's models | Unchanged. They wait for OD-10 and C-S3-3 (P2) and are not on the first-workflow path |

**Agent 6's answer (A6 `4e8b3bd`):**
- The objection to 2d is accepted and recorded in `docs/agent6/S7-STATUS.md`.
- Agent 6 widened I8-L1: with one controller, overlapping calls end unlocked where the call order
  ends locked. It is filed for Agent 2 as **S7-D09 (Medium)**. The minimum: serialize lock operations
  in call order inside the controller, and no second process writes the lock record.
- Agent 5 reproduced the one-controller case at A2 `66595ac`: a PC LOCK, then a handwritten UNLOCK.
  §3 item 9 now says "one lock operation at a time".
- The lock-shape info is closed by Agent 6's test "S7 Info (Agent 5 model)".

**Fixed at A2 `109d12a`** (Agent 6 verified at `9fa979a`):
- Lock operations run one at a time, in call order, through one chain per process. Every
  controller and store view shares it.
- **Agent 6 found a flaw in Agent 5's race test** at CP6: it awaited the PC lock before opening the
  gate, so it could never finish once operations are serialized. As a todo, it could neither pass nor
  flag a regression.
- **CP7 restructures it:** the PC lock is started, the gate opened, then both are awaited. It is
  now a plain test:
  - it fails at A2 `66595ac` and passes at `109d12a`;
  - it fails again when the chain is removed in a scratch copy.
- With `109d12a` added to the §7 tree:
  - §7: 3 pass, 2 todo (Node 22 and 24);
  - the `a2`, `a2activation`, `a2polling` and `a2study` compatibility results are unchanged, with
    the same failing tests.

**Branches moved again after §10:** A2 `79275a6`, A3 `ff7db87`, A4 `29175a8`, A6 `1d71bb2`, A7
`a154b5d`, A8 `ee909b9`, A9 `cc382e7`. For this answer only, Agent 5 checked:
- Agent 2's lock code;
- the §7 test on the §10 tree plus A2 `79275a6` and A3 `ff7db87`: 3 pass, 2 todo on Node 22
  and 24. I8-F1, I8-F2 and F-R1 ("?" in the PDF) are still open there.

The §1 cutoff and the §10 review are unchanged.
