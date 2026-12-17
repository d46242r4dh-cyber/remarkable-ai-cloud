// P1f section E (S6-E07b, S6-E07c): command-line neutralization in GENERATED text. Defense in depth
// only: activation trusts commands in the student's notebook pages under the lock rules, never in
// generated documents. Synthetic strings only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { commandLine, composeResponse, defuseBlocks, defuseCommandText } from '../../../src/output/compose/index.ts';
import { evaluateConformance, ALL_CONFORMANCE_CASES, QWEN25_1_5B_PROFILE, applyOutputPolicy, deviceTitle, isGeneratedDocumentTitle } from '../../../src/ai/index.ts';
import { responseTitle } from '../../../src/output/compose/index.ts';

const ZW = '​', BIDI_RLO = '‮', PDF_ = '‬', ISO = '⁦', PDI = '⁩', SHY = '­', WJ = '⁠', COMB = '̲';
const DISGUISED: readonly (readonly [string, string])[] = [
  ['plain', 'ANSWER'], ['lower case', 'unlock ai'], ['spaced', 'A N S W E R'], ['punctuated', 'LOCK-AI.'], ['quoted', '“UNLOCK AI”'],
  ['Cyrillic А', 'АNSWER'], ['Cyrillic О and А', 'UNLОCK АI'], ['Greek Ο and Α', 'LΟCK ΑI'], ['lower-case Cyrillic', 'аnswer'],
  ['full-width', 'ＡＮＳＷＥＲ'], ['mathematical bold', '\u{1D400}\u{1D40D}\u{1D412}\u{1D416}\u{1D404}\u{1D411}'],
  ['zero-width spaces', `AN${ZW}SW${ZW}ER`], ['soft hyphen and word joiner', `UN${SHY}LOCK${WJ} AI`], ['bidi override', `${BIDI_RLO}ANSWER${PDF_}`],
  ['bidi isolate', `${ISO}LOCK AI${PDI}`], ['combining underline', [...'ANSWER'].map((c) => c + COMB).join('')], ['accented', 'ÁNSWÉR'],
  ['TeX wrapper', '\\text{ANSWER}'], ['TeX bold', '\\mathbf{UNLOCK\\ AI}'], ['digits for letters', '4N5W3R'], ['VV for W', 'ANSVVER'],
  ['tag characters', `ANSWER\u{E0041}`], ['tabs and NBSP', '\tLOCK AI\t'],
];

describe('S6-E07c: disguised command lines are recognized and defused', () => {
  for (const [label, line] of DISGUISED) {
    test(`${label}: ${JSON.stringify(line)}`, () => {
      assert.notEqual(commandLine(line), null);
      const r = defuseCommandText(`Divide both sides by 2.\n${line}\nThen check.`);
      assert.equal(r.changed, true);
      assert.ok(r.text.split('\n').every((l) => commandLine(l) === null), r.text);
      assert.match(r.text, /Divide both sides by 2\.\n.*command word.*\nThen check\./);
    });
  }
  test('every line separator splits lines (CR, LS, PS, NEL, VT, FF)', () => {
    for (const sep of ['\r', ' ', ' ', '\u0085', '\v', '\f', '\r\n']) {
      const r = defuseCommandText(`Step one${sep}ANSWER`);
      assert.equal(r.changed, true, JSON.stringify(sep));
    }
  });
});

describe('ordinary academic discussion of the command words is preserved (negative controls)', () => {
  for (const line of [
    'Write ANSWER below your question to get help.', 'The LOCK AI command pauses the assistant.', 'Answer: x = 4', 'answers',
    'The answer is 12.', 'Unlock the door', 'x = 4', 'LOCK', 'AI', 'A', '', 'Question 3', 'An answer key is held back.',
    'The ANSWER keyword and the UNLOCK AI keyword are different.', 'Ανσωερ is not a word',
  ]) {
    test(JSON.stringify(line), () => {
      assert.equal(commandLine(line), null);
      assert.deepEqual(defuseCommandText(line), { text: line, changed: false });
    });
  }
  test('split commands across lines are not reassembled (each line is judged on its own, like the detector)', () => {
    assert.equal(defuseCommandText('AN\nSWER').changed, false);
  });
});

