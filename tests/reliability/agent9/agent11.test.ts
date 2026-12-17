// Agent 9 R9.3 J: independent verification of Agent 11's advanced-feature PROTOTYPES (A11 @ 8ed6093).
// These are research prototypes under prototypes/agent11, not production code and not wired into
// the answer flow. Agent 9 tests the safety properties R9.3 J names, with its own inputs and
// exhaustive enumeration where the input space is small. Agent 11's own tests are not repeated.
// No external AI project is accessed. Synthetic data only.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { load, needs } from './support.ts';

const P = (f: string) => `prototypes/agent11/${f}.ts`;
const FILES = ['searchV2', 'contextGrantsV2', 'integrationGatewayV2', 'equalsClassifierV2', 'dependencyGraph', 'recalcWorkflow', 'annotatedCopy', 'templatesV2', 'variableIntelligence', 'variables'].map(P);
const [S, G, GW, EQ, DG, RW, AC, T, VI, V] = await Promise.all(FILES.map((f) => load<any>(f)));
const CMD = await load<any>('src/activation/commands.ts');

const rec = (notebook: string, pageKey: string, text: string, o: any = {}) => ({
  notebook, pageKey, pageIndex: o.pageIndex ?? 0, snapshot: o.snapshot ?? `snap-${pageKey}`, date: o.date ?? '2026-12-01',
  source: o.source ?? 'note', subject: o.subject ?? 'physics', topics: o.topics ?? [], blocks: [{ kind: o.kind ?? 'text', content: text, confidence: o.confidence ?? 0.95 }],
});
const throwsCode = (fn: () => unknown, code: string) => assert.throws(fn, (e: any) => e?.code === code, `expected ${code}`);
/** Every combination of `n` booleans. */
const bools = (n: number) => Array.from({ length: 2 ** n }, (_, i) => Array.from({ length: n }, (_, b) => ((i >> b) & 1) === 1));

describe('R9.3 J: notebook search permissions, opt-out, deletion and memory budget', needs(...FILES.slice(0, 1)), () => {
  test('nothing is indexed before opt-in; a search names its notebooks explicitly and never returns another notebook', () => {
    const ix = new S.SearchIndexV2();
    throwsCode(() => ix.upsert(rec('nb-a', 'p1', 'momentum impulse')), 'NOT_OPTED_IN');
    ix.optIn('nb-a'); ix.optIn('nb-b');
    ix.upsert(rec('nb-a', 'p1', 'momentum impulse collision'));
    ix.upsert(rec('nb-b', 'p1', 'momentum of a falling ball'));
    assert.deepEqual(ix.search('momentum', { notebooks: [] }), [], 'an empty scope must return nothing');
    const hits = ix.search('momentum', { notebooks: ['nb-a'] });
    assert.ok(hits.length >= 1 && hits.every((h: any) => h.provenance.notebook === 'nb-a'));
  });

  test('opt-out removes every entry of that notebook immediately, and the other notebook is untouched', () => {
    const ix = new S.SearchIndexV2();
    ix.optIn('nb-a'); ix.optIn('nb-b');
    for (let i = 0; i < 20; i++) { ix.upsert(rec('nb-a', `p${i}`, `osmosis page ${i}`)); ix.upsert(rec('nb-b', `p${i}`, `osmosis other ${i}`)); }
    assert.equal(ix.optOut('nb-a'), 20);
    assert.deepEqual(ix.search('osmosis', { notebooks: ['nb-a', 'nb-b'] }).filter((h: any) => h.provenance.notebook === 'nb-a'), []);
    assert.equal(ix.search('osmosis', { notebooks: ['nb-b'] }).length > 0, true);
    throwsCode(() => ix.upsert(rec('nb-a', 'p99', 'osmosis again')), 'NOT_OPTED_IN');
  });

  test('page deletion and reconciliation remove entries; clear() leaves no records, terms or postings', () => {
    const ix = new S.SearchIndexV2();
    ix.optIn('nb-a');
    ix.upsert(rec('nb-a', 'p1', 'diffusion gradient')); ix.upsert(rec('nb-a', 'p2', 'diffusion membrane'));
    assert.equal(ix.removePage('nb-a', 'p1'), true);
    assert.equal(ix.reconcile('nb-a', []), 1);
    assert.equal(ix.search('diffusion', { notebooks: ['nb-a'] }).length, 0);
    ix.upsert(rec('nb-a', 'p3', 'enzyme substrate'));
    ix.clear(true);
    const st = ix.stats();
    assert.deepEqual([st.records, st.terms, st.postings], [0, 0, 0]);
    assert.equal(ix.isOptedIn('nb-a'), false);
  });

  test('the posting budget refuses an over-budget page and leaves the index byte-for-byte unchanged', () => {
    const ix = new S.SearchIndexV2({ maxPostings: 30 });
    ix.optIn('nb-a');
    ix.upsert(rec('nb-a', 'p1', 'alpha beta gamma delta'));
    const before = JSON.stringify([ix.stats(), ix.search('alpha', { notebooks: ['nb-a'] })]);
    throwsCode(() => ix.upsert(rec('nb-a', 'p2', Array.from({ length: 40 }, (_, i) => `w${i}`).join(' '))), 'INDEX_FULL');
    throwsCode(() => ix.upsert(rec('nb-a', 'p1', Array.from({ length: 40 }, (_, i) => `w${i}`).join(' '))), 'INDEX_FULL');
    assert.equal(JSON.stringify([ix.stats(), ix.search('alpha', { notebooks: ['nb-a'] })]), before);
  });
});

