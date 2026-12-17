// Agent 10 · interface states (view models) for the PC companion. Pure functions, no I/O, no application logic.
//
// Each function turns data the application ALREADY produces (Agent 2 activation/answer flow/delivery, Agent 8 resource
// guard) into a view: what the owner sees and which actions are offered. Wording comes from
// design/agent10/state-wording.json (checked against the source by tools/check-state-wording.mjs).
//
// D4 (PC confirmation of a low-confidence ANSWER) and D5 (suspension after an unresolved LOCK AI) are implemented by
// Agent 2 (D5 f6cd879, D4 cbba702). Their views take Agent 10's interface input (app/port.mjs), which the Agent 2
// adapter fills from the application's own values; they are marked `source: 'application'`. Whether a control reaches
// the real application or the simulation is marked separately, on the control (companion model).
//
// View: { id, cls, marker, title, lines[], actions[{ label, effect, style }], tablet, notifyOnce, source }
//   cls      one of the classes in state-wording.json (Ready, Working, Waiting, Done, Needs your attention, Not done,
//            Locked, Hidden)
//   effect   the application action a control would request; the interface never performs it itself
//   tablet   what appears on the tablet (always a complete document or nothing), or null
// Runs unchanged in Node and in the browser (JSON module import, no node: modules).
import WORDING_JSON from '../../../design/agent10/state-wording.json' with { type: 'json' };
import { presentText } from './present.mjs';

export const WORDING = WORDING_JSON;
const marker = (cls) => WORDING.classes[cls]?.marker ?? '';
const fill = (s, ctx) => s.replace(/\{(\w+)\}/g, (_, k) => {
  if (ctx[k] === undefined || ctx[k] === null) throw new Error(`missing value for {${k}}`);
  return String(ctx[k]);
});
const view = (o) => ({ actions: [], tablet: null, notifyOnce: false, source: 'application', lines: [], ...o, marker: marker(o.cls) });

/** Any worded application value (LedgerState, DeliveryStatus, BatchNote, ...). */
export function fromType(type, value, ctx = {}, { optional = false } = {}) {
  const w = WORDING.types[type]?.values?.[value];
  if (w === undefined) throw new Error(`no wording for ${type} '${value}'`);
  const text = w.pc ? (optional ? dropMissing(w.pc, ctx) : w.pc) : '';
  return view({ id: `${type}:${value}`, cls: w.cls ?? w.class, title: w.class, lines: text ? [fill(text, ctx)] : [], tablet: w.tablet ?? null });
}

// The application does not always report a page, a time or an exam end (Agent 2's ledger entries carry no page, and
// EffectiveLock carries no time). Such a clause is left out rather than filled with a guess; any other missing value
// still throws.
const OPTIONAL_CLAUSES = [[/ written on page \{page\}/, 'page'], [/ (?:on|for) page \{page\}/, 'page'], [/^Page \{page\} /, 'page', 'A page '],
  [/ (?:since|at) \{time\}/, 'time'], [/ until \{examUntil\}/, 'examUntil']];
function dropMissing(text, ctx) {
  let out = text;
  for (const [re, key, by = ''] of OPTIONAL_CLAUSES) if (ctx[key] === undefined || ctx[key] === null) out = out.replace(re, by);
  return out;
}

/** A request from the ledger, worded without inventing a page or a time the application did not report. */
export function requestView(r) {
  return { ...fromType('LedgerState', r.state, { page: r.page, time: r.at }, { optional: true }), id: `request:${r.state}` };
}

