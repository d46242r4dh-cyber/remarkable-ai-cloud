# reMarkable AI Bridge: Specification (sanitized cloud edition)

**Status:** Authoritative for cloud development · **Created:** 2026-12-13

This is a sanitized restatement of the owner's private master specification and technical plan, with all approved decisions applied. The originals are kept private and are not part of this repository. Requirements may not be changed silently. Any change needs explicit owner approval.

## 1. Environment

| Item | Value |
|---|---|
| Host | Windows 11 PC with limited memory (about 8 GB RAM); one test worker, sequential heavy work |
| Tablet | reMarkable 2, reached only over its USB web interface (`http://10.11.99.1`) |
| Runtime | Node.js 26 or later, built-in TypeScript type stripping (erasable syntax only), **no npm dependencies** unless approved |
| Local AI | Ollama (`localhost:11434`), one model loaded at a time; a small local model is being evaluated, not assumed |

## 2. Vision

Transform the reMarkable 2 into an intelligent academic and productivity assistant while preserving its normal distraction-free notebook experience.
- The user writes naturally and deliberately activates AI assistance.
- Responses are based on handwriting, surrounding notes, equations, diagrams and academic context.
- The system must understand what the user is working on, not act as a mere calculator or basic chatbot.

**Academic priorities:** mathematics, physics, biology (including Biology 12), general studying, note-taking and exam preparation.

Ambitions are never reduced because of hardware limitations. Development is incremental, with a lightweight, modular architecture.

## 3. Permanent features

All 30 features are permanent and stay in the roadmap. None may be silently removed, simplified or abandoned. Full requirement text, feasibility and stage mapping: [FEATURES.md](FEATURES.md).

| Group | Features |
|---|---|
| General AI | F01 Handwritten AI chatbot · F02 Note summarization · F03 Study guide generation · F04 Mathematical explanations · F05 Practice exam generation · F06 Intelligent notebook search · F07 AI-generated templates · F08 Wireless connectivity · F09 Command hub integration · F10 Personal assistant integration · F11 Knowledge base integration |
| Smart Math | F12 Equals-sign detection · F13 Mathematical graphing · F14 Handwritten variables · F15 Live inline answers · F16 Automatic recalculation · F17 Context-aware question understanding · F18 Automatic subject recognition · F19 Mathematical error detection · F20 Step-by-step work verification · F21 Adaptive AI tutor |
| Smart Physics | F22 Physics problem solving · F23 Units and dimensional analysis · F24 Scientific diagrams |
| Biology and learning | F25 Biology AI assistant · F26 Multiple study modes · F27 Learning memory · F28 Targeted practice · F29 Flashcard generation · F30 Curriculum and class-note awareness |

Temporary implementation methods (for example response PDFs in place of native inline answers) are always labelled as interim. The final product vision stays on record.

## 4. AI activation system

The AI is **inactive by default**. The tablet behaves as a normal notebook unless help is deliberately requested:
- no unsolicited answers, interruptions, automatic corrections or responses while writing normally;
- no automatic solving by default.

### 4.1 Commands

| Command | Behaviour |
|---|---|
| `ANSWER` | Primary activation; uppercase, on its own line. The system identifies the question or work, gathers context, determines the subject, selects a strategy and generates **one** response, then returns to inactive mode. The command is consumed logically and never triggers again. Original handwriting is never erased |
| `LOCK AI` | Completely disables AI assistance: no responses, no solving, no background analysis, no cloud requests, and no handwriting processing beyond what the permitted unlock mechanism strictly needs. Persists across restarts |
| `UNLOCK AI` | Restores **manual** activation only. It never generates an answer and never enables continuous assistance. It is recognized **only** in the dedicated **AI Control** notebook |

### 4.2 Lock authority

- **PC-side lock and unlock controls are authoritative** and work without handwriting recognition.
- Handwritten `LOCK AI` is honoured while unlocked.
- Handwritten `UNLOCK AI` is honoured only in the AI Control notebook. Nothing else is exported or read while locked.
- Optional exam lock mode: handwriting cannot lift the lock during a scheduled period.
- Optional backup activation mechanisms exist but are **disabled by default**.