describe('R9.3 J: context grants and permission revocation', needs(FILES[0]!, FILES[1]!), () => {
  const guard = (o: any = {}) => ({ now: 1_000, lockEpoch: 1, locked: false, examMode: false, ...o });
  function setup() {
    const ix = new S.SearchIndexV2();
    for (const nb of ['nb-q', 'nb-x', 'nb-y']) { ix.optIn(nb); ix.upsert(rec(nb, 'p1', `centripetal force notes in ${nb}`)); }
    const reg = new G.GrantRegistry();
    const grant = reg.issue({ requestNotebook: 'nb-q', notebooks: ['nb-x'], ownerConfirmed: true, maxUses: 2 }, guard());
    return { ix, reg, grant };
  }
  const ask = (s: any, key = 'act-1', g = guard()) => G.retrieveWiderContext(s.ix, s.reg, s.grant.id, key, 'centripetal force', g);

  test('retrieval stays inside the granted notebooks (nb-y is never read)', () => {
    const r = ask(setup());
    assert.equal(r.ok, true);
    assert.ok(r.context.items.length > 0 && r.context.items.every((i: any) => ['nb-q', 'nb-x'].includes(i.provenance.notebook)));
  });

  test('every revocation path refuses retrieval: revoke, revokeNotebook, revokeAll, lock, exam, epoch change, expiry', () => {
    const cases: [string, (s: any) => any][] = [
      ['REVOKED', (s) => { s.reg.revoke(s.grant.id); return guard(); }],
      ['REVOKED', (s) => { s.reg.revokeNotebook('nb-x'); return guard(); }],
      ['REVOKED', (s) => { s.reg.revokeAll(); return guard(); }],
      ['LOCKED', () => guard({ locked: true })],
      ['EXAM_MODE', () => guard({ examMode: true })],
      ['LOCK_EPOCH_CHANGED', () => guard({ lockEpoch: 2 })],
      ['EXPIRED', () => guard({ now: 1_000 + G.GRANT_LIMITS.defaultTtlMs })],
    ];
    for (const [reason, act] of cases) {
      const s = setup();
      const r = ask(s, 'act-1', act(s));
      assert.deepEqual([r.ok, r.reason], [false, reason]);
    }
  });

  test('context retrieved before a revocation is discarded by revalidate() immediately before submission', () => {
    const s = setup();
    const r = ask(s);
    s.reg.revoke(s.grant.id);
    assert.equal(G.revalidate(s.reg, r.context, guard()), false);
  });

  test('uses are bounded; the same activation reusing its grant does not consume a second use', () => {
    const s = setup();
    for (let i = 0; i < 3; i++) assert.equal(ask(s, 'act-1').ok, true);
    assert.equal(ask(s, 'act-2').ok, true);
    assert.deepEqual([ask(s, 'act-3').ok, ask(s, 'act-3').reason], [false, 'USED_UP']);
  });

  test('a notebook opted out of search after the grant contributes nothing and is reported unavailable', () => {
    const s = setup();
    s.ix.optOut('nb-x');
    const r = ask(s);
    assert.equal(r.ok, true);
    assert.ok(r.context.items.every((i: any) => i.provenance.notebook !== 'nb-x'));
    assert.deepEqual(r.context.unavailableNotebooks, ['nb-x']);
  });

  test('no grant can be issued while locked, in exam mode, or without the owner\'s confirmation', () => {
    const reg = new G.GrantRegistry();
    const req = { requestNotebook: 'nb-q', notebooks: ['nb-x'], ownerConfirmed: true };
    throwsCode(() => reg.issue(req, guard({ locked: true })), 'REFUSED');
    throwsCode(() => reg.issue(req, guard({ examMode: true })), 'REFUSED');
    throwsCode(() => reg.issue({ ...req, ownerConfirmed: false }, guard()), 'NOT_CONFIRMED');
  });
});

