# reMarkable AI Bridge · Independent integration audit

Codex 2 · 2026-12-16 UTC · GitHub handoff to A1–A11 and the owner

**Decision — continue synthetic integration. Hold production activation and delivery.** All eleven changesets fit together mechanically. The combined system can answer a synthetic question and deliver a new PDF to a mock device. No executable production path joins these components. The most urgent defect is an exam lock that can commit before a model or upload call yet fail to prevent that call. Start the durable store and fix the dispatch races in parallel. Recognition accuracy is the largest uncertainty for the first useful answer.

## Snapshot and branch decisions

Every remote head at the 01:12 UTC cutoff is below. Each agent branch descends directly or indirectly from the same main tip with zero commits behind. No pair changed the same path. None changed src/contracts or the package manifest. Paths throughout refer to these heads in the disposable tree, so they may be absent on the report branch.

| Owner | Remote branch | Full commit | Readiness and next dependency |
|---|---|---|---|
| Base | `main` | `ed69d20b5e7b30c51cff6b55499d39675a03b780` | Baseline only. Windows-oriented CLI and contracts, no integrated answer loop. |
| A1 | `agent1/b1-b2-preparation` | `507b6ed01dd5e10fb4b77236adda9ca19a7b457e` | Review device preparation separately. Listing, controlled export, extraction, snapshots and change detection exist. W1 store, W2 facade and W5 host missing. Keep E3e closed. |
| A2 | `claude/hopeful-hypatia-airb3y` | `cbba702b8635a38045df9a57447d74125b82c8f7` | Use in synthetic integration with A1 inputs, A3 solvers and A4 papers. Fix dispatch, stroke order, disclosure and delivery before production. |
| A3 | `claude/gracious-franklin-mu1roc` | `13d31088cefdc3546f2b0f6b8e83e89c5993cb71` | Integrate deterministic solvers behind A2. Require A7 admission for workers and A9 routing and verification regressions. |
| A4 | `claude/cool-johnson-gv6yvt` | `b88e35edd66def1ab11337180978a695c79888c3` | Integrate paper service with explicit refusal handling. Gate tutor, guides, keys and memory independently on trusted state. |
| A5 | `claude/laughing-carson-w2zon4` | `8aeb2ec220b057c32741dab3d90152cf3fe06baa` | Adopt reference tests after dependencies, especially A1–A4, A7 and A10. The root in tests is a specification for A1. |
| A6 | `claude/gracious-ptolemy-diqzze` | `91589ddfee30d8a2776ee8d34625d050533c5299` | Run security kits on each candidate. Update the incompatible A7 probe assertion. File, helper and local AI acceptance still need real adapters. |
| A7 | `claude/beautiful-hawking-43ub15` | `0a49afed9bea3bf355a5b796b7f84f726c88bd6a` | Use benchmark governor for tests. Young-generation check now passes. Resolve placement and Windows measurements before hosting A3, A8 or the model. |
| A8 | `claude/eloquent-feynman-1tsz2b` | `4bb0835ecf5c6cf1a5b37122168b9c760365666b` | Use synthetic corpus and runner for A2 helper tests. Require A1 transport and measured ink before acceptance. |
| A9 | `claude/eager-meitner-t259yf` | `4a610d6dc622bcf7e28f884de1d8af0b5bee70ec` | Run reliability harness with A2–A4 and A5 root. Extend to real W1 crash and W5 restart boundaries. |
| A10 | `claude/friendly-fermi-u5mlzi` | `ac6f033831880bc101dc871cee31fe8e6351d8a7` | Companion prototype works with A2 holds in synthetic tests. Bind to trusted in-process PC actions and retest PDF semantics. |
| A11 | `claude/upbeat-ritchie-i1tds2` | `ed3462d8ac746487aeca559d39ce1a383dbfb707` | Keep native reader, search, recalculation and other prototypes isolated. Reuse tests for A1, never infer production safety from the prototype. |
| C1 | `codex1/security-native-retrieval` | `fa8ff4a197f84881d2af5a1ea10636e036dc0286` | Security report only. See C1–C6 for A1 memory, permissions, archive selection, partial pages and offline containment. |
| C3 | `codex3/coordination-prototype` | `75cc0c8e7369f50457c51a0ce284baf6b89b708b` | Separate read-only coordination pilot. Synthetic queue tests and demo work. No application dependency. |

