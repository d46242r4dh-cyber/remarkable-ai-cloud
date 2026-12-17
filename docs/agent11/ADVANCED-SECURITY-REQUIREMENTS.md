# Advanced-Feature Security and Privacy Requirements (Agent 11, PART O)

**Status:** Proposed requirements for Agent 6 (review) and Agent 5 (contracts) · **Created:** 2026-12-15
**Baseline:** Agent 6 findings and gates (S6-*, G-*) at `4145f5e`; Agent 5 I2/I3 at `79499b5`. Nothing here weakens an existing control; every item is additive.

## 1. Evaluation of advanced features against established controls

| Control | F06 search | F07 templates | F08 wireless | F12 auto `=` | F14 variables | F15 inline | F16 recalc | Context | F09–F11 |
|---|---|---|---|---|---|---|---|---|---|
| Explicit activation | Search ≠ AI authorization | user request | n/a | `ANSWER` authoritative; auto mode separately approved | uses ANSWER path | ANSWER | ANSWER or approved opt-in | per request | external request never activates |
| Lock epochs (S6-I01) | no indexing/search while locked | — | — | epoch bound | — | epoch bound to copy upload | epoch bound | grant evaluated at request epoch | locked → refuse all |
| Exam restrictions | refuse | allowed (blank templates) | — | refuse | — | refuse | refuse | same page only | refuse (except content-free refs) |
| Complete recognition coverage (S6-D01) | index only fully recognized pages; partial → flagged | — | — | required | required | required | required | flagged | — |
| Stable identity (P3) | page keys | idempotency over params | — | expression identity | line identity | copy identity | graph version identity | block ids | idempotency keys |
| Private storage | index in data root | — | tokens never in repo | — | symbol tables private | copies C3 | proposals private | — | grants/tokens private |
| Authorization | per-notebook opt-in | — | owner approval | owner approval | per-notebook scope | owner opt-in | owner approval | grant | grant + per-item approval |
| Prompt injection | indexed as data | params validated | files untrusted | — | content untrusted | — | — | quarantine | no inbound free text |
| Data minimization | no names persisted | — | — | — | values only | — | — | caps | field allowlists |
| Unknown upload outcomes | — | reconciliation | — | — | — | reconciliation (K-6) | — | — | — |
| Duplicate prevention | content digest | idempotency | — | ledger | — | one key per delivery form | ledger per version | — | dedupe store |
| Deletion / retention | propagate deletions | C3 | — | — | delete with notebook data | C3 | — | — | deletion *requests* |
| Cancellation | background job abortable between pages | — | — | — | — | — | per-node budget (S6-F12) | — | — |
| Resource exhaustion | caps (5k pages, 200k chars/page) | caps | budgets | — | caps | ≤ 40 pages / 4 MB | node/op caps | caps | payload caps, rate limits |

## 2. New requirements

### Persistent search indexes (SR)
- **SR-1** The index lives only under the private data root; never in the repository, never synced by the bridge.
- **SR-2** Indexing is opt-in per notebook; the AI Control notebook is never indexed.
- **SR-3** No export, indexing or search of notebook content while locked or in exam mode.
- **SR-4** Deletion of a notebook, page, or "all learning data" removes index entries; tests prove no posting survives (prototype pattern). An unknown listing never triggers deletion (S6-B03 pattern).
- **SR-5** A search result never authorizes AI processing; sending a found page to a model requires explicit activation and a context grant.
- **SR-6** Display names are not stored in the index (opaque keys only); queries are not logged with content.

### Cross-notebook retrieval (CR)
- **CR-1** Default context remains same-export (Agent 2). Wider context requires a per-request `ContextGrant` naming notebooks.
- **CR-2** Scope filtering happens before any content is read or scored.
- **CR-3** Instruction-like text from non-question sources is quarantined, reported, never sent.
- **CR-4** Every context item carries attribution; course material vs general knowledge distinguished (F30).
- **CR-5** Previous AI responses re-enter context only with a per-notebook setting; hint-withheld content never re-enters (S6-E06).

### Automatic recalculation and automatic `=` (AR)
- **AR-1** Disabled by default; enabling requires the preference **and** a separate owner approval recorded in the decision log.
- **AR-2** A proposal is never delivered without the full decision check (lock, epoch, exam, coverage, uncertainty, conflicts, cycles, budget, ledger).
- **AR-3** Engine-verified values only; model-generated numbers never.
- **AR-4** Each recalculation/expression identity is ledger-reserved; one delivery per graph version.
- **AR-5** Recalculation never triggers additional exports while locked; polling floor unchanged.

### Native document modification (ND)
- **ND-1** Originals are never modified; any native-format output is a **new** document.
- **ND-2** Any `.rmdoc`/`.rm` generation requires separate owner authorization, Agent 6 review, a designated test notebook and isolated parser validation before any import.
- **ND-3** Generated native files are size-bounded and validated against at least one independent parser.
- **ND-4** Annotated copies carry their own `responseId`; one ledger key per delivery form.

### Wireless (W)
- **W-1** USB remains the default; any wireless route is a separate, owner-approved network-guard change.
- **W-2** No credentials, tokens or account identifiers in the repository or plain configuration; TLS validation never disabled.
- **W-3** No listening sockets on the PC for tablet traffic without Agent 6 approval; unauthenticated LAN services (W8) are rejected outright.
- **W-4** Files from synced folders are untrusted input (same validation as USB exports; size, format, allowlist).
- **W-5** Per-request budgets and route verification equivalent to the USB checks; kill switch to USB-only.

### External integrations (IR)
- **IR-1** Gateway disabled by default; core never depends on it.
- **IR-2** Versioned envelope, strict schema, unknown fields rejected.
- **IR-3** Static capability registry; payload field allowlists; no raw notebook content.
- **IR-4** Per-item user approval for any outbound derived text.
- **IR-5** Grants per app/capability/notebook, expiring (≤ 30 days), immediately revocable.
- **IR-6** Lock and exam state checked on every envelope.
- **IR-7** Idempotency keys; replay rejected; expiry enforced.
- **IR-8** Content-free audit log.
- **IR-9** Inbound requests never activate, unlock or choose tools; `assist.request` follows the full activation policy.
- **IR-10** Per-app pseudonymous identifiers; deletion propagation offered as a request with honest messaging.

### Templates (T)
- **T-1** Templates never print command words (`ANSWER`, `LOCK AI`, `UNLOCK AI`) as standalone lines; activation ignores non-stroke content (Agent 8 rule).
- **T-2** Parameter validation as in the prototype; titles plain text ≤ 60 chars.

## 3. Proposed acceptance gates (for Agent 6 to adopt or reject)

| Gate | Condition |
|---|---|
| G-F06 Search | SR-1..SR-6 tested; deletion and lock tests pass |
| G-F14/F16 Math intelligence | AR-1..AR-5; cycle and budget tests; engine-only numbers |
| G-CTX Context | CR-1..CR-5; injection fixtures (incl. S6-E02 tokens) quarantined |
| G-F15 Copies | ND-1, ND-4; X4 physical acceptance |
| G-INT Integrations | IR-1..IR-10; Agent 6 threat-model update |
| G-W Wireless | W-1..W-5; separate owner authorization |
