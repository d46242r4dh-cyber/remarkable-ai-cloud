# 30-feature experience map: UX10.2 update

This updates FEATURE-EXPERIENCE-MAP.md (UX10.1), which stays unchanged as the baseline. All 30 original features (F01–F30) are
preserved and permanent; none is removed, reduced or deferred by UX10.2. The feasibility classes (V / LF / R / U) are those
of the UX10.1 map. "UX10.2 artifacts" lists what was added. "State" uses the classes in ADVANCED-FEATURE-EXPERIENCE §1 for the
experience: **designed** (spec and prototype), **renderer-checked** (synthetic fixture rendered by Agent 2's renderer),
**proposed** (needs another agent or the owner) and **future** (needs research or a verified device capability).

| F | Feature | UX10.1 class | UX10.2 artifacts | Experience state after UX10.2 | Key open dependency |
|---|---|---|---|---|---|
| F01 | Handwritten AI chatbot | LF | Wording system §2.1–2.6; fixture 01 | designed, renderer-checked | Agent 1 B3/B4 delivery |
| F02 | Note summarization | LF | Study materials UX §2 | designed | Agent 4 materials store |
| F03 | Study guide generation | LF | Fixture 08 (scoped protection); M-7 | designed, renderer-checked | — |
| F04 | Mathematical explanations | LF | ADVANCED-MATH-DESIGN; fixtures m01–m11 | designed, renderer-checked | F-R1, F-R2 (Agent 2) |
| F05 | Practice exam generation | LF | Fixtures 11/12; protection V07, V11; template T10 | designed, renderer-checked | Answer key as separate document (Agent 4) |
| F06 | Intelligent notebook search | LF | A01; ADVANCED-FEATURE-EXPERIENCE | proposed | Agent 11 search v2 integration |
| F07 | AI-generated templates | LF as PDF / U native | 13 templates T01–T12 + left-handed T01b; ACADEMIC-TEMPLATES | designed (static) | Upload route (Agent 1 B3); R-20 |
| F08 | Wireless connectivity | R/U | Status vocabulary only | future | Official mechanism research |
| F09 | Command hub integration | LF deferred | PC "Connected apps: none" row | future | Consent model |
| F10 | Personal assistant integration | LF deferred | as F09 | future | Consent model |
| F11 | Knowledge base integration | LF deferred | as F09 | future | Export format |
| F12 | Equals-sign detection | R (manual LF) | Settings row "Off (not available)" | manual ANSWER only; **automatic stays disabled** | Owner decision |
| F13 | Mathematical graphing | LF | m05, m06, p03, p09; V01/V02 protection | designed, renderer-checked | — |
| F14 | Handwritten variables | LF | A02 (statuses, corrections) | proposed | Agent 11 variables, Agent 8 recognition |
| F15 | Live inline answers | U native / LF interim | A05 annotated copy (grey [6 2] frames) | interim = separate PDF; annotated copy future | Page-background import (owner decision, Agent 2); B3 delivery. E2 export verified for one synthetic page |
| F16 | Automatic recalculation | R/U | A03 proposal (opt-in, PC approval, 15 min), A04 replacement notice | proposed; **automatic stays disabled** | Agent 6 review; owner opt-in |
| F17 | Context-aware question understanding | LF | A06 linked notebooks; wording §2.7–2.8 | proposed | Agent 11 grants |
| F18 | Automatic subject recognition | LF | Kickers per subject in all fixtures | designed | — |
| F19 | Mathematical error detection | LF/R | m03, m04 (first error only, protected correction) | designed, renderer-checked | Agent 4 Check my work |
| F20 | Step-by-step work verification | R | m02, m04; "Check passed/failed" wording | designed, renderer-checked | ✓/✗ glyphs (F-R1) |
| F21 | Adaptive AI tutor | LF | VISUAL-ANSWER-PROTECTION (V01–V12) | designed, renderer-checked | Conversation-level protected set (Agent 4) |
| F22 | Physics problem solving | LF | SMART-PHYSICS-ADVANCED-DESIGN; p01–p10 | designed, renderer-checked | P-INCLINE, P-BAR-CHART, P-DIMENSION-LINE |
| F23 | Units and dimensional analysis | LF | Assumption notices; R-17 | designed | — |
| F24 | Scientific diagrams | LF / R | E01–E04, F01 geometry; p10 density | designed; arbitrary diagrams remain R | Agent 2 figure kinds |
| F25 | Biology AI assistant | LF | ADVANCED-BIOLOGY-DESIGN; b01–b08 | designed, renderer-checked | P-STRUCTURE; curated provenance field |
| F26 | Multiple study modes | LF | Agent 4 mode names adopted (C-6) | designed | — |
| F27 | Learning memory | LF | 8 interfaces, deletion flows; pc/04, pc/05 | designed | Agent 6 per-course delete (R-DEL-5) |
| F28 | Targeted practice | LF | Mistake history interface | designed | Agent 4 |
| F29 | Flashcard generation | LF | Fixture 10; V10; template T11 | designed, renderer-checked | Saved decks (Agent 5 OD-9) |
| F30 | Curriculum and class-note awareness | LF | Course materials interface; curated labels (no alignment claims) | designed | Indexed notes (F06) |

**Count:** 30 / 30 features present. 11 have renderer-checked fixtures (F01, F03, F04, F05, F13, F19, F20, F21, F22, F25, F29).
5 are proposed or future with prototypes (F06, F14, F15, F16, F17). 4 are future with wording only (F08–F11). None is removed. Automatic equals-sign activation (F12) and automatic recalculation (F16) remain **disabled** in every UX10.2 design.
