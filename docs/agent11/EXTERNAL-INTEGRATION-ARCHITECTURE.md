# External Integrations — F09 AI Command Centre, F10 JARVIS, F11 AI Second Brain (Agent 11, PARTS J–M)

**Status:** Conceptual architecture + synthetic interface prototype · **Created:** 2026-12-15
**Prototype:** [`prototypes/agent11/integrationEnvelope.ts`](../../prototypes/agent11/integrationEnvelope.ts) · tests in [`contextTemplatesIntegration.test.ts`](../../tests/research/agent11/contextTemplatesIntegration.test.ts)
**Boundaries:** the three applications are separate projects. Agent 11 did **not** access, read, modify or resume any of their repositories, created no tasks or calendar events, and implemented no transport, voice or mobile integration. Everything below is a proposal to be submitted through Agent 5, reviewed by Agent 6 and approved by the owner. The F09/F10/F11 registry names ("command hub", "personal assistant", "knowledge base") map to the owner's AI Command Centre, JARVIS and AI Second Brain respectively.

> The suggested separate files `AI-COMMAND-CENTRE-INTEGRATION.md`, `JARVIS-INTEGRATION.md` and `AI-SECOND-BRAIN-INTEGRATION.md` are consolidated here as §3, §4 and §5.

## 1. Principles

1. **The bridge works fully without any external application** (no hard dependency, no start-up check, no degraded core path).
2. **Local only** (SPEC §11; ARCHITECTURE "Integration API (future, local-only, disabled)"). No cloud relay. Mobile access (JARVIS) would need a separately designed and approved local-network or device-pairing channel — not proposed for implementation.
3. **The bridge decides; external apps propose.** External requests never activate the AI, never unlock, never bypass exam mode, never select tools (A6 AI-SECURITY §E: tool calls chosen by code from a fixed list, owner-approved).
4. **Data minimization by capability.** Each capability has a fixed payload field allowlist. Raw page content (text, images, strokes) is never exchanged. Derived text (summaries, formulas) only with **per-item user approval**.
5. **Learning-memory authorization ≠ export authorization.** Enabling learning memory (F27) or search (F06) grants nothing to external apps.
6. **Revocable, expiring grants** per app and capability, scoped to explicit notebook keys; revocation is immediate.
7. **Auditable without content:** audit records hold time, app, capability, idempotency key and outcome only.

## 2. Integration layer (PART M)

```
reMarkable AI Bridge core (unchanged, no knowledge of external apps)
        │  domain events: response composed, study plan updated (internal, opt-in)
        ▼
Integration Gateway (disabled by default; separate module; Agent 1 owns any transport)
   ├─ Capability registry (static, versioned)       ├─ Grant store (private, revocable)
   ├─ Envelope validator (strict, bounded)          ├─ Approval queue (PC companion UI)
   ├─ Idempotency store (dedupe keys)               └─ Content-free audit log
        │  local transport (TBD: named pipe / loopback HTTP with token / file drop folder)
        ▼
External app adapters (owned by the external projects, outside this repository)
```

**Envelope (prototype, version `0.1-experimental`):** `{ contract: 'rmab.integration', version, app, capability, direction, idempotencyKey, issuedAt, expiresAt, payload }`. Unknown fields → reject. Version mismatch → reject (no "best effort").

| Concern | Proposal |
|---|---|
| Versioned contracts | Envelope `version`; capability set per version; a new version is additive only |
| Capability declarations | Static `APP_CAPABILITIES` map; an app may only use declared capabilities; direction fixed per capability |
| Explicit authorization | Grants (app, capabilities, notebooks, expiry ≤ 30 days) + per-item approval for outbound text |
| Data ownership | Bridge owns notebook-derived data; once released, the receiving app owns its copy — deletion propagation is a *request* (§5) |
| Local communication | Prefer a **file drop folder** first (simplest, no listening socket); loopback HTTP only with Agent 1 network-guard changes and a per-install token |
| Authentication | Per-app random token stored in private storage; never in the repository; rotation on revoke |
| Revocation | Immediate; pending approvals dropped; app receives a revocation notice on next contact |
| Bounded requests | payload ≤ 8,000 chars, ≤ 50 items, item text ≤ 2,000 chars; rate limits per app (to add) |
| Auditability | Content-free audit records (tested) |
| Duplicate prevention | `app|idempotencyKey` dedupe; dedupe store full → refuse (fail closed) |
| Error handling | Typed rejection reasons; no partial processing |
| Offline operation | Queue proposals locally; nothing lost if the app is absent; expired envelopes dropped |
| Privacy-preserving identifiers | Opaque notebook keys (A1-001 HMAC handles); per-app pseudonymous keys recommended so two apps cannot join data on the same key |
| Lock / exam | Locked → everything refused; exam → only content-free inbound references |

