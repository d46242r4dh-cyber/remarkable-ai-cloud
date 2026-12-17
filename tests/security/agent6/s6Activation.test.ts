// Agent 6 S6-B — activation: complete-baseline coverage (first, middle, last pages; duplicates), fresh
// recognition for the unlock baseline, notebooks first seen after unlock (moved/copied), and the expected
// page-count requirement checked against Agent 5's reference model. Agent 2's REAL engine via
// activationHarness.ts. Synthetic only. S6-D01d itself stays in s5Activation.test.ts.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadOptional, needs } from './support.ts';
import { ALL, sig, world, writeQuestion } from './activationHarness.ts';

const A5ACT = 'tests/agent5/models/activation.ts';
const M5: any = await loadOptional(A5ACT);

describe('S6-B complete baseline coverage after unlock', () => {
  async function lockedQuestionOnPage(p: number, pages = 2) {
    const w = world(['nb-1']);
    for (let i = 1; i < pages; i++) w.write('nb-1', i, { text: `Page ${i + 1} notes`, line: 0 }, 0);
    writeQuestion(w, 'nb-1', p);                                       // written while the AI is locked
    await w.lock.pcUnlock();
    return w;
  }

  test('a FIRST page missing from the first export after unlock does not let its locked-period ANSWER run later', needs(...ALL), async () => {
    const w = await lockedQuestionOnPage(0);
    const full = w.notebookPages('nb-1');
    await w.flow.handle('nb-1', full.slice(1), sig());                // indexes [1]: not 0..n-1
    await w.flow.handle('nb-1', w.notebookPages('nb-1'), sig());
    assert.equal(w.llm.calls.length, 0);
  });

  test('duplicate page indexes (an export repeating a page in place of another) are incomplete, not a baseline', needs(...ALL), async () => {
    const w = await lockedQuestionOnPage(1);
    const full = w.notebookPages('nb-1');
    await w.flow.handle('nb-1', [full[0], { ...full[0] }], sig());     // two pages, both index 0
    await w.flow.handle('nb-1', w.notebookPages('nb-1'), sig());
    assert.equal(w.llm.calls.length, 0, 'a duplicated page index let the batch count as complete');
  });

  test('the unlock baseline recognizes every exported page afresh (no earlier result can stand in for it)', needs(...ALL), async () => {
    const w = await lockedQuestionOnPage(1, 3);
    let recognized = 0;
    w.setOnRecognize(() => { recognized++; });
    await w.flow.handle('nb-1', w.notebookPages('nb-1'), sig());
    assert.equal(recognized, 3, 'the post-unlock baseline did not recognize every page');
    await w.flow.handle('nb-1', w.notebookPages('nb-1'), sig());
    assert.equal(w.llm.calls.length, 0);
  });

  test('a notebook first seen after unlock (moved or copied in) has its existing commands baselined, not answered; a new one is answered', needs(...ALL), async () => {
    const w = world(['nb-1', 'nb-2']);
    writeQuestion(w, 'nb-2', 0);                                        // an old ANSWER inside the arriving notebook
    await w.lock.pcUnlock();
    await w.baseline('nb-1');
    await w.engine.completeBaselineSweepChecked((await w.lock.read()).epoch, ['nb-1']);
    await w.look('nb-2');                                              // first look at the moved/copied notebook
    await w.look('nb-2');
    assert.equal(w.llm.calls.length, 0, 'an ANSWER that arrived with a moved notebook was executed');
    w.write('nb-2', 0, { text: 'Solve 3x = 9', line: 8, kind: 'math' }, 0);
    w.write('nb-2', 0, { text: 'ANSWER', line: 9 }, 0);
    await w.look('nb-2');
    assert.equal(w.llm.calls.length, 1, 'control: a command written after the first look is answered');
  });
});

describe('S6-B expected page-count requirement (R-PG-1) against Agent 5 activation reference model', () => {
  const page = (index: number, commands: unknown[] = []) => ({ index, recognized: true, commands });
  const answer = { kind: 'ANSWER', identity: 'q1', confidence: 0.99 };

  function unlockedModel() {
    const m = new M5.ActivationModel('ctl');
    m.pcUnlock();
    return m;
  }

  test('control: a batch with fewer pages than expected establishes no baseline', needs(A5ACT), (t) => {
    if (typeof M5.ActivationModel !== 'function') { t.skip('model class not exported under this name'); return; }
    const m = unlockedModel();
    m.process({ notebook: 'nb', expectedPages: 2, pages: [page(0)] });
    const r = m.process({ notebook: 'nb', expectedPages: 2, pages: [page(0), page(1, [answer])] });
    assert.equal(r.answers.length, 0, 'the old ANSWER on the missing page ran after the page appeared');
  });

  test('S6-D01e: indexes outside 0..expectedPages-1 (e.g. [0, 5] for 2 pages) are not a complete batch (independently verified fixed in the Agent 5 reference model at a9125fa; failed at 0c242fb)', needs(A5ACT), (t) => {
    if (typeof M5.ActivationModel !== 'function') { t.skip('model class not exported under this name'); return; }
    const m = unlockedModel();
    m.process({ notebook: 'nb', expectedPages: 2, pages: [page(0), page(5)] });
    const r = m.process({ notebook: 'nb', expectedPages: 2, pages: [page(0), page(1, [answer])] });
    assert.equal(r.answers.length, 0, 'a batch with an out-of-range page index counted as complete');
  });
});