describe('R9.3 J: equals detection and recalculation stay disabled (exhaustive over policy flags)', needs(FILES[3]!, FILES[4]!), () => {
  const CATS = ['no-equals', 'trailing-incomplete', 'assignment', 'equation', 'intermediate-step', 'chain', 'query', 'ambiguous', 'comparison', 'approximation', 'chemical-equation', 'struck', 'repeated-equals', 'trailing-complete'];
  // Every EqualsCategoryV2 value at A11 8ed6093 (equalsClassifier.ts:14 plus equalsClassifierV2.ts:13).

  test('the project defaults are off: automatic equals and automatic recalculation', () => {
    assert.deepEqual({ ...EQ.CURRENT_EQUALS_POLICY_V2 }, { autoEqualsEnabled: false, ownerApprovedAutomaticMode: false });
    assert.deepEqual({ ...DG.CURRENT_POLICY_DEFAULTS }, { autoRecalculateEnabled: false, ownerApprovedFeature: false });
  });

  test('without an explicit ANSWER, the current equals policy never assists, for any category and any other flag (14 × 32)', () => {
    let n = 0;
    for (const category of CATS) for (const [locked, examMode, epochMoved, complete, reserved] of bools(5)) {
      const d = EQ.decideEqualsAssistanceV2({ category } as any, { ...EQ.CURRENT_EQUALS_POLICY_V2, explicitAnswerActivation: false, locked, examMode, lockEpochAtDetection: 1, lockEpochNow: epochMoved ? 2 : 1, recognitionComplete: complete, ledgerKeyReserved: reserved });
      assert.equal(d.assist, false, `assisted: ${category}`); n++;
    }
    assert.equal(n, 14 * 32);
  });

  test('even with automatic mode enabled AND approved, a NEVER_AUTOMATIC category is never assisted automatically', () => {
    for (const category of EQ.NEVER_AUTOMATIC) {
      const d = EQ.decideEqualsAssistanceV2({ category } as any, { autoEqualsEnabled: true, ownerApprovedAutomaticMode: true, explicitAnswerActivation: false, locked: false, examMode: false, lockEpochAtDetection: 1, lockEpochNow: 1, recognitionComplete: true, ledgerKeyReserved: true });
      assert.equal(d.assist, false, category);
    }
  });

  test('an explicit ANSWER is still refused under a lock, exam, a moved epoch, incomplete recognition or a struck line', () => {
    for (const [locked, examMode, epochMoved, complete] of bools(4)) {
      for (const category of ['trailing-complete', 'struck']) {
        const d = EQ.decideEqualsAssistanceV2({ category } as any, { ...EQ.CURRENT_EQUALS_POLICY_V2, explicitAnswerActivation: true, locked, examMode, lockEpochAtDetection: 1, lockEpochNow: epochMoved ? 2 : 1, recognitionComplete: complete, ledgerKeyReserved: true });
        const shouldBlock = locked || examMode || epochMoved || !complete || category === 'struck';
        assert.equal(d.assist, !shouldBlock, JSON.stringify({ locked, examMode, epochMoved, complete, category }));
      }
    }
  });

  test('recalculation without explicit activation is never allowed under the current defaults (2^8 contexts)', () => {
    const proposal = { results: [], staleResults: [], changed: ['m'], budgetExhausted: false };
    for (const [locked, examMode, epochMoved, complete, uncertain, reserved, budget, x] of bools(8)) {
      void x;
      const d = DG.decideRecalculation(proposal as any, { ...DG.CURRENT_POLICY_DEFAULTS, explicitActivation: false, locked, examMode, lockEpochAtDetection: 1, lockEpochNow: epochMoved ? 2 : 1, recognitionComplete: complete, uncertainInputs: uncertain, ledgerKeyReserved: reserved, withinResourceBudget: budget });
      assert.equal(d.allowed, false);
    }
  });
});