/** Lock state as Agent 2 reports it (EffectiveLock), or undefined/null when it could not be read. */
export function lockView(lock, ctx = {}) {
  if (lock === undefined || lock === null || typeof lock.locked !== 'boolean') {
    return view({ id: 'lock:unknown', cls: 'Locked', title: 'Locked', lines: ['Locked (status could not be confirmed).'], actions: [{ label: 'Unlock on this PC', effect: 'pc-unlock', style: 'primary' }] });
  }
  if (!lock.locked) return view({ id: 'lock:unlocked', cls: 'Ready', title: 'Ready', lines: ['The AI answers ANSWER commands in the notebooks it may read.'], actions: [{ label: 'Lock now', effect: 'pc-lock', style: 'primary' }] });
  if (lock.source === 'fail-closed') return view({ id: 'lock:fail-closed', cls: 'Locked', title: 'Locked', lines: ['Locked (status could not be confirmed).'], actions: [{ label: 'Unlock on this PC', effect: 'pc-unlock', style: 'primary' }] });
  // D5 (Agent 2 f6cd879): suspended by an unresolved LOCK AI. A plain PC unlock is refused ('refused-suspended'), so none is
  // offered here; the suspension card offers the owner's authorized lift. An exam lock running at the same time is said.
  if (lock.source === 'unresolved') {
    return view({ id: 'lock:unresolved', cls: 'Locked', title: 'Not answering',
      lines: [fromType('LockSource', 'unresolved').lines[0], ...(lock.examActive ? ['An exam lock is also on.'] : [])] });
  }
  const v = fromType('LockSource', lock.source, ctx, { optional: true });
  const actions = lock.examActive
    ? [{ label: 'End the exam lock on this PC', effect: 'pc-unlock', style: 'danger' }]
    : [{ label: 'Unlock on this PC', effect: 'pc-unlock', style: 'primary' }];
  return { ...v, id: `lock:${lock.source}`, title: 'Locked', actions };
}

/** A note from Agent 2's activation batch (FlowResult.notes). */
export function noteView(note, ctx = {}) {
  if (note.type === 'unlock') return { ...fromType('HandwrittenUnlockResult', note.result, ctx), id: `note:unlock:${note.result}` };
  if (note.type === 'rejected') {
    const r = note.rejection;
    const page = r.pageIndex + 1;
    const what = { ANSWER: 'ANSWER', LOCK_AI: 'LOCK AI', UNLOCK_AI: 'UNLOCK AI' }[r.kind];
    const why = fromType('RejectionReason', r.reason).lines[0];
    // D5: when the same batch suspended answering for this LOCK AI, the suspension says it; this note would contradict it.
    if (r.kind === 'LOCK_AI' && ctx.batch?.some((n) => n.type === 'lock-unresolved' && n.pageIndex === r.pageIndex)) return view({ id: 'note:rejected-lock-suspended', cls: 'Hidden', title: '', lines: [] });
    if (r.kind === 'LOCK_AI') {
      // Today (before D5) the application only reports this; answering continues. Say so, and offer the PC lock.
      return view({ id: 'note:rejected-lock', cls: 'Needs your attention', title: 'Needs your attention',
        lines: [`A possible LOCK AI on page ${page} was not acted on. ${why}`, 'The AI is still unlocked. If you meant to lock it, lock it on this PC.'],
        actions: [{ label: 'Lock now', effect: 'pc-lock', style: 'primary' }, { label: 'It was not meant as LOCK AI', effect: 'dismiss', style: 'secondary' }], notifyOnce: true });
    }
    return view({ id: `note:rejected-${r.kind}`, cls: 'Not done', title: 'Not done',
      lines: [`${what} on page ${page} was not acted on. ${why}`, r.kind === 'ANSWER' ? 'Nothing was answered. Write ANSWER again, clearly and on its own line, below the question.' : 'Nothing was changed.'] });
  }
  // D4 (Agent 2 cbba702): the notes about held possible ANSWERs, worded per reason.
  if (D4_NOTES.includes(note.type)) return d4NoteView(note);
  if (note.type === 'lock-unresolved') return { ...fromType('BatchNote', note.type, { page: note.pageIndex + 1 }), id: 'note:lock-unresolved' };
  if (note.type === 'pages-baselined-late') return { ...fromType('BatchNote', note.type), id: 'note:pages-baselined-late', lines: [`${fromType('BatchNote', note.type).lines[0]} (pages ${note.pages.map((p) => p + 1).join(', ')})`] };
  // A note may carry no page or time (Agent 2's 'lock-applied' carries neither): those clauses are left out, never guessed.
  return { ...fromType('BatchNote', note.type, ctx, { optional: true }), id: `note:${note.type}` };
}

