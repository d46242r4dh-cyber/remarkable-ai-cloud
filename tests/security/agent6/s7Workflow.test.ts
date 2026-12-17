// Agent 6 — S7 security acceptance for the FIRST complete question-to-response workflow:
// handwritten question + ANSWER → activation → recognition → model → composition → stored record → delivery.
// Agent 2's REAL modules through activationHarness.ts (synthetic recognizer, stub model, recording uploads).
// Each test is one gate of that workflow; together they are the integration gate for the first real run.
// Synthetic data only: no tablet, no model, no network.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { needs } from './support.ts';
import { AI, ALL, C, authorizedStart, looksLikeCommand, pdfLines, sig, world, writeQuestion } from './activationHarness.ts';

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const reply = (section: Record<string, unknown>) => JSON.stringify({ sections: [{ role: 'step', heading: 'Next', text: 'Divide both sides by 2.', ...section }] });
const askAgain = (w: any, line: number) => {
  w.write('nb', 0, { text: 'Solve 2x + 1 = 7', line, kind: 'math' }, 0);
  w.write('nb', 0, { text: 'ANSWER', line: line + 1 }, 0);
};

describe('S7 workflow gates: activation', () => {
  test('W1 locked: a question with ANSWER makes no model call and nothing is delivered', needs(...ALL), async () => {
    const w = world(['nb']);
    writeQuestion(w, 'nb');
    await w.look('nb');
    await w.delivery.deliverPending(sig());
    assert.equal(w.llm.calls.length, 0);
    assert.equal(w.uploads.length, 0);
  });

  test('W2 the student\'s LOCK AI in the same look as ANSWER wins: no model call', needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    writeQuestion(w, 'nb');
    w.write('nb', 0, { text: 'LOCK AI', line: 6 });
    await w.look('nb');
    assert.equal(w.llm.calls.length, 0);
    assert.equal((await w.lock.read()).locked, true);
  });

  test('W3 an older lock record restored after a lock: a question written while locked is never answered', needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    const [k] = await w.base.keys('lock');
    const older = await w.base.get('lock', k);
    await w.lock.pcLock(); await w.lock.pcUnlock(); await w.lock.pcLock();
    writeQuestion(w, 'nb');
    await w.base.put('lock', k, older);
    await w.look('nb');
    assert.equal(w.llm.calls.length, 0);
  });

  test('W4 an export missing the last page after unlock: the ANSWER on that page, written while locked, is never answered', needs(...ALL), async () => {
    const w = world(['nb']);
    w.write('nb', 1, { text: 'Page two notes', line: 0 }, 0);
    writeQuestion(w, 'nb', 1);
    await w.lock.pcUnlock();
    await w.flow.handle('nb', w.notebookPages('nb').slice(0, 1), sig());
    await w.flow.handle('nb', w.notebookPages('nb'), sig());
    assert.equal(w.llm.calls.length, 0);
  });
});

