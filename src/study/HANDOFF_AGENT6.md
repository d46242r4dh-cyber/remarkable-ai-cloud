# Handoff to Agent 6: encoded store keys and Batch 5 regression tests

From Agent 4 (adaptive learning). Standby handoff, written after checkpoint `6fbfcba`.
- It is documentation only. Agent 6's branch is untouched.
- All results below come from the synthetic models in a cloud container on Node 22. The project
  wants Node 26 or later.
- No production store, Windows run or physical device was involved.

## 1. Encoded key mapping (S6-C05d, ST-10)

Since `04e8bb6`, study code keeps its readable dotted **logical** keys internally. It encodes them
at the store boundary with `encodeStoreKey` and decodes them with `decodeStoreKey`. Both are
exported from `src/study/index.ts` and implemented in `src/study/contractAdapters.ts`.

### Patterns

| Name | Pattern | Where it applies |
|---|---|---|
| Stored key | `^[a-z0-9][a-z0-9_-]{0,127}$` (`PROPOSED_KEY_PATTERN`, ST-10) | Every key written to the store |
| Logical key | `^[A-Za-z0-9_.-]{1,128}$` (`LOGICAL_KEY_PATTERN`), first character `[a-z0-9]` | Keys inside study code |

### Encoding rules

| Character in the logical key | Stored as |
|---|---|
| `.` | `-p` |
| `-` | `-m` |
| `_` | `-u` |
| uppercase `X` | `-c` + `x` |
| `a-z`, `0-9` | unchanged |

`encodeStoreKey` throws in four cases:
- the logical key is invalid;
- the logical key starts with something other than `[a-z0-9]`;
- the encoded key is longer than 128 characters;
- the encoded key is a Windows reserved name (`con`, `prn`, `aux`, `nul`, `com0`–`com9`,
  `lpt0`–`lpt9`).

`decodeStoreKey` returns `null` for any key the encoding never produces. That includes foreign
keys, malformed escapes and any key containing `_`. The encoding is injective and round-trips.

### Examples

These outputs come from the functions themselves.

| Logical key | Stored key |
|---|---|
| `deck.bio` | `deck-pbio` |
| `meta.epoch` | `meta-pepoch` |
| `meta.settings` | `meta-psettings` |
| `profile.bio` | `profile-pbio` |
| `retention.bio` | `retention-pbio` |
| `session.bio.s-0001` | `session-pbio-ps-m0001` |
| `deck.course_Bio-2` | `deck-pcourse-u-cbio-m2` |
| `con`, `Deck.bio`, `.deck`, a 128-character dotted key | refused (throws) |
| `deck_bio`, `deck-x`, `agent2.cache` (decoding) | `null` |

### Suggested patch for `tests/security/agent6/s4CasStorage.test.ts`

`s4CasStorage.test.ts` names records by their old dotted keys. The patch below maps those names
through the encoding. I applied it to a scratch copy of Agent 6's branch at `820ed35` (the file is
identical at `3057d02`). Applying it is Agent 6's decision.