## 3. F09 AI Command Centre (PART J)

| Capability | Direction | Payload (allowlisted) | Notes |
|---|---|---|---|
| `study.task.propose` | bridge → CC | `tasks[{title, due, topicId?, estimateMin?}]` — titles generated from topic ids, never copied note text | User approves each task before release; no real tasks created by the bridge |
| `study.plan.summary` | bridge → CC | `planId, items[{date, topicId, kind}]` | From Agent 4 revision planner |
| `study.goal.reference` | CC → bridge | `goalIds[]` (opaque) | Lets the user link goals to notebooks; content-free |

Conflict resolution: the CC is the source of truth for tasks once accepted; the bridge never edits CC tasks — it proposes a new version with a new idempotency key. Duplicate prevention: idempotency key derived from (plan id, item date, topic id). Offline: proposals wait in the approval queue.

## 4. F10 JARVIS (PART K)

| Capability | Direction | Payload | Notes |
|---|---|---|---|
| `study.plan.summary` | bridge → JARVIS | as above | Voice reading of revision plans |
| `notes.summary.export` | bridge → JARVIS | `items[{text, source, approvedByUser:true}]` | Only summaries the user approved for JARVIS, per item |
| `assist.request` | JARVIS → bridge | `topicId, mode: 'hint'|'explanation'` | **A request only.** The bridge answers only under its own rules: unlocked, not exam, local model, no notebook content beyond a granted scope; never generates a handwritten-activation equivalent; responses to JARVIS are subject to the same hint-first and exam policies |

Mobile considerations: authentication of a phone is the hardest part (pairing, token storage, network exposure). Recommendation: no mobile channel until the owner approves a design reviewed by Agent 6; JARVIS could initially consume **exported summary files** synced by the owner's own tools. Notifications ("revision due") carry topic ids and dates only.

## 5. F11 AI Second Brain (PART L)

| Capability | Direction | Payload | Notes |
|---|---|---|---|
| `notes.summary.export` | bridge → SB | `items[{text, source, approvedByUser:true, version?}]` | User-selected notebook summaries |
| `notes.formula.export` | bridge → SB | `items[{text (LaTeX), source, approvedByUser:true}]` | Engine-verified or course-material formulas only |

| Concern | Proposal |
|---|---|
| Structured export | Items with stable export id = hash(source notebook key, page key, kind, version) |
| Source attribution | Mandatory opaque `source`; display names resolved only inside the bridge UI |
| Versioning | New version on change; SB keeps history; bridge never rewrites released items |
| Duplicate prevention | Export id + idempotency key |
| Synchronization | One-way bridge → SB; no automatic background sync (never silent) |
| Deletion propagation | When the user deletes a notebook's data in the bridge, the bridge **offers** to send `delete-request{exportIds}`; it cannot guarantee deletion in another app and must say so |
| Permission management | Grants per notebook; revocation stops future exports, does not recall past ones |
| Offline-first | Export bundles queued locally; file-drop transport works offline |
| Conflict resolution | SB edits are SB's own; the bridge never imports SB content back into notebook context without a separate inbound capability (not proposed) |

## 6. Security notes (for Agent 6)

New threats: confused-deputy requests from an external app; token theft; replay (mitigated by expiry + idempotency); data exfiltration via over-broad grants; prompt injection via inbound text (no inbound free text is accepted in this design); cross-app correlation via shared identifiers. Requirements IR-1..IR-10 in [ADVANCED-SECURITY-REQUIREMENTS.md](ADVANCED-SECURITY-REQUIREMENTS.md).
