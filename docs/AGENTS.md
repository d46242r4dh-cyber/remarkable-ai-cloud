# Agents, ownership and integration

**Status:** Approved (2026-12-13). The owner approves every merge to `main`.

## 1. Agents

| Agent | Where | Scope | Features |
|---|---|---|---|
| **1: Local device integration** (lead integrator) | Owner's PC; the only agent with tablet access | Physical communication, notebook discovery, PDF export, PDF upload, change detection, private storage, security gates, physical testing, final integration | Foundation for all; F08, F15 (delivery) |
| **2: Recognition and chatbot** | Cloud | Handwriting recognition, context recognition, `ANSWER`/`LOCK AI`/`UNLOCK AI` detection, chatbot, answer composition (response PDF) | F01, F17, F18, F02 (with 4), F06 |
| **3: Smart subjects** | Cloud | Mathematics (deterministic engine first), physics, biology | F04, F12-F16, F19, F20, F22-F25 |
| **4: Study** | Cloud | Study modes, adaptive tutoring, practice exams, flashcards, learning memory, curriculum awareness | F03, F05, F21, F26-F30 |

F07 (templates), F09-F11 (local integrations) and F16/F15 native research stay in the roadmap and are scheduled after B5.

Cloud agents never need the tablet, real notebook data or the owner's PC. They use synthetic inputs and `tests/mocks/`.

## 2. File ownership

An agent edits only its own paths. Anything else goes through an issue or pull request to its owner.

| Owner | Paths |
|---|---|
| 1 | `src/device/`, `src/safety/`, `src/storage/`, `src/export/`, `src/experiment/`, `src/cli/`, `src/output/upload/`, `src/pipeline/`, `src/contracts/` (integrator), `tests/mocks/`, `tests/unit/productionSafety.test.ts`, `tests/unit/boundaries.test.ts`, `scripts/`, `.gitignore`, `package.json`, `docs/SECURITY.md`, `docs/AGENTS.md` |
| 2 | `src/recognition/`, `src/context/`, `src/activation/`, `src/ai/`, `src/output/compose/` |
| 3 | `src/subjects/math/`, `src/subjects/physics/`, `src/subjects/biology/` |
| 4 | `src/study/` |

**Tests** follow the code: `tests/unit/<area>/`, `tests/integration/<area>/` and `tests/fixtures/<area>/` belong to the area's owner. Each agent owns its section of `docs/ROADMAP.md`.

## 3. Shared contracts (`src/contracts/`)

Pure types and validators. No Node built-ins and no imports outside the folder (tested).

| Contract | File | Producer → consumer |
|---|---|---|
| `DeviceClient`, `NotebookPage`, `ChangeEvent`, `FolderEntry`, `UploadRequest` | `device.ts` | 1 → 2, all |
| `RecognitionResult`, `RecognizedBlock`, `ActivationEvent` (+ validators) | `recognition.ts` | 2 → 2, 3, 4 |
| `AnswerRequest`, `AnswerDocument`, `SubjectSolver`, `SolverResult` | `answer.ts` | 2 → 3 / 4 → 2 → 1 (upload) |
| `LlmProvider` | `llm.ts` | 2 → 3, 4 |
| `PrivateStore` | `store.ts` | 1 → 2, 3, 4 |
| `StudyService`, `Flashcard`, `PracticeExam`, `LearningRecord` | `study.ts` | 4 → 2 |

**Mocks** (`tests/mocks/`):
- `mockDevice.ts`: synthetic notebooks, `write()` to simulate handwriting, idempotent uploads, failure injection, cancellation;
- `memoryStore.ts`;
- `stubLlm.ts`.

**Changing a contract:**
1. A pull request on `contracts/<topic>`, with the reason.
2. Every consuming agent's tests updated in the same cycle.
3. Agent 1 reviews; the owner approves.
4. It merges first in the cycle.

Additive changes (new optional fields) are preferred. Never remove or rename without the owner's approval.

**End-to-end flow:**
1. `ChangeEvent` (1)
2. `NotebookPage[]` (1)
3. `RecognitionResult` (2)
4. `ActivationEvent` (2). The lock check comes first: the lock wins, and the ledger reserves the key through `PrivateStore.putIfAbsent`.
5. `AnswerRequest` (2)
6. `SubjectSolver` (3) and `StudyService` (4)
7. `AnswerDocument` (2)
8. Response PDF (2)
9. `DeviceClient.uploadPdf` (1)

## 4. Dependency boundaries (enforced by tests owned by Agent 1)

- **Built-ins:** only Agent 1's modules may import network, process or filesystem built-ins, and only at the designated module (`tests/unit/productionSafety.test.ts`).
- **Agent areas:** no `node:http`/`net`/`fs`/`child_process` (etc.), no `fetch`, no dynamic import, no imports of Agent 1 internals; only `src/contracts/` (`tests/unit/boundaries.test.ts`).
- **LLM access** goes through `LlmProvider` only. The production Ollama provider is wired by Agent 1 through the network guard (localhost only). Cloud AI stays disabled.
- **Persistence** goes through `PrivateStore` only.
- **No npm dependency** without the owner's approval. Propose it in the pull request description: name, version, licence, size, why built-ins are not enough.

## 5. Branches and merging

- **`main`:** protected; always green; changed only by pull request with the owner's approval.
- **Branches:** `agent1/<topic>`, `agent2/<topic>`, `agent3/<topic>`, `agent4/<topic>`, `contracts/<topic>`. Short-lived, rebased on `main` before review.
- **Merge order per cycle:**
  1. contracts;
  2. Agent 1 facade and mocks;
  3. Agent 2 recognition and activation;
  4. Agents 3 and 4, in parallel;
  5. Agent 2 chatbot and composition;
  6. Agent 1 integration and physical verification.
- **Every pull request needs:**
  - `npm test` green;
  - `node scripts/privacyScan.ts` with 0 findings;
  - no real notebook data, names, identifiers, observations or personal paths;
  - a short description of the change and its tests.

## 6. Testing responsibilities

| Who | What |
|---|---|
| Each agent | Unit and integration tests for its area, on synthetic fixtures; failure, cancellation and untrusted-input cases |
| Agent 2 | Activation safety: fail closed on low confidence, one response per command, lock precedence, `UNLOCK AI` only in AI Control |
| Agent 1 | Static safety and boundary tests; focused security tests and mutations when a security boundary changes; end-to-end tests with the mock device; all physical tests (with the owner present) |