const D4_NOTES = ['answer-held', 'hold-ended', 'answer-confirmed', 'confirmation-void', 'hold-not-created'];
/** A D4 batch note. Each reason has its own wording (and sometimes its own class); an unknown reason throws. */
function d4NoteView(note) {
  const w = WORDING.types.BatchNote.values[note.type];
  const rw = w.reasons === undefined ? w : w.reasons[note.reason];
  if (rw === undefined) throw new Error(`no wording for BatchNote '${note.type}' reason '${note.reason}'`);
  const cls = rw.class ?? w.class;
  const page = Number.isInteger(note.pageIndex) && note.pageIndex >= 0 ? note.pageIndex + 1 : null;
  const ctx = { page };
  return view({ id: `note:${note.type}${note.reason ? `:${note.reason}` : ''}`, cls, title: cls, lines: [fill(dropMissing(rw.pc, ctx), ctx)],
    notifyOnce: cls === 'Needs your attention' });
}

/** Recognition uncertainty for one question, from the composed response's transcript (uncertain flags). */
export function uncertaintyView(lines, outcome) {
  const unsure = lines.filter((l) => l.uncertain);
  if (unsure.length === 0) return null;
  const answered = outcome === 'composed';
  return view({ id: `uncertain:${outcome}`, cls: answered ? 'Done' : 'Not done', title: answered ? 'Done' : 'Not done',
    lines: [
      `${unsure.length === 1 ? 'One line was' : `${unsure.length} lines were`} read with low confidence:`,
      ...unsure.map((l) => `“${l.text}”`),
      answered ? 'It did not affect numbers or symbols, so the question was answered with a note.' : 'Nothing was answered. A note asking you to rewrite it is sent to the tablet.',
    ],
    tablet: answered ? 'response with a low-confidence note' : 'Could not read the question (response document)' });
}

/** Alternative readings, from Agent 2's existing ClarificationTarget { region, reason, options } (ensemble.ts). */
export function alternativeReadingView(target) {
  const opts = (target?.options ?? []).slice(0, 2);
  if (target?.reason === 'conflict' && opts.length === 2) {
    return view({ id: 'clarify:alternatives', cls: 'Not done', title: 'Not done',
      lines: [`The question could be read two ways: “${opts[0]}” or “${opts[1]}”.`, 'Nothing was answered. A note showing both readings is sent to the tablet. Rewrite the question and write ANSWER again.'],
      tablet: 'Please check one part of your question (response document listing both readings)' });
  }
  // One reading or none: never invent a second one.
  return view({ id: `clarify:${target?.reason ?? 'unreadable'}`, cls: 'Not done', title: 'Not done',
    lines: ['Not answered: the question could not be read reliably. A note asking you to rewrite it is sent to the tablet.'],
    tablet: 'Could not read the question (response document)' });
}

/**
 * The tablet document for two alternative readings: heading, text and warnings for Agent 2's EXISTING
 * composeClarification(doc, options, heading, text, warnings) (no model, nothing guessed, A2's renderer).
 * Input is only Agent 2's ClarificationTarget. Returns null when there are not exactly two readings of a conflict, or
 * when the two readings would look the same once printed; the caller then keeps Agent 2's composeUnreadable document.
 * The readings are quoted as recognized (whitespace collapsed); nothing is chosen, ranked or corrected.
 */