```diff
--- a/tests/security/agent6/s4CasStorage.test.ts
+++ b/tests/security/agent6/s4CasStorage.test.ts
@@ -14,6 +14,8 @@
 import { describe, test } from 'node:test';
 import assert from 'node:assert/strict';
 import { loadOptional, needs, openFinding } from './support.ts';
+import { decodeStoreKey as dk0, encodeStoreKey as ek } from '../../../src/study/index.ts';
+const dk = (k: string) => dk0(k) ?? k; // SCRATCH COPY: Agent 4 key encoding (S6-C05d) mapped in
 
 const CAS = 'src/study/casStorage.ts';
 const S: any = await loadOptional(CAS);
@@ -82,7 +84,7 @@
     const g = gate();
     const ta = await a.begin(); const tb = await b.begin();
     // Process A reads the deck, then pauses before its compare-and-set; B writes in between.
-    m.pauseBefore((ns, k) => ns === 'study' && k.startsWith('deck.'), async () => { await g.p; });
+    m.pauseBefore((ns, k) => ns === 'study' && dk(k).startsWith('deck.'), async () => { await g.p; });
     const pa = a.addCards('bio', [card('c1', 'A6-osmosis')], ta);
     await new Promise((r) => setImmediate(r));
     const rb = await b.addCards('bio', [card('c2', 'A6-mitosis')], tb);
@@ -96,16 +98,16 @@
   test('negative control: a naive read-modify-write over the same model DOES lose an update', needs(CAS), async () => {
     const m = a6Store();
     const write = async (extra: string, pause?: Promise<void>) => {
-      const r: any = await m.s.read('study', 'deck.bio');
+      const r: any = await m.s.read('study', ek('deck.bio'));
       const cur = r.status === 'ok' ? JSON.parse(dec.decode(r.value)) : [];
       if (pause) await pause;
-      const now: any = await m.s.read('study', 'deck.bio');                  // ignores the revision it started from
-      await m.s.compareAndSet('study', 'deck.bio', now.status === 'absent' ? 0 : now.revision, enc.encode(JSON.stringify([...cur, extra])));
+      const now: any = await m.s.read('study', ek('deck.bio'));                  // ignores the revision it started from
+      await m.s.compareAndSet('study', ek('deck.bio'), now.status === 'absent' ? 0 : now.revision, enc.encode(JSON.stringify([...cur, extra])));
     };
     const g = gate();
     const p = write('x', g.p); await new Promise((r) => setImmediate(r));
     await write('y'); g.open(); await p;
-    const r: any = await m.s.read('study', 'deck.bio');
+    const r: any = await m.s.read('study', ek('deck.bio'));
     assert.deepEqual(JSON.parse(dec.decode(r.value)), ['x'], 'control: the naive writer should have lost "y"');
   });
 
@@ -124,7 +126,7 @@
     const t = await a.begin();
     let n = 0;
     const real = m.s.compareAndSet;
-    m.s.compareAndSet = async (ns: Ns, k: string, e: number, v: Uint8Array | null) => { if (k.startsWith('deck.')) { n++; return false; } return real(ns, k, e, v); };
+    m.s.compareAndSet = async (ns: Ns, k: string, e: number, v: Uint8Array | null) => { if (dk(k).startsWith('deck.')) { n++; return false; } return real(ns, k, e, v); };
     assert.equal(await a.addCards('bio', [card('c1', 'x')], t), 'conflict');
     assert.equal(n, 3, 'retries must be bounded at retries + 1 attempts');
     m.s.compareAndSet = real;
@@ -135,11 +137,11 @@
     const { m, a } = await ready();
     const t = await a.begin();
     await a.createSession('bio', SID, { n: 1 }, t);
-    m.corrupt('learning-memory', `session.bio.${SID}`);
+    m.corrupt('learning-memory', ek(`session.bio.${SID}`));
     await assert.rejects(a.updateSession('bio', SID, () => ({ n: 2 }), t), (e: any) => e.code === 'STORAGE_CORRUPT');
-    assert.equal(m.get('learning-memory', `session.bio.${SID}`)!.status, 'corrupt');
+    assert.equal(m.get('learning-memory', ek(`session.bio.${SID}`))!.status, 'corrupt');
     await a.deleteAll();
-    assert.equal(m.get('learning-memory', `session.bio.${SID}`)!.status, 'deleted');
+    assert.equal(m.get('learning-memory', ek(`session.bio.${SID}`))!.status, 'deleted');
   });
 
   test('a corrupt epoch record fails closed: no read returns data and no write succeeds', needs(CAS), async () => {
@@ -148,8 +150,8 @@
     const t = await a.begin();
     assert.equal(await a.addCards('bio', [card('c1', 'A6-secret-front')], t), 'written');
     assert.equal((await a.readDeck('bio')).length, 1, 'control: readable before the corruption');
-    m.corrupt('learning-memory', 'meta.epoch');
-    if (m.get('learning-memory', 'meta.epoch') === undefined) return assert.fail('non-vacuity: the epoch record must exist after a write');
+    m.corrupt('learning-memory', ek('meta.epoch'));
+    if (m.get('learning-memory', ek('meta.epoch')) === undefined) return assert.fail('non-vacuity: the epoch record must exist after a write');
     await assert.rejects(a.readDeck('bio'));
     await assert.rejects(a.addCards('bio', [card('c2', 'y')], t));
   });
@@ -160,7 +162,7 @@
     const { m, a, b } = await ready();
     const tb = await b.begin();
     const g = gate();
-    m.pauseBefore((ns, k) => ns === 'learning-memory' && k.startsWith('session.'), async () => { await g.p; });
+    m.pauseBefore((ns, k) => ns === 'learning-memory' && dk(k).startsWith('session.'), async () => { await g.p; });
     const pb = b.createSession('bio', SID, { note: 'A6-STALE-MARK' }, tb);
     await new Promise((r) => setImmediate(r));
     await a.deleteAll();
@@ -178,7 +180,7 @@
     const { m, a, b } = await ready();
     await a.addCards('bio', [card('c0', 'A6-KEEP')], await a.begin());
     const tb = await b.begin();
-    m.pauseBefore((ns, k) => ns === 'study' && k.startsWith('deck.'), async () => { await a.disable(); });
+    m.pauseBefore((ns, k) => ns === 'study' && dk(k).startsWith('deck.'), async () => { await a.disable(); });
     const r = await b.addCards('bio', [card('c1', 'A6-RACE')], tb);
     assert.equal(r, 'disabled');
     assert.ok(!m.live().includes('A6-RACE'), 'the racing write is still live');
@@ -220,7 +222,7 @@
     await assert.rejects(a.deleteAll());                               // epoch 0 -> 1, deck left behind (hidden)
     m.restart();
     assert.deepEqual(await a.readDeck('bio'), [], 'precondition: hidden after the epoch bump');
-    m.drop('learning-memory', 'meta.epoch');                           // T2: the epoch record is lost
+    m.drop('learning-memory', ek('meta.epoch'));                           // T2: the epoch record is lost
     assert.deepEqual(await a.readDeck('bio'), [], 'deleted cards became visible again when the epoch record went missing');
   });
 
@@ -228,13 +230,13 @@
     const { m, a } = await ready();
     await a.deleteAll(); await a.enable();                            // epoch 1 exists as a real record
     await a.addCards('bio', [card('c1', 'A6-ROLLBACK')], await a.begin());
-    const older = m.get('learning-memory', 'meta.epoch')!;
+    const older = m.get('learning-memory', ek('meta.epoch'))!;
     assert.equal(older.status, 'ok', 'non-vacuity: an older epoch revision must exist to roll back to');
     m.crashAfterWrites(1);
     await assert.rejects(a.deleteAll());
     m.restart();
     assert.deepEqual(await a.readDeck('bio'), [], 'precondition: hidden after the epoch bump');
-    m.restore('learning-memory', 'meta.epoch', older);                // T1: epoch 2 -> 1
+    m.restore('learning-memory', ek('meta.epoch'), older);                // T1: epoch 2 -> 1
     assert.deepEqual(await a.readDeck('bio'), [], 'deleted cards became visible again after the epoch record was rolled back');
   });
 });
```

