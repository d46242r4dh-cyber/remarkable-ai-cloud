// Agent 10 functional interface component.
// Agent 10 · PC companion interface model. Framework-free, no I/O of its own, runs in Node and in the browser.
//
// The model turns what a BridgePort reports (port.mjs) into views from interface/states.mjs and enforces the interface
// rules that do not depend on any backend:
//   - success is shown only after the port acknowledges, and lock or suspension changes only after a re-read confirms
//     them (an acknowledgement alone never shows "unlocked" or "lifted");
//   - one request in flight per control: a second click while one is pending is ignored, never sent;
//   - stale views cannot act: a confirmation carries the version the owner saw, and a version that changed since is
//     refused locally, without a call;
//   - nothing is retried by itself: a failed or unanswered action becomes "not known" and offers a re-read (refresh),
//     which never repeats the action; the model has no timers and calls the port only from an owner action or refresh;
//   - an unreachable bridge shows the fail-closed views (Locked, suspension treated as in place) and disables actions;
//   - D4: the confidence is shown as reported and never sent; a question that was itself read with low confidence
//     cannot be confirmed; an unrecognised acknowledgement is "not known", never success;
//   - D5: only the port's own re-read lifts a suspension; no interface state, handwriting note or D4 confirmation can.
//   - R9-F01 (#22): a request whose record cannot be read is listed as needing attention, with no content and no
//     action at all (no cancel, send, repair or retry); a failed read of the list is "not reachable", never "none".
// Every action is marked with its capability: 'application' (reaches the real application), 'simulated' (synthetic
// adapter) or 'unavailable' (not implemented by the application; the control is not offered).
import { cancellationView, d4View, d5View, lockView, requestView, resourceView } from '../interface/states.mjs';

const SECTIONS = ['lock', 'requests', 'cancel', 'd4', 'd5', 'resource'];
const CANCELLABLE = new Set(['reserved', 'processing', 'composed', 'delivery-pending', 'delivery-unknown', 'needs-owner']);
const EFFECT_SECTION = { 'pc-lock': 'lock', 'pc-unlock': 'lock', 'pc-unlock-authorized': 'd5', 'd4-confirm': 'd4', 'd4-decline': 'd4', 'd4-review': 'd4', cancel: 'cancel', 'owner-restart': 'resource' };
const ACK_D4 = { confirmed: 'confirmed', declined: 'declined', expired: 'expired', changed: 'void-changed', used: 'gone', 'unknown-ref': 'gone', refused: 'refused', 'refused-suspended': 'refused-suspended' };

// R9-F01: Agent 2 reports it as needs-owner with reason 'unreadable-record'. Class and title are the needs-owner ones; the
// line says only what is established: the record could not be read, nothing was sent, and nothing was changed.
const unreadableRequestView = (r) => ({ ...requestView({ ...r, state: 'needs-owner' }), id: 'request:needs-owner:unreadable-record',
  lines: ['A saved request could not be read, so nothing was sent for it and it was left exactly as it is.',
    'It stays listed here until it can be read again. Nothing is sent, repaired or removed by itself.'], actions: [] });
const isUnreadable = (r) => r?.reason === 'unreadable-record';

const unreachableView = () => ({ id: 'connection:unreachable', cls: 'Needs your attention', marker: '', title: 'Bridge not reachable',
  lines: ['Could not reach the bridge. Nothing was changed. Controls are off until it answers.'],
  actions: [{ label: 'Check again', effect: 'refresh', style: 'secondary' }], tablet: null, notifyOnce: false, source: 'application' });