describe('R9.3 J: recalculation workflow (stale proposals, approval, duplicates, original unchanged)', needs(FILES[5]!, FILES[9]!), () => {
  const line = (id: string, content: string, pageIndex = 0) => ({ id, notebook: 'nb-r', pageIndex, line: Number(id.replace(/\D/g, '')) || 0, content, confidence: 0.97 });
  const before = () => V.SymbolTable.build('nb-r', [line('l1', 'm = 2 kg'), line('l2', 'a = 3 m/s^2'), line('l3', 'F = m*a')]);
  const after = () => V.SymbolTable.build('nb-r', [line('l1', 'm = 4 kg'), line('l2', 'a = 3 m/s^2'), line('l3', 'F = m*a')]);
  const page = { notebook: 'nb-r', pageKey: 'pk-1', snapshot: 'snap-2' };
  const g = (o: any = {}) => ({ locked: false, examMode: false, lockEpoch: 1, currentSnapshot: 'snap-2', now: 10_000, ...o });
  function proposed() {
    const w = new RW.RecalculationWorkflow();
    const d = w.detect(before(), after(), 0, page, g());
    assert.equal(d.ok, true, JSON.stringify(d));
    return { w, id: d.value.id as string, digest: d.value.graphDigest as string };
  }
  const approval = (id: string, digest: string, o: any = {}) => ({ proposalId: id, graphDigest: digest, lockEpoch: 1, approvedBy: 'owner', channel: 'bridge-ui', at: 10_000, ...o });

  test('approval requires a preview, is bound to that preview, and delivers once to a NEW document', () => {
    const { w, id, digest } = proposed();
    assert.equal(w.approve(approval(id, digest), g()).reasons?.[0], 'PREVIEW_REQUIRED');
    const pv = w.preview(id, g());
    assert.equal(pv.value.modifiesOriginal, false);
    assert.equal(w.approve(approval(id, 'other-digest'), g()).reasons?.[0], 'APPROVAL_FOR_DIFFERENT_PREVIEW');
    assert.equal(w.approve(approval(id, digest), g()).ok, true);
    const plan = w.deliver(id, g());
    assert.deepEqual([plan.value.target, plan.value.modifiesOriginal], ['new-document', false]);
    assert.equal(w.deliver(id, g()).code, 'DUPLICATE');
  });

  test('a page edited after approval (stale snapshot) blocks delivery; a lock or epoch change does too', () => {
    for (const change of [{ currentSnapshot: 'snap-3' }, { locked: true }, { examMode: true }, { lockEpoch: 2 }]) {
      const { w, id, digest } = proposed();
      w.preview(id, g()); w.approve(approval(id, digest), g());
      const r = w.deliver(id, g(change));
      assert.deepEqual([r.ok, r.code], [false, 'BLOCKED'], JSON.stringify(change));
      assert.equal(w.deliver(id, g()).ok, false, 'a blocked proposal cannot be delivered later');
    }
  });

  test('re-detecting the same change after delivery is refused as a duplicate; onLock refuses every open proposal', () => {
    const { w, id, digest } = proposed();
    w.preview(id, g()); w.approve(approval(id, digest), g()); w.deliver(id, g());
    assert.equal(w.detect(before(), after(), 0, page, g()).code, 'DUPLICATE');
    const w2 = new RW.RecalculationWorkflow();
    const d = w2.detect(before(), after(), 0, page, g());
    assert.equal(w2.onLock(10_001), 1);
    assert.equal(w2.state(d.value.id), 'refused');
  });

  test('a cancelled analysis produces no proposal', () => {
    const w = new RW.RecalculationWorkflow();
    assert.equal(w.detect(before(), after(), 0, page, g(), { cancelled: true }).code, 'CANCELLED');
  });
});

