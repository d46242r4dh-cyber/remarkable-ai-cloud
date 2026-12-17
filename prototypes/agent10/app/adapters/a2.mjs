// Agent 10 functional interface component.
// Agent 10 · BridgePort over Agent 2's REAL application objects, injected by whoever composes the application
// (Agent 1's bridge process, per D10). This module imports nothing from Agent 2: it only calls the objects it is given.
//
//   createA2Bridge({ lock, ledger, delivery, actions, lastUnresolved, holds, minQuestionConfidence })
//     lock      Agent 2 LockController (read(); pcLiftSuspension is only checked for, never called here)
//     ledger    Agent 2 ActivationLedger (list(), get(), and unreadable() where it exists: Agent 2 02e8896, R9-F01)
//     delivery  Agent 2 DeliveryCoordinator (cancel())
//     actions   the APPLICATION's PC actions { pcLock(), pcUnlock(), pcLiftSuspension()? }. A PC unlock is more than
//               lock.pcUnlock(): the application also re-baselines the notebooks for the new epoch (Agent 2's engine;
//               Agent 9's harness shows the sequence). pcLiftSuspension() is the owner's lift (D5, Agent 2 f6cd879): the
//               application's PC command holds the OwnerAction issuer (claimed once per process), mints a
//               'lift-suspension' action when the owner clicks, and calls lock.pcLiftSuspension(action) with it. This
//               module never sees, holds or mints an owner action.
//     lastUnresolved  optional () => { pageIndex, why, at } | null: the application's copy of the engine's latest
//               'lock-unresolved' note. Agent 2's lock state carries no page, time or reason; without this they are
//               left out of the wording, never made up.
//     holds     optional Agent 2 engine.holds (D4, cbba702). Only list() is called here. confirm() and decline() need an
//               owner action, so they are the APPLICATION's: actions.confirmHeld(id, binding) mints 'confirm-answer' on
//               the owner's click, calls holds.confirm and, on 'confirmed', carries it out at once on the same document
//               version (Agent 2 D4-D5-IMPLEMENTATION.md R5); it resolves with holds.confirm's ConfirmResult.
//               actions.declineHeld(id) mints 'decline-answer' and resolves with holds.decline's DeclineResult.
//     minQuestionConfidence  Agent 2's MIN_QUESTION_CONFIDENCE (src/context), passed by the composer: a question line
//               below it marks the question uncertain, and the interface then offers only "Do not answer".
//
// Capabilities: lock, requests and cancel are 'application'. D5 is 'application' when Agent 2's lock controller has
// pcLiftSuspension and the application passes its lift action; otherwise 'unavailable'. D4 is 'application' when the
// engine's holds, both application actions and the question threshold are given; otherwise 'unavailable'. Resource
// limits stay 'unavailable' until Agent 8's guard has a PC surface; the interface then offers no control for them.
// R9-F01 (#22): a request whose ledger record is present but cannot be read is left out of ledger.list(), so the owner would
// not see it. Where the ledger offers unreadable(), each such key is listed first as { state: 'needs-owner', reason:
// 'unreadable-record' }, with no kind, time or page (none can be read), as Agent 2's delivery pass reports it. Nothing about
// it is sent, repaired, retried or cancelled from here: cancel() refuses it without calling Agent 2. A failed list() or
// unreadable() rejects requests(), so an I/O failure is never shown as "nothing to see".
// Ledger keys and bindings never leave this module: requests and holds carry opaque references (r1, h1, …) and holds an
// opaque version (v1, v2, …), kept in local maps.

const OPEN = ['reserved', 'processing', 'composed', 'delivery-pending', 'delivery-unknown', 'needs-owner'];
const hhmm = (iso) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };

// D4: Agent 2's answers to holds.confirm / holds.decline, as the interface outcomes (Agent 2 D4-D5-IMPLEMENTATION.md R6).
const CONFIRM_OUTCOME = { confirmed: 'confirmed', 'refused-mismatch': 'changed', 'refused-duplicate': 'used', 'refused-unknown': 'unknown-ref',
  'refused-suspended': 'refused-suspended', 'refused-locked': 'refused', 'refused-exam': 'refused', 'refused-cancelled': 'refused', 'refused-not-owner': 'refused' };
const DECLINE_OUTCOME = { declined: 'declined', 'refused-duplicate': 'used', 'refused-unknown': 'unknown-ref', 'refused-not-owner': 'refused' };
// A confidence is shown rounded DOWN to two places, so the display can never read higher than the recognizer reported.
const shownConfidence = (c) => (typeof c === 'number' && Number.isFinite(c) ? Math.floor(c * 100 + 1e-9) / 100 : null);

