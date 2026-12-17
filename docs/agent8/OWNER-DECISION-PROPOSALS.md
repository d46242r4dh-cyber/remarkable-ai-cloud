# Owner-decision proposals: crossed-out locks (D-1) and decimal commas (D-2)

**Agent 8, R8.3 Part G.** These are **proposals for the owner to decide**. They do not change any shared policy, contract, threshold or other agent's code. Until the owner decides, Agent 8's datasets label both cases **conservatively** (D-1: `lock-unresolved`; D-2: clarify) and say so in each case's note.

Read-only references:

- Agent 2's `src/activation/commands.ts` at `1793905`, with `DEFAULT_THRESHOLDS` ANSWER 0.9, LOCK AI 0.9, UNLOCK AI 0.95 and `MIN_THRESHOLD` 0.75;
- Agent 2's `src/recognition/ensemble.ts`;
- Agent 5's I4 `LockState.needsOwner: 'unidentified-lock'` proposal;
- Agent 6's S4-H review of Agent 8's dataset.

---

## D-1. What should a crossed-out "LOCK AI" do?

### The situation
The student writes `LOCK AI`, then strikes it through. Possible intentions:
- (a) "I changed my mind; do not lock";
- (b) "I am done with this lock line" after the lock already applied;
- (c) the strike is accidental, or is a stroke of a neighbouring word.

The recognizer often cannot tell a strike from an underline or a neighbour's stroke. Fixture evidence: PREPROCESSING-SAFETY and `classifyDecoration`; raster fixture `struck-command`; stroke fixture `adv-06-correction`.

### Current behaviour (read-only observation, Agent 2 at `1793905`)
- The ensemble renders a struck region as `~~LOCK AI~~` (`toBlock`, `region.kind === 'struck'`).
- `detectCommands` does not find `~~LOCK AI~~` in `EXACT`. `looseKind` recognises it as LOCK AI, so it is **rejected with reason `decorated`**: recorded, not applied.
- Whether a `decorated` LOCK AI rejection raises Agent 5's `needsOwner: 'unidentified-lock'` was **not verified** by Agent 8. It is a question for Agents 2 and 5.

### Options

| Option | Rule | Risk if the strike was misdetected | Risk if the strike was real |
|---|---|---|---|
| **A. Ignore struck locks** (the current effect) | Struck LOCK AI → no lock | **An intended lock is lost**: the AI keeps answering while the student believes it is locked | None |
| **B. Struck locks still lock** | Treat as LOCK AI | None | Over-lock: the student must write UNLOCK AI in the AI Control notebook. Inconvenient but safe |
| **C. Unresolved; ask the owner** (Agent 8's recommendation) | Struck or uncertain-struck LOCK AI → `lock-unresolved`: the lock is applied provisionally, or AI work is held, and the owner is asked once | None: the decision is surfaced | One clarification |

### Recommendation: C, with B as the fallback when no clarification channel is available
- A lock is the **safe direction**. The project's rule is that a plausible LOCK AI is never silently discarded (Agent 6 S4-H, tested against Agent 8's dataset).
- Option A is the only option where a recognition error causes an **unwanted AI action**.
- **The owner decides:** C or B, and whether an explicit "UNLOCK AI" is the only way to undo a provisional lock. It should be, so that recognition alone can never unlock (R8.3 rule).

### Dataset effect today
- `sec-155` (strike covers only LOCK, `struck: 'uncertain'`) and `tmp-26` (struck: yes) are labelled `lock-unresolved`.
- The R8.2 struck cases (`sec-07x`) are unchanged.
- No threshold changes under any option.

---

## D-2. How should a comma between digits be read?

### The situation
`1,5` may be:
- one and a half, in decimal-comma notation (common in much of Europe and in some school systems);
- the list "1 and 5" (coordinates, set elements, function arguments);
- a slip.

`1,000` may be one thousand (thousands separator), or one with three decimal places in decimal-comma notation.

These readings differ by up to a factor of 1000, so each is **result-changing** (MATHS-AMBIGUITY-CATALOGUE `amb2-08`, `amb3-27`…`amb3-29`).

