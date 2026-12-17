// Agent 10 functional interface component.
// Agent 10 · synthetic BridgePort (port.mjs). Everything here is SIMULATED: no application, no tablet, no model, no
// network. It exists so the interface can be built and tested before Agent 1 and Agent 2 expose D4, D5 and the PC
// actions, and it follows the decision register's rules on its own side (it refuses what the application must refuse),
// so interface tests cannot pass by accident against a permissive fake.
//
// Fault injection for tests and the demonstration page:
//   hold(method)        the next calls to `method` wait until the returned release() is called (loading states)
//   failNext(method)    the next call to `method` rejects (backend failure)
//   failAlways(method)  every call to `method` rejects until cleared
//   disconnect() / reconnect()   every call rejects while disconnected
//   ignoreNext(method)  the next mutating call resolves without doing anything (an acknowledgement the state does not
//                       follow: the interface must believe the re-read, not the acknowledgement)
//   changeSource(ref), expire(ref), suspend(why, page), handwrittenUnlock(), resourceStop(reason), refuseStart()
// `calls` records every call (method and arguments) so tests can assert what was, and was not, sent.

const MUTATING = new Set(['pcLock', 'pcUnlock', 'confirm', 'decline', 'pcLiftSuspension', 'cancel', 'ownerRestart']);

export function createSyntheticBridge({ clock = { now: () => Date.now() }, ttlMs = 15 * 60_000, seed = true } = {}) {
  const calls = [];
  const gates = new Map();
  const failOnce = new Set(), failAll = new Set(), ignoreOnce = new Set();
  let connected = true;
  let seq = 1;
  const s = {
    lock: { locked: false, source: 'pc', epoch: 'e1' },
    suspension: null,
    held: new Map(),
    used: new Set(),
    requests: new Map(),
    resource: null,
  };
  const hhmm = () => { const d = new Date(clock.now()); return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`; };

  async function call(method, args, body) {
    calls.push({ method, args });
    const gate = gates.get(method);
    if (gate) await gate.promise;
    if (!connected) throw new Error('bridge not reachable (simulated)');
    if (failAll.has(method)) throw new Error(`${method} failed (simulated)`);
    if (failOnce.delete(method)) throw new Error(`${method} failed (simulated)`);
    if (MUTATING.has(method) && ignoreOnce.delete(method)) return method === 'confirm' || method === 'decline' ? undefined : undefined;
    return body();
  }

  const port = {
    capabilities: { lock: 'simulated', requests: 'simulated', cancel: 'simulated', d4: 'simulated', d5: 'simulated', resource: 'simulated' },
    readLock: () => call('readLock', [], () => ({ ...s.lock })),
    pcLock: () => call('pcLock', [], () => { s.lock = { locked: true, source: 'pc', examActive: false }; }),
    pcUnlock: () => call('pcUnlock', [], () => { s.lock = { locked: false, source: 'pc', epoch: `e${++seq}` }; }),
    requests: () => call('requests', [], () => [...s.requests.values()].map((r) => ({ ...r }))),
    cancel: (ref) => call('cancel', [ref], () => {
      const r = s.requests.get(ref);
      if (r === undefined) return { cancelled: false, state: null };
      if (['delivered', 'completed', 'failed', 'abandoned'].includes(r.state)) return { cancelled: false, state: r.state };
      if (['reserved', 'processing', 'composed'].includes(r.state)) { r.state = 'abandoned'; return { cancelled: true, state: 'abandoned' }; }
      return { cancelled: true, state: r.state };     // possibly sent: kept for reconciliation, never retried
    }),
    held: () => call('held', [], () => [...s.held.values()].map((h) => ({ ...h, question: [...h.question] }))),
    confirm: (ref, version) => call('confirm', [ref, version], () => decide(ref, version, 'confirmed')),
    decline: (ref, version) => call('decline', [ref, version], () => decide(ref, version, 'declined')),
    suspension: () => call('suspension', [], () => (s.suspension === null ? null : { ...s.suspension })),
    pcLiftSuspension: () => call('pcLiftSuspension', [], () => { s.suspension = null; }),
    resource: () => call('resource', [], () => (s.resource === null ? null : { ...s.resource })),
    ownerRestart: () => call('ownerRestart', [], () => { s.resource = null; }),
  };

  function decide(ref, version, outcome) {
    const h = s.held.get(ref);
    if (s.used.has(ref)) return { outcome: 'used' };
    if (h === undefined) return { outcome: 'unknown-ref' };
    if (version !== h.version) return { outcome: 'changed' };
    if (h.expiresAt !== null && clock.now() >= h.expiresAt) { s.held.delete(ref); return { outcome: 'expired' }; }
    if (outcome === 'confirmed' && h.questionUncertain) return { outcome: 'refused' };
    if (outcome === 'confirmed' && s.suspension !== null) return { outcome: 'refused-suspended' };
    s.held.delete(ref); s.used.add(ref);
    if (outcome === 'confirmed') s.requests.set(ref, { ref, kind: 'ANSWER', state: 'processing', at: hhmm(), page: h.page });
    return { outcome };
  }

  const sim = {
    port, calls,
    hold(method) {
      let release;
      const promise = new Promise((r) => { release = r; });
      gates.set(method, { promise });
      return () => { gates.delete(method); release(); };
    },
    failNext(method) { failOnce.add(method); },
    failAlways(method, on = true) { if (on) failAll.add(method); else failAll.delete(method); },
    ignoreNext(method) { ignoreOnce.add(method); },
    disconnect() { connected = false; },
    reconnect() { connected = true; },
    addHeld({ page, question, confidence = 0.5, questionUncertain = false }) {
      const ref = `h${++seq}`;
      s.held.set(ref, { ref, version: 1, page, question: [...question], questionUncertain, confidence, readAt: hhmm(), expiresAt: clock.now() + ttlMs });
      return ref;
    },
    /** The question was edited, moved or the document changed: a new version (D4 binds to the old one). */
    changeSource(ref) { const h = s.held.get(ref); if (h) h.version += 1; },
    expire(ref) { const h = s.held.get(ref); if (h) h.expiresAt = clock.now(); },
    addRequest(state, page = null) { const ref = `r${++seq}`; s.requests.set(ref, { ref, kind: 'ANSWER', state, at: hhmm(), page }); return ref; },
    setRequestState(ref, state) { const r = s.requests.get(ref); if (r) r.state = state; },
    suspend(why = 'uncertain', page = 4, seenAt = hhmm()) { s.suspension = { page, seenAt, why }; },
    /** A handwritten UNLOCK AI: never lifts a D5 suspension (and never an exam or PC lock). */
    handwrittenUnlock() { return s.suspension !== null ? 'refused' : s.lock.locked ? 'refused-pc-lock' : 'already-unlocked'; },
    examLock(until = '16:00') { s.lock = { locked: true, source: 'exam', examActive: true, until }; },
    resourceStop(reason = 'below-owner-floor') { s.resource = { started: true, refusal: null, reason, at: hhmm() }; },
    refuseStart() { s.resource = { started: false, refusal: 'not stable', reason: null, at: hhmm() }; },
    state: s,
  };

  if (seed) {
    sim.addHeld({ page: 4, question: ['Solve 2x + 3 = 11'] });
    sim.addHeld({ page: 6, question: ['Find x if x^2 = 3?5'], questionUncertain: true });
    sim.addRequest('processing', 2);
    sim.addRequest('delivery-unknown', 3);
    sim.addRequest('delivered', 1);
  }
  return sim;
}
