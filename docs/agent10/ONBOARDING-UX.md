# First use and onboarding (UX10.3 · section D)

Status: **proposed**. Onboarding happens almost entirely on the **PC companion** (the authoritative surface); the tablet side
is the user creating notebooks and writing. Prototype: `prototypes/agent10/companion/setup.html` (14 steps and 6 states,
static) and `prototypes/agent10/tablet/G02-start-here.svg` (the one-page "Start here" document).

Honesty rule for every step: a step says **what this setup checked**, never more. Capabilities that so far exist only in
synthetic tests (B3 upload, page-structure checks on real pages, recognition quality) are never described as "working on
your tablet" until Agent 1 and the owner record a physical result. Where a step depends on such a capability, the step
carries the plain note "This part has not yet been tested on a real tablet" until that changes (OD-D1).

## 1. The 14 steps

| # | Step | Surface | The user does | The companion says (main line) | Checked by the step | Depends on |
|---|---|---|---|---|---|---|
| 1 | Welcome | PC | Reads one screen | "The AI Bridge reads notebooks you choose and puts its answers in new documents. It never changes your notes." | — | — |
| 2 | Connection preparation | PC | Reads the checklist: USB cable, tablet awake, USB web interface on in the tablet's storage settings | "Before you connect: …" (3 items) | — | — |
| 3 | USB connection | PC + tablet | Plugs in | "Looking for your tablet over USB…" → "Tablet found over USB." | The USB route answers | Agent 1 B1 [Ph, one folder listing] |
| 4 | Device availability | PC | Waits | "Your tablet's documents can be listed." / "Listing worked, but this version has not been tested with the bridge." | Listing succeeds; firmware version shown | Agent 1 [V/Ph limited] |
| 5 | Notebook selection | PC + tablet | Creates `AI Bridge` folder and `AI Control` notebook on the tablet; ticks notebooks the AI may read | "Choose the notebooks the AI may read. It cannot see the others." | Allow-list saved | Agent 1 export [Ph one page] |
| 6 | Privacy explanation | PC | Reads; ticks "I understand" | "Everything runs on this computer. Your pages are not sent anywhere else. Learning memory is off until you turn it on." | — | Agent 6 policy |
| 7 | Activation explanation | PC | Reads the ANSWER rules with a picture | "Nothing happens until you write ANSWER on its own line under a question." | — | Agent 2 [V] |
| 8 | Lock explanation | PC | Reads LOCK / UNLOCK / exam lock; locks once from the PC to see it | "You can stop the AI at any time: on this PC, or by writing LOCK AI on its own line in a notebook it reads." (commands inside printed documents follow ACTIVATION-SECURITY-UX §5) | A PC lock and unlock round trip. The AI starts **locked** on a fresh install (absent lock record = locked, C-29); this step ends with the owner's first explicit unlock | Agent 6 [V] |
| 9 | First handwritten question | tablet | Writes a short question + ANSWER in a chosen notebook | PC: "Waiting for a new page… (we look every 15 seconds or longer)" → "Found a question on page 1." | New page detected, baseline taken | Agent 1/2 [U physical] |
| 10 | Recognition review | PC | Sees the question as read; confirms or rewrites | "This is how we read your question. Is it right?" | Owner confirmation | Agent 8 [S] |
| 11 | First generated response | tablet | Opens `AI Responses/` | PC: "A response was sent: AI · Chat · Answer · p1 · …" → "Did it arrive?" | Delivery outcome reported by the user | Agent 1 B3 [U] |
| 12 | Study-mode selection | PC | Picks a default mode (Agent 4 names) | "How should the AI help by default? You can change this for each question." | Setting saved | Agent 4 [V] |
| 13 | Optional learning memory | PC | Chooses Off (default) or On | "Learning memory is off. Turn it on to get study suggestions based on your past questions." | Setting saved | Agent 4, Agent 6 |
| 14 | Troubleshooting | PC | Reads; may run checks | "If something does not work: …" (§3) | — | — |

Rules: steps 1–8 complete before any question is read; step 9 cannot start while the AI is locked; steps 12–13 can be
skipped ("Decide later" keeps the safe default: Adaptive help, memory off); any step can be revisited from Help.
No step shows a progress score, percentage of "setup quality", celebration or streak.

## 2. States during onboarding

| State | When | What the companion shows | What it never shows |
|---|---|---|---|
| **Disconnected** | No USB route at step 3, or lost later | "Tablet not connected. Connect it with the USB cable and make sure it is awake. Nothing has been read." | "Connected", a spinner without words |
| **Locked** | AI locked (by user, exam lock, restore) at step 9 | "The AI is locked, so it will not read questions. Unlock it on this PC to continue setup." | A prompt to write UNLOCK during an exam lock |
| **Unavailable** | Listing fails, device busy, export refused | "The tablet answered, but its documents could not be listed. Try again after unlocking the tablet screen." | Automatic repeated retries |
| **Unsupported** | Untested firmware, device model, missing USB web interface | "This tablet version has not been tested with the bridge. You can continue, but some steps may not work." (owner choice: continue or stop) — or for a known-incompatible case: "This tablet cannot be used with the bridge: …" | "Compatible", "Supported" without a test record |
| **Insufficient resources** | Less than 300 MB free memory, or unstable, during step 9–11 (RESOURCE-EXPERIENCE) | "Not enough free memory to read handwriting safely. Close other programs; the bridge will not retry on its own. Check again" | Automatic retry; a smaller model being swapped in silently |
| **Model unavailable** | No local model configured or allowed | "The local AI model is not available, so questions cannot be answered yet. Setup is saved." | Cloud fallback |

## 3. Troubleshooting page (step 14)
One question per row, each with a single action and the check that proves it:
- "My tablet is not found" → cable, awake, USB web interface setting → "Check again".
- "My question was not picked up" → ANSWER on its own line, in capitals, below the question, in an allowed notebook, AI unlocked.
- "No answer appeared" → open PC Activity: it says *Working*, *Waiting*, *Not done* (with reason) or *Sent — please check*.
- "An answer is wrong or read wrongly" → Review page; rewrite the line and write ANSWER again.
- "I want to stop everything" → Lock AI on the PC (always works; does not need the tablet).
- "After restoring a backup the AI is locked" → expected; unlock on the PC when you are sure (ACTIVATION-SECURITY-UX §3.10).

## 4. Owner decisions
- **OD-D1** Wording of the "not yet tested on a real tablet" note and when it may be removed (needs Agent 1 results).
- **OD-D2** Whether step 9 uses a supplied printed exercise ("Write: What is 12 × 3?") or a question of the user's choice.
  Agent 10 recommends a supplied exercise: it gives a known expected reading for step 10 without using real notes.
