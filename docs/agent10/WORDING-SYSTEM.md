# User-facing wording system (UX10.2 · section B)

**Owner:** Agent 10 (wording) · **Status:** Proposed copy deck. Behaviour is owned by Agents 1, 2, 4 and 6; this file only gives the words. Where another agent has asked Agent 10 for wording, the request is cited (Agent 5 OD-4, Agent 7 P7.2, Agent 8, Agent 9, Agent 11).

## 1. Rules for every sentence

1. **Pattern:** *what happened* → *what was not done* → *what you can do* (on paper or on the PC). Omit a part only when it is empty.
2. **Never more permissive than established.** If a state is not confirmed, say the stricter state and add "(not confirmed)". Never say "ready", "unlocked" or "sent" unless that state is established.
3. **No internals:** no identifiers, request keys, file paths, model names on the tablet, confidence numbers, ledger or journal state names, error codes, stack traces. Model names are allowed only in the PC companion's *Local AI* row.
4. **One word per concept** (glossary in ACCESSIBILITY-STANDARDS §8, extended in §5 below).
5. **Plain verbs, second person, short sentences** (≤ 20 words). No exclamation marks. No praise inflation.
6. **Paper actions are quoted exactly as the user should write them**: write ANSWER on a new line; write "next hint" above a new ANSWER.
7. **Verification claims are exact:** say "verified" only for an engine-verified result whose check passed (Agent 2 evidence kinds). Never use ✓/✗ alone — they currently render as "?" (finding F-R1). Use the words **"Check passed"** and **"Check failed"**.

Surfaces: **T** = tablet document (response PDF), **PC** = PC companion, **S** = reference/setup sheet.

## 2. Copy deck

### 2.1 AI activation
| Situation | Surface | Wording |
|---|---|---|
| Ready (established: unlocked, tablet connected, notebooks checked) | PC | **Ready.** Write ANSWER under a question on your tablet. |
| Ready but tablet not checked yet | PC | Waiting for the next tablet check (every 15 seconds or longer). |
| ANSWER found, working | PC | Working on your question from page 3: reading your handwriting. → …: answering. → …: preparing the document. → …: delivering. |
| Delivered | PC | Delivered to AI Responses: "AI · Math · Solution · p3 · 14:32". |
| Delivered | T (meta line) | Response to page 3 · 15 Dec 2026, 14:32 |
| ANSWER ignored (rotated or unusual page size; Agent 8) | PC | ANSWER on page 4 was not used: the page is rotated or an unusual size, so it can't be read safely. Rewrite the question on a normal page. |
| ANSWER ignored (old command after unlock) | PC | ANSWER on page 2 was written while AI help was locked, so it won't be answered. Write a new ANSWER to ask again. |
| How to activate | S | Write your question. On a new line underneath, write ANSWER in capital letters. One ANSWER gives one response. |

### 2.2 AI locking
| Situation | Surface | Wording |
|---|---|---|
| Locked by handwriting | PC | **AI help is locked.** Locked by LOCK AI in a notebook at 10:02. Nothing is read except your AI Control notebook. |
| Locked on PC | PC | **AI help is locked.** Locked on this PC at 09:10. Only this PC can unlock it. |
| Lock state unknown / damaged | PC | **AI help is locked (status could not be confirmed).** For safety, nothing is read. Unlock on this PC to continue. |
| Possible LOCK AI (OD-4 `unresolved-lock`; Agent 5 asks Agent 10 for wording) | PC | **AI help is locked.** A possible LOCK AI was found on page 4. AI help stays locked until you write UNLOCK AI in your AI Control notebook or unlock it on this PC. |
| Lock button | PC | Lock AI help (takes effect at once) |
| Lock explanation | S | LOCK AI turns AI help off. Nothing appears on the tablet. Check the PC: the PC lock is always in charge. |

### 2.3 AI unlocking
| Situation | Surface | Wording |
|---|---|---|
| Confirm (PC) | PC | Unlock AI help? ANSWER will work again for new questions. Questions written while locked will not be answered. [Cancel] [Unlock] |
| In progress | PC | Unlocking: checking your notebooks so that old ANSWER lines are not answered (3 of 7). AI help stays locked until this finishes. |
| Done | PC | **Ready.** AI help is unlocked (manual: only ANSWER starts a response). |
| Check incomplete | PC | Unlocking is not finished: 2 pages could not be read. AI help stays locked for those notebooks. Reconnect the tablet and try again. |
| Handwritten UNLOCK refused (wrong notebook) | PC | UNLOCK AI was found outside your AI Control notebook, so it was ignored. |
| Refused (PC lock or exam lock) | PC | UNLOCK AI can't lift a lock set on this PC or an exam lock. Unlock here instead. / The exam lock ends at 11:30. |
| Explanation | S | UNLOCK AI works only in your AI Control notebook. It never answers anything. |