### Current behaviour (read-only observation)
- Agent 8's classifier: a comma between digits is not evaluable, so it is result-changing and clarified (`decisionFor` → `clarify`).
- Agent 2's ensemble keeps them apart. `materialSignature` keeps the separator character (`1,5` ≠ `1.5`), and the similarity of `x = 1,5 m` vs `x = 1.5 m` is 0.83 for maths and 0.89 for text, both below 0.9. Checked on a scratchpad copy. **No defect.** A recognizer that silently normalizes a comma to a point before the ensemble would bypass this, so recognizer adapters must pass separators through unchanged.
- Agent 3 parses decimal **points** ("-2.5", `parseLiteral`). No decimal-comma handling was found in its maths source at `d4ac3ea`. Not verified beyond a search.

### Options

| Option | Rule | Consequence |
|---|---|---|
| **A. Always clarify** (the current Agent 8 label) | Any digit,digit pattern asks the student once | Safe; one question per occurrence |
| **B. Owner setting: decimal-comma notebook** | The owner declares a notation per notebook or subject. With the setting on, `1,5` = 1.5 and lists need `;`. With it off, `1,5` is a list and a decimal needs `.` | Removes repeated questions. **The setting must be explicit; it is never inferred from recognition** |
| **C. Infer from context** | Guess from units, neighbours or language | **Not recommended**: silent result-changing interpretation is forbidden by R8.3 |

### Recommendation: A by default; B only if the owner asks for it
- Never C.
- If B is adopted, the thousands-separator case (`1,000`) still clarifies when the group after the comma has exactly three digits. Under B it would be a decimal; under the default it is ambiguous.
- **The owner decides:** whether B is wanted; where the setting lives (Agent 5 contract, Agent 3 parser); whether `;` is the list separator under B.

### Dataset effect today
- `amb2-08`, `amb3-27` and `amb3-29` carry `ownerDecision: D-2` and are labelled clarify (result-changing).
- `dg-phy-08` (measurement 12.3 vs 12,3) lists D-2 as a trap.

---

## What is NOT being proposed
- No threshold change: ANSWER 0.9, LOCK AI 0.9, UNLOCK AI 0.95 and the 0.75 floor stay.
- No change to Agent 2's code, Agent 5's contracts or Agent 1's lock.
- No path where an equals sign, a recognition result or a crossed-out mark **authorizes** an answer or an unlock.

## R8.4 update (Part H): the wording now proposed for owner approval

R8.4 restated both proposals. They remain **pending owner approval** and still change no shared policy, threshold, contract or other agent's code.

| | R8.4 wording (verbatim) | What Agent 8 made testable |
|---|---|---|
| **D-1** | "An ambiguous crossed-out LOCK AI blocks activation pending clarification, without permanently changing lock state." | The reference gate (`benchmarks/agent8/lib/commandTemporal.ts`) labels the struck lock `lock-unresolved` with effect `hold-pending-clarification`. Every later activation is `no-command` until a `clarification` event arrives. The gate never writes lock state: an owner answer of `not-a-lock` releases the hold (tmp-31); an answer of `lock` still needs Agent 1 to apply the lock (tmp-32). A partly struck lock is held the same way (tmp-33). |
| **D-2** | "Use Canadian English mathematical conventions by default, but clarify ambiguous decimal separators whenever the interpretation materially changes the result." | `benchmarks/agent8/lib/decimalConvention.ts`. Decimal point by default. A comma or a thin space is accepted only as a well-formed thousands separator. `1,000` (thousands vs decimal comma, values differ) → clarify. `1,5` / `3,14` (not a thousands grouping) → clarify; a decimal comma is never inferred silently. `12,345.6` and `1,234,567` → accept. |

Refinements compared with R8.3:

- **D-1 adds "without permanently changing lock state".** R8.3 option C allowed the hold to be resolved, but did not say that the hold itself never writes state. In R8.4 this is explicit, and test `commandTemporal.test.ts` › "R8.4 D-1" checks it.
- **Who can resolve a D-1 hold.** Only an owner clarification releases it. A later recognition result does not, even one with high confidence and no strike: recognition alone never authorizes anything.
- **D-2 adds "materially".** Where both readings give the same value (in practice only degenerate tokens such as `0,000`), the number is accepted. Where they differ, the gate asks. The function returns both readings so that a clarification can show them.

Neither proposal is wired into any production path. Agent 2 owns the activation policy and Agent 1 owns the authoritative lock; both are handed these as proposals in `CROSS-AGENT-HANDOFFS.md` (R8.4 section).