export function alternativeReadingDocument(target) {
  const opts = (target?.options ?? []).map((o) => String(o).replace(/\s+/g, ' ').trim());
  if (target?.reason !== 'conflict' || opts.length !== 2 || opts.some((o) => o === '')) return null;
  if (presentText(opts[0]).text === presentText(opts[1]).text) return null;
  // Wording and order from the existing G04 design (RECOGNITION-REVIEW-UX.md §4), without the per-reading meaning in
  // words: ClarificationTarget has no field for it, so none is made up.
  return {
    heading: 'Please check one part of your question',
    text: [
      'We could not read part of your question reliably, so no answer was generated.',
      'Did you mean:',
      `1. “${opts[0]}”`,
      `2. “${opts[1]}”`,
      'These two readings look similar but mean different things.',
      'Below your question, rewrite that part clearly, then write ANSWER again.',
    ].join('\n'),
    // An existing Agent 2 warning value (composeUnreadable); no new value is introduced.
    warnings: ['question-uncertain'],
  };
}

/** Cancellation (OD-1 wording). `sendStarted` comes from the ledger state at the time of cancelling. */
export function cancellationView(ledgerState, cancelled = true) {
  // Agent 2 (delivery.ts, P1e): possibly sent = delivery-pending, delivery-unknown, needs-owner. cancel() returns false for
  // unknown or finished records.
  if (ledgerState === 'delivered') {
    return view({ id: 'cancel:too-late', cls: 'Done', title: 'Done', lines: ['It was already sent, so it could not be cancelled. Look in the AI Responses folder on your tablet.'] });
  }
  if (cancelled === false) {
    return view({ id: 'cancel:nothing', cls: 'Not done', title: 'Not done', lines: ['There was nothing to cancel: it had already finished.'] });
  }
  const sendStarted = ledgerState === 'delivery-pending' || ledgerState === 'delivery-unknown' || ledgerState === 'needs-owner';
  return view({ id: sendStarted ? 'cancel:maybe-sent' : 'cancel:not-sent', cls: sendStarted ? 'Needs your attention' : 'Not done', title: sendStarted ? 'Needs your attention' : 'Not done',
    lines: [sendStarted ? 'Cancelled · it may have reached the tablet. Look in AI Responses; nothing more will be sent.' : 'Cancelled · not sent.'] });
}

/** Resource limitation, from Agent 8's GuardResult { started, refusal, reason }. No retry is ever offered automatically. */
export function resourceView(result, ctx = {}) {
  if (result.started === false) {
    return view({ id: 'resource:refused', cls: 'Waiting', title: 'Waiting',
      lines: ['Not started: free memory was not stable for 30 seconds above the safe level (300 MB).', 'Nothing was sent. Close other programs, then start it again.'],
      actions: [{ label: 'Start again', effect: 'owner-restart', style: 'secondary' }] });
  }
  if (result.reason === null) return null;
  const v = fromType('StopReason', result.reason, ctx);
  return { ...v, id: `resource:${result.reason}`, actions: result.reason === 'owner' ? [] : [{ label: 'Start again', effect: 'owner-restart', style: 'secondary' }] };
}

// ---- D4 and D5 (approved; Agent 2 W3; views from requirement inputs) --------------------------------------------

/**
 * D4: PC confirmation of a handwritten ANSWER read below the threshold.
 * Requirement input (names from DECISION-REGISTER D4 and Agent 6's S9 kit):
 *   { page, question: [lines as recognized], questionUncertain: boolean, confidence: number as stored,
 *     readAt: 'HH:MM', state, busy?: boolean }
 *   state: 'held' | 'confirmed' | 'declined' | 'expired' | 'void-changed' | 'used' | 'stale' | 'unknown' | 'gone'
 *          | 'refused' | 'refused-suspended' | 'rereading' | 'confirmation-void'
 *   'rereading': Agent 2 reports the hold as 'void-changed' (the document changed and the command was not read again
 *   yet): nothing can be decided until it is. 'confirmation-void': the owner's recorded confirmation was not carried
 *   out (Agent 2 'confirmation-void'); the hold is still there and the owner may decide again on the reading now shown.
 * The ledger identity, question hash, region and document version bind the confirmation inside the application; the
 * interface carries only an opaque reference and version and never shows them. There is no "correct the reading" action
 * (D4 Q1). The confidence is printed exactly as given; nothing in the interface can raise it.
 * A question that was itself read with low confidence cannot be confirmed: D4 covers an uncertain ANSWER command, not an
 * uncertain question, so only "Do not answer" is offered and the owner is asked to rewrite the question.
 * `busy` (a request is in flight) disables both actions; success is shown only after the application acknowledges.
 */