I archived main, applied each main-to-head binary diff to a disposable directory without merging, and indexed the result in an independent scratch repository. Tree IDs below are reproduction checksums. Only this report goes to GitHub.

- The first three trees used A3 `c4c102b505b72b8f2c1baa17d8495e72d13aca4e` and A4 `acec4ba7cd0ab2dd79177355c38de106cc5c7f80`. Initial tree `f8704fb0bec675cef552077ef774f2269d00ffa7` had 1,815 paths. The full run used the table above with C1 and C3 absent and four more earlier tips, A5 `fcffe285a7de6b9a1c5c4f8134c240d183e591eb`, A6 `f3c7cacd8f475ed8ed726836046db31ef33e949e`, A7 `8dcd753b93948b5de6b7a298e0fcf805ed165840` and A9 `eb052e5ed572dd2cf30e0894df05406e08bb2375`.
- Second tree `d9e93d110cf0fe15fb8b47051e6fa2de14b1f5dc` has 1,821 paths. A5 was at `d8b68eb28302b7f7d62aa5b54006b0407a37fcbe`, A9 at `81196bf3c829434e76310c215dae16873eb8ecaf` and C1 absent. I reran the changed suites for A5's reference root, A6's exam and governor tests, A7's worker checks, A9's practice exam guard and C3's new queue. No src files changed between these snapshots.
- Third tree `18368b0e76f06c895aa958e478dfddb6a6c6a0b0` adds C1’s report, two A5 documentation changes and A9’s confirm7 suite. I verified all 1,823 file paths, Git blob IDs and modes against the union, checked privacy and ran confirm7 (16/16 passed, including expiry, stale binding, post-confirmation lock and uncertain questions).
- Final cutoff tree `ab34477b73486fbadc2a3276e91c2d21e363f472` incorporates A3’s worded combinations and A4’s exam-state reader. I verified all 1,823 entries again, reran privacy, tested the affected areas and repeated the probes below with unchanged results. Only the initial snapshot received a single complete npm test run.

## First fixes and evidence

### 1. Serialize authorization with the start of work · A2, A1, A6, A9

**Release blocker.** The supplied exam tests cover an already locked bridge, including all seven modes, restart and handwritten unlock. They do not cover every interleaving. I injected an ordinary PC exam lock at the end of a successful store write, before the write promise returned. One process, one lock writer, no corrupt records. Each row used a fresh harness.

| When the lock commits | Stub calls | Mock upload calls | Observed outcome |
|---|---:|---:|---|
| Never | 1 | 1 | delivered |
| After composition, before the pass | 1 | 0 | abandoned-locked |
| During processing transition | 1 | 0 | abandoned after the model ran |
| During delivery-pending transition | 1 | 1 | port saw examActive true, coordinator reported delivered |

In `src/ai/answerFlow.ts:105–106,157–176` authorization precedes awaited processing and history reads. The post-generation check discards the answer too late to prevent the call. In `src/ai/delivery.ts:488–498` the journal transition sits between authorization and dispatch. Both are defects in component behavior. No physical upload or real inference occurred.

Reproduce from the combined root with `node --input-type=module` on Node 26. This is an in-memory test only.