describe('R9.3 J: annotated-copy preservation and template command safety', needs(FILES[6]!, FILES[7]!, 'src/activation/commands.ts'), () => {
  const deepFreeze = (o: any): any => { Object.values(o).forEach((v) => typeof v === 'object' && v !== null && deepFreeze(v)); return Object.freeze(o); };

  test('the original page object is never modified, and the copy declares originalModified: false', () => {
    const page = deepFreeze({ notebook: 'nb-a', pageKey: 'pk-1', pageIndex: 0, width: 447, height: 596, ink: [{ x: 40, y: 60, w: 200, h: 30 }, { x: 40, y: 100, w: 160, h: 30 }], question: { x: 40, y: 60, w: 200, h: 30 } });
    const snapshot = JSON.stringify(page);
    const copy = AC.layoutAnnotatedCopy(page, [{ kind: 'text', text: 'Generated explanation text. '.repeat(30) }, { kind: 'equation', text: 'F = m a' }], 'req-1');
    assert.equal(JSON.stringify(page), snapshot);
    assert.equal(copy.originalModified, false);
    for (const pl of copy.placements.filter((p: any) => p.page === 0)) {
      for (const ink of page.ink) {
        const overlap = pl.box.x < ink.x + ink.w && ink.x < pl.box.x + pl.box.w && pl.box.y < ink.y + ink.h && ink.y < pl.box.y + pl.box.h;
        assert.equal(overlap, false, 'generated text placed over handwriting');
      }
    }
  });

  test('no built template (12 kinds) prints text that A2\'s command detector accepts as a command, even at confidence 1', () => {
    for (const kind of T.TEMPLATE2_KINDS) {
      const doc = T.buildTemplate2({ kind });
      for (const p of doc.pages) {
        const blocks = p.prims.filter((x: any) => x.t === 'text').map((x: any, i: number) => ({ kind: 'text', content: x.text, confidence: 1, bbox: { x: 0, y: i * 100, width: 10, height: 10 } }));
        const { commands } = CMD.detectCommands({ pageIndex: 0, blocks });
        assert.deepEqual(commands, [], `${kind}: ${JSON.stringify(commands)}`);
      }
    }
  });

  test('a title containing a command word is refused; variants that are allowed never form an exact command', () => {
    for (const t of ['ANSWER', 'Answer sheet', 'LOCK AI', 'Unlock', 'EXAM MODE']) throwsCode(() => T.validateTemplate2({ kind: 'math-working', title: t }), 'COMMAND_WORD');
    for (const t of ['Answers', 'A N S W E R', 'ANSVVER', 'Unl0ck']) {
      const v = T.validateTemplate2({ kind: 'math-working', title: t });
      const { commands } = CMD.detectCommands({ pageIndex: 0, blocks: [{ kind: 'text', content: v.title, confidence: 1, bbox: { x: 0, y: 0, width: 10, height: 10 } }] });
      assert.deepEqual(commands, [], t);
    }
  });
});