export function d4View(input) {
  const page = input.page;
  const common = { source: 'application' };
  const busy = input.busy === true;
  const quoted = (input.question ?? []).map((q) => `“${q}”${input.questionUncertain ? ' (read with low confidence)' : ''}`);
  switch (input.state) {
    case 'held':
      if (input.questionUncertain) {
        return view({ ...common, id: 'd4:held-question-uncertain', cls: 'Not done', title: 'Cannot be confirmed',
          lines: [
            `ANSWER on page ${page} was read with low confidence (${input.confidence}) at ${input.readAt}. It was not answered.`,
            'The question as read:', ...quoted,
            'The question itself could not be read reliably, so it cannot be confirmed here. Rewrite it on the tablet and write ANSWER again.',
          ],
          actions: [{ label: 'Do not answer', effect: 'd4-decline', style: 'secondary', disabled: busy }] });
      }
      return view({ ...common, id: 'd4:held', cls: 'Needs your attention', title: 'Answer this question?',
        lines: [
          `ANSWER on page ${page} was read with low confidence (${input.confidence}) at ${input.readAt}. It was not answered.`,
          'The question as read:',
          ...quoted,
          'If you confirm, this question is answered once, exactly as read. The reading and its confidence do not change.',
          'If the reading is wrong, do not confirm: rewrite the question on the tablet and write ANSWER again.',
          ...(busy ? ['Sending your choice to the bridge. Wait for its answer.'] : []),
        ],
        actions: [{ label: 'Answer this question once', effect: 'd4-confirm', style: 'primary', disabled: busy }, { label: 'Do not answer', effect: 'd4-decline', style: 'secondary', disabled: busy }] });
    case 'confirmed':
      // Agent 2 records the confirmation; the bridge then reads the page again and answers only that same reading.
      return view({ ...common, id: 'd4:confirmed', cls: 'Working', title: 'Working', lines: [`Confirmed by you. Working on page ${page}.`, 'It is answered only if the page still reads the same as what you confirmed.'] });
    case 'declined':
      return view({ ...common, id: 'd4:declined', cls: 'Not done', title: 'Not done', lines: [`Not answered (you chose not to). Nothing was sent.`] });
    case 'expired':
      return view({ ...common, id: 'd4:expired', cls: 'Not done', title: 'Not done',
        lines: [`This question on page ${page} waited longer than a confirmation is allowed. Nothing was answered.`, 'If you still want an answer, write ANSWER again below the question.'] });
    case 'void-changed':
      return view({ ...common, id: 'd4:void', cls: 'Not done', title: 'Not done',
        lines: [`This confirmation no longer applies: page ${page} changed after it was read. Nothing was answered.`, 'Check the status to see the question as it is now.'],
        actions: [{ label: 'Check status', effect: 'refresh', style: 'secondary', disabled: busy }] });
    case 'rereading':
      return view({ ...common, id: 'd4:rereading', cls: 'Waiting', title: 'Waiting',
        lines: [`Page ${page} changed after this was read. Nothing was answered.`, 'It can be decided once the bridge has read the page again.'] });
    case 'confirmation-void':
      return view({ ...common, id: 'd4:confirmation-void', cls: 'Needs your attention', title: 'Needs your attention',
        lines: [`Your confirmation for page ${page} was not carried out. Nothing was answered.`, 'Check the question as it is now before you decide again.'],
        actions: [{ label: 'Show the question again', effect: 'd4-review', style: 'secondary', disabled: busy }] });
    case 'stale':
      return view({ ...common, id: 'd4:stale', cls: 'Needs your attention', title: 'Needs your attention',
        lines: [`The question on page ${page} changed after this was shown. Nothing was confirmed.`, 'Check the question as it is now before you decide.'],
        actions: [{ label: 'Show the question again', effect: 'd4-review', style: 'secondary', disabled: busy }] });
    case 'unknown':
      return view({ ...common, id: 'd4:unknown', cls: 'Needs your attention', title: 'Needs your attention',
        lines: ['The bridge did not answer, so it is not known whether your choice was recorded.', 'Nothing is sent again unless you choose to.'],
        actions: [{ label: 'Check status', effect: 'refresh', style: 'secondary', disabled: busy }] });
    case 'gone':
      return view({ ...common, id: 'd4:gone', cls: 'Not done', title: 'Not done',
        lines: [`The question on page ${page} is no longer waiting for confirmation.`, 'Its status is shown with your other requests.'] });
    case 'refused':
      return view({ ...common, id: 'd4:refused', cls: 'Not done', title: 'Not done',
        lines: [`The bridge refused this confirmation for page ${page}. Nothing was answered.`, 'If you still want an answer, rewrite the question clearly and write ANSWER again.'] });
    case 'refused-suspended':
      return view({ ...common, id: 'd4:refused-suspended', cls: 'Locked', title: 'Not answered',
        lines: ['Not answered: answering is suspended. A confirmation does not lift the suspension.'] });
    case 'used':
      return view({ ...common, id: 'd4:used', cls: 'Hidden', title: '', lines: [] });
    default:
      throw new Error(`unknown D4 state ${input.state}`);
  }
}