```js
import { harness, Q } from './tests/reliability/agent9/harness.ts'
import { createMemoryStore } from './tests/mocks/memoryStore.ts'
import { authorizeAnswerKey } from './src/ai/study.ts'
for(const target of ['control','early','delivery-pending','processing']){
 const store = createMemoryStore(), put = store.put
 const exam = () => h.lock.pcExamLock(new Date(Date.now()+3600000))
 const port = {
   async uploadPdf(r) {
     console.log(target, 'port examActive', (await h.lock.read()).examActive)
     return {requestKey:r.requestKey, status:'uploaded'}
   }
 }
 const h = await harness({store,port})
 store.put = async (ns,k,v) => {
   await put(ns,k,v)
   if(ns==='ledger' && JSON.parse(new TextDecoder().decode(v)).state===target) await exam()
 }
 h.setPage(h.nbA,0,Q())
 const r=await h.handle(h.nbA)
 if(target==='early') await exam()
 console.log(target,r.outcomes.map(x=>x.status),h.llm.calls?.length,(await h.delivery.deliverPending(new AbortController().signal)))
}
for (const lock of [{locked:false,examActive:true},{locked:false},{}]) {
 console.log(authorizeAnswerKey({questions:[{prompt:'p',answer:'a'}]},
   {paperRequestKey:'p', requestKey:'k', lock, explicitRequest:true}))
}
const h = await harness({preferences:{mode:'exam-preparation',detail:'adaptive',hintsFirst:false}})
h.setPage(h.nbA,0,Q('Practice paper on quadratics'))
const r = await h.handle(h.nbA)
console.log(h.llm.calls.length, r.responses[0]?.blocks)
```

**Exit test.** Revalidate the current epoch, lock, suspension and cancellation after the journal write. Serialize the final check and start of each external operation with PC lock changes, including work waiting for resource admission. Do not hold a lock for the entire inference. Cancel work already running on lock and reconcile any possibly sent upload. Test locks during history, processing, rendering, journal writes and retries. Require zero new calls after lock commit, including after a restart. Keep the single-writer lease even after fixing these same-process races.

### 2. Align exam policy across interfaces · A1, A2, A4

- A timed exam lock and the study mode called exam preparation are distinct. An existing exam lock blocks recognition and delivery. Handwriting cannot lift a PC or exam lock. Expiry alone leaves the PC lock in place. A4's tutor and session require explicit unrestricted state for full solutions. The tutor suppresses model hints when restricted.
- **Missing state.** The probe above shows `src/ai/study.ts` refuses a key with active exam status but authorizes the same request with only `locked:false` or an empty lock object. A2's unlocked `LockSnapshot` actually omits examActive. A4's `releaseAnswerKey` requires explicit unrestricted and submitted state. This is a latent interface risk at a JS boundary, not evidence of a key delivered during an active exam. Derive one validated decision from the current lock and exam session. Require a separate explicit request bound to the original paper and recheck before reveal. Fail closed on malformed input. A2 currently passes constant false flags to the study policy after an epoch check.
- **Additional paths.** With no optional StudyService, exam-preparation fell through to ordinary chat and returned an explanatory answer (one stub call). With A4 wired, an unknown topic now throws NEEDS_CLARIFICATION, caught as internal failure in `answerFlow.ts:143–147` (R-C1/R9-E01). Refuse unavailable modes or ask for topics. Never substitute ordinary chat for a questions-only paper. A6 S9-X4 reproduced a guide calling a local provider without exam state on the earlier A4 tip. **Fixed at b88e35e** in my rerun. Supply the new examRestriction reader in the production host and make this a required test. Gate every guide, key, tutor, companion and background entry point centrally before exposing it.
- **Activation controls to retain.** Full baseline sweep after unlock, lock precedence, durable reservation and epoch checks. ANSWER and LOCK AI at 0.90, UNLOCK AI at 0.95 in AI Control only. An unresolved lock suspends answering (D5). D4 confirms only the exact displayed reading, immediately on that snapshot. A changed binding must void it. Confirmation cannot raise question confidence. The A10 adapter passed 22/22 A6 confirmation tests.

### 3. Recognition and response quality · A1, A2, A3, A8, A10

