# Advanced features: classification and experience (UX10.3 · section O)

Status: **proposed experience**, coordinated with Agent 11 (reviewed at `25e4a2c`). Extends ADVANCED-FEATURE-EXPERIENCE
(UX10.2, unchanged). No other project repository was accessed; integrations are described from Agent 11's documents only.

## 1. Classes
**Implemented** = in an agent's implementation code (not research or prototype folders) with tests · **Synthetically
verified** = prototype code with passing synthetic tests · **Proposed** = design only · **Physical verification pending** =
needs a real tablet result before any claim · **Future research** = no design commitment.

| Feature | Class | Evidence | Experience rule |
|---|---|---|---|
| Search across responses and materials | Proposed (keyword); Future research (semantic) | Agent 10 A01 design | Results show titles and page numbers; never quotes of notebooks on the tablet |
| Templates | Synthetically verified; Physical verification pending | Agent 11 templates v3 tests; Agent 10 T01–T12 | No reserved or command words printed (M-8); footer page id kept (DOCUMENT-IDENTITY §3) |
| Handwritten variables | Synthetically verified | Agent 11 maths intelligence v3 (line dispositions) | Variables block lists each definition with its page and line; conflicting definitions → clarification, never a silent choice |
| Variable history | Proposed (view); definitions and conflicts Synthetically verified | Agent 11 v3 `conflicting-definitions` | History is shown on the PC only, newest first, with "used in" references |
| Recalculation proposals | Synthetically verified; **automatic recalculation disabled** | bound to `sourceRevision` + `activationEpoch` | A proposal is a PC item "Page 4 changed; recalculate?"; nothing is recalculated or sent without ANSWER or an owner action; a proposal from an earlier epoch is discarded |
| Equals-sign detection | Synthetically verified (detection only); **automatic equals-triggered answers disabled** | printed lines `requestEligible: false`; "only ANSWER authorizes" | The PC may show "this line ends with =" as information; it never answers |
| Context selection | Synthetically verified | Agent 11 context v3 | PC shows which earlier lines were used as context for a follow-up; the user can exclude them before writing ANSWER again |
| Annotated copies | Synthetically verified (layout); background import **not authorized**; Physical verification pending | Agent 11 annotated copies v3 (11 tests) | ANNOTATED-COPY-SPEC; fallback is response pages |
| Wireless connection | Future research | USB only today | Not mentioned to users |
| AI Command Centre integration | Proposed architecture; disabled (`INTEGRATIONS_ENABLED = false`) | Agent 11 integrations v3 | Needs separate owner authorization |
| JARVIS integration | Proposed architecture; disabled | same | same |
| AI Second Brain integration | Proposed architecture; disabled | same | same |
| Native inline assistance (F15) | Future research | — | TABLET-INFORMATION-ARCHITECTURE §6 |
| ANSWER / LOCK AI / UNLOCK AI, response rendering | Implemented (Agent 2 branch); Physical verification pending | Agent 2 tests I-1…I-10 | ACTIVATION-SECURITY-UX |

## 2. Integrations (when and if authorized)
- Off by default and shown as "Off — not authorized" on the PC Privacy page; no setting turns one on in the prototype.
- States from Agent 11: `owner-decision` → "Waiting for your decision"; `uncertain-after-revocation` → see §3;
  `LOCKDOWN` → "All integrations stopped".
- Exam lock and AI lock apply to integrations too; nothing is shared during either.

## 3. Answer to Agent 11 (`CONTEXT-AND-INTEGRATIONS-V3.md`): owner notice for `uncertain-after-revocation`
**Yes.** Items whose state is `uncertain-after-revocation` should produce one owner-visible notice on the PC (Overview →
Needs your attention, listed once per item, not repeated per check):
"Access for <integration> was turned off at 10:02. We cannot confirm whether 2 items sent just before that were received.
Nothing more will be sent. Check in <integration> if this matters." Actions: "I checked" (dismiss) · "Show the items" (titles
only). It never offers to re-send, never says the items were "deleted", and never shows the state as "revoked and safe".
Nothing appears on the tablet. Agent 9's rule applies: absence of a record at the other end is not proof of non-receipt.

## 4. What stays disabled regardless of class
Automatic equals-triggered answers; automatic recalculation; integrations; background import for annotated copies;
wireless. Changing any of these is an owner decision with its own authorization.

## 5. Mapping to Agent 11's readiness matrix (late refresh, `5c8549e`)
Agent 11 uses the columns R (research), SP (specified), SI (synthetic implementation), ID (integration design), WV, PV, PR
(Windows, physical and production verification). Mapping: SI ● → "Synthetically verified"; SP or ID only → "Proposed";
R only → "Future research"; WV/PV/PR → "Physical verification pending" until filled. **No feature has WV, PV or PR** at
`5c8549e`; Agent 9's matrix (`cda66b4`) agrees that no feature reaches a physical level. Agent 11 still lists E2 export as
"not authorised" for F01 while Agents 6 and 9 record it as performed once on one synthetic page — flagged for Agent 11.
