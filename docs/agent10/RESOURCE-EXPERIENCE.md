# Resource experience (UX10.3 · section N)

Status: **proposed wording and presentation** for the owner-decided resource protocol (Agent 8,
`benchmarks/agent8/lib/resourceGuard.ts`, RESOURCE-EVALUATION-PROTOCOL §8, reviewed at `c3641a2`), coordinated with
Agents 1, 2 and 7. Replaces the 1,000/500 MB figures of UX10.2 (correction C-22). Prototype:
`prototypes/agent10/companion/resources.html`.

## 1. Rules expressed (not changed here)
1. At least **300 MB** of available memory before general testing or processing starts.
2. **30 seconds** of stable observation before a heavy operation starts.
3. **Immediate stop** below 300 MB or on instability.
4. Heavy operations run **one at a time**; **one model** loaded at a time.
5. **No automatic retries** after a resource failure; a retry is an explicit owner action.
6. Workloads may need more than 300 MB; a model run needs its own measured requirement and an owner authorization
   ("the general 300 MB rule is not evidence that any model fits").

## 2. Messages (pattern: what happened → what was not done → what you can do)
| Situation | PC headline (state word) | Body |
|---|---|---|
| Checking before start | Waiting | "Checking that there is enough free memory (at least 300 MB, steady for 30 seconds). Nothing has started." |
| Waiting for resources | Waiting | "Not enough free memory to start: 240 MB free, 300 MB needed. Nothing has started. Close other programs, then choose Check again." |
| Recognition unavailable | Not done | "Handwriting recognition could not start because there was not enough free memory. Your question was not read. Nothing was sent." |
| Model unavailable | Not done | "The local AI model could not be loaded. Explanations cannot be written now. Nothing was sent." |
| Processing stopped | Not done | "Work on page 3 was stopped because free memory fell below 300 MB. Nothing was sent, and it will not be retried on its own." |
| Deferred processing | Waiting | "Page 3 is waiting until there is enough free memory. It will start only when you choose Try now." (deferral never becomes an automatic retry) |
| Owner-required retry | Needs your attention | "Try page 3 again? Free memory is now 820 MB (steady for 30 seconds)." Buttons: Try again · Not now |
| Higher requirement | Waiting | "This task needs about 900 MB free; 420 MB is free now." (only with a measured figure) |
| Instability | Not done | "Free memory was changing too much to start safely. Nothing has started." |
Never: a countdown that implies automatic restart, "retrying…", a silently smaller model, a percentage of "system health", or
a claim that a model fits because 300 MB is free.

## 3. Calculations-only response (proposal, not approved)
When the model is unavailable but the deterministic engine could answer a calculation, an **optional** response could contain
only engine-verified calculations, labelled "Calculation only: the AI explanation was not available". It stays a
**proposal** (OD-N1) and in every case:
- needs a valid ANSWER under an unlocked state — it never bypasses authorization;
- respects tutoring and hint modes (no answer in hints-only mode) and exam locks;
- runs only after the resource checks pass (the engine is lighter but is still a heavy-operation slot);
- is never sent automatically after a resource stop; the owner chooses "Send a calculation-only answer" per request.

## 4. Where it appears
PC Resources page (free memory, last check, what is running, the queue of waiting pages with Try now); Activity rows
(waiting / stopped); setup step 9–11 states (ONBOARDING-UX §2). The tablet shows nothing: a stopped request produces no
document.

## 5. Owner decisions
- **OD-N1** calculations-only fallback (proposal above).
- **OD-N2** whether the Resources page shows the measured free-memory number or only words (Agent 10 recommends both).