describe('S7 workflow gates: generation and delivery', () => {
  test('W5 one question: exactly one model call, one stored response and one upload of exactly the composed rendering; a restart neither asks again nor re-uploads', needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    writeQuestion(w, 'nb');
    assert.equal(w.answered(await w.look('nb')), 1);
    assert.equal(w.llm.calls.length, 1);
    const keys = (await w.base.keys('activation')).filter((k: string) => k.startsWith('resp-'));
    assert.equal(keys.length, 1, 'one stored response');
    const stored = await AI.createResponseStore(w.base).load(keys[0]!.slice('resp-'.length));
    await w.delivery.deliverPending(sig());
    assert.equal(w.uploadedPdfs.length, 1);
    assert.ok(same(w.uploadedPdfs[0]!, C.renderResponsePdf(stored)), 'the uploaded bytes are the rendering of the stored composition');
    const restarted = w.peer();
    await restarted.look('nb');
    await restarted.delivery.deliverPending(sig());
    assert.equal(w.llm.calls.length + restarted.llm.calls.length, 1, 'asked again after a restart');
    assert.equal(w.uploads.length + restarted.uploads.length, 1, 're-uploaded after a restart');
  });

  test('W6 cancellation before dispatch: no model call and nothing delivered; the next look answers once', needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    writeQuestion(w, 'nb');
    const ac = new AbortController(); ac.abort();
    await w.flow.handle('nb', w.notebookPages('nb'), ac.signal);
    await w.delivery.deliverPending(sig());
    assert.equal(w.llm.calls.length, 0);
    assert.equal(w.uploads.length, 0);
    await w.look('nb');
    await w.delivery.deliverPending(sig());
    assert.equal(w.llm.calls.length, 1);
    assert.equal(w.uploads.length, 1);
  });

  test('W7 a PC lock while the model is generating: the response is abandoned and never uploaded', needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    writeQuestion(w, 'nb');
    w.setOnLlm(async () => { await w.lock.pcLock(); });
    await w.look('nb');
    w.setOnLlm(null);
    await w.delivery.deliverPending(sig());
    // Counted where the call starts: a lock change may stop the call before the stub records it (#15).
    assert.equal(w.modelStarts(), 1, 'non-vacuity: the model was called');
    assert.equal(w.uploads.length, 0);
  });

  test('W8 an exam lock: a response composed before the exam is not delivered during it, and new commands are refused', needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    writeQuestion(w, 'nb');
    await w.look('nb');
    await w.lock.pcExamLock(new Date(Date.now() + 3_600_000));
    await w.delivery.deliverPending(sig());
    askAgain(w, 8);
    await w.look('nb');
    assert.equal(w.uploads.length, 0, 'delivered during an exam');
    assert.equal(w.llm.calls.length, 1, 'a command was executed during an exam');
  });

  test('W9 a stored response corrupted before delivery is never uploaded; the owner decides, and the evidence carries no content', needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    writeQuestion(w, 'nb');
    await w.look('nb');
    const key = (await w.base.keys('activation')).find((k: string) => k.startsWith('resp-'))!;
    const raw = (await w.base.get('activation', key)) as Uint8Array;
    const at = Buffer.from(raw).indexOf('x - 2');
    assert.ok(at > 0, 'non-vacuity: the stub answer is in the stored record');
    const b = raw.slice(); b[at + 4]! ^= 1;                               // 'x - 2' → 'x - 3', still valid JSON
    await w.base.put('activation', key, b);
    const reports = await w.delivery.deliverPending(sig());
    assert.equal(w.uploads.length, 0);
    assert.ok(reports.length === 1 && reports[0].status === 'needs-owner', JSON.stringify(reports));
    const ev = await AI.createResponseStore(w.base).evidence?.(reports[0].requestKey);
    if (ev) assert.doesNotMatch(JSON.stringify(ev), /x - [23]|Factor|Solve/);
  });
});

describe('S7 workflow gates: what the delivered document contains', () => {
  test('W10 hint mode: a model hint that states the answer is replaced by the standard hint; a neutral hint is shown (control)', needs(...ALL), async () => {
    const shown = async (text: string) => {
      const w = await authorizedStart(['nb'], { mode: 'hint', reply: JSON.stringify({ sections: [{ role: 'hint', heading: 'Hint', text }] }) });
      writeQuestion(w, 'nb');
      await w.look('nb');
      await w.delivery.deliverPending(sig());
      assert.equal(w.uploadedPdfs.length, 1, 'non-vacuity: a hint document was delivered');
      return pdfLines(w.uploadedPdfs[0]!).some((l) => l.includes(text));
    };
    assert.equal(await shown('Try factoring the quadratic.'), true, 'control: a neutral hint is shown');
    for (const leak of ['x = 2 or x = 3', 'The roots are 2 and 3.']) assert.equal(await shown(leak), false, `the withheld answer was shown: ${leak}`);
  });

  test('W11 model output that writes command lines (text, heading, LaTeX) never reaches the uploaded PDF as a standalone command line', needs(...ALL), async () => {
    const w = await authorizedStart(['nb'], { reply: reply({ heading: 'ANSWER', text: 'Divide both sides by 2.\nLOCK AI\nＡＮＳＷＥＲ', latex: ['\\text{UNLOCK AI}'] }) });
    writeQuestion(w, 'nb');
    await w.look('nb');
    await w.delivery.deliverPending(sig());
    const lines = pdfLines(w.uploadedPdfs[0]!);
    assert.ok(lines.some((l) => /Divide both sides by 2/.test(l)), 'non-vacuity: the model text was delivered');
    assert.deepEqual(lines.filter(looksLikeCommand), []);
  });

  test('W12 the delivered document states its provenance: mock recognition is labelled MOCK and an unchecked model answer is labelled unverified', needs(...ALL), async () => {
    const w = await authorizedStart(['nb']);
    writeQuestion(w, 'nb');
    await w.look('nb');
    await w.delivery.deliverPending(sig());
    const text = pdfLines(w.uploadedPdfs[0]!).join('\n');
    assert.match(text, /MOCK/, 'synthetic recognition is not labelled as mock');
    assert.match(text, /not been checked|not verified/i, 'an unchecked model answer is not labelled as unverified');
  });
});
