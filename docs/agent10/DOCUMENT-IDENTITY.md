# Document identity and reconciliation (UX10.3 · section Q)

Status: **proposed presentation**; the identifiers themselves belong to Agents 2, 5 and 11 and are **not** changed or
removed here. Coordinated with Agents 1 (tablet listing, truncation), 2 (device title), 5 (reconciliation journal) and 6.

## 1. Identifiers reviewed
| Identifier | Owner | Where it appears | Why it exists | Keep? |
|---|---|---|---|---|
| Device-title reference `· ref <10 hex>` (sha-256 of the request key) | Agent 2 `deviceTitle` (`src/ai/delivery.ts`), test I-1 | End of the document title on the tablet | Two responses for the same page in the same minute never share a title; reconciliation queries use the same title every attempt | **Yes, unchanged** |
| Reconciliation key `rk_…` | Agent 5 | Never visible | Journal identity | Yes (internal) |
| Template page id `tpl3-<kind>-<hash>/p<n>` | Agent 11 templates v3 | Footer of every template page | Locates a filled-in page; stale or foreign ids are refused, never guessed | **Yes, unchanged** |
| Annotated copy id `ac3-<hash>`, pages `<id>/o<n>` | Agent 11 annotated copies v3 | Proposed: footer of each annotated page | Deterministic identity of a copy | Yes (proposed) |
| Content hash | Agent 2 | Never visible | Proof of content (the title suffix is not) | Yes (internal) |
Rules kept: never title-only matching (Agent 6); an absent listing never leads to another upload (Agent 5); the suffix is not
proof of content.

## 2. Making identifiers unobtrusive without removing them
1. **Position:** the reference is always the **last** segment of the title, after the date, so the meaningful part reads
   first and any truncation in the tablet's list cuts the reference, not the type or page (truncation length [U] Agent 1).
2. **Length:** the human part stays ≤ 60 characters; with " · ref " and 10 hex the full title is ≤ 76.
   **Correction C-27:** design tokens v2 said `maxVisibleChars: 6`; that would weaken Agent 2's collision margin and is
   withdrawn. Tokens now say 10 (Agent 2's value).
3. **Lower case and a word, not a symbol:** "ref", lower-case hex, no brackets or "#", so it does not look like a command or
   a page number.
4. **Never in the page body of responses or study materials.** Template page ids stay in the footer (needed for page
   resolution) at 8 pt in ink 0.35 — Agent 11 prints them in the rule ink 0.60, which is below the text contrast rule;
   request to Agent 11: use ink 0.35 (same position and size).
5. **PC:** shows references only in Diagnostics and in the delivery check ("look for the title ending in ref 3f9a1c07b2").
   The delivery decision asks the user to look for the human part first, then the reference to tell two similar ones apart.

## 3. Naming examples (human part ≤ 60 characters, then the reference)
| Document | Title on the tablet |
|---|---|
| Chat answer | `AI · Chat · Answer · p2 · 2026-12-15 0910 · ref 3f9a1c07b2` |
| Maths steps | `AI · Math · Steps · p3 · 2026-12-15 1432 · ref 91c0d2e4a7` |
| Two answers, same page and minute | `AI · Math · Hint · p3 · 2026-12-15 1440 · ref 0b7e55c1d9` and `… · ref 6a2f08e3c4` |
| Clarification | `AI · Math · Clarify · p3 · 2026-12-15 1605 · ref d41e9a0b33` |
| Study guide | `Study · Biology · Guide · Cell transport · 2026-12-15 · ref 7c3b1e90fa` |
| Marking guide | `Study · Physics · Marking guide · Kinematics · 2026-12-15 · ref 2e8d4471b0` |
| Template | `Template · Maths working · right column` (page footer: `tpl3-maths-working-1a2b3c4d/p1`) |
| Annotated copy (proposed) | `Annotated copy · p3 · 2026-12-15 1432 · ref 5d0c3e7a18` |
All values above are synthetic examples, not real digests.

## 4. Reconciliation as the user sees it
- "Sent" only after the bridge's own confirmation; "Check needed" when uncertain; the user is asked to look for the title.
- Two similar titles: "Look for the one ending in ref 0b7e55c1d9."
- A document renamed by the user on the tablet can no longer be matched; the PC says "We could not find it by its title. If you
  renamed it, choose I can see it." — never re-sending automatically.