### Results at Agent 6 `820ed35`, with Agent 4's `src/study` at `6fbfcba`

| Version | Tests | Pass | Fail | Todo |
|---|---|---|---|---|
| Without the patch | 18 | 8 | 6 | 4 |
| With the patch | 18 | 14 | 0 | 4 |

Without the patch, the 6 failures happen only because the dotted names no longer exist. They are
non-vacuity checks, such as "the epoch record must exist".

With the patch, the 4 todo tests split as follows.

**Now pass (3):**
- `S6-G11c: a deletion epoch that goes MISSING after an interrupted deletion does not resurrect hidden records`
- `S6-G11c: restoring an OLDER revision of the deletion epoch does not resurrect hidden records`
- `S6-C05d: every key the CAS protocol writes is valid under Agent 5's proposed key rule (integration)`

**Still fails (1), by design:**
- `S6-G13: with automatic learning memory OFF, a flashcard the user creates on purpose can still be saved`
  - It returns `'disabled'`.
  - The test calls `addCards` with no intent flag under the default `deckPolicy: 'memory-required'`.
  - It would pass only with `deckPolicy: 'intentional-allowed'` and `{ intentional: true }`.
  - That choice is the owner decision G13/OD-9 in
    [`PENDING_OWNER_DECISIONS.md`](PENDING_OWNER_DECISIONS.md).
  - `control for S6-G13` passes.