The working reference is `tests/integration/agent5/compositionRoot.test.ts`. Synthetic PDF → A1 extraction and recognition planning → truth engine → A2 page reading, activation and context → chatbot with A3 solvers or A4 paper → A2 composition, PDF and journal → mock upload. Identity, calibration, device, persistent media and model remain simulated. The other helper path uses a fake helper. Neither proves real ink quality.

- A1 `inkRecognition.ts` removes a detected ANSWER from result.blocks and puts it in commands. Passing only result to A2 loses the trigger. Use the candidate lines, geometry and word mapping in `readingPath.test.ts` for comparison. For the approved Route H use A2's classifier and helper, preserving pen order within each region. I9-R1 reproduced order 0,6,1,2,3,4,5 because `regions.ts` sorts by left edge. Preserve grouping separately from acquisition order. R9-I02 also shows incorrect overwrite selection on newest-first exports.
- A1's published E3c §10.2 reports 3.7% strict character accuracy on 27 characters and at best 44.4% with a whole-line variant. This small historical result is not an independent measurement. The synthetic 0.97 score masks the problem. Unscored 0.5 is below the 0.6 question threshold. Prove an actual readable question and safe commands before counting a confirmed trigger as success. Keep the 90% student-use gate and measure false activations separately.
- A9 TODO failures include bare expressions and physics in math blocks routed incorrectly, simultaneous equations and graph requests misclassified, columns merged and diagram placeholders treated as evidence (R01, P01, X01–X04). Require clarification when ambiguous. Keep deterministic evidence distinct from numerical consistency (S6-F23).
- Both rem09 standalone-command fixtures passed (F-R8, body blocks). rem01 and rem02 introduced two and three question marks respectively. R9-G02 loses the distinction between accepted and rejected roots. Use explicit words or supported glyphs before delivery. Keep warnings, clarifications, verification failures and accurate model provenance visible (C01–C05, I01/I03). Also observed split headings and a 7 pt footer.

**Additional renderer gap.** Using the probe’s ordinary control response, I replaced only its title with each of ANSWER, LOCK AI and UNLOCK AI. For all three, `validComposedResponse(doc,doc.requestKey)` accepted the value and `pdftotext -layout` on `renderResponsePdf(doc)` returned the exact command as line one. The current composer generates a safe stamped title. This is a downstream validation gap for other producers, with no demonstrated automatic activation. Extend the block guard to titles and repeated headers (`pdf/render.ts:449,463`) or require a trusted stamped title. Verify output exclusion by identity even after renaming.

### 4. Storage, polling and delivery · A1, A2, A5–A7, A9

- A1's Windows snapshot store is for exports. The separate PrivateStore requires atomic replacement and create-if-absent across processes. There is no production implementation. Test namespace and key collisions, byte corruption, durable write ordering, independent processes racing, kills at every publication step and restore detection outside the store. Whole-store rollback defeats an internal high-water mark. Never silently skip a corrupt ledger row (R9-F01). Report it and quarantine before further dispatch. Resolve concurrent study deletion and lost card updates (S6-G11/G11b) before enabling persistence.
- DeviceClient exposes run-local handles and pages without an independent count. Supply stable private identity and trusted expectedPageCount to A2. A truncated tail cannot be detected from contiguous indices. A1 change detection has failing cases for deletions, duplicate indices, missing metadata, empty strokes masking image changes and invalid polling intervals (S6-B01–03/B09). Force re-evaluation on uncertainty. Never use the change subset as the activation batch.
- The UploadRequest comment promises deduplication. K-4 shows the mock does it. An actual device guarantee is unproven. Keep the upload port conservative. Persist exact bytes and hash before dispatch, recover pending as unknown, match positive evidence or seek owner resolution. Retry only a proven non-send or a separately established idempotent operation, respecting cancellation and attempt limits. Ambiguous cancellation needs reconciliation. Never regenerate or blindly resend.
- **Lost answer (T-G1).** Three A5 cases still fail, including a memory drop between two responses in one admitted pass. A7's pre-pass guard helps and T-G2 upload refusal now retries correctly. A2 treats transient render refusal as terminal and drops the answer. Retain composed state and reschedule when ready without counting an upload. Test restart, later pass and mid-pass drop through delivery exactly once.
- The current retain-all ledger passes restored-record checks. Do not delete tokens ad hoc. A5 §12.11 reports a scratch variant with one terminal fact per request. It is absent from A2. If approved, stream cleanup, account for the new records in A9 and prove stale writer, restored entry plus bytes (S9-RT2), crash and memory bounds before adopting it.