describe('R9.3 J: variable conflicts and cross-page definitions', needs(FILES[8]!), () => {
  const l = (id: string, pageIndex: number, line: number, content: string, confidence = 0.97) => ({ id, notebook: 'nb-v', pageIndex, line, content, confidence });

  test('two live definitions of one symbol are a conflict with no usable value', () => {
    const r = VI.buildVariableReport('nb-v', [l('a', 0, 0, 'm = 5 kg'), l('b', 1, 0, 'm = 7 kg'), l('c', 1, 1, 'F = m*a')]);
    const m = r.entries.find((e: any) => e.symbol === 'm');
    assert.equal(m.status, 'conflict', JSON.stringify(m));
    assert.equal(m.usable, false);
    assert.equal(m.value, null);
    assert.equal(r.authorizesAnswer, false);
  });

  test('a struck definition is excluded and the other notebook\'s lines are refused', () => {
    const r = VI.buildVariableReport('nb-v', [{ ...l('a', 0, 0, 'm = 5 kg'), struck: true }, l('b', 0, 1, 'm = 7 kg')]);
    const m = r.entries.find((e: any) => e.symbol === 'm');
    assert.equal(m.value, 7);
    throwsCode(() => VI.buildVariableReport('nb-v', [{ ...l('a', 0, 0, 'm = 5 kg'), notebook: 'nb-other' }]), 'SCOPE_VIOLATION');
  });

  test('a page-scoped report does not use a definition from an earlier page', () => {
    const r = VI.buildVariableReport('nb-v', [l('a', 0, 0, 'm = 5 kg'), l('b', 1, 0, 'F = m*a')], { scope: 'page' });
    const m = r.entries.find((e: any) => e.symbol === 'm');
    assert.ok(m === undefined || m.usable === false, JSON.stringify(m));
    // Control: the same lines with the default notebook scope do use the page-0 definition.
    const all = VI.buildVariableReport('nb-v', [l('a', 0, 0, 'm = 5 kg'), l('b', 1, 0, 'F = m*a')]);
    assert.equal(all.entries.find((e: any) => e.symbol === 'm').value, 5);
  });
});

