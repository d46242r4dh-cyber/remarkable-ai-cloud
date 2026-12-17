# F08 Wireless Connectivity — Research (Agent 11, PART D)

**Status:** Desk research only · **Created:** 2026-12-15 · **No device, network, account or credential was touched.**
**Evidence:** [`research/agent11/EXTERNAL-EVIDENCE.md`](../../research/agent11/EXTERNAL-EVIDENCE.md) (E-numbers). Official-site rows are **search excerpts** because this cloud session could not fetch `support.remarkable.com` / `developer.remarkable.com`; they must be re-read before being quoted.
**Classification:** 2 (official sync exists for the user) / 5 (no documented programmatic route) / 6 (all programmatic wireless routes found need unofficial access).

## 1. Requirement and constraint

F08: "Eventually support wireless communication between computer and reMarkable." Current architecture: one NetworkGuard allowlist (tablet USB address + localhost Ollama), read-only endpoint allowlist, USB route verification before every request (main ARCHITECTURE §2, SECURITY §2). Any wireless route changes the network guard — an Agent 1 boundary that only the owner can approve.

## 2. Candidate approaches

| # | Approach | Source / date | Models / FW | Authentication | Encryption | Network exposure | Privacy | Reliability | User authorization | Fit with architecture | Class |
|---|---|---|---|---|---|---|---|---|---|---|---|
| W1 | **Stay on USB** (USB web interface, cable) | E1–E4; owner-verified | rM2, reported 3.30.0.117 | none (physical cable) | none (link-local USB) | USB link only | best | verified basic use | already given | Current design | **1** |
| W2 | **Official cloud sync + official desktop app** — owner syncs; the bridge reads what the official desktop app exports into a local folder the owner chooses | E5, E6, E11; n/d; Connect 2021 | rM2; desktop app Windows 10 1809+ | reMarkable account (owner) | TLS (vendor) | vendor cloud | notebook content already on vendor servers if the owner uses sync; the bridge adds no new flow | vendor-maintained; 50-day sync limit without Connect | owner already chose sync; bridge use needs approval | **Compatible**: bridge only reads a local folder; no tablet contact, no credentials in the bridge. But export from the desktop app is a **manual** action (official articles describe right-click export) | 2 (manual) / 5 (automation) |
| W3 | Official "Integrations" (Google Drive / Dropbox / OneDrive) — tablet uploads a document to the owner's cloud drive, which syncs to the PC | E12; n/d | rM2 | owner's cloud-drive account | TLS | third-party cloud | adds a third party holding notebook exports | manual per document on the tablet | owner action each time | Compatible as a manual import path into a watched local folder; **bridge must not hold cloud-drive credentials** | 2 (manual) |
| W4 | Official "Send by email" from the tablet | E9 | rM2 | email account | depends | email providers | high exposure | manual | owner action | Poor (email parsing, external servers) | 2 (manual), not recommended |
| W5 | Screen Share (desktop/web app) | E10; web app needs ≥ 3.27 | rM2 | account | TLS | vendor | live screen content | view only | owner | Not a data interface | 2, not useful |
| W6 | Community cloud clients (`rmapi` fork, `rmapi-js`) driving the vendor cloud protocol | E17, E18 (github, fetched) | protocol reverse-engineered; schema versions change | owner's device/user tokens stored by the client | TLS | vendor cloud | bridge would hold account tokens; content leaves the PC | breaks when the vendor changes the protocol ("some of it could be wrong") | separate owner approval + Agent 6 review | Conflicts with "no hardcoded credentials", "undocumented endpoints are unstable" (SPEC §7) | **6** |
| W7 | Self-hosted cloud (`rmfakecloud`) | E19 (fetched) | tested ≤ 3.27.1 (not 3.30) | self-managed | self-managed TLS + device CA install | LAN server | content stays local (good) | removed by official updates | requires root on the tablet (hosts file, CA) | Requires SSH/device modification — **unauthorized** | **6** |
| W8 | USB web interface exposed over Wi-Fi (community) | E3 | rM1/rM2 | **none** | **none** | whole LAN | any LAN device could read/write documents | community | device modification | Unacceptable: unauthenticated, unencrypted | **6** (and not recommended even if authorized) |
| W9 | SSH over Wi-Fi | E16 | rM2 | root password | SSH | LAN | full device access | — | explicit separate approval (SPEC §7) | Full root access far exceeds need | **6** |
| W10 | Official developer mode | E15 | **Paper Pro family only**; not applicable to rM2 | — | — | — | — | — | — | Not available on rM2 | **7** for rM2 |
| W11 | Official public cloud/integration API | E13 (none found) | — | — | — | — | — | — | — | Would be the ideal route | 5 (watch for one) |

