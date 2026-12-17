// Agent 10 interface states: independent tests (pure; no other agent's code needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WORDING, alternativeReadingDocument, alternativeReadingView, cancellationView, catalogue, requestView, d4View, d5View, fromType, lockView, noteView, resourceView, uncertaintyView } from '../interface/states.mjs';

const text = (v) => [v.title, ...v.lines, ...v.actions.map((a) => a.label)].join(' ');
const COMMAND_LINE = (s) => ['ANSWER', 'LOCKAI', 'UNLOCKAI'].includes(s.replace(/[^A-Za-z]/g, '').toUpperCase());

test('every worded application value gives a view with a known class and marker', () => {
  for (const [type, t] of Object.entries(WORDING.types)) {
    for (const v of Object.keys(t.values)) {
      const view = fromType(type, v, { page: 1, time: '10:00', examUntil: '11:00' });
      assert.ok(view.cls in WORDING.classes, `${type} ${v}`);
      assert.equal(view.source, 'application');
    }
  }
});

test('placeholders are never shown unfilled', () => {
  assert.throws(() => fromType('LedgerState', 'processing', {}), /missing value/);
  for (const { view } of catalogue()) assert.doesNotMatch(text(view), /\{\w+\}/);
});

test('missing, unreadable or fail-closed lock state is shown as Locked, never as Ready', () => {
  for (const l of [null, undefined, {}, { locked: 'maybe' }, { locked: true, source: 'fail-closed', examActive: false }]) {
    const v = lockView(l);
    assert.equal(v.cls, 'Locked');
    assert.match(text(v), /status could not be confirmed/);
  }
  assert.equal(lockView({ locked: false, source: 'pc', epoch: 'e' }).cls, 'Ready');
});

test('exam lock: handwriting cannot end it; the PC action is marked as a strong action', () => {
  const v = lockView({ locked: true, source: 'exam', examActive: true }, { examUntil: '16:00' });
  assert.match(text(v), /Handwriting cannot unlock it/);
  assert.equal(v.actions[0].style, 'danger');
});

test('a low-confidence LOCK AI before D5: honest about still being unlocked, offers the PC lock, notifies once', () => {
  const v = noteView({ type: 'rejected', rejection: { kind: 'LOCK_AI', pageIndex: 3, blockIndex: 1, reason: 'low-confidence' } });
  assert.equal(v.cls, 'Needs your attention');
  assert.match(text(v), /still unlocked/);
  assert.doesNotMatch(text(v), /suspended/i);
  assert.ok(v.actions.some((a) => a.effect === 'pc-lock'));
  assert.equal(v.notifyOnce, true);
});

test('a low-confidence ANSWER before D4: reported, never answered, no confirmation offered', () => {
  const v = noteView({ type: 'rejected', rejection: { kind: 'ANSWER', pageIndex: 0, blockIndex: 1, reason: 'low-confidence' } });
  assert.match(text(v), /page 1/);
  assert.match(text(v), /Nothing was answered/);
  assert.ok(!v.actions.some((a) => a.effect === 'd4-confirm'));
});

test('D4 held: shows the reading and the confidence unchanged, confirms once, never offers correction', () => {
  const v = d4View({ page: 4, question: ['Solve 2x + 3 = 11'], confidence: 0.5, readAt: '14:32', state: 'held' });
  assert.equal(v.source, 'application', 'Agent 2 implements D4 (cbba702)');
  assert.match(text(v), /low confidence \(0\.5\)/);
  assert.match(text(v), /“Solve 2x \+ 3 = 11”/);
  assert.match(text(v), /answered once, exactly as read/);
  assert.deepEqual(v.actions.map((a) => a.effect).sort(), ['d4-confirm', 'd4-decline']);
  assert.doesNotMatch(text(v), /\b(edit|correct the reading|change the reading)\b/i);
  assert.doesNotMatch(text(v), /\b(confident|high confidence|verified)\b/i);
});