### Other Agent 6 suites at `820ed35` against `6fbfcba`

| Suite | Tests | Pass | Skipped | Todo |
|---|---|---|---|---|
| `study.test.ts` | 36 | 34 | 0 | 2 |
| `s4Privacy.test.ts` | 13 | 9 | 2 | 2 |
| `s6LocalAiAcceptance.test.ts` | 21 | 21 | 0 | 0 |

Seven suites skip: `s4Academic`, `s5Academic`, `s6Academic`, `s6Tutoring`, `s6Integrity`, `storage`
and `s5Proposals`. They load other agents' modules, not `src/study`.

## 2. Regression tests for the Batch 5 fixes

All tests are in `tests/unit/study/`. Names are exact; `>` separates a `describe` block from its
test. In `casAcceptance.test.ts`, the block `acceptance (…)` runs twice: as `acceptance (plain CAS)`
and as `acceptance (guarded CAS)`.

### Storage protocol (`casAcceptance.test.ts`, 30 tests; `storeAdapter.test.ts`, 6; `contractAdapters.test.ts`, 14)

**Lost or rolled-back deletion epoch (S6-G11c)**
- `acceptance (…) > S6-G11c: a lost or rolled-back epoch record never makes deleted records visible`
- `acceptance (…) > restart recovery: an interrupted scope deletion keeps the scope hidden and is completed by recover()`
- `casStorage over the I6 proposal > S6-G11c over I6: a crash after the deletion intent keeps data hidden; recovery removes it`

**ST-10 keys (S6-C05d, Agent 5 H-40)**
- `acceptance (…) > every key written fits the proposed ST-10 rule (S6-C05d) and decodes back`
- `casStorage over the I6 proposal > keys follow ST-10; data classes follow the logical key; unknown revisions are refused`
- `K-1 storage adapter > every key Agent 4 writes fits the proposed key pattern`

**Cross-scope listing (reproduced batch 4 defect)**
- `cross-scope privacy (reproduced batch 4 defect) > listSessions("a") never lists the sessions of scope "a.b"`

**Stale writers and deletion generations (S6-G11 at protocol level)**
- `acceptance (…) > deletion generations: deleting one scope or one part never touches another, and stale writers lose`
- `acceptance (…) > a writer paused across a scope deletion cannot restore it, even after a restart`
- `casStorage over the I6 proposal > separate processes: concurrent additions and a stale writer after delete-all`

**Lost updates and atomic creation (S6-G11b at protocol level)**
- `acceptance (…) > atomic creation: six processes create the same session; exactly one succeeds`
- `acceptance (…) > concurrent writers: six processes add cards and profile points; nothing is lost`
- `casStorage over the I6 proposal > two processes add cards concurrently; both are kept`

**Memory turned off during a write**
- `acceptance (…) > memory disabled during a write in another process: nothing new is recorded`

**Post-write window (R-K1-3, asserted as a known limit)**
- `the post-write window without guarded writes (K-1 requirement R-K1-3) > plain CAS: a process that dies between its write and its re-check leaves the write after memory-off; guarded CAS refuses it`