export function createCompanionModel({ port, clock = { now: () => Date.now() } }) {
  const caps = Object.fromEntries(SECTIONS.map((k) => [k, port.capabilities?.[k] ?? 'unavailable']));
  const has = (k) => caps[k] !== 'unavailable';
  const listeners = new Set();
  const st = {
    connection: 'loading', refreshing: false, lastRefresh: null,
    lock: { value: undefined, busy: false, outcome: null },
    sus: { value: undefined, busy: false, outcome: null },
    held: new Map(),
    requests: [], reqBusy: new Set(), reqResult: new Map(),
    resource: { value: null, busy: false, outcome: null },
    notices: [], seen: new Set(),
  };
  const emit = () => { for (const f of listeners) f(snapshot()); };

  function forgetSuspensionNotices() {
    for (const id of [...st.seen]) if (id.startsWith('d5:')) { st.seen.delete(id); st.notices = st.notices.filter((n) => n.id !== id); }
  }
  function notify(id, view) {
    if (st.seen.has(id)) return;
    st.seen.add(id);
    st.notices.push({ id, view });
  }

  function expiredNow(item) {
    return item.data.expiresAt !== null && item.data.expiresAt !== undefined && clock.now() >= item.data.expiresAt;
  }

  /** Re-evaluates expiry from the clock. Makes no call. */
  function tick() {
    let changed = false;
    for (const it of st.held.values()) if (it.status === 'held' && !it.busy && expiredNow(it)) { it.status = 'expired'; changed = true; }
    if (changed) emit();
  }

  const sameReading = (x, y) => x.version === y.version && x.confidence === y.confidence && x.questionUncertain === y.questionUncertain
    && JSON.stringify(x.question) === JSON.stringify(y.question);

  // An item may carry the application's own hold state (Agent 2: 'held' | 'confirmed' | 'void-changed'); without one it
  // is 'held'. Only the application's report moves an item to 'confirmed': never a local click.
  const fromApp = (h) => (h.state === 'confirmed' ? 'confirmed' : h.state === 'void-changed' ? 'rereading' : 'held');
  const OPEN_D4 = ['held', 'stale', 'unknown', 'rereading', 'confirmation-void', 'void-changed'];

  function mergeHeld(list) {
    const incoming = new Map(list.map((h) => [h.ref, h]));
    for (const [ref, it] of st.held) {
      const now = incoming.get(ref);
      if (now === undefined) {
        if (OPEN_D4.includes(it.status)) it.status = expiredNow(it) ? 'expired' : 'gone';
        continue;
      }
      if (it.busy) continue;
      // Agent 2: the document changed and the command was not read again yet. Nothing can be decided until it is.
      if (now.state === 'void-changed') { if (OPEN_D4.includes(it.status)) { it.data = { ...now }; it.status = 'rereading'; } continue; }
      // A recorded confirmation that the application reports as held again was void (Agent 2 'confirmation-void').
      if (it.status === 'confirmed') { if (now.state === 'held') { it.data = { ...now }; it.status = 'confirmation-void'; } continue; }
      // After a void or a re-read, the reading now shown is a new one: the owner looks at it before deciding.
      if (it.status === 'void-changed' || it.status === 'rereading') { it.data = { ...now }; it.status = fromApp(now) === 'confirmed' ? 'confirmed' : 'stale'; continue; }
      if (!['held', 'stale', 'unknown'].includes(it.status)) continue;
      // The application reports a confirmation already recorded (for example before a restart, or one whose answer was
      // lost on the way): shown as confirmed, which is the application's state, not the interface's.
      if (now.state === 'confirmed') { it.data = { ...now }; it.status = 'confirmed'; continue; }
      // Anything the owner saw that differs now (version, reading, confidence) makes the shown view stale: the owner
      // must look again before deciding. A view is never updated in place under the owner's cursor.
      if (!sameReading(now, it.data)) { it.data = { ...now }; it.status = 'stale'; continue; }
      if (it.status === 'unknown') it.status = 'held';   // still held with the same reading: nothing was recorded
    }
    for (const [ref, h] of incoming) if (!st.held.has(ref)) st.held.set(ref, { data: { ...h }, status: fromApp(h), busy: false });
    for (const it of st.held.values()) if (it.status === 'held' && expiredNow(it)) it.status = 'expired';
  }

  /** Reads everything the port offers. Single flight; never repeats an action. */
  async function refresh() {
    if (st.refreshing) return 'ignored-duplicate';
    st.refreshing = true; emit();
    const read = (k, f) => (has(k) ? f() : Promise.resolve(undefined));
    const [lock, sus, held, reqs, res] = await Promise.allSettled([
      read('lock', () => port.readLock()), read('d5', () => port.suspension()), read('d4', () => port.held()),
      read('requests', () => port.requests()), read('resource', () => port.resource()),
    ]);
    let failed = false;
    if (lock.status === 'fulfilled') st.lock.value = lock.value; else { st.lock.value = null; failed = true; }        // fail closed
    if (sus.status === 'fulfilled') {
      st.sus.value = sus.value;
      if (sus.value === null && st.sus.outcome !== 'lifted') st.sus.outcome = null;
      // A suspension the bridge no longer reports is over: a later one is a new suspension and is notified again, even
      // when the application gives no page or time to tell them apart (Agent 2's lock state carries neither).
      if (sus.value === null) forgetSuspensionNotices();
      if (sus.value && typeof sus.value === 'object') {
        if (st.sus.outcome === 'lifted') st.sus.outcome = null;
        notify(`d5:${sus.value.page}:${sus.value.seenAt}`, d5View({ ...sus.value, state: 'suspended' }));
      }
    } else { st.sus.value = 'unknown'; failed = true; }
    if (held.status === 'fulfilled') { if (Array.isArray(held.value)) mergeHeld(held.value); } else failed = true;
    if (reqs.status === 'fulfilled') { if (Array.isArray(reqs.value)) st.requests = reqs.value.map((r) => ({ ...r })); } else failed = true;
    if (res.status === 'fulfilled') {
      st.resource.value = res.value ?? null;
      const v = res.value ? resourceView(res.value) : null;
      if (v !== null) notify(`${v.id}:${res.value.at ?? ''}`, v);
    } else failed = true;
    st.connection = failed ? 'unreachable' : 'ok';
    st.lastRefresh = clock.now();
    st.refreshing = false;
    emit();
    return failed ? 'unreachable' : 'ok';
  }

  const offline = () => st.connection !== 'ok';

  /** PC lock or unlock: acknowledged, then re-read; the displayed state is always the re-read one. */
  async function setLock(kind) {
    if (st.lock.busy) return 'ignored-duplicate';
    if (!has('lock') || offline()) return 'ignored';
    st.lock.busy = kind; st.lock.outcome = null; emit();
    try {
      await (kind === 'pc-lock' ? port.pcLock() : port.pcUnlock());
    } catch {
      st.lock.busy = false; st.lock.outcome = 'unknown'; emit();
      await refresh();
      return 'unknown';
    }
    try {
      st.lock.value = await port.readLock();
      const want = kind === 'pc-lock';
      st.lock.outcome = st.lock.value && st.lock.value.locked === want ? 'applied' : 'not-applied';
    } catch { st.lock.value = null; st.lock.outcome = 'unknown'; }
    st.lock.busy = false; emit();
    return st.lock.outcome;
  }

  async function d4Act(effect, ref, shownVersion) {
    const it = st.held.get(ref);
    if (it === undefined) return 'ignored';
    if (it.busy) return 'ignored-duplicate';
    if (it.status !== 'held' || !has('d4') || offline()) return 'ignored';
    if (shownVersion !== it.data.version) { it.status = 'stale'; emit(); return 'stale'; }
    if (expiredNow(it)) { it.status = 'expired'; emit(); return 'expired'; }
    if (effect === 'd4-confirm' && it.data.questionUncertain === true) return 'refused-question-uncertain';
    it.busy = true; emit();
    let ack;
    try {
      // Only the reference and the version the owner saw are sent: never a confidence, a reading or a correction.
      ack = await (effect === 'd4-confirm' ? port.confirm(ref, shownVersion) : port.decline(ref, shownVersion));
    } catch {
      it.busy = false; it.status = 'unknown'; emit();
      return 'unknown';
    }
    const mapped = ACK_D4[ack?.outcome];
    // A confirm acknowledged as "declined" (or the reverse) is not a valid acknowledgement of this action.
    const valid = mapped !== undefined && !(effect === 'd4-confirm' && mapped === 'declined') && !(effect === 'd4-decline' && mapped === 'confirmed');
    it.busy = false; it.status = valid ? mapped : 'unknown';
    emit();
    return it.status;
  }

  function review(ref) {
    const it = st.held.get(ref);
    if (it === undefined || (it.status !== 'stale' && it.status !== 'confirmation-void')) return 'ignored';
    it.status = expiredNow(it) ? 'expired' : 'held'; emit();
    return it.status;
  }

  /** D5: the authorized PC action, then a re-read. "Lifted" only when the re-read reports no suspension. */
  async function liftSuspension() {
    if (st.sus.busy) return 'ignored-duplicate';
    if (!has('d5') || offline() || !(st.sus.value && typeof st.sus.value === 'object')) return 'ignored';
    st.sus.busy = true; st.sus.outcome = null; emit();
    try { await port.pcLiftSuspension(); } catch { st.sus.busy = false; st.sus.outcome = 'lift-unknown'; emit(); return 'lift-unknown'; }
    try {
      const v = await port.suspension();
      st.sus.value = v;
      st.sus.outcome = v === null ? 'lifted' : 'not-lifted';
      if (v === null) forgetSuspensionNotices();
    } catch { st.sus.outcome = 'lift-unknown'; }
    st.sus.busy = false; emit();
    return st.sus.outcome;
  }

  async function cancel(ref) {
    if (st.reqBusy.has(ref)) return 'ignored-duplicate';
    const r = st.requests.find((x) => x.ref === ref);
    if (r === undefined || !has('cancel') || offline() || !CANCELLABLE.has(r.state) || isUnreadable(r)) return 'ignored';
    st.reqBusy.add(ref); st.reqResult.delete(ref); emit();
    let result;
    try {
      const ack = await port.cancel(ref);
      result = typeof ack?.cancelled === 'boolean' ? cancellationView(ack.state ?? null, ack.cancelled)
        : { ...unreachableView(), id: 'cancel:unknown', title: 'Needs your attention', lines: ['The bridge gave no clear answer, so it is not known whether this was cancelled. Nothing is sent again unless you choose to.'], actions: [{ label: 'Check status', effect: 'refresh', style: 'secondary' }] };
    } catch {
      result = { ...unreachableView(), id: 'cancel:unknown', title: 'Needs your attention', lines: ['The bridge did not answer, so it is not known whether this was cancelled. Nothing is sent again unless you choose to.'], actions: [{ label: 'Check status', effect: 'refresh', style: 'secondary' }] };
    }
    st.reqBusy.delete(ref); st.reqResult.set(ref, result); emit();
    return result.id;
  }

  async function restart() {
    if (st.resource.busy) return 'ignored-duplicate';
    if (!has('resource') || offline() || st.resource.value === null) return 'ignored';
    st.resource.busy = true; emit();
    try { await port.ownerRestart(); st.resource.outcome = 'requested'; } catch { st.resource.outcome = 'unknown'; }
    st.resource.busy = false; emit();
    await refresh();
    return st.resource.outcome;
  }

  function dismiss(id) {
    const before = st.notices.length;
    st.notices = st.notices.filter((n) => n.id !== id);
    if (st.notices.length !== before) emit();
  }

  /** The single entry point for controls. `ctx` carries what the control was rendered with (ref, version, notice). */
  function perform(effect, ctx = {}) {
    switch (effect) {
      case 'refresh': return refresh();
      case 'pc-lock': case 'pc-unlock': return setLock(effect);
      case 'pc-unlock-authorized': return liftSuspension();
      case 'd4-confirm': case 'd4-decline': return d4Act(effect, ctx.ref, ctx.version);
      case 'd4-review': return Promise.resolve(review(ctx.ref));
      case 'cancel': return cancel(ctx.ref);
      case 'owner-restart': return restart();
      case 'dismiss': dismiss(ctx.notice); return Promise.resolve('dismissed');
      default: return Promise.reject(new Error(`unknown effect ${effect}`));
    }
  }

  // ---- snapshot: plain data for any view ---------------------------------------------------------------------
  function decorate(view, section, busy) {
    if (view === null) return null;
    return {
      ...view,
      actions: view.actions
        .filter((a) => a.effect === 'refresh' || a.effect === 'dismiss' || caps[EFFECT_SECTION[a.effect] ?? section] !== 'unavailable')
        .map((a) => {
          const sec = EFFECT_SECTION[a.effect] ?? section;
          const mutating = a.effect !== 'refresh' && a.effect !== 'dismiss' && a.effect !== 'd4-review';
          const disabled = a.disabled === true || (mutating && (busy || offline())) || (a.effect === 'refresh' && st.refreshing);
          // Reads and local controls carry no capability; every control that would change something carries its own.
          return { ...a, disabled, kind: mutating ? caps[sec] : a.effect === 'refresh' ? 'read' : 'local', reason: disabled ? (offline() && mutating ? 'The bridge is not reachable.' : 'Waiting for the bridge to answer.') : null };
        }),
    };
  }

  function lockSection() {
    if (!has('lock')) return null;
    if (st.lock.value === undefined) return { status: 'loading', view: null };
    let v = decorate(lockView(st.lock.value), 'lock', st.lock.busy !== false);
    // The lock alone never says "Ready" while answering is suspended (D5) or the suspension cannot be checked.
    const suspended = st.sus.value === 'unknown' || (st.sus.value !== null && typeof st.sus.value === 'object');
    if (suspended && st.lock.value?.locked === false) {
      v = { ...v, id: 'lock:unlocked-suspended', cls: 'Locked', marker: lockView(null).marker, title: 'Not answering',
        lines: [st.sus.value === 'unknown' ? 'The AI lock is off, but it could not be checked whether answering is suspended.' : 'The AI lock is off, but answering is suspended (see below).'] };
    }
    const extra = st.lock.busy ? ['Waiting for the bridge to answer.']
      : st.lock.outcome === 'not-applied' ? ['The bridge did not apply the change. The state shown is the one it reports.']
        : st.lock.outcome === 'unknown' ? ['The bridge did not answer, so the change may not have been made. The state shown is the one it reports now. Nothing is sent again unless you choose to.'] : [];
    return { status: st.lock.busy ? 'busy' : 'ready', view: { ...v, lines: [...v.lines, ...extra] }, busy: st.lock.busy !== false };
  }

  function susSection() {
    if (!has('d5')) return null;
    const s = st.sus;
    if (s.value === undefined) return { status: 'loading', view: null };
    if (s.value === 'unknown') return { status: 'unknown', view: decorate(d5View({ state: 'unknown', busy: st.refreshing }), 'd5', false) };
    if (s.value === null) return { status: s.outcome === 'lifted' ? 'lifted' : 'none', view: s.outcome === 'lifted' ? decorate(d5View({ state: 'lifted' }), 'd5', false) : null };
    const state = s.outcome === 'not-lifted' ? 'not-lifted' : s.outcome === 'lift-unknown' ? 'lift-unknown' : 'suspended';
    return { status: s.busy ? 'busy' : state, view: decorate(d5View({ ...s.value, state, busy: s.busy }), 'd5', s.busy), busy: s.busy, noticeId: `d5:${s.value.page}:${s.value.seenAt}` };
  }

  function heldSection() {
    if (!has('d4')) return null;
    return [...st.held.entries()].map(([ref, it]) => {
      const v = d4View({ ...it.data, state: it.status, busy: it.busy });
      return { ref, version: it.data.version, status: it.busy ? 'busy' : it.status, busy: it.busy, view: decorate(v, 'd4', it.busy) };
    }).filter((h) => h.view.cls !== 'Hidden');
  }

  function requestsSection() {
    if (!has('requests')) return null;
    return st.requests.map((r) => {
      const base = isUnreadable(r) ? unreadableRequestView(r) : requestView(r);
      const actions = CANCELLABLE.has(r.state) && has('cancel') && !isUnreadable(r) ? [{ label: 'Cancel', effect: 'cancel', style: 'secondary' }] : [];
      const busy = st.reqBusy.has(r.ref);
      return { ref: r.ref, state: r.state, reason: r.reason ?? null, at: r.at ?? null, kind: r.kind ?? null, busy,
        view: decorate({ ...base, actions, lines: busy ? [...base.lines, 'Cancelling. Waiting for the bridge to answer.'] : base.lines }, 'cancel', busy),
        result: st.reqResult.has(r.ref) ? decorate(st.reqResult.get(r.ref), 'cancel', false) : null };
    });
  }

  function resourceSection() {
    if (!has('resource')) return null;
    const v = st.resource.value ? resourceView(st.resource.value) : null;
    return { status: st.resource.busy ? 'busy' : v ? 'limited' : 'none', view: v ? decorate(v, 'resource', st.resource.busy) : null, busy: st.resource.busy };
  }

  function snapshot() {
    return {
      capabilities: { ...caps },
      simulatedOnly: SECTIONS.every((k) => caps[k] !== 'application'),
      connection: st.connection, refreshing: st.refreshing,
      banner: st.connection === 'unreachable' ? decorate(unreachableView(), null, false) : null,
      lock: lockSection(), suspension: susSection(), held: heldSection(), requests: requestsSection(), resource: resourceSection(),
      notices: st.notices.map((n) => ({ id: n.id, view: n.view })),
    };
  }

  return {
    snapshot, refresh, perform, tick,
    subscribe(f) { listeners.add(f); return () => listeners.delete(f); },
  };
}