### 4.3 Safeguards and precedence

- Uppercase commands on their own line only. Conservative confidence thresholds; **fail closed** (uncertain means nothing happens).
- Exactly one response per newly recognized command. Persistent ledger; processed commands never re-trigger. Single request mutex.
- **Lock state and activation detection take precedence over answer generation.** If a lock and an `ANSWER` are in the same batch, the lock wins.
- A missing or corrupt lock state means **locked**.
- Automatic equals-sign assistance (F12 automatic) and automatic recalculation (F16) are optional, **disabled by default**, and never enabled without explicit approval.

## 5. Default preferences

Study mode Adaptive · Answer detail Adaptive · Mistake correction Hints first · Activation Manual. See [PREFERENCES.md](PREFERENCES.md).

## 6. AI architecture

- **Core:** Node.js and TypeScript; command line first.
- **Optional Python helper:** short-lived subprocess only (recognition, document parsing, symbolic maths). Not installed; needs approval.
- **Storage:** SQLite where appropriate, when approved. Private data lives **outside the repository** (see [SECURITY.md](SECURITY.md) §4).
- **Local AI:** Ollama, one model at a time.
- **Handwriting recognition:** a separate, swappable component. Printed-text OCR is not assumed sufficient for handwritten mathematics.
- **Mathematics:** deterministic processing first. The language model never produces a final number the engine has not checked.
- **Response delivery:** PDF response documents (interim). **Native inline answers remain a permanent long-term goal.**
- **Cloud AI:**
  - disabled by default; no paid services authorized;
  - permission before **every** cloud request, showing exactly what would be sent;
  - never a silent fallback;
  - credentials never committed.
- **reMarkable Connect:** not required. Development proceeds without it; any recurring cost needs approval.

## 7. Tablet connectivity

- **Verified manually:**
  - USB connectivity;
  - the USB web interface at `http://10.11.99.1`;
  - `GET /documents/` returns JSON metadata;
  - manual download and PDF import work;
  - imported PDFs can be annotated but are not editable like native handwriting.
- **Not verified:** programmatic upload, reliable automated export, native handwriting extraction, real-time detection, native inline insertion, wireless connectivity. Undocumented endpoints are treated as potentially unstable.
- **Order:** USB → listing → safe export → safe PDF upload → recognition → manual activation → response generation → wireless → native integration research.
- **Approvals:**
  - Only Agent 1 (local) ever talks to the tablet.
  - SSH and any unofficial modification need separate explicit approval.

## 8. Document safety

- Never overwrite or delete user notebooks; never modify handwriting without approval.
- AI output goes into separate new documents.
- Duplicate uploads are prevented, interrupted transfers handled safely, and generated documents validated before upload.
- Persistent request tracking survives crashes.
- Initial physical tests use only a designated test notebook and a dedicated test folder.

## 9. Privacy and security

- Privacy by design and local first, with minimal data collection.
- No unsolicited network requests, no unauthorized cloud processing, no hardcoded credentials, no secrets in Git.
- Notebook content is **untrusted input**: it can never execute commands, modify files or trigger unrelated actions.
- Academic integrity and exam rules are respected.
- Details and agent rules: [SECURITY.md](SECURITY.md).

## 10. User experience

Natural, unobtrusive, fast, reliable, distraction-free and silent until deliberately activated. Long term, responses appear near the relevant handwriting; initially, separate response PDFs, labelled as interim.

## 11. Other local projects

The owner has other local projects. Future integrations (F09-F11) are modular, local-only and separately approved. This repository never accesses them.

## 12. Quality

- Every batch has measurable acceptance criteria.
- It tests normal behaviour, failures, privacy safeguards, accidental activation and duplicate prevention.
- Never claim a feature works without evidence. Distinguish automated tests, manual tests, assumptions and unverified capabilities.
