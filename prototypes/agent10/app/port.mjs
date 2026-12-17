// Agent 10 functional interface component.
// Agent 10 · BridgePort: what the PC companion interface needs from the application.
//
// This is Agent 10's INTERFACE REQUIREMENT, not a shared contract. Agent 1 and Agent 2 own the application and its PC
// actions; Agent 5 owns contracts. Where a method needs data the application does not expose yet (D4, D5), the names
// follow Agent 5's decision register and Agent 6's S9 acceptance kit, and the method's capability is 'unavailable' until
// the application provides it. Adapters: adapters/synthetic.mjs (everything simulated), adapters/a2.mjs (Agent 2's real
// lock, ledger and delivery objects, injected).
//
//   capabilities: { lock, requests, cancel, d4, d5, resource }, each 'application' | 'simulated' | 'unavailable'
//
//   lock      readLock(): EffectiveLock (Agent 2)        pcLock(), pcUnlock(): resolve when the APPLICATION has applied
//                                                         the action (acknowledgement); the interface then re-reads
//   requests  requests(): [{ ref, kind, state: LedgerState, at: 'HH:MM' | null, page: number | null }]
//             An item may carry reason: 'unreadable-record' (R9-F01, Agent 2 02e8896): its record cannot be read, so kind,
//             at and page are null and state is 'needs-owner'. Such items come first, and no action is offered on them.
//             `ref` is opaque: never a ledger key, hash or path (the adapter maps it)
//   cancel    cancel(ref): { cancelled: boolean, state: LedgerState | null }   (Agent 2 delivery.cancel, then the state)
//             For an unreadable record it answers { cancelled: false, state: 'needs-owner', refused: 'unreadable-record' }
//             without calling the application.
//   d4        held(): [{ ref, version, page, question: string[], questionUncertain: boolean, confidence: number,
//                        readAt: 'HH:MM', expiresAt: ms | null, state?: 'held' | 'confirmed' | 'void-changed' }]
//             (Agent 2 cbba702: engine.holds.list(). `state` is the application's own; without it an item is 'held'.
//             'confirmed' = the owner's confirmation is recorded; 'void-changed' = not decidable until read again.)
//             confirm(ref, version), decline(ref, version):
//               { outcome: 'confirmed' | 'declined' | 'expired' | 'changed' | 'used' | 'unknown-ref' | 'refused'
//                          | 'refused-suspended' }
//             `version` changes whenever what the confirmation is bound to changes (question text, region, document
//             version); the application refuses an old one ('changed'). Nothing else is sent: never a confidence.
//             With Agent 2, confirm and decline reach engine.holds through the APPLICATION, which mints the owner action
//             ('confirm-answer', 'decline-answer') on the owner's click; adapters/a2.mjs maps Agent 2's results (R6).
//   d5        suspension(): null | 'unknown' | { page: number | null, seenAt: 'HH:MM' | null,
//                                            why: 'uncertain' | 'crossed-out' | 'plausible' | null }
//             (Agent 2 f6cd879: lock source 'unresolved'; page, time and reason only from the engine's 'lock-unresolved'
//             note, so each may be null and is then left out of the wording)
//             pcLiftSuspension(): resolves when the application has accepted the authorized action; the interface shows
//             "lifted" only if suspension() then returns null
//   resource  resource(): GuardResult (Agent 8) & { at?: 'HH:MM' } | null      ownerRestart(): the owner's explicit restart
//
// Every method may reject (bridge unreachable or failed). The interface never retries; it reports "not known" and
// offers a re-read.

export const CAPABILITY_METHODS = {
  lock: ['readLock', 'pcLock', 'pcUnlock'],
  requests: ['requests'],
  cancel: ['cancel'],
  d4: ['held', 'confirm', 'decline'],
  d5: ['suspension', 'pcLiftSuspension'],
  resource: ['resource', 'ownerRestart'],
};
export const CAPABILITY_KINDS = ['application', 'simulated', 'unavailable'];

/** Problems with a port: an unknown capability kind, or a capability that is offered without its methods. */
export function checkPort(port) {
  const problems = [];
  for (const [cap, methods] of Object.entries(CAPABILITY_METHODS)) {
    const kind = port?.capabilities?.[cap] ?? 'unavailable';
    if (!CAPABILITY_KINDS.includes(kind)) problems.push(`${cap}: unknown capability kind ${kind}`);
    if (kind !== 'unavailable') for (const m of methods) if (typeof port[m] !== 'function') problems.push(`${cap}: ${m}() missing`);
  }
  return problems;
}
