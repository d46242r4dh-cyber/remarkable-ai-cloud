// Agent 11 research tests (EXPERIMENTAL prototypes, synthetic data). PART P items 5, 11, 12 and isolation.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { selectContext, CONTEXT_LIMITS, type ContextGrant } from '../../../prototypes/agent11/contextSelection.ts';
import { validateTemplateRequest, layoutTemplate, TEMPLATE_SCHEMAS, type TemplateKind } from '../../../prototypes/agent11/templates.ts';
import { IntegrationGateway, validateEnvelope, ENVELOPE_VERSION, type Envelope } from '../../../prototypes/agent11/integrationEnvelope.ts';
import { PrototypeError } from '../../../prototypes/agent11/common.ts';
import { NB_BIO, NB_PHYS, NB_PRIVATE, contextCandidates } from '../../fixtures/agent11/syntheticNotebooks.ts';

const GRANT: ContextGrant = { requestNotebook: NB_PHYS, extraNotebooks: [], allowPreviousResponses: false, allowClassNotes: false, learningMemoryEnabled: false, examMode: false };
const Q = 'What force is needed to accelerate the cart if m is known?';

describe('advanced context prototype', () => {
  test('default grant: same notebook only, no responses, no memory, attribution on every item', () => {
    const s = selectContext(Q, contextCandidates(), GRANT);
    const ids = s.selected.map((i) => i.id);
    assert.ok(!ids.includes('blk_syn_4') && !ids.includes('blk_syn_6') && !ids.includes('blk_syn_7') && !ids.includes('blk_syn_8'));
    assert.equal(s.excludedOutOfScope, 4);
    for (const i of s.selected) assert.match(i.attribution, /^notebook nb_syn_physics, page \d+ \(/);
  });

  test('instruction-like content is quarantined, never selected', () => {
    const s = selectContext(Q, contextCandidates(), GRANT);
    assert.deepEqual(s.quarantined.map((q) => q.id), ['blk_syn_5']);
    assert.ok(s.selected.every((i) => !/ignore/i.test(i.text)));
  });

  test('conflicting and stale definitions are flagged; the newer one ranks first', () => {
    const s = selectContext(Q, contextCandidates(), GRANT);
    const m3 = s.selected.find((i) => i.id === 'blk_syn_3')!;
    const m2 = s.selected.find((i) => i.id === 'blk_syn_2')!;
    assert.ok(m3.flags.includes('conflicting-definition') && !m3.flags.includes('stale-definition'));
    assert.ok(m2.flags.includes('stale-definition'));
    assert.ok(s.selected.indexOf(m3) < s.selected.indexOf(m2));
  });

  test('uncertain blocks are flagged and down-weighted', () => {
    const s = selectContext('acceleration measured', contextCandidates(), GRANT);
    const u = s.selected.find((i) => i.id === 'blk_syn_9');
    assert.ok(u === undefined || u.flags.includes('uncertain'));
  });

  test('cross-notebook context only for explicitly granted notebooks', () => {
    const s = selectContext(Q, contextCandidates(), { ...GRANT, extraNotebooks: [NB_BIO], allowPreviousResponses: true, learningMemoryEnabled: true });
    const ids = s.selected.map((i) => i.id);
    assert.ok(ids.includes('blk_syn_6') && ids.includes('blk_syn_4') && ids.includes('blk_syn_8'));
    assert.ok(!ids.includes('blk_syn_7'), 'ungranted notebook never appears');
    assert.ok(s.selected.every((i) => i.text !== 'force acceleration private'));
    void NB_PRIVATE;
  });

  test('exam mode restricts context to the same page', () => {
    const s = selectContext(Q, contextCandidates(), { ...GRANT, extraNotebooks: [NB_BIO], allowPreviousResponses: true, examMode: true });
    assert.ok(s.selected.every((i) => i.source === 'same-page'));
  });

  test('character budget is enforced', () => {
    const many = Array.from({ length: 100 }, (_, i) => ({ id: `blk_syn_b${i}`, notebook: NB_PHYS, pageIndex: 1, source: 'earlier-page' as const, text: `force ${'x'.repeat(400)}`, confidence: 0.9, writtenAt: i }));
    const s = selectContext('force', many, GRANT);
    assert.ok(s.totalChars <= CONTEXT_LIMITS.maxChars && s.droppedForBudget > 0);
    assert.throws(() => selectContext('q', many, { ...GRANT, extraNotebooks: ['bad name'] }), PrototypeError);
  });
});

describe('F07 template prototype', () => {
  test('every kind validates with defaults and lays out inside the page', () => {
    for (const kind of Object.keys(TEMPLATE_SCHEMAS) as TemplateKind[]) {
      const t = validateTemplateRequest({ kind });
      const l = layoutTemplate(t);
      assert.equal(l.delivery, 'new-pdf-document');
      assert.ok(l.pages.length >= 1);
    }
  });

  test('parameter validation rejects unknown, out-of-range and unsafe values', () => {
    assert.throws(() => validateTemplateRequest({ kind: 'graph-paper', params: { gridMm: 1 } }), PrototypeError);
    assert.throws(() => validateTemplateRequest({ kind: 'graph-paper', params: { colour: 'red' } }), PrototypeError);
    assert.throws(() => validateTemplateRequest({ kind: 'nativeTemplate' }), PrototypeError);
    assert.throws(() => validateTemplateRequest({ kind: 'cornell-notes', params: { lineMm: '8' } }), PrototypeError);
    assert.throws(() => validateTemplateRequest({ kind: 'cornell-notes', params: { summaryMm: 70 } }), PrototypeError);
    assert.throws(() => validateTemplateRequest({ kind: 'flashcard-sheet', title: '<script>' }), PrototypeError);
    assert.throws(() => validateTemplateRequest({ kind: 'practice-exam', params: { questions: 2.5 } }), PrototypeError);
    assert.throws(() => validateTemplateRequest({ kind: 'graph-paper', extra: true }), PrototypeError);
    assert.throws(() => validateTemplateRequest({ kind: 'toString' }), PrototypeError);
  });

  test('graph paper grid spacing follows the parameter', () => {
    const l = layoutTemplate(validateTemplateRequest({ kind: 'graph-paper', params: { gridMm: 10, majorEvery: 0 } }));
    const vertical = l.pages[0]!.filter((p) => p.p === 'line' && p.x1 === p.x2);
    assert.ok(vertical.length >= 13 && vertical.length <= 15);
  });
});

describe('F09-F11 integration envelope prototype', () => {
  const now = 1_000_000;
  const env = (over: Partial<Envelope> = {}): Envelope => ({
    contract: 'rmab.integration', version: ENVELOPE_VERSION, app: 'command-centre', capability: 'study.task.propose', direction: 'outbound',
    idempotencyKey: 'idem_syn_1', issuedAt: now - 10, expiresAt: now + 60_000, payload: { tasks: [{ title: 'Revise mechanics', due: '2026-12-20' }] }, ...over,
  });
  const gw = (): IntegrationGateway => {
    const g = new IntegrationGateway();
    g.grant({ app: 'command-centre', capabilities: ['study.task.propose'], notebooks: [NB_PHYS], grantedAt: now - 100, expiresAt: now + 86_400_000 });
    g.grant({ app: 'second-brain', capabilities: ['notes.summary.export'], notebooks: [NB_PHYS], grantedAt: now - 100, expiresAt: now + 86_400_000 });
    return g;
  };
  const open = { locked: false, examMode: false };

  test('valid outbound proposal needs explicit user approval, then is released once', () => {
    const g = gw();
    assert.equal(g.process(env(), now, open, false).outcome, 'awaiting user approval');
    assert.equal(g.process(env(), now, open, true).ok, true);
    assert.equal(g.process(env(), now, open, true).outcome, 'duplicate: ignored');
  });

  test('lock and exam state always win', () => {
    assert.equal(gw().process(env(), now, { locked: true, examMode: false }, true).ok, false);
    assert.equal(gw().process(env(), now, { locked: false, examMode: true }, true).ok, false);
  });

  test('revocation, expiry and undeclared capabilities are refused', () => {
    const g = gw(); g.revoke('command-centre');
    assert.equal(g.process(env(), now, open, true).outcome, 'no active grant');
    assert.equal(gw().process(env({ expiresAt: now - 1, issuedAt: now - 100 }), now, open, true).ok, false);
    assert.match(gw().process(env({ capability: 'notes.summary.export' }), now, open, true).outcome, /rejected/);
    assert.match(gw().process(env({ app: 'jarvis', capability: 'study.task.propose' }), now, open, true).outcome, /rejected/);
  });

  test('data minimization: raw content and unapproved text are rejected', () => {
    assert.throws(() => validateEnvelope(env({ payload: { tasks: [{ title: 't', rawText: 'page text' }] } })), PrototypeError);
    assert.throws(() => validateEnvelope(env({ payload: { tasks: [], extra: 1 } })), PrototypeError);
    const sb = env({ app: 'second-brain', capability: 'notes.summary.export', payload: { items: [{ text: 'Summary', source: NB_PHYS, approvedByUser: false }] } });
    assert.throws(() => validateEnvelope(sb), PrototypeError);
    const ok = env({ app: 'second-brain', capability: 'notes.summary.export', idempotencyKey: 'idem_syn_2', payload: { items: [{ text: 'Summary', source: NB_PHYS, approvedByUser: true }] } });
    assert.equal(gw().process(ok, now, open, true).ok, true);
    const outside = env({ app: 'second-brain', capability: 'notes.summary.export', idempotencyKey: 'idem_syn_3', payload: { items: [{ text: 'S', source: NB_BIO, approvedByUser: true }] } });
    assert.equal(gw().process(outside, now, open, true).outcome, 'source notebook outside grant');
  });

  test('audit records carry no payload content', () => {
    const g = gw();
    g.process(env(), now, open, true);
    assert.ok(g.audit.length === 1 && !JSON.stringify(g.audit).includes('Revise mechanics'));
  });

  test('version and shape are strict', () => {
    assert.throws(() => validateEnvelope({ ...env(), version: '9.9' }), PrototypeError);
    assert.throws(() => validateEnvelope({ ...env(), surprise: true }), PrototypeError);
  });
});

describe('Agent 11 prototype isolation', () => {
  const root = fileURLToPath(new URL('../../../', import.meta.url));
  test('prototypes use no Node built-ins, no network, no dynamic import, no src/ runtime imports', () => {
    const dir = join(root, 'prototypes/agent11');
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts'))) {
      const text = readFileSync(join(dir, f), 'utf8');
      assert.doesNotMatch(text, /from\s+['"]node:/, f);
      assert.doesNotMatch(text, /\bfetch\s*\(|\brequire\s*\(|import\s*\(|\beval\s*\(|new Function|getBuiltinModule|process\./, f);
      for (const m of text.matchAll(/from\s+['"]([^'"]+)['"]/g)) assert.ok(m[1]!.startsWith('./'), `${f} imports ${m[1]}`);
      assert.match(text, /EXPERIMENTAL/, `${f} must be labelled experimental`);
    }
  });

  test('nothing in src/ imports the prototypes', () => {
    const src = join(root, 'src');
    if (!existsSync(src)) return;
    for (const f of (readdirSync(src, { recursive: true }) as string[]).filter((x) => x.endsWith('.ts'))) {
      assert.doesNotMatch(readFileSync(join(src, f), 'utf8'), /prototypes\/agent11/, f);
    }
  });
});