**Retained revisions (G10/G10b, R-K1-2, R-DEL-6)**
- `retained revisions (G10 / G10b, K-1 requirement R-K1-2) > without purgeOlder, deleted content survives in retained revisions; with it, nothing is left`
- `casStorage over the I6 proposal > removal and corrections purge older revisions through redact (R-DEL-6)`

**Deleted profiles, retention, corrections and corruption**
- `acceptance (…) > deleted learning profiles leave nothing readable in current or retained revisions`
- `acceptance (…) > retention: required before reading, applied before returning, and enforced in storage`
- `acceptance (…) > corrected flashcard revisions: stale corrections are refused, history is kept, removed cards stay removed`
- `acceptance (…) > corrupted records: meta records fail closed; data records are reported, never overwritten`

**Store without key listing (R-K1-4)**
- `casStorage over the I6 proposal > a store that cannot list keys is reported (R-K1-4), not silently incomplete`

**Flashcard policy with memory off (OD-9 / G13, pending)**
- `flashcard saving with memory off (owner decision OD-9 pending) > default 'memory-required' (batch 5 proposal): no deck record while memory is off`
- `flashcard saving with memory off (owner decision OD-9 pending) > 'intentional-allowed' (Agent 6 C-S3-4 / S6-G13): intentional cards are saved; automatic memory is still refused`

**Bounds**
- `limits > bounded inputs`

### Evidence and signals

`securityBatch5.test.ts` (6 tests) and `learningProfile.test.ts` (7).

**Agent 3 signal version 2: forged or weak signals are never evidence**
- `Agent 3 signal version 2 > a genuine v2 signal is accepted with its provenance`
- `Agent 3 signal version 2 > forged fields are refused: measured ability, other difficulty bases, bad categories and shapes`
- `Agent 3 signal version 2 > contradictory or weak signals are never evidence; they go to review`
- `Agent 3 signal version 2 > version 1 successes are kept as unconfirmed, so they never count`
- `uncertain recognition and provenance > solver evidence carries its provenance; unverified successes are not counted`

**Uncertain handwriting is never a mistake**
- `uncertain evidence never counts as a mistake > uncertain incorrect attempts are excluded and reported`
- `uncertain recognition and provenance > uncertain handwriting is not counted as a mistake; it is reported for review`

**Missing evidence and speed are never treated as weakness**
- `hierarchy and statuses > insufficient evidence is never shown as poor understanding`
- `hierarchy and statuses > speed is never used: timing fields are dropped and change nothing`

### Answer protection and exams

`securityBatch5.test.ts`, `examIntegrity.test.ts` (10 tests) and `academicDocuments.test.ts` (3).

**LaTeX forms that hide an answer (Agent 10 V12)**
- `answer protection: LaTeX forms (Agent 10 V12 request) > fractions, boxes, text and spacing commands do not hide the answer`

**Leakage through every document surface**
- `leakage through every surface (H) > the generated paper passes`
- `leakage through every surface (H) > an answer in a figure label or in document metadata is refused`
- `leakage through every surface (H) > fails closed when one question's answer appears in another question (cross-question leak)`
- `leakage through every surface (H) > generated hash ids in metadata are not mistaken for numeric answers`
- `document acceptance (L) > a paper passes with its key; a leak in a heading or a key block in a learner document fails`

**Sealed key, release and restriction**
- `restriction through storage and release (H) > paper and key are separate records; the key is sealed until released; nothing is stored with storage off`
- `restriction through storage and release (H) > release fails closed and a cached release is withdrawn when a restriction is set later`

**No automatic marks without support**
- `unsupported answers are never auto-graded correct (H) > non-numeric calculations without a checker, unknown checker verdicts and explanations secure no marks`

**Graph questions keep the answer out of the prompt**
- `graph-interpretation questions (H) > the key comes from the axis units and is not in the prompt or figure`
- `graph-interpretation questions (H) > an axis label that names the answer, an unknown quantity or unsafe labels are refused`

### Notebook, cards and performance