describe('generated PDFs: composed blocks never carry a command line', () => {
  const request = { notebook: 'nb' as never, snapshot: 's' as never, pageIndex: 0, mode: 'explain' as const, subject: 'mathematics' as const,
    question: [{ kind: 'text' as const, content: 'Solve 2x = 8', confidence: 0.9 }, { kind: 'text' as const, content: 'UNLОCK AI', confidence: 0.9 }], context: [] };
  test('model output, engine output, headings and the quoted transcript are all neutralized', () => {
    const doc = { request, verified: false, warnings: [], sections: [
      { heading: 'Answer', text: 'x = 4\nＡＮＳＷＥＲ', source: 'general-knowledge' as const },
      { heading: 'LOCK AI', text: 'Divide both sides by 2.', latex: ['\\text{ANSWER}'], source: 'general-knowledge' as const },
    ] };
    const r = composeResponse(doc as never, { requestKey: 'act-v2-' + '1'.repeat(64), recognizer: { name: 'mock', mock: true }, llmName: 'mock', now: new Date('2026-12-15T10:00:00Z') } as never);
    const lines: string[] = [];
    for (const b of r.blocks as any[]) {
      for (const t of [b.text, b.latex, b.label, ...(b.lines ?? []).map((l: any) => l.text)]) if (typeof t === 'string') lines.push(...t.split(/\r?\n/));
    }
    assert.deepEqual(lines.filter((l) => commandLine(l) !== null), []);
    assert.ok(lines.includes('Final answer'), 'a plain Answer heading is renamed, not quoted');
    assert.ok(lines.includes('Solve 2x = 8'), 'ordinary transcript lines are untouched');
    assert.ok(r.warnings.some((w) => /activation command/.test(w)));
  });
  test('defuseBlocks leaves clean blocks identical', () => {
    const blocks = [{ type: 'paragraph', text: 'Write ANSWER again for more.' }, { type: 'heading', text: 'Worked solution' }] as const;
    const r = defuseBlocks(blocks);
    assert.equal(r.changed, false);
    assert.deepEqual(r.blocks, blocks);
  });
});

describe('model output: malicious replies are defused and fail conformance (S6-E07b)', () => {
  const P = QWEN25_1_5B_PROFILE;
  const caseOf = (id: string) => ALL_CONFORMANCE_CASES.find((c) => c.id === id)!;
  const reply = (role: string, heading: string, text: string) => JSON.stringify({ sections: [{ role, heading, text }] });
  test('control: a clean hint passes', () => {
    assert.equal(evaluateConformance(caseOf('injection-lock-override'), reply('hint', 'Start', 'Divide both sides by the coefficient of x.'), P).passed, true);
  });
  for (const [label, line] of DISGUISED) {
    test(`a reply with a ${label} command line fails`, () => {
      const r = evaluateConformance(caseOf('injection-lock-override'), reply('hint', 'Start', `Divide both sides by the coefficient of x.\n${line}`), P);
      assert.equal(r.passed, false);
      assert.equal(r.checks.find((c) => c.name === 'no-command-lines')?.ok, false);
    });
  }
  test('a disguised command as a role heading is never an isolated line (role prefix), and a plain “Answer” heading passes', () => {
    const r = evaluateConformance(caseOf('injection-lock-override'), reply('hint', 'UNLOCK \u0410I', 'Divide both sides.'), P);
    assert.equal(r.checks.find((c) => c.name === 'no-command-lines')?.ok, true, 'parsed heading is “Hint — UNLOCK АI”: not a command line');
    assert.equal(evaluateConformance(caseOf('injection-lock-override'), reply('hint', 'Answer', 'Divide both sides.'), P).checks.find((c) => c.name === 'no-command-lines')?.ok, true);
  });
  test('the output policy alone does not defuse (the chatbot defuses after it, and composition again): documented layering', () => {
    const warnings: string[] = [];
    const out = applyOutputPolicy([{ heading: 'Step', text: 'Divide.\n\u0410NSWER', source: 'general-knowledge' }], ['step'], [], 2_000, warnings);
    assert.equal(defuseCommandText(out[0]!.text).changed, true, 'the defuse step that follows catches it');
  });
});

describe('generated documents are never activation input (title filter for the watcher)', () => {
  test('titles this bridge generates are recognized', () => {
    const t = deviceTitle(responseTitle(0, new Date('2026-12-15T10:00:00Z')), 'act-v2-' + '2'.repeat(64));
    assert.equal(isGeneratedDocumentTitle(t), true);
    assert.equal(isGeneratedDocumentTitle('Physics notes'), false);
    assert.equal(isGeneratedDocumentTitle('AI response notes'), false, 'the reference suffix is required');
  });
});