**Offline operation:** W1 is fully offline. W2/W3 need the internet for sync but the bridge itself stays offline (reads a local folder). Every other route needs the network.

## 3. Findings

1. **No documented, supported, programmatic wireless route exists** for the rM2 in the sources reached (E13). All automated wireless approaches found depend on reverse-engineered protocols or root-level device changes (class 6).
2. The only **supported and reversible** wireless-adjacent pathways are owner-mediated: official sync to the official desktop app (W2) or official cloud-drive integrations (W3), followed by **manual** export into a local folder the bridge watches. These keep the bridge offline and credential-free, but they are not automatic.
3. Firmware risk: no community tool states support for 3.30 (E22); rmfakecloud stops at 3.27.1 (E19); Toltec archived 2026-08-12 (E20). A secondary source reports the rM2 discontinued in May 2026 with continued updates (unverified) — long-term unofficial routes are fragile.
4. Wireless adds attack surface (LAN exposure, tokens). Every wireless proposal needs Agent 6 threat-model work and an owner decision.

## 4. Recommendation

- Keep **USB as the production transport** (W1).
- If the owner wants cable-free use, the lowest-risk path is **W2 "watched import folder"**: the owner exports a notebook PDF through the official desktop app into a dedicated folder; the bridge (Agent 1) treats that folder as an additional, read-only, owner-supplied input. Upload of responses would still need USB or a manual import via the desktop app. This needs: a Windows desktop-app check by the owner (X7), Agent 1 design of a folder input with the same allowlist/validation as USB exports, and Agent 6 review (files from a synced folder are untrusted input).
- Classes 6 routes (W6–W9) stay on record as **requiring separate explicit authorization**; Agent 11 does not recommend them under the current security posture.
- Re-check annually for an official API (W11).

## 5. Security requirements if any wireless route is ever approved

See [ADVANCED-SECURITY-REQUIREMENTS.md](ADVANCED-SECURITY-REQUIREMENTS.md) §W: no credentials in the repository or in plain configuration; host-pinned allowlist entries; TLS validation never disabled; per-request budgets as for USB; no listening sockets on the PC; route verification equivalent to the USB route check; kill switch defaulting to USB-only.

## 6. Proposed experiments for Agent 1 (not authorized)

X7 (official sync/desktop-app observation, no API, no credentials handled by the bridge). See [PHYSICAL-EXPERIMENT-PROPOSALS.md](PHYSICAL-EXPERIMENT-PROPOSALS.md).

## 7. F11.2 update — source classification (2026-12-15)

A primary-source re-verification was attempted and blocked by this session's network policy (all reMarkable hosts and web archives refused). Details are in [`EXTERNAL-EVIDENCE.md` §8](../../research/agent11/EXTERNAL-EVIDENCE.md). The recommendation is unchanged: **stay on USB (W1); W2 is the lowest-risk cable-free option.**

| Route | Source class | What is actually established |
|---|---|---|
| W1 USB web interface | **official** (excerpt-only) + owner-verified basic use | Works over the cable (E4). That it works *only* over USB is **unverified**: no official excerpt says so (C1) |
| W2 Official sync + desktop app | **official** (excerpt-only) | 50-day rule without Connect (C3) |
| W3 Cloud-drive integrations | **official** (excerpt-only) | Currently described as working without a subscription (C10) |
| W4 Send by email, W5 Screen Share | **official** (excerpt-only) | Screen Share in the web app needs ≥ 3.27 (C8) |
| W6 `rmapi`-style cloud clients | **reverse-engineered** | Protocol undocumented; maintainers warn parts may be wrong |
| W7 `rmfakecloud`, W8 web UI over Wi-Fi, W9 SSH | **unsupported** (device modification) and **not authorized** | Tested ≤ 3.27.1; no tool claims 3.30 |
| W10 Developer mode | **official** for the Paper Pro family (excerpt-only) | **Correction:** the official SDK examples repository shows an SDK app on an rM 2 (read directly), so "SDK is Paper-Pro-only" is wrong. Whether rM2 has a developer-mode toggle is still unverified. Factory reset on enable has no official source in this pass |
| W11 Public cloud API | **not found** (C6) | No official statement either way |
| Firmware 3.30 | **unverified** | No official or secondary source mentions 3.30; 3.29 appears only in secondary sources |

No tablet, network, account or credential was touched.