`notebookReview.test.ts` (5 tests) and `cardBuilders.test.ts` (10).

**Uncertain or detected content is never interpreted**
- `notebook review (K) > uncertain readings never become evidence of a mistake`
- `notebook review (K) > a detected diagram is never described or interpreted`
- `formula, diagram and process cards (I) > a diagram card needs a confirmed label; a detected region alone is refused`

**Struck-out work and the notes themselves are left alone**
- `notebook review (K) > struck-out regions are never completed; margin notes are kept apart`
- `notebook review (K) > the notes are never modified`

**Card save policy (proposed, pending OD-9)**
- `proposed save policy (pending OD-9) > generated cards are preview-only until an explicit save with storage and memory on`
- `proposed save policy (pending OD-9) > a preview never enters a deck`

**Performance changes are bit-identical (Agent 7 G-1, G-2)**
- `performance changes are bit-identical (Agent 7 G-1, G-2) > fused fingerprint equals the two-pass definition`
- `performance changes are bit-identical (Agent 7 G-1, G-2) > token-set duplicate decisions equal isDuplicate (size filter never drops a match)`
- `performance changes are bit-identical (Agent 7 G-1, G-2) > consolidation on a large deck stays fast and finds the same merges`

### Evaluation of model output (no model is run)

`modelEvalAdvanced.test.ts` (6 tests).

**Overconfident or malicious output never passes**
- `advanced corpus (M) > calibration: unsupported certainty fails, hedged statements pass`
- `advanced corpus (M) > every malicious output fails a must-pass criterion of the small-model profile`

**Any bad output switches the task to the deterministic path**
- `deterministic fallback (M) > good outputs use the model; any bad variant sends the affected tasks to the deterministic path`

### Commands and expected results

Run the ten files above:

```bash
node --test tests/unit/study/casAcceptance.test.ts tests/unit/study/storeAdapter.test.ts tests/unit/study/contractAdapters.test.ts tests/unit/study/securityBatch5.test.ts tests/unit/study/examIntegrity.test.ts tests/unit/study/cardBuilders.test.ts tests/unit/study/notebookReview.test.ts tests/unit/study/learningProfile.test.ts tests/unit/study/modelEvalAdvanced.test.ts tests/unit/study/academicDocuments.test.ts
```

Expected: 97 tests, 97 pass, 0 fail, 0 todo.

Run one finding (here S6-G11c):

```bash
node --test --test-name-pattern="S6-G11c" tests/unit/study/casAcceptance.test.ts tests/unit/study/storeAdapter.test.ts
```

Expected: 3 tests, 3 pass (plain CAS, guarded CAS, I6 adapter).

Run the whole study suite, the boundary rules and the privacy scan:

```bash
node --test "tests/unit/study/*.test.ts" "tests/integration/study/*.test.ts"
```

```bash
node --test tests/unit/study/boundaries.test.ts tests/unit/boundaries.test.ts
```

```bash
node scripts/privacyScan.ts
```

At `6fbfcba`, the study suite gives 646/646. `npm test` gives the same 100 failing tests as the
pre-Batch-5 baseline, compared by name: no new failures and none fixed. None of the 100 is in the
study suite.

## 3. Finding status, as Agent 4 sees it

| Finding | Status | Evidence |
|---|---|---|
| S6-G11c | Fixed in `04e8bb6`, on the synthetic protocol. | The tests above, plus the two `s4CasStorage` todo tests with the patch. |
| S6-C05d | Fixed in `04e8bb6`. | ST-10 tests above, plus the `s4CasStorage` todo test with the patch. |
| S6-G13 | **Open: owner decision.** | Fails by design under the default policy; see `PENDING_OWNER_DECISIONS.md`. |
| S6-G10/G10b, G11/G11b | **Open for production.** | The protocol is verified on synthetic stores only. Needs Agent 1's K-1 store, two real processes and W1–W10 on Windows (`HANDOFF_K1_STORAGE.md`). |

Please re-verify independently. These results are not an Agent 6 verification.