test('D4 void after the page changed: nothing answered; only a re-read is offered, never a confirmation', () => {
  const v = d4View({ page: 4, question: [], confidence: 0.5, readAt: '14:32', state: 'void-changed' });
  assert.equal(v.cls, 'Not done');
  assert.match(text(v), /no longer applies/);
  assert.deepEqual(v.actions.map((a) => a.effect), ['refresh']);
});

test('D4 with Agent 2 (cbba702): re-reading, a void confirmation and a recorded one never claim an answer', () => {
  const rereading = d4View({ page: 2, question: [], confidence: 0.5, readAt: '09:00', state: 'rereading' });
  assert.equal(rereading.actions.length, 0, 'nothing can be decided until the page is read again');
  assert.match(text(rereading), /Nothing was answered/);
  const voided = d4View({ page: 2, question: [], confidence: 0.5, readAt: '09:00', state: 'confirmation-void' });
  assert.deepEqual(voided.actions.map((a) => a.effect), ['d4-review']);
  assert.match(text(voided), /was not carried out\. Nothing was answered/);
  const confirmed = d4View({ page: 2, question: [], confidence: 0.5, readAt: '09:00', state: 'confirmed' });
  assert.match(text(confirmed), /only if the page still reads the same/);
  assert.doesNotMatch(text(confirmed), /\b(answered|sent)\.$/m);
});