### 2.4 Exam lock
| Situation | Surface | Wording |
|---|---|---|
| Active | PC | **Exam lock until 11:30** (Biology test). AI help is off. Handwriting can't end it; only this PC can, after the end time. |
| Scheduling | PC | Exam lock from 09:00 to 11:30. During this time nothing is read, answered, delivered or recorded. |
| Held response | PC | Held: prepared before the exam lock. It will not be delivered. Ask again after the exam if you still need it. |
| After expiry | PC | The exam lock has ended. AI help is still locked: unlock on this PC when you are ready. |

### 2.5 Cancelled responses
| Situation | Surface | Wording |
|---|---|---|
| Lock during work | PC | Not answered: AI help was locked while this was being prepared. |
| Lock epoch changed before delivery | PC | Not delivered: AI help was locked and unlocked since this was prepared. Ask again if you still need it. |
| Took too long (180 s; Agent 7) | PC | Not answered: this took too long and was stopped. Nothing was sent to the tablet. Try a shorter question. |
| User cancelled on PC | PC | Cancelled on this PC. Nothing was sent. |

### 2.6 Uncertain recognition
| Situation | Surface | Wording |
|---|---|---|
| Material uncertainty | T | We could not read part of your question reliably, so no answer was generated. Nothing was guessed. |
| Location | T | Line 2, after the equals sign: this could be 5 or s. |
| Readings, not answers (Agent 8) | T | Did you mean (1) 5 = x² − 4 (2) s = x² − 4 |
| Reply | T | Rewrite line 2 clearly, then write ANSWER on a new line. Or write "I meant (1)" and then ANSWER. |
| Minor uncertain word (answered) | T | One word was hard to read: "osmosis". If that's wrong, rewrite it and write ANSWER again. |
| Diagram detected (Agent 8) | T | Your drawing was noticed but can't be read yet. Its labels are shown as text. Describe the drawing in words if it matters. |
| Part of page unread (coverage) | T | Part of your page could not be read (bottom right). The answer uses only the parts shown above. |

### 2.7 Missing information
| T | **More information needed.** To find the force, the mass of the cart is needed. Add it (for example "m = 2 kg") above a new ANSWER. |
|---|---|
| T (partial) | Part (a) is answered below. Part (b) needs the mass, which isn't in your notes. |

### 2.8 Conflicting information
| T | Your notes give two values for m: 2 kg (page 2) and 3 kg (this page). Which one should be used? Write "use m = 3 kg" above a new ANSWER. |
|---|---|
| T (course material vs AI) | Your course material and the general explanation differ here. The course material is shown first. |
| T (sources disagree, linked notebooks) | Your linked notes disagree: [1] says 37 °C, [2] says 36.5 °C. Check which is right. |

### 2.9 Unsupported questions
| T | **Not supported yet.** Integrals of this kind can't be calculated yet. I can integrate polynomial terms and the standard functions in the basic table. |
|---|---|
| T (refusal) | I can't help with medical advice or laboratory procedures. Ask a teacher or a qualified person. |
| T (no result) | No result: nothing was calculated or invented. |

