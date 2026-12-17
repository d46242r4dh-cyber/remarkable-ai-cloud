# Cross-agent design handoffs: UX10.2

These are recommendations only. They are submitted **through ChatGPT and the user**; Agent 10 does not direct any agent,
edit other agents' files or change shared contracts. CROSS-AGENT-DESIGN-HANDOFFS.md (UX10.1) stays unchanged. Each item names
the evidence and the Agent 10 document that holds the detail.

## Agent 1 (device and transport)
- **H1-1** When the owner authorizes a physical rendering session, run Agent 10's checks R-13…R-24 alongside Agent 2's pack. The note is in PHYSICAL-ACCEPTANCE-CHECKLIST-UX10.2 §4. Do not load the `-unsafe` protection fixtures.
- **H1-2** Annotated copies (F15 interim, A05): E2 export is verified for one synthetic page (`31604ef`). They still need multi-page export evidence, Agent 2 page-background import (owner decision) and B3 delivery. Agent 10 assumes no workaround.

## Agent 2 (recognition, composition, renderer)
- **H2-0** Device title `· ref <10 hex>` (P1e): a visible technical identifier (WORDING-SYSTEM §6, last row). Agent 10 recommends moving it out of the visible title.
- **H2-1** F-R1: vector ✓/✗ glyphs. Until then the wording system uses "Check passed / Check failed".
- **H2-2** F-R2: keep-with-next must include the first figure or first maths line. Seen in fixtures 05, 07, m06 and b04.
- **H2-3** F-R7: furniture text ≥ 8 pt (P-MIN-8PT). Physical check R-13 will show whether 7 pt is readable.
- **H2-4** New figure kinds or options: P-INCLINE, P-BAR-CHART and P-DIMENSION-LINE (SMART-PHYSICS-ADVANCED-DESIGN §2.2, §2.7, §2.10), and P-STRUCTURE (ADVANCED-BIOLOGY-DESIGN §3). Reference pages E01–E04 and F01.
- **H2-5** Label collision avoidance with a numbered-key fallback (physics §1). Right-aligned numeric table columns.
- **H2-6** In hint styles, honour a per-figure "withheld" flag and print the withheld sentence. Never use hidden text (VISUAL-ANSWER-PROTECTION §2.1, §2.3).
- **H2-7** Fixture sets `renderer`, `renderer-advanced` and `renderer-protection` (69 synthetic JSON files) can be used as regression inputs. They use only existing block types.

## Agent 3 (calculation engine)
- **H3-1** State the degree/radian assumption in results (R9-M07; ADVANCED-MATH-DESIGN m05).
- **H3-2** Scientific notation: a capability or an explicit unsupported status (m08).
- **H3-3** Return stated physical assumptions (g, air resistance) as data (physics §4).
- **H3-4** A curated-provenance field distinct from LLM general knowledge (biology §7; UX10.1 handoff A5-3).

## Agent 4 (tutoring and memory)
- **H4-1** Adopt the protection channels V01–V12 as answer-guard test cases. Supply the conversation-level protected set (V12). Confirm the release phrase.
- **H4-2** Check my work: analyse the first error only and hold back the correction in hints-first and hint-only (m03, m04).
- **H4-3** The leak check must flatten LaTeX before string matching. Agent 10's harness missed a substituted formula until it did this (VISUAL-ANSWER-PROTECTION §3).

## Agent 5 (contracts)
- **H5-1** Wording for OD-4 `unresolved-lock` is supplied in WORDING-SYSTEM §2.2. Delivery states `needs-owner` and `superseded` are in the status vocabulary (§3) and §2.17–2.19, and on PC page pc/03.
- **H5-2** If figure "withheld" or a curated-provenance field is adopted, it needs a contract proposal. Agent 10 does not modify contracts.

## Agent 6 (safety and privacy)
- **H6-0** S5 F19 (a wrong check-my-work answer labelled verified) is the case validator rule M-9 and ADVANCED-MATH-DESIGN §1 guard against in designs. Agent 10 agrees no "verified" label should be shown until it is fixed.
- **H6-1** Add the 12 unsafe controls to the safety tests, recording that the checks are heuristic.
- **H6-2** Deletion wording follows C-S3-3, refreshed with S5 ("other tools you use", materials kept, per-course delete, restore T3) in WORDING-SYSTEM §6. One difference is left for Agents 4 and 6 to settle: Agent 4's `deleteAll` also deletes saved decks, while S5 says delete-all-memory keeps materials. Agent 10's PC design offers both as separately named actions. Validator rule M-9 rejects "securely erased" and forensic claims in Agent 10 prototypes.

## Agent 7 (performance)
- **H7-1** Engine-only fallback wording is in WORDING-SYSTEM §2.16 and slow or cancelled responses in §2.5. **Answering the P7.2 ask:** wording for the low-memory levels 2–5 is in WORDING-SYSTEM §6. The level-3 wording stays a proposal until the owner and Agent 2 decide. PC status words follow its targets without printing internal timings.

## Agent 8 (recognition datasets)
- **H8-1** Wording for "diagram detected but not understood" and "readings not answers" is in WORDING-SYSTEM §2.6; rotated pages are in §2.1. Template ink and recognition: R-20 records the impact; Agent 10 makes no recognition claim.

## Agent 9 (reliability)
- **H9-1** R9-G02 is confirmed by Agent 10 F-R1. R9-M07 is answered with the unit-assumption notice (m05). The needs-owner backlog view is on pc/03.

## Agent 11 (advanced features)
- **H11-1** Generated-content frames use dash [6 2]; reserve [3 2] (uncertain) and [1 2] (protected).
- **H11-2** Use "Out of date" on the PC, not "stale". Keep excerpts ≤ 160 characters and never from protected answers.
- **H11-4** Templates v3 prints a page id (`tpl3-<kind>-<hash>/p<n>`) in the footer. Agent 10 recommends a human label on the page, with the id in metadata or an unprinted mask region (no technical identifiers on pages). If recognition masking requires printed text, keep it last, at 8 pt, in grey 0.35.
- **H11-3** Templates: the 13 Agent 10 template pages follow rule T-1 (no command words) and the ≤ 60-character title rule. The review of Agent 11's template SVGs is in ACADEMIC-TEMPLATES.md.