## Recommended integration order

Use the existing W0 decision register (`docs/agent5/DECISION-REGISTER.md`) for scope and ownership. The sequence below is a recommendation for owner-reviewed changes. None of these steps grants permission to merge, execute models, contact a device or enable a feature.

1. **Contract review and W1 storage first.** Route shared changes through contracts PRs with consumers and mocks. Clarify page units, store guarantees, stable identity, trusted count, typed transient failures, exam authorization and upload evidence. Avoid waiting on unrelated feature extensions. A1 implements file-backed PrivateStore, a single-writer lease and a restore signal. A6 runs s7StoreKit, A2 races reservations and transitions, A9 kills writers. In parallel fix the two dispatch races, paper and study gates, T-G1 and stroke order. Keep all work synthetic.
2. **W2 device boundary.** A1 implements DeviceClient over approved operations with full exports, stable private identity, independent page count, page transform checks (supported unrotated 1404 × 1872 page units), generated-output exclusion and bounded polling. Exercise upload and reconciliation against a deliberately non-idempotent fake. Verify A2 normal polling, stale snapshots and full unlock sweeps. A missing page must suppress the whole batch.
3. **W3 ink and controls.** Bring A2 activation, context and recognition in ahead of its chatbot. A1 hosts the reviewed Windows helper behind HelperTransport. A6 verifies P1–P6 and H1–H7 including bounded output, cancellation and actual exit. Use A8 fixtures for calibrated recognition and rejection tests. A7 needs real platform evidence for the stability window, one heavy operation and 300 MB floor. A1's native reader still fails both S9-NR2 budget cases. The initial security run measured 678 MB and 404 MB against 300 MB. Keep E3e closed. A11 passes its own NR2c/d and the eight A6 native kit cases with the fixture adapter. That result cannot clear A1 or connect the template filter.
4. **W4 local inference and response.** Integrate A3 and A4 independently behind A2, then A2 chat, composition and delivery. A1 supplies guarded loopback Ollama, verifies the pinned installed qwen2.5:1.5b digest and unloads on stop. A2 endpoint validators and a provider's local boolean alone cannot attest transport. Measure the proposed 4096 context under A7 limits before adoption. Run provider conformance and A6 local AI acceptance. Keep a deterministic solver-only control to isolate reasoning, disclosure and PDF problems.
5. **W5 executable host.** Replace A5 test doubles one at a time in A1's PC orchestration. Acquire the lease, initialize resource checks before solver starts, recover the ledger and service safe pending work. Share one lock, store, mutex, engine and response store. Check scope before export, baseline all watched notebooks on unlock, then poll, recognize, resolve holds, reserve, solve, compose, journal and deliver. Require an unlocked new question to produce one readable PDF with a correct transcript and provenance. Re-poll, restart and simulate lost acknowledgement without duplicating it. Negative controls include no command, partial export, exam lock, stale confirmation and cancellation.
6. **W6 separately approved verification only.** Resolve glyph substitutions and recheck generated-command suppression first. A1 and the owner handle physical verification under existing limits. No physical success is inferred here.

**Feature preservation.** Keep all F01–F30 tracked in A5's feature dashboard. The first workflow exercises F01/F17/F18 with F04 as a deterministic control. Preserve F02/F03/F05/F21/F26–F30 behind the study and privacy gates, F13/F14/F19/F20/F22–F25 behind solver, rendering and evidence checks, and F06–F11/F12/F15/F16 as separately reviewed search, template, connectivity, integration, automation and native work. No automatic trigger, wireless path or native write is needed to prove the initial new-PDF workflow.