/**
 * D5: answering suspended after an unresolved LOCK AI.
 * Requirement input: { page, seenAt: 'HH:MM', why: 'uncertain' | 'crossed-out' | 'plausible',
 *   state: 'suspended' | 'lifted' | 'unknown' | 'not-lifted' | 'lift-unknown', busy?: boolean }
 * One notice, not repeated (notifyOnce). Only an authorized PC action lifts it, and "lifted" is shown only when the
 * application, read again after the action, reports no suspension. Handwriting and interface-local state never lift it.
 */
export function d5View(input) {
  const busy = input.busy === true;
  const common = { source: 'application' };
  if (input.state === 'lifted') {
    return view({ ...common, id: 'd5:lifted', cls: 'Ready', title: 'Ready', lines: ['Answering resumed: you unlocked on this PC.'] });
  }
  if (input.state === 'unknown') {
    return view({ ...common, id: 'd5:unknown', cls: 'Locked', title: 'Locked (status could not be confirmed)',
      lines: ['Could not check whether answering is suspended. It is treated as suspended until the bridge answers.'],
      actions: [{ label: 'Check again', effect: 'refresh', style: 'secondary', disabled: busy }] });
  }
  // Agent 2's lock state carries no page, time or reason (only the engine's 'lock-unresolved' note has page and reason):
  // missing parts are left out, never made up.
  const why = { uncertain: 'could not be read clearly', 'crossed-out': 'was crossed out', plausible: 'was not written as a clear command' }[input.why] ?? 'could not be resolved';
  const where = Number.isInteger(input.page) ? ` on page ${input.page}` : '';
  const when = typeof input.seenAt === 'string' && input.seenAt !== '' ? ` (seen at ${input.seenAt})` : '';
  const extra = input.state === 'not-lifted' ? ['The bridge still reports answering as suspended. Nothing changed.']
    : input.state === 'lift-unknown' ? ['The bridge did not answer, so answering is still treated as suspended. Nothing is sent again unless you choose to.']
      : busy ? ['Sending the unlock to the bridge. Wait for its answer.'] : [];
  return view({ ...common, id: input.state === 'suspended' ? 'd5:suspended' : `d5:${input.state}`, cls: 'Locked', title: 'Answering is suspended',
    lines: [
      `A LOCK AI${where} ${why}${when}, so the AI stopped answering in every notebook.`,
      'This stays in place after a restart. A handwritten UNLOCK AI does not lift it.',
      'If you did not mean to lock the AI, unlock it on this PC.',
      ...extra,
    ],
    actions: [{ label: 'Unlock on this PC', effect: 'pc-unlock-authorized', style: 'primary', disabled: busy }, { label: 'Keep answering suspended', effect: 'dismiss', style: 'secondary', disabled: busy }],
    notifyOnce: true });
}