test('D4 notes (Agent 2 cbba702): every note and reason has wording; an unknown reason throws', () => {
  const W = WORDING.types.BatchNote.values;
  for (const type of ['answer-held', 'hold-ended', 'confirmation-void', 'hold-not-created']) {
    for (const reason of Object.keys(W[type].reasons)) {
      const v = noteView({ type, pageIndex: 2, reason });
      assert.match(text(v), /[Pp]age 3/, `${type}:${reason}`);
      assert.doesNotMatch(text(v), /\{|undefined|null/);
    }
  }
  assert.match(text(noteView({ type: 'answer-confirmed', pageIndex: 0 })), /Working on page 1/);
  assert.equal(noteView({ type: 'hold-ended', pageIndex: 0, reason: 'read-confidently' }).cls, 'Working');
  assert.equal(noteView({ type: 'answer-held', pageIndex: 0, reason: 'new' }).notifyOnce, true);
  assert.throws(() => noteView({ type: 'hold-ended', pageIndex: 0, reason: 'forgotten' }), /no wording/);
  // No D4 note claims an answer was sent, and none says the question was confirmed.
  for (const type of ['answer-held', 'hold-ended', 'confirmation-void', 'hold-not-created', 'answer-confirmed']) {
    for (const reason of Object.keys(W[type].reasons ?? { x: 1 })) assert.doesNotMatch(text(noteView({ type, pageIndex: 0, reason })), /\bsent\b|question (was|is) confirmed/i);
  }
});

test('a note without a page or time leaves those clauses out (Agent 2 \'lock-applied\' carries neither)', () => {
  assert.deepEqual(noteView({ type: 'lock-applied' }).lines, ['Locked by LOCK AI.']);
  assert.deepEqual(noteView({ type: 'lock-applied' }, { page: 2, time: '10:05' }).lines, ['Locked by LOCK AI written on page 2 at 10:05.']);
});

test('D5 suspended: Locked, survives restart, handwriting cannot lift it, PC unlock is authorized, one notice', () => {
  const v = d5View({ page: 4, seenAt: '14:32', why: 'crossed-out', state: 'suspended' });
  assert.equal(v.cls, 'Locked');
  assert.match(text(v), /was crossed out/);
  assert.match(text(v), /after a restart/);
  assert.match(text(v), /handwritten UNLOCK AI does not lift it/);
  assert.ok(v.actions.some((a) => a.effect === 'pc-unlock-authorized'));
  assert.ok(!v.actions.some((a) => a.effect === 'pc-unlock'), 'D5 is lifted only by the authorized action');
  assert.equal(v.notifyOnce, true);
});

test('alternative readings: two readings shown verbatim; one reading never becomes two', () => {
  const two = alternativeReadingView({ region: 0, reason: 'conflict', options: ['3.5', '35'] });
  assert.match(text(two), /“3\.5” or “35”/);
  const one = alternativeReadingView({ region: 0, reason: 'conflict', options: ['3.5'] });
  assert.doesNotMatch(text(one), /two ways/);
  const none = alternativeReadingView(undefined);
  assert.match(text(none), /could not be read reliably/);
  for (const v of [two, one, none]) assert.ok(!v.actions.some((a) => /choose|select|pick/i.test(a.label)), 'no PC choice of a reading (D4 Q1)');
});

test('uncertainty: lists the low-confidence lines and never presents them as confirmed', () => {
  const v = uncertaintyView([{ text: '4x + 1 = 9', uncertain: true }], 'unreadable');
  assert.match(text(v), /read with low confidence/);
  assert.match(text(v), /Nothing was answered/);
  assert.equal(uncertaintyView([{ text: 'x', uncertain: false }], 'composed'), null);
});

test('cancellation: "not sent" only when no send started; never "deleted"', () => {
  assert.match(text(cancellationView('composed')), /Cancelled · not sent/);
  assert.match(text(cancellationView('delivery-pending')), /may have reached the tablet/);
  assert.match(text(cancellationView('delivered')), /already sent/);
  for (const s of ['composed', 'delivery-pending', 'delivered']) assert.doesNotMatch(text(cancellationView(s)), /delet/i);
});

test('resources: a stop never retries by itself; the owner restarts', () => {
  const v = resourceView({ started: true, refusal: null, reason: 'paging' });
  assert.match(text(v), /Nothing more is tried until you start it again/);
  assert.deepEqual(v.actions.map((a) => a.effect), ['owner-restart']);
  assert.equal(resourceView({ started: true, refusal: null, reason: null }), null);
  assert.match(text(resourceView({ started: false, refusal: 'x', reason: null })), /300 MB/);
});

test('no view says "confirmed" for a sent document, promises an automatic retry, or prints a command on its own', () => {
  for (const { view } of catalogue()) {
    const t = text(view);
    if (/^(DeliveryStatus|LedgerState):(delivered|already-present)/.test(view.id)) assert.doesNotMatch(t, /confirm/i);
    assert.doesNotMatch(t, /automatically|will (try|retry) again/i, view.id);
    for (const part of [view.title, ...view.lines, ...view.actions.map((a) => a.label)]) assert.ok(!COMMAND_LINE(part), `${view.id}: "${part}" reads as a command`);
  }
});

test('the catalogue covers every requested interface state', () => {
  const ids = catalogue().map((c) => c.view.id);
  for (const want of ['d4:held', 'd5:suspended', 'cancel:not-sent', 'cancel:maybe-sent', 'resource:below-owner-floor', 'clarify:alternatives', 'uncertain:unreadable', 'lock:unknown',
    'DeliveryStatus:needs-reconciliation', 'LedgerState:delivery-unknown', 'LedgerState:processing', 'EventOutcome:clarification']) {
    assert.ok(ids.includes(want), want);
  }
});

test('no view shows a technical identifier (hashes, keys, epochs, versions, paths, block indexes)', () => {
  for (const { view } of catalogue()) {
    const t = text(view);
    assert.doesNotMatch(t, /\b[0-9a-f]{8,}\b|\bepoch\b|\bhash\b|requestKey|blockIndex|pageIndex|document version|\.(ts|mjs|json)\b|\/home\/|[A-Z]:\\|\be1\b/i, view.id);
  }
});

test('alternative-reading document: built from ClarificationTarget only, both readings verbatim, never a guess', () => {
  const d = alternativeReadingDocument({ region: 0, reason: 'conflict', options: ['3.5 x 2', '35 x 2'] });
  assert.equal(d.heading, 'Please check one part of your question');
  assert.match(d.text, /^1\. “3\.5 x 2”$/m);
  assert.match(d.text, /^2\. “35 x 2”$/m);
  assert.match(d.text, /no answer was generated/);
  assert.doesNotMatch(d.text, /^ANSWER$/m, 'the command never stands on its own line');
  assert.deepEqual(d.warnings, ['question-uncertain']);
  assert.equal(alternativeReadingDocument({ region: 0, reason: 'low-confidence', options: ['3.5'] }), null);
  assert.equal(alternativeReadingDocument({ region: 0, reason: 'unreadable', options: [] }), null);
  assert.equal(alternativeReadingDocument({ region: 0, reason: 'conflict', options: ['35'] }), null);
  // Two readings that print identically (display-only notation) are not offered as a choice.
  assert.equal(alternativeReadingDocument({ region: 0, reason: 'conflict', options: ['x^2 + 1', 'x² + 1'] }), null);
  const multi = alternativeReadingDocument({ region: 1, reason: 'conflict', options: ['a =\n 4', 'a = 9'] });
  assert.match(multi.text, /^1\. “a = 4”$/m);
});

test('cancellation follows Agent 2: needs-owner may have been sent; a refused cancel says there was nothing to cancel', () => {
  assert.equal(cancellationView('needs-owner').id, 'cancel:maybe-sent');
  assert.equal(cancellationView('completed', false).id, 'cancel:nothing');
  assert.equal(cancellationView('delivered', false).id, 'cancel:too-late');
});

test('a page, time or exam end the application did not report is left out, never guessed', () => {
  assert.equal(requestView({ state: 'processing' }).lines[0], 'Working.');
  assert.equal(requestView({ state: 'processing', page: 3, at: '14:32' }).lines[0], 'Working on page 3 since 14:32.');
  assert.equal(lockView({ locked: true, source: 'pc', examActive: false }).lines[0], 'Locked on this PC.');
  assert.equal(lockView({ locked: true, source: 'handwriting', examActive: false }).lines[0], 'Locked by LOCK AI.');
  assert.match(lockView({ locked: true, source: 'exam', examActive: true }).lines[0], /^Exam lock\. Handwriting cannot unlock it\.$/);
  assert.throws(() => fromType('LedgerState', 'processing', {}), /missing value/);
});

test('D5 at Agent 2 f6cd879: the suspended lock offers no plain unlock; missing page, time or reason are left out', () => {
  const v = lockView({ locked: true, source: 'unresolved', examActive: false });
  assert.equal(v.id, 'lock:unresolved');
  assert.equal(v.cls, 'Locked');
  assert.deepEqual(v.actions, []);
  assert.deepEqual(lockView({ locked: true, source: 'unresolved', examActive: true }).lines.slice(-1), ['An exam lock is also on.']);
  const bare = d5View({ state: 'suspended', page: null, seenAt: null, why: null }).lines[0];
  assert.equal(bare, 'A LOCK AI could not be resolved, so the AI stopped answering in every notebook.');
  assert.doesNotMatch(bare, /undefined|null|\{/);
  assert.match(d5View({ state: 'suspended', page: 2, seenAt: '09:10', why: 'crossed-out' }).lines[0], /^A LOCK AI on page 2 was crossed out \(seen at 09:10\)/);
});

test('D5 notes: lock-unresolved is worded with its page; the rejection of the same LOCK AI does not say "still unlocked"', () => {
  const unresolved = { type: 'lock-unresolved', owner: 'intervention-requested', pageIndex: 2, why: 'uncertain' };
  assert.match(noteView(unresolved).lines[0], /page 3/);
  const rejected = { type: 'rejected', rejection: { kind: 'LOCK_AI', pageIndex: 2, reason: 'low-confidence' } };
  assert.equal(noteView(rejected, { batch: [rejected, unresolved] }).cls, 'Hidden');
  assert.match(noteView(rejected).lines.join(' '), /still unlocked/);   // below the D5 floor nothing is suspended
});
