# Security and privacy rules

**Status:** Authoritative. Applies to every agent and every pull request.

## 1. Data that never enters this repository

Real notebook names, contents, identifiers, page images or exports; tablet responses or observations; personal paths, account or machine details; credentials, keys and tokens; private configuration (export allowlist); recovery archives; databases. Synthetic fixtures only. The privacy scan (`scripts/privacyScan.ts`) enforces what it can. Hooks run it before every commit and push.

## 2. Security boundaries (do not weaken without the owner's approval)

| Boundary | Where |
|---|---|
| Network guard: only the tablet's USB address (and later localhost Ollama); loopback only in tests | `src/safety/networkGuard.ts` |
| Endpoint allowlist: production allows the root listing `GET /documents/` and the folder listing promoted after B1 (`GET /documents/<folder>/`, trailing-slash form); downloads (PDF, notebook archive) only inside a sequence-bound, gated experiment policy. A new endpoint reaches production only after an accepted physical experiment and an approved promotion | `src/device/endpoints.ts`, `src/safety/networkGuard.ts` |
| USB route verification before every tablet request | `src/device/usbRoute.ts` |
| Physical experiment and download gates (closed) | `src/safety/networkGuard.ts` |
| Private listing: names and identifiers stay in memory; output shows counts only by default | `src/device/privateListing.ts` |
| Export authorization: owner-created allowlist plus exact selection | `src/device/exportAuthorization.ts` |
| Storage: one module touches the filesystem; production storage enabled for E2 after the owner's approval, only behind the production gate (code location, then the verified data root, §4); the native and recognition folders are verified before use | `src/storage/snapshotStore.ts` |
| Code-location self-check: real notebook data only from a code folder that other local accounts cannot change, replace or redirect (folder, ancestors, every item below); wired before storage, export and upload in B2 | `src/safety/codeLocation.ts`, `scripts/checkCodeLocation.ts` |
| Activation: AI inactive by default, lock wins, fail closed, one response per command | Agent 2 (to be built) |
| Untrusted content: notebook text is data and never reaches tools, shell, files or configuration | All agents |

**Testing:** a change to a boundary needs focused tests and focused mutations by Agent 1. No repeated full campaigns.

## 3. AI providers

- Local first (Ollama, one model at a time).
- Cloud AI is disabled by default. Every cloud request needs the owner's approval, showing exactly what would be sent; there is never a silent fallback.
- No paid services.

## 4. Private storage (option S: location, verification and gate implemented; enabled for E2 behind the production gate)

- **Data root:** `%LOCALAPPDATA%\reMarkableAIBridge\data`, outside every repository.
- **Path derivation (implemented, B2 preparation):** `<profile>\AppData\Local\reMarkableAIBridge\data`, where the profile folder comes from the process token (not from environment variables, which a caller can change). The fixed storage query cross-checks it against the Windows known folder LocalApplicationData and reports only a depth count; any mismatch refuses (`local-app-data-mismatch`). No option or configuration can change it. Production storage was enabled for E2 after the owner's approval (docs/E2-PROCEDURE.md), behind the production gate; the native folder beside it is verified with the same query before use (#5, S9-ST2), as is the recognition folder before E3e validation reads it.
- **Before first use:** the tool verifies the real location and its permissions:
  - NTFS fixed drive, no reparse points;
  - owner is the current user, and only the user, SYSTEM and Administrators have write rights;
  - no sync folders, not inside a repository.
  It refuses on any doubt.
- **Creation:** the owner creates the directory with a documented command. The tool never creates it.
- **Layout:** `config\export-allowlist.json` (owner-created), `staging\`, `snapshots\`, `export.lock`; later the ledger, lock state, journal and learning memory.

This protects private **data** only. It does not protect the source code in a repository folder that other local accounts can write to; that is handled separately on the owner's PC.

### 4.1 Production data gate

`src/safety/productionGate.ts`: before any operation on real notebook data, (1) the code location must be protected, (2) the storage verification must be `ok`, (3) the data folder must exist. The code check runs first, so code that another account could have altered never decides about storage. Refusals carry reason tokens only. Cancellation is never turned into a verdict.

### 4.2 Controlled change to a pinned safety test (owner-approved in principle, 2026-12-14)

`tests/unit/productionSafety.test.ts` previously forbade the word `homedir` anywhere in the store module. It now allows **exactly one** `os.userInfo().homedir`, pinned to the body of `productionLocalAppData()`, and still forbids `os.homedir`, `process.cwd` and any `process.env` access except the OneDrive sync-root names.

**Why:** option S places the data outside the code folder, under LocalAppData, so the path needs a per-user source. `os.homedir()` reads USERPROFILE, which any caller can set. `os.userInfo().homedir` comes from the process token (GetUserProfileDirectory) and ignores environment variables (verified: changing USERPROFILE, HOME, LOCALAPPDATA and APPDATA does not change the result).

**Conditions (all mandatory):**
- The fixed storage query cross-checks the path against the Windows known folder LocalApplicationData. Any mismatch fails closed (`local-app-data-mismatch`), so relocated or redirected storage is never silently accepted.
- Environment-variable overrides remain prohibited.
- The NTFS, fixed-drive, owner, permission, containment, link and reparse-point checks are unchanged.
- Production storage remained disabled at the time of this change (2026-12-14). It was enabled later for E2, after the owner's approval, only behind the production gate (§4).

No other safety assertion was weakened. The same commit added assertions: the exact pinned body, the one-occurrence count, the known-folder API in the query script, no environment-variable names in it, no path in its output, and test roots refused when they overlap the production application folder.

## 5. Hardware-friendly development

Tests run with one worker (`npm test`). Avoid heavy parallel work. A test may not need more than loopback networking and temporary directories.