### 2.10 Calculation errors (in the student's work)
| T | Steps 1–2: check passed. Step 3: check failed: when you expanded 2(x + 3), only the x was multiplied. |
|---|---|
| T (hints first) | There is a mistake in step 3. Look at how the bracket was expanded. (The correction is held back: write "show the correction" above a new ANSWER.) |
| T (unparseable line) | Step 4: not checked (this line couldn't be read as maths). |

### 2.11 Failed verification (the system's own check)
| T (label) | **Check failed: this result is not confirmed.** |
|---|---|
| T (body) | The calculator's own check did not pass, so this result may be wrong. Don't rely on it. |
| PC | One response included a result whose check failed. It was labelled "not confirmed". |
| Never | "Verified" next to a failed or skipped check; a ✓ symbol alone. |

### 2.12 Approximate answers
| T | about 11.5 m (rounded to 3 significant figures) |
|---|---|
| T (label suffix) | · includes rounded or approximate values |
| T (radian/degree assumption) | Assumed degrees, because the question uses 30°. If you meant radians, write "in radians" above a new ANSWER. |

### 2.13 Curated academic knowledge
| T (label) | Curated reference: written for this project, not AI-generated, not your course material, not checked by a teacher. |
|---|---|
| Never | "teacher-approved", "curriculum-aligned", "official". |

### 2.14 Connection problems
| PC | **Tablet not connected.** Questions you write now are picked up when you reconnect by USB. *(Only if Agent 1 confirms catch-up; otherwise:)* Reconnect by USB, then write ANSWER again for any question asked while disconnected. |
|---|---|
| PC (cable connected, web interface off) | The tablet is connected but its USB web interface is off. Turn it on in Settings → Storage. |
| PC (route check failed) | The tablet connection couldn't be confirmed as a direct USB link, so nothing was read. Reconnect the cable directly to this PC. |

### 2.15 Storage problems
| PC (nearly full) | Storage for the bridge is nearly full (930 MB of 1 GB). Remove delivered responses you don't need. |
|---|---|
| PC (full) | Storage is full, so new questions can't be prepared. Nothing was lost. Free space, then ask again. |
| PC (folder not set up) | The bridge's private data folder isn't set up yet. Follow the setup steps; the bridge never creates it by itself. |
| PC (low memory; Agent 1/7) | Low memory: 620 MB free. Answers wait until more memory is free. |

### 2.16 Local model unavailable
| PC | Local AI is not running. Calculations still work; written explanations wait. |
|---|---|
| T (engine-only answer; Agent 7 asks Agent 10) | The local AI was too slow on this computer, so this answer contains calculations only, without a written explanation. |
| PC (cloud) | Cloud AI is off. The bridge never sends your writing anywhere without asking you first. |

### 2.17 Response delivery failures
| PC (definite, will retry) | Couldn't deliver yet: the tablet didn't accept the document. It will try again when the tablet is connected (attempt 2 of 3). |
|---|---|
| PC (gave up) | Not delivered after 3 attempts. Nothing was sent twice. Ask again on the tablet. |
| PC (stored copy damaged; Agent 5 `needs-owner`) | The saved copy of this response is damaged, so it won't be sent. Ask again on the tablet. |

### 2.18 Ambiguous delivery
| PC | **Check needed: did it arrive?** Look in AI Responses on your tablet for "AI · Math · Solution · p3 · 14:32". [It is there] [It is not there] |
|---|---|
| PC (after "It is not there") | Send it again? If the first copy did arrive, you will have two copies. [Cancel] [Send again] |
| PC (while locked) | Waiting: nothing is delivered while AI help is locked. |

### 2.19 Owner intervention (backlog; Agent 9)
| PC heading | Needs your attention (3) |
|---|---|
| PC item | Shown once per item with its age: "Waiting 2 days · Check needed: did it arrive?" — never repeated as new notices. |
| PC empty | Nothing needs your attention. |

### 2.20 Memory disabled
| PC | Learning memory is off. Nothing about your progress is saved. Answers still work. |
|---|---|
| T | Progress isn't available: learning memory is off. Turn it on in the PC companion if you want progress summaries. |
| PC (preferences) | Learning preferences can't be changed while learning memory is off. |

### 2.21 Memory deletion (wording approved by Agent 6 C-S3-3 and Agent 4)
| PC (scope) | Delete Biology learning memory? This removes from the app's storage: 12 topics, 5 recorded mistakes, 31 practice attempts. |
|---|---|
| PC (not affected) | Not affected: your notebooks; saved study materials (flashcards, guides, exams); copies made outside the app (backups, sync). |
| PC (permanence) | Deleted study data cannot be restored. |
| PC (done) | Biology learning memory was removed from the app's storage at 16:05. |
| Never | "securely erased", "permanently destroyed", "wiped". |
| PC (saved material) | Delete the "Cell transport" flashcard deck from this PC? The PDF already on your tablet stays until you delete it there. |
| PC (everything) | Delete everything the app has stored about your learning? This includes learning memory **and** saved study materials. Type DELETE to confirm. |

### 2.22 Backup restoration (Agent 6 C-S3-1)
| PC (restore detected) | **AI help is locked.** Your app data looks older than expected (perhaps restored from a backup). For safety, AI help was locked. Check the settings below, then unlock on this PC. |
|---|---|
| PC (guidance) | Restoring an old copy of the app's data can bring back an older setting. Learning data deleted later may also come back from a backup. |
| S (setup) | The app does not back up your learning data. If you make your own backups, they may keep copies of it. |

## 3. Status vocabulary (single source)

| Internal (any agent) | User word |
|---|---|
| detected / reserved | Question found |
| processing | Reading your handwriting → Answering |
| composed | Ready to deliver |
| delivery-pending | Delivering |
| delivery-unknown / uncertain | Check needed: did it arrive? |
| needs-owner | Needs your attention |
| delivered / confirmed / completed | Delivered |
| abandoned | Not answered (reason) |
| failed | Not delivered (reason) |
| superseded | Replaced by a newer response |
| unresolved-lock | Locked: possible LOCK AI found |

## 4. Mode names (Agent 4 `MODE_DISPLAY_NAMES`, adopted)

Adaptive help · Quick answer · Full explanation · Step by step · Tutor · Hints only · Check my work · Exam preparation. **"Exam preparation" is a study mode and never a lock;** the control is always called **"exam lock"**. (UX10.1 proposed "Exam practice"; Agent 4's name is adopted to keep one source.)

## 5. Glossary additions
| Use | Avoid |
|---|---|
| check passed / check failed | ✓ / ✗ alone, "verified" for unchecked results |
| curated reference | official, teacher-approved |
| annotated copy | edited page, overlay |
| generated (on annotated copies) | AI ink, overlay |
| linked notebook | shared, synced |
| removed from the app's storage | erased, wiped |
| AI help is locked | AI disabled, blocked |

## 6. Refresh after the late branch review (15 Dec 2026)

These rows **add to** §2. They answer asks raised in commits made after the section-A review (UX10.2-BRANCH-REVIEW-AND-CORRECTIONS §5). Where a row differs from §2, this section takes precedence.

| Situation | Surface | Wording | Source |
|---|---|---|---|
| Delete memory: not affected (adds "other tools") | PC | Not affected: your notebooks; saved study materials (flashcards, guides, exams); copies in backups or other tools you use. | Agent 6 S5 contract recommendation (its "bridge's storage" = "the app's storage" here; one product noun) |
| Delete all memory vs. delete materials | PC | "Delete all learning memory" never deletes saved study materials. Materials have their own, separately named actions ("Delete saved flashcards…"). The §2.21 "everything" action stays, but it names both parts and needs DELETE typed. | Agent 6 S5; Agent 4 `deleteAll` (difference recorded for Agents 4 and 6) |
| Per-course delete | PC | Delete Biology learning memory only? Other subjects are not affected. | Agent 6 S5 (per-course and per-session offered separately) |
| After a restore (T3) | PC | Restoring the whole data folder can bring back an older unlocked state. Lock AI help after any restore, then check the settings. | Agent 6 S5 T3 |
| Low memory, level 2 (smaller model used) | T label | Written by the smaller local model because this computer was short of memory. | Agent 7 P7.2 §6 (proposal) |
| Low memory, level 3 (no explanation) | T | Calculations only: the written explanation is unavailable because this computer was short of memory. Ask again later for the explanation. | Agent 7 P7.2 §6 (needs owner + Agent 2 approval) |
| Low memory, level 4 (deferred) | PC | Waiting for memory: the answer to page 4 will be made when this computer has enough free memory. Nothing was sent yet. | Agent 7 |
| Low memory, level 5 (error) | PC | Not answered: this computer did not have enough free memory. Close other programs, then ask again. | Agent 7 |
| Working precision (whole numbers) | T | Rounded to 3 significant figures as a working precision: some given whole numbers do not state their precision. | Agent 3 Batch 4 significant-figure policy (its wording, shortened) |
| Bare "sin 30" (radian default) | T | Assumed radians, because no unit was written. If you meant degrees, write "sin 30°" in a new question. Result not labelled verified. | Agent 3 Batch 4 / Agent 9 (R9-M07 closed); replaces the §2.12 degree-assumption example when no ° is written |
| Absolute value written with bars | T | Write abs( ) for absolute value: the bars |x| can't be read reliably yet. | Agent 3 Batch 4 (handwritten bars are refused) |
| Device title reference | (title) | Agent 2's device title adds `· ref <10 hex>` (fix S6-I08b). This is a visible technical identifier. Recommendation: keep it out of the visible title or, if it must stay, place it last and never in the page body. | Agent 2 P1e; §1 rule 3 (no internals) |
