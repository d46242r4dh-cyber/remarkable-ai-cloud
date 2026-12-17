// Agent 5 (I6) reference tests for recognition-to-context assembly (I6-CONTRACT-RECOGNITION-CONTEXT.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assemble, equalsProposal, recalculationProposal, DEFAULT_BUDGET, type Candidate } from './models/contextAssembly.ts';

const c = (source: Candidate['source'], tokens: number, extra: Partial<Candidate> = {}): Candidate =>
  ({ source, notebookKey: 'nb_a', pageKey: 'pg_1', text: `${source}-${tokens}-${extra.text ?? ''}`, tokens, coverage: 'complete', confidence: 0.97, ...extra });
const ALL = { crossNotebook: true, memory: true };
const NONE = { crossNotebook: false, memory: false };

test('[I6 context] positive control: permitted sources within budget are included with provenance', () => {
  const r = assemble(100, [c('same-page', 200), c('same-notebook', 300), c('other-notebook', 100, { notebookKey: 'nb_b' }), c('learning-memory', 50)], ALL);
  assert.equal(r.kind, 'ok');
  if (r.kind !== 'ok') return;
  assert.deepEqual(r.blocks.map((b) => b.provenance.source), ['same-page', 'same-notebook', 'other-notebook', 'learning-memory']);
  assert.equal(r.blocks[2]!.provenance.notebookKey, 'nb_b');
  assert.equal(r.tokens, 750);
});

test('[I6 context] other notebooks and learning memory need explicit permission', () => {
  const r = assemble(100, [c('same-page', 10), c('other-notebook', 10), c('learning-memory', 10)], NONE);
  assert.equal(r.kind, 'ok');
  if (r.kind !== 'ok') return;
  assert.deepEqual(r.blocks.map((b) => b.provenance.source), ['same-page']);
  assert.deepEqual(r.excluded.map((e) => e.reason).sort(), ['memory-off', 'no-cross-notebook-permission']);
});

test('[I6 context] previous responses are used only as the text that was shown', () => {
  const r = assemble(10, [c('previous-response', 10, { shown: false, text: 'withheld' }), c('previous-response', 10, { shown: true, text: 'shown' })], NONE);
  assert.equal(r.kind, 'ok');
  if (r.kind !== 'ok') return;
  assert.deepEqual(r.blocks.map((b) => b.text), ['shown']);
});

test('[I6 context] budget: 4,096 window − 512 output − system prompt; overflow is excluded, never truncated mid-block', () => {
  const input = DEFAULT_BUDGET.contextWindow - DEFAULT_BUDGET.reservedOutput - DEFAULT_BUDGET.systemPrompt;
  const r = assemble(500, [c('same-page', input - 500), c('same-notebook', 1)], ALL);
  assert.equal(r.kind, 'ok');
  if (r.kind !== 'ok') return;
  assert.equal(r.tokens, input);
  assert.deepEqual(r.excluded, [{ source: 'same-notebook', reason: 'budget' }]);
});

test('[I6 context] at most 24 blocks', () => {
  const many = Array.from({ length: 30 }, (_, i) => c('same-notebook', 1, { text: String(i) }));
  const r = assemble(1, many, ALL);
  assert.equal(r.kind === 'ok' && r.blocks.length, 24);
});

test('[I6 context] a question longer than the input budget is refused, never truncated', () => {
  assert.deepEqual(assemble(4000, [], ALL), { kind: 'refused', reason: 'question-too-long' });
  assert.equal(assemble(3000, [], ALL).kind, 'ok', 'control');
});

test('[I6 context] partial recognition coverage in included context is disclosed', () => {
  const r = assemble(10, [c('same-notebook', 10, { coverage: 'partial' })], ALL);
  assert.ok(r.kind === 'ok' && r.warnings.length === 1 && r.blocks[0]!.provenance.coverage === 'partial');
  const ok = assemble(10, [c('same-notebook', 10)], ALL);
  assert.ok(ok.kind === 'ok' && ok.warnings.length === 0, 'control');
});

test('[I6 context] conflicting handwritten definitions produce a clarification naming both', () => {
  const r = assemble(10, [
    c('same-page', 10, { text: 'a', definitions: [{ symbol: 'k', meaning: 'spring constant' }] }),
    c('same-notebook', 10, { text: 'b', definitions: [{ symbol: 'k', meaning: 'Boltzmann constant' }] }),
  ], ALL);
  assert.deepEqual(r, { kind: 'clarify', symbol: 'k', meanings: ['Boltzmann constant', 'spring constant'] });
});

test('[I6 context] a low-confidence reading is never used as a definition (no false conflict, no silent choice)', () => {
  const r = assemble(10, [
    c('same-page', 10, { text: 'a', definitions: [{ symbol: 'k', meaning: 'spring constant' }] }),
    c('same-notebook', 10, { text: 'b', confidence: 0.6, definitions: [{ symbol: 'k', meaning: 'Boltzmann constant' }] }),
  ], ALL);
  assert.equal(r.kind, 'ok');
});

test('[I6 context] a definition from a source that is not permitted cannot create or resolve a conflict', () => {
  const r = assemble(10, [
    c('same-page', 10, { text: 'a', definitions: [{ symbol: 'k', meaning: 'spring constant' }] }),
    c('other-notebook', 10, { text: 'b', definitions: [{ symbol: 'k', meaning: 'Boltzmann constant' }] }),
  ], NONE);
  assert.equal(r.kind, 'ok');
  const overBudget = assemble(10, [
    c('same-page', 10, { text: 'a', definitions: [{ symbol: 'k', meaning: 'spring constant' }] }),
    c('same-notebook', 5000, { text: 'b', definitions: [{ symbol: 'k', meaning: 'Boltzmann constant' }] }),
  ], ALL);
  assert.equal(overBudget.kind, 'ok', 'a block excluded by the budget contributes no definition');
});

test('[I6 equals] a trailing "=" is only a proposal; without ANSWER nothing is answered', () => {
  assert.deepEqual(equalsProposal('3 + 4 =', false), { propose: true, answer: false });
  assert.deepEqual(equalsProposal('3 + 4 =', true), { propose: true, answer: true });
  assert.deepEqual(equalsProposal('x <= 4', false), { propose: false, answer: false });
  assert.deepEqual(equalsProposal('a == b', false), { propose: false, answer: false });
});

test('[I6 recalculation] an edit gives a proposal; only owner acceptance authorizes recalculation', () => {
  assert.equal(recalculationProposal('d1', 'd1', false), 'none');
  assert.equal(recalculationProposal('d1', 'd2', false), 'proposed');
  assert.equal(recalculationProposal('d1', 'd2', true), 'authorized');
});