export function createA2Bridge({ lock, ledger, delivery, actions, lastUnresolved, holds, minQuestionConfidence }) {
  if (!lock || !ledger || !delivery || !actions?.pcLock || !actions?.pcUnlock) throw new Error('createA2Bridge needs lock, ledger, delivery and the application\'s PC actions');
  const refs = new Map(), keys = new Map();
  let n = 0;
  let unreadableKeys = new Set();   // R9-F01: keys the last requests() listed as unreadable
  const d5 = typeof lock.pcLiftSuspension === 'function' && typeof actions.pcLiftSuspension === 'function';
  const d4 = typeof holds?.list === 'function' && typeof actions.confirmHeld === 'function' && typeof actions.declineHeld === 'function'
    && typeof minQuestionConfidence === 'number' && minQuestionConfidence > 0 && minQuestionConfidence <= 1;
  const refFor = (key) => { if (!keys.has(key)) { const r = `r${++n}`; keys.set(key, r); refs.set(r, key); } return keys.get(key); };
  // D4: hold id -> 'h<n>'; binding -> 'v<n>'. What the owner last saw for each reference: { id, binding, expiresAt }.
  // A version names exactly one binding: confirm() sends the binding of the version the owner SAW, never one fetched later
  // (Agent 6 S9 D4-12). It is also refused locally when the latest listing shows another version (defence in depth;
  // Agent 2's own binding check refuses it as well).
  const holdRefs = new Map(), holdIds = new Map(), versions = new Map(), bindingOfVersion = new Map(), shown = new Map();
  let hn = 0, vn = 0;
  const holdRef = (id) => { if (!holdIds.has(id)) { const r = `h${++hn}`; holdIds.set(id, r); holdRefs.set(r, id); } return holdIds.get(id); };
  const versionOf = (binding) => {
    if (binding === '') return null;
    if (!versions.has(binding)) { const v = `v${++vn}`; versions.set(binding, v); bindingOfVersion.set(v, binding); }
    return versions.get(binding);
  };
  return {
    capabilities: { lock: 'application', requests: 'application', cancel: 'application', d4: d4 ? 'application' : 'unavailable', d5: d5 ? 'application' : 'unavailable', resource: 'unavailable' },
    readLock: () => lock.read(),
    pcLock: () => actions.pcLock(),
    pcUnlock: () => actions.pcUnlock(),
    ...(d5 ? {
      /** null (not suspended), 'unknown' (the lock state could not be established), or what is known about it. */
      async suspension() {
        const l = await lock.read();
        if (l?.locked === true && l.source === 'fail-closed') return 'unknown';
        if (!(l?.locked === true && l.source === 'unresolved')) return null;
        const u = lastUnresolved?.() ?? null;
        return {
          page: Number.isInteger(u?.pageIndex) ? u.pageIndex + 1 : null,
          seenAt: u?.at ? hhmm(u.at) : null,
          why: ['uncertain', 'crossed-out', 'plausible'].includes(u?.why) ? u.why : null,
        };
      },
      pcLiftSuspension: () => actions.pcLiftSuspension(),
    } : {}),
    ...(d4 ? {
      /** Agent 2's holds of the current epoch (none while locked or suspended). Ids and bindings stay here. */
      async held() {
        const list = await holds.list();
        shown.clear();
        return list.map((h) => {
          const ref = holdRef(h.id);
          const version = versionOf(h.binding);
          const expiresAt = Date.parse(h.expiresAt);
          shown.set(ref, { id: h.id, binding: h.binding, version, expiresAt: Number.isNaN(expiresAt) ? null : expiresAt });
          return {
            ref, version, state: h.state, page: Number.isInteger(h.pageIndex) ? h.pageIndex + 1 : null,
            question: h.question.map((q) => q.text),
            // D4 confirms the command only: a question line below the threshold makes the question uncertain.
            questionUncertain: h.question.length === 0 || h.question.some((q) => !(typeof q.confidence === 'number' && q.confidence >= minQuestionConfidence)),
            confidence: shownConfidence(h.confidence), readAt: hhmm(h.readAt), expiresAt: Number.isNaN(expiresAt) ? null : expiresAt,
          };
        });
      },
      /** The owner's confirmation, through the application (which holds the owner-action issuer). */
      async confirm(ref, version) {
        const s = shown.get(ref);
        if (s === undefined) return { outcome: holdRefs.has(ref) ? 'used' : 'unknown-ref' };
        const seen = bindingOfVersion.get(version);
        if (seen === undefined || s.version === null || version !== s.version) return { outcome: 'changed' };
        const r = await actions.confirmHeld(s.id, seen);
        const status = r?.status;
        // 'refused-stale': the hold is over (expired, an earlier epoch, or not confirmable): expired if its time is up.
        if (status === 'refused-stale') return { outcome: s.expiresAt !== null && Date.now() >= s.expiresAt ? 'expired' : 'changed' };
        return { outcome: CONFIRM_OUTCOME[status] ?? 'unrecognised' };
      },
      /** The owner's "do not answer", through the application. */
      async decline(ref, version) {
        const s = shown.get(ref);
        if (s === undefined) return { outcome: holdRefs.has(ref) ? 'used' : 'unknown-ref' };
        if (version !== s.version) return { outcome: 'changed' };
        return { outcome: DECLINE_OUTCOME[await actions.declineHeld(s.id)] ?? 'unrecognised' };
      },
    } : {}),
    async requests() {
      const list = await ledger.list(OPEN);
      // After list(): Agent 2's unreadable() is "as of the last list()". Either call failing rejects (fail closed).
      const bad = typeof ledger.unreadable === 'function' ? await ledger.unreadable() : [];
      if (!Array.isArray(bad)) throw new Error('the ledger gave no list of unreadable records');
      unreadableKeys = new Set(bad);
      const readable = list.filter(({ key, entry }) => entry.kind === 'ANSWER' && !unreadableKeys.has(key))
        .map(({ key, entry }) => ({ ref: refFor(key), kind: entry.kind, state: entry.state, at: hhmm(entry.at), page: null }));
      return [...bad.map((key) => ({ ref: refFor(key), kind: null, state: 'needs-owner', reason: 'unreadable-record', at: null, page: null })), ...readable];
    },
    async cancel(ref) {
      const key = refs.get(ref);
      if (key === undefined) return { cancelled: false, state: null };
      // R9-F01: never act on a record that cannot be read; it is left exactly as it is.
      if (unreadableKeys.has(key)) return { cancelled: false, state: 'needs-owner', refused: 'unreadable-record' };
      const cancelled = await delivery.cancel(key);
      const entry = await ledger.get(key);
      return { cancelled, state: entry?.state ?? null };
    },
  };
}