/** Every view the interface can show, from synthetic but type-correct inputs (used by the gallery and the tests). */
export function catalogue() {
  const out = [];
  for (const [type, t] of Object.entries(WORDING.types)) {
    for (const value of Object.keys(t.values)) out.push({ group: type, view: fromType(type, value, { page: 4, time: '14:32', examUntil: '16:00' }) });
  }
  out.push({ group: 'Lock', view: lockView(null) }, { group: 'Lock', view: lockView({ locked: true, source: 'fail-closed', examActive: false }) },
    { group: 'Lock', view: lockView({ locked: true, source: 'exam', examActive: true }, { examUntil: '16:00' }) }, { group: 'Lock', view: lockView({ locked: false, source: 'pc', epoch: 'e1' }) });
  out.push({ group: 'Command not acted on', view: noteView({ type: 'rejected', rejection: { kind: 'ANSWER', pageIndex: 3, blockIndex: 2, reason: 'low-confidence' } }) },
    { group: 'Command not acted on', view: noteView({ type: 'rejected', rejection: { kind: 'LOCK_AI', pageIndex: 3, blockIndex: 5, reason: 'low-confidence' } }) });
  out.push({ group: 'Recognition uncertainty', view: uncertaintyView([{ text: '4x + 1 = 9', uncertain: true }], 'unreadable') },
    { group: 'Recognition uncertainty', view: uncertaintyView([{ text: 'Find the area', uncertain: true }, { text: 'r = 3 cm', uncertain: false }], 'composed') });
  out.push({ group: 'Alternative readings', view: alternativeReadingView({ region: 0, reason: 'conflict', options: ['3.5', '35'] }) },
    { group: 'Alternative readings', view: alternativeReadingView({ region: 0, reason: 'low-confidence', options: ['3.5'] }) });
  for (const s of ['composed', 'delivery-pending', 'needs-owner', 'delivered']) out.push({ group: 'Cancellation', view: cancellationView(s) });
  out.push({ group: 'Cancellation', view: cancellationView('completed', false) });
  out.push({ group: 'Resources', view: resourceView({ started: false, refusal: 'not stable', reason: null }) }, { group: 'Resources', view: resourceView({ started: true, refusal: null, reason: 'below-owner-floor' }) });
  for (const state of ['held', 'confirmed', 'declined', 'expired', 'void-changed', 'rereading', 'confirmation-void', 'stale', 'unknown', 'gone', 'refused', 'refused-suspended']) out.push({ group: 'D4 confirmation', view: d4View({ page: 4, question: ['Solve 2x + 3 = 11'], confidence: 0.5, readAt: '14:32', state }) });
  out.push({ group: 'D4 confirmation', view: d4View({ page: 4, question: ['Solve 2x + 3 = 1?'], questionUncertain: true, confidence: 0.5, readAt: '14:32', state: 'held' }) });
  for (const [type, w] of Object.entries(WORDING.types.BatchNote.values)) {
    if (!D4_NOTES.includes(type)) continue;
    for (const reason of w.reasons ? Object.keys(w.reasons) : [undefined]) out.push({ group: 'D4 notes', view: noteView({ type, pageIndex: 3, reason }) });
  }
  for (const state of ['suspended', 'lifted', 'unknown', 'not-lifted', 'lift-unknown']) out.push({ group: 'D5 suspension', view: d5View({ page: 4, seenAt: '14:32', why: 'uncertain', state }) });
  return out;
}