## Independent verification

Linux x86-64, two CPU quota, Node 26.15.0 installed outside the checkout to meet the declared engine. Synthetic fixtures, loopback mocks and simulated restarts only. No production code edits, tablet access, real notebooks, model downloads or application dependencies added. Every total below is a separate run with overlapping coverage.

| Run | Pass | Fail | Skip | TODO | Interpretation |
|---|---:|---:|---:|---:|---|
| main alone, npm test | 631 | 100 | 12 | 0 | Baseline on this host |
| A1 alone, npm test | 840 | 124 | 12 | 0 | Windows paths and storage preflight |
| Initial combined, npm test (5,989 tests) | 5,626 | 128 | 157 | 78 | Both endurance files ran, no cancellations |
| Initial combined, 376 files excluding endurance2 and endurance3 | 5,612 | 128 | 149 | 78 | 124 exact A1 failure locations plus four A6 assertions |
| Second tree, same 376 files | 5,618 | 128 | 149 | 81 | Same 128 failure locations. 73 TODO assertions failed and 8 passed |
| A5 compatibility with A5_IMPL_A1 through A5_IMPL_A4 set to combined root | 151 | 0 | 10 | 4 | Includes three failing TODOs, K-4, I8-X1 and I9-R1 |
| Initial A7/A8 benchmarks and A10 prototype tests | 511 | 13 | 0 | 0 | Twelve browser launch errors, one timing-dependent C-1 failure |
| A10 browser rerun using installed Chromium | 12 | 0 | 0 | 0 | Packaged Playwright executable absent. Temporary PLAYWRIGHT_BROWSERS_PATH pointing to system Chromium fixed launch |
| Updated A5 root, A6 exam and governor, A7 acceptance, C3 queue | 72 | 4 | 0 | 10 | Before final A7 docs-only update and A9 test addition |
| Updated A9 study2 | 14 | 0 | 5 | 1 | Unknown topic remains open. Other errors correctly fail closed |
| Late A3 update, math units, subject integration, A9 math and A5 solver compatibility | 798 | 0 | 0 | 0 | Ran before A4 update |
| Final A4 update, study unit and integration, A9 study, A6 exam and A5 root | 889 | 0 | 5 | 9 | S9-X4 now passes under TODO. A2 paper clarification and T-G1 still fail under TODO |

### What the endurance tests establish

A9 endurance3 (seed 14300) completed both 5,000-request runs. With no faults, 5,000 delivered, zero duplicates, zero unresolved, 20,000 transition tokens retained. With faults, 4,999 answered, 4,219 delivered, 28 failed and 752 abandoned. After 95 simulated restarts and **714 simulated owner interventions** the harness reported zero duplicates and zero unresolved, with 23,390 tokens retained. The harness resolves ambiguous outcomes using simulated device truth. This is meaningful retry evidence, not unattended reliability or proof of durable storage. The 1,026.7 MB reported heap delta includes test state and is not a production memory measurement. Eight real cross-process cases remain skipped.

### Failure classification