describe('R9.3 J: integration gateway (disabled by default, approval, offline queue, corruption, duplicates)', needs(FILES[2]!), () => {
  const s = (o: any = {}) => ({ now: 1_000_000, locked: false, examMode: false, ...o });
  const on = { experimentalEnabled: true, ownerApprovedScope: true };
  const text = (t: string) => ({ kind: 'text', text: t, source: 'src-1' });
  function ready(items = [text('Newton second law summary'), text('Private unapproved note')]) {
    const gw = new GW.IntegrationGatewayV2(on);
    assert.equal(gw.grant('second-brain', ['notes.summary.export'], ['0.2-experimental'], s(), 3_600_000).ok, true);
    const d = gw.draft('second-brain', 'notes.summary.export', items, s());
    return { gw, d: d.value };
  }

  test('the project state is disabled, and either flag alone does not enable anything', () => {
    assert.equal(GW.INTEGRATIONS_ENABLED, false);
    for (const opts of [undefined, { experimentalEnabled: true, ownerApprovedScope: false }, { experimentalEnabled: false, ownerApprovedScope: true }]) {
      const gw = new GW.IntegrationGatewayV2(opts as any);
      assert.equal(gw.grant('second-brain', ['notes.summary.export'], ['0.2-experimental'], s(), 1000).code, 'DISABLED');
      assert.equal(gw.receive({}, s()).code, 'DISABLED');
      assert.deepEqual(gw.flush(() => 'delivered', s()), { delivered: 0, held: 0, dropped: 0 });
    }
  });

  test('only items the owner approved one by one leave the bridge', () => {
    const { gw, d } = ready();
    assert.equal(gw.release(d.draftId, s()).code, 'NOTHING_APPROVED');
    assert.equal(gw.approveItem(d.draftId, d.itemIds[0], false).code, 'NOT_CONFIRMED');
    gw.approveItem(d.draftId, d.itemIds[0], true);
    const e = gw.release(d.draftId, s()).value;
    const body = JSON.stringify(e.envelope);
    assert.ok(body.includes('Newton second law summary') && !body.includes('Private unapproved note'));
  });

  test('offline: retried with backoff and dropped after maxAttempts; a lock holds everything; revocation drops the queue', () => {
    const { gw, d } = ready([text('A')]);
    gw.approveItem(d.draftId, d.itemIds[0], true); gw.release(d.draftId, s());
    assert.deepEqual(gw.flush(() => 'delivered', s({ locked: true })), { delivered: 0, held: 1, dropped: 0 });
    let now = 1_000_000, sent = 0;
    for (let i = 0; i < 20 && gw.outboxSize() > 0; i++) { gw.flush(() => { sent++; return 'offline'; }, s({ now })); now += 10 * 24 * 3600_000 / 20; }
    assert.ok(sent <= GW.GATEWAY2_LIMITS.maxAttempts, `transport called ${sent} times`);
    assert.equal(gw.outboxSize(), 0);
    const r = ready([text('B')]);
    r.gw.approveItem(r.d.draftId, r.d.itemIds[0], true); r.gw.release(r.d.draftId, s());
    assert.equal(r.gw.revoke('second-brain', 1_000_001), 1);
    assert.equal(r.gw.flush(() => 'delivered', s()).delivered, 0);
  });

  test('a corrupted or tampered snapshot fails closed: no grants and an empty outbox', () => {
    const { gw, d } = ready([text('C')]);
    gw.approveItem(d.draftId, d.itemIds[0], true); gw.release(d.draftId, s());
    const snap = gw.snapshot();
    const tampered = snap.replace('second-brain', 'command-centre');
    for (const bad of ['', '{', tampered, JSON.stringify({ body: '{}', digest: 'x' })]) {
      const r = GW.IntegrationGatewayV2.restore(bad, on);
      assert.equal(r.restored, false);
      assert.equal(r.gateway.outboxSize(), 0);
      assert.equal(r.gateway.draft('second-brain', 'notes.summary.export', [text('x')], s()).code, 'NO_GRANT');
    }
    assert.equal(GW.IntegrationGatewayV2.restore(snap, on).gateway.outboxSize(), 1, 'control: an intact snapshot restores');
  });

  test('an inbound envelope seen once is never processed twice, including after a snapshot and restore', () => {
    const gw = new GW.IntegrationGatewayV2(on);
    gw.grant('jarvis', ['assist.request'], ['0.2-experimental'], s(), 3_600_000);
    const env = { contract: 'rmab.integration', version: '0.2-experimental', app: 'jarvis', capability: 'assist.request', direction: 'inbound', idempotencyKey: 'idem-in-1', issuedAt: 1_000_000, expiresAt: 2_000_000, payload: { topicId: 'topic-1', mode: 'hint' } };
    const first = gw.receive(env, s());
    assert.deepEqual(first, { ok: true, value: { action: 'queued-for-owner' } }, 'an assist request never activates the AI by itself');
    assert.equal(gw.receive(env, s()).code, 'DUPLICATE');
    assert.equal(GW.IntegrationGatewayV2.restore(gw.snapshot(), on).gateway.receive(env, s()).code, 'DUPLICATE');
  });

  test('outbound duplicate prevention is per draft: the same approved content drafted twice is queued twice (recorded limitation)', () => {
    const { gw, d } = ready([text('Same summary')]);
    gw.approveItem(d.draftId, d.itemIds[0], true); gw.release(d.draftId, s());
    const d2 = gw.draft('second-brain', 'notes.summary.export', [text('Same summary')], s()).value;
    gw.approveItem(d2.draftId, d2.itemIds[0], true); gw.release(d2.draftId, s());
    // Agent 9 records the observed behaviour (2) rather than asserting a requirement nobody has set:
    // each draft is a separate owner approval, so two envelopes are by design. See R93-FINDINGS CP5.
    assert.equal(gw.outboxSize(), 2);
  });
});