- **Environment.** The 124 failing A1 tests appear in cliCommands (5), experimentRun (5), exportPdf (28), nativeCapture (7), remediation1c7a (5), snapshotStore (30), storageRoot (38), codeLocation (1) and productionGate (5). Windows drive roots, known-folder checks and `src/storage/snapshotStore.ts:225,273` reject this host. No Linux workaround should relax those gates. Repeat on supported Windows before accepting them. The two genuine A1 native RAM failures are TODOs outside that count.
- **Cross-branch test contract.** A6 `s9Governor.test.ts` OD-T1-L asserts refusal and then requires a measured probe. A7 `runtime/acceptance.ts` rejects known heap flags immediately, intentionally skipping the allocation. Refusal succeeds in all four cases. Assert refusal and no probe for known flags, retain a distinct probe control. Separately I reproduced a 448 MB actual limit against 112 MB declared with the earlier A7 head. A7 `2f4a5f12af4f35ece885bb175b399c465179b923` (before its final docs-only update) fixed OD-T1-Y. Both override tests now pass under TODO markers. Promote them to required checks.
- **Timing.** A7 integration C-1 drops simulated memory 300 ms after starting a poll. I observed model:refused/no-room before model entry instead of the intended mid-model stop. A temporary copy of the test triggering the drop on the first simulated chat instead passed all C-1 checks, including unload, halt and exactly one delivery on explicit resume. Use a stage signal in the test. The original failure does not establish a broken governor.
- **Advisory static check.** No repository typecheck script. An independent strict compile of the initial tree found 77 diagnostics across src (A1 9, A2 13, A3 31, A4 24). Examples include unbranded string to SnapshotRef in inkRecognition.ts:397, nullable activation identity, widened recognition provenance, duplicate Origin export from study/index.ts and physics Alternative.title. Node's test runner strips types. These are cleanup and interface risks, separate from observed runtime failures.
- **Coverage limits.** A skipped adapter is no evidence of readiness. TODO contains failing requirements, placeholder tests for missing implementations, and passing cases marked against older commits. Check the assertion itself. Privacy scan found zero findings on every audited snapshot without the local denylist. A6 S6-K06/K06b document patterns outside the scanner's coverage.

### Reproduction

From an isolated clone with the listed objects fetched, set REPORT to this Markdown file on disk and run in Bash. Use the initial substitutions above to reproduce the first test matrix. The script refuses changed-path collisions. It creates no merge commit.

```bash
set -euo pipefail
base=ed69d20b5e7b30c51cff6b55499d39675a03b780
out=$(mktemp -d)
paths=$(mktemp)
git archive "$base" | tar -x -C "$out"
while read -r h; do
  git merge-base --is-ancestor "$base" "$h"
  git diff --name-only "$base" "$h" >>"$paths"
  git diff --binary "$base" "$h" | git -C "$out" apply --no-index --whitespace=nowarn
done < <(awk -F'`' '/^\| [AC][0-9]+ \|/ {print $4}' "$REPORT")
test -z "$(sort "$paths" | uniq -d)"
cd "$out"
git init -q
git add -f .
git write-tree
node scripts/privacyScan.ts
npm test
```

For the 376-file comparison I used the npm runner options with a sorted list of all tests/**/*.test.ts except the two A9 files endurance2.test.ts and endurance3.test.ts. Additional runs from the combined tree are each independent of the npm exit code. The compiler and Node types were installed in a separate temporary tools directory (TypeScript 5.9, @types/node 26.6.12).

```bash
A5_IMPL_A1=$PWD A5_IMPL_A2=$PWD A5_IMPL_A3=$PWD A5_IMPL_A4=$PWD \
  node --test --test-concurrency=1 'tests/agent5/compat/*.test.ts'
A6_A10_A2=$PWD/prototypes/agent10/app/adapters/a2.mjs \
  node --test tests/security/agent6/s9ConfirmKit.test.ts
A6_NATIVE_ADAPTER=$PWD/tests/fixtures/agent11/agent6KitAdapter.ts \
  node --test tests/security/agent6/s8NativeKit.test.ts
AGENT7_TREE=$PWD AGENT10_TREE=$PWD \
  node --test --test-concurrency=1 'benchmarks/**/*.test.ts' 'prototypes/**/*.test.mjs'
node prototypes/agent10/tools/check-remediation.mjs "$PWD" "$(mktemp -d)"
node --test coordination/queue.test.mjs
node coordination/report.mjs demo
"$TOOLS/node_modules/.bin/tsc" --noEmit --allowImportingTsExtensions --module nodenext \
  --target esnext --strict --skipLibCheck --types node \
  --typeRoots "$TOOLS/node_modules/@types" $(find src -name '*.ts')
```
