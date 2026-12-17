# Agent 11 — External evidence register (public sources)

**Status:** Research record (F11.1) · **Retrieved:** 2026-12-15 · **Owner:** Agent 11

## 0. Access limitations (read first)

- Only generic public queries about the reMarkable 2 were sent; **no repository content, notebook data or personal details were sent to any external service.**
- This cloud session's network proxy **blocked direct fetches** of `support.remarkable.com`, `developer.remarkable.com`, `remarkable.guide` and `toltec-dev.org`. Rows for those sites are based on **search-engine excerpts**, marked **[snippet]**: the exact wording is unconfirmed and must be re-read by a person (or by a session that is allowed those hosts) before it is cited as fact.
- Pages on `github.com` and `pypi.org` were read directly: **[fetched]**.
- Official support articles showed no publication date in the material available: "n/d".
- Nothing here was verified on the owner's device. Nothing here is a physical observation.

Evidence classes used: **OFF** official documentation · **PUB** public technical documentation (maintained project docs) · **COM** community report · **HIST** historical observation · **INF** engineering inference · **SPEC** speculation.

## 1. USB web interface (`http://10.11.99.1`)

| # | Claim | Source | Class | Date | Model / FW | Quality |
|---|---|---|---|---|---|---|
| E1 | The USB web interface is enabled in Settings → Storage → USB web interface; the computer opens 10.11.99.1; import by drag-and-drop, export with "Download". | support.remarkable.com/articles/Knowledge/importing-and-exporting-files | OFF | n/d | not stated | Medium [snippet] |
| E2 | USB transfer formats listed: PDF, EPUB and `.rmdoc`; 100 MB limit for USB transfer and the web app. | same | OFF | n/d | — | Medium [snippet] |
| E3 | The web interface works only while the USB cable is connected; it has no authentication or encryption (a community project exists to expose it over Wi-Fi). | github.com/rM-self-serve/webinterface-wifi | COM | n/d | rM1/rM2 | Medium-low [snippet] |
| E4 | Owner-verified on this project: USB connectivity, `GET /documents/` JSON metadata, manual download, PDF import (main `docs/SPECIFICATION.md` §7). | project record | HIST (owner manual check) | 2026-12 | rM2, reported FW 3.30.0.117 | High for those four facts only |

## 2. Official sync and wireless mechanisms

| # | Claim | Source | Class | Date | Quality |
|---|---|---|---|---|---|
| E5 | Without Connect, files not opened or synced within 50 days stop syncing to the apps (they remain on the tablet). | support.remarkable.com …/Using-reMarkable-without-a-subscription; remarkable.com/shop/connect/pricing | OFF | n/d | Medium [snippet] |
| E6 | The 50-day rule arrived with Connect (October 2021). No 2024–2026 change found. | blog.remarkable.com (Introducing Connect); liliputing.com 2021 | OFF + press | 2021 | Medium [snippet] |
| E7 | Connect pricing is inconsistent across sources ($2.99 / $3.99 / "from $6.99"). | pricing page, support, press | mixed | various | Conflicting |
| E8 | "Read on reMarkable" browser extension pairs with the account via a one-time code; articles arrive through the cloud. | support …/Read-on-reMarkable-Google-Chrome-Extension | OFF | n/d | Medium [snippet] |
| E9 | "Send by email" sends a document **from** the tablet as PDF/PNG/SVG; no official email-to-tablet route found. | support …/Send-by-email | OFF | n/d | Medium [snippet] |
| E10 | Screen Share mirrors the tablet to the desktop or web app; web-app route needs tablet software ≥ 3.27. | support …/Screen-Share | OFF | n/d | Medium [snippet] |
| E11 | Desktop app: Windows 10 1809+ x64 or macOS 13+; editing notes in the desktop app needs Connect. | support …/Desktop-app | OFF | n/d | Medium [snippet] |
| E12 | Google Drive / Dropbox / OneDrive integrations configured at my.remarkable.com; current article says no Connect needed (2021 press said Connect-only). | support …/Integrations; TechCrunch 2021 | OFF + press | n/d / 2021 | Medium; conflicting over time |
| E13 | **No public, documented cloud API** was found. developer.remarkable.com covers on-device SDK / developer mode / recovery only. | developer.remarkable.com/documentation/sdk | OFF (by absence) | n/d | Medium — absence of evidence |
| E14 | No official Wi-Fi requirements page; cloud features (sync, extension, email, integrations, screen share) imply Wi-Fi; the USB web interface needs the cable. | inference from E1–E12 | INF | — | Medium |

## 3. Developer access, SSH, community tooling

| # | Claim | Source | Class | Date | Model / FW | Quality |
|---|---|---|---|---|---|---|
| E15 | Official developer mode applies to the Paper Pro family; reMarkable's SDK page states there is no developer-mode concept for reMarkable 1 or 2. Enabling it on Paper Pro factory-resets and breaks the secure-boot chain. | developer.remarkable.com/documentation/developer-mode; …/sdk | OFF | n/d | rMPP only | Medium-high [snippet] |
| E16 | On rM2, root SSH over USB (10.11.99.1) uses a password shown in the device's settings (licences/About). **Out of scope: SSH is not authorized for this project.** | remarkable.guide (not fetched); community repos | COM | n/d | rM2 FW 3.x | Medium [snippet] |
| E17 | `ddvk/rmapi`: maintained fork of the archived `juruen/rmapi`; cloud client (put/get/mv/rm); `geta` annotation export "very basic"; no firmware compatibility statement; reverse-engineered protocol. | github.com/ddvk/rmapi | COM/PUB | n/d | — | High [fetched] |
| E18 | `rmapi-js` archived (last 14.4.3); moved to another maintainer (15.0.0+). States the API is reverse-engineered and "some of it could be wrong"; upload PDF/EPUB only. | github.com/erikbrinkman/rmapi-js | COM/PUB | n/d | — | High [fetched] |
| E19 | `rmfakecloud` self-hosted cloud: tested up to software 3.27.1; needs hosts-file/proxy/CA changes on the device (root); official updates remove the setup. | github.com/ddvk/rmfakecloud | COM/PUB | n/d | FW ≤ 3.27.1 | High [fetched] |
| E20 | Toltec archived 2026-08-12; its install page states OS support 2.6.1.71–3.3.2.1666; recommends vellum / reManager on newer OS. | github.com/toltec-dev/toltec | COM | 2026-08-12 | rM1/rM2 | High (archive) [fetched]; range [snippet] |
| E21 | `vellum` package manager: per-package compatibility; examples 3.22–3.25; `vellum reenable` after OS updates. | github.com/vellum-dev/vellum | COM | n/d | per package | High [fetched] |
| E22 | No community tool found stating support for firmware 3.30. | search | — | 2026-12-15 | — | Gap |

## 4. Native notebook format

| # | Claim | Source | Class | Date | Quality |
|---|---|---|---|---|---|
| E23 | Notebook pages use the `.rm` "v6" lines format since software 3.0; no official specification found. | pypi.org/project/rmscene; github.com/matomatical/reMarkable-kaitai | COM/PUB | — | High (community consensus) |
| E24 | `rmscene` 0.8.0 (2026-04-05) reads v6 (text formatting from 3.3, highlights from 3.6) and has a block writer with round-trip saving. | pypi.org/project/rmscene | PUB | 2026-04-05 | High [fetched] |
| E25 | Third-party tools claim to write new v6 pen strokes into `.rmdoc` bundles (rmink, rm-files, rmconvert). Not run or verified. | pypi.org/project/rmink; jacob414.github.io/rm-files; github.com/YakBarber/rmconvert | COM | n/d | Medium [snippet] |
| E26 | `rmc` converts v6 to SVG/PDF/Markdown and can create `.rm` text from Markdown; no handwritten-stroke synthesis; warns text boxes can corrupt stroke positions. | github.com/ricklupton/rmc | PUB | n/d | High [fetched] |
| E27 | Without SSH, raw files are reachable only through the (unofficial, reverse-engineered) cloud protocol, or by **importing** an `.rmdoc` over USB (E2). Whether the USB web UI can **export** `.rmdoc` is not established. | E2, E17 | INF | — | Medium; partly unverified |

## 5. Templates

| # | Claim | Source | Class | Date | Quality |
|---|---|---|---|---|---|
| E28 | Official: custom templates **cannot be installed** into the Templates menu; the suggested workaround is importing a PDF and duplicating pages. | support.remarkable.com/articles/Knowledge/Templates | OFF | n/d | Medium [snippet] |
| E29 | "Methods": additional templates/workbooks for Connect subscribers; no user upload. | same; blog.remarkable.com | OFF | n/d | Medium [snippet] |
| E30 | Community method: PNG/SVG + `templates.json` edits over SSH, overwritten by updates. **Not authorized.** | remarkable.guide (not fetched); third-party sites | COM | n/d / 2026 | Low-medium |

## 6. PDF annotation export

| # | Claim | Source | Class | Quality |
|---|---|---|---|---|
| E31 | Official export is PDF/PNG/SVG; no official statement found on whether ink on an imported PDF is flattened or kept as PDF annotations. | support (import/export, organizing PDFs) | OFF | Medium [snippet]; gap |
| E32 | Users report exported ink is drawn into the page content (not editable, not searchable). | community forum and retailer Q&A | COM | Low |

## 7. Unverified or conflicting items

1. No official release notes for **3.30** were found; the newest seen was 3.27 (rollout May 2026, from a search summary). The owner's reported 3.30.0.117 is not contradicted, only undocumented here.
2. A secondary source (Wikipedia) states the rM2 was discontinued in May 2026 with continued software updates — unverified; relevant to long-term roadmap risk.
3. Connect pricing and whether integrations require Connect conflict across sources.
4. The premise "developer mode wipes the device" is documented for the Paper Pro family only; it does not describe the rM2.
5. Every `support.remarkable.com` / `developer.remarkable.com` row is a search excerpt and must be re-read before being quoted as official.

## 8. F11.2 addendum — primary-source re-verification attempt (2026-12-15)

Sections 0–7 above are preserved unchanged. A re-verification pass tried to read each official claim directly.

**Access result:** this cloud session's network policy refused every primary host (proxy `connect_rejected`, HTTP 403): `support.remarkable.com`, `developer.remarkable.com`, `remarkable.com`, `blog.remarkable.com`, `image.email.remarkable.com` (official PDF user guides), `web.archive.org`, `archive.ph`, `remarkable.guide` and `www.ifixit.com`. Search results are model-written summaries of excerpts, not verbatim quotations. **Uncertainty is therefore preserved: nothing below upgrades a claim to "read directly", except the GitHub repository noted under C5.** No page dates were available.

| Claim | Maps to | Status after F11.2 | Note |
|---|---|---|---|
| C1 USB web interface: Settings → Storage, `10.11.99.1`, USB only | E1, E3, E14 | excerpt-only | Path given as "Settings > General settings > Storage > USB web interface". **"USB cable only" is not confirmed by any official excerpt**; it rests on community sources. |
| C2 USB formats PDF/EPUB/.rmdoc, 100 MB | E2 | excerpt-only | Web app also accepts JPG/PNG (converted to PDF). |
| C3 Without Connect, 50-day sync limit | E5 | excerpt-only | Wording: files used and synced online in the last 50 days remain in the cloud and apps. |
| C4 Custom templates cannot be added to the Templates menu; PDF workaround | E28 | excerpt-only | Unchanged. |
| C5 Developer mode is Paper Pro family only; enabling factory-resets | E15 | excerpt-only, **with a primary-source caveat** | **Read directly** (git clone; last commit 2025-02-18): the official `reMarkable/remarkable-developer-examples` README's image alt text says "The Calculator app running on an rM 2 and rM Paper Pro". The **SDK is therefore not Paper-Pro-only**. That the developer-mode toggle is Paper-Pro-only remains excerpt-only. **"Enabling factory-resets" has no official source in this pass** (community only). E15 should be read with this caveat. |
| C6 No official public cloud / integration API | E13 | **not found** | No official statement either way. Third-party sources only. Absence of evidence. |
| C7 Latest release notes; 3.30 | §7 item 1 | excerpt-only, **excerpts disagree** | Release-notes-overview excerpts say "3.16 to 1.0" in one and list up to 3.28 ("3.27 begins rollout in May 2026") in another. 3.29 appears only on secondary sites (one dated "22 October 2026"). **No source mentions 3.30.** The owner-reported 3.30.0.117 is neither confirmed nor contradicted. |
| C8 Screen Share in the web app needs 3.27+ | E10 | excerpt-only | Unchanged. |
| C9 Export PDF/PNG/SVG; whether annotations are flattened | E31, E32 | formats excerpt-only; **flattening not found** | Only anecdotal evidence (a forum report that exported annotations are "not editable"). |
| C10 Integrations (Drive/Dropbox/OneDrive) need Connect? | E12 | excerpt-only | Current excerpt: integrations "work without a subscription". No official plug-in or third-party app mechanism found. |

**To obtain primary confirmation,** the owner could allow `support.remarkable.com`, `developer.remarkable.com` and `web.archive.org` for a research session, or confirm C1, C5 and C7 by reading the pages themselves. Agent 11 did not request network changes.

## 9. F11.3 addendum — official-source refresh (2026-12-15)

Sections 0–8 are preserved unchanged. Method: two web searches restricted to official reMarkable domains plus github.com, then one attempt to fetch three official pages directly. **The fetch failed for every page** (DNS `ENOTFOUND` for `developer.remarkable.com` and `support.remarkable.com` in this session's network policy). So every new item below is a **search-result summary of an official page**, not a verbatim quotation, and no page dates were available. No network change was requested.

Classification used (F11.3 Part K): **OD** officially documented and read directly · **PS** primary-source evidence (official artefact read directly, e.g. a cloned official repo) · **SS** secondary-source claim (includes search summaries of official pages) · **UV** unverified claim · **NA** unsupported or inaccessible.

| # | Claim | Source (as returned by search) | Class | Effect on earlier evidence |
|---|---|---|---|---|
| K1 | Enabling developer mode wipes local files (factory reset) | support.remarkable.com/s/article/Developer-mode; developer.remarkable.com/documentation/developer-mode | SS (official page, summary only) | **Partly corrects C5**: F11.2 found "no official source" for the factory reset. An official page now reportedly says so, but it is still not read directly. |
| K2 | Developer mode supports Paper Pro, **Paper Pro Move** and **Paper Pure** | same | SS; the two newer model names are **UV** | Widens E15 ("Paper Pro family"). The model names are not confirmed by any page read here. |
| K3 | Developer mode turns off authenticity checks and may void the warranty | same | SS | Consistent with E15 ("breaks the secure-boot chain"). |
| K4 | Path: Settings › General › Software › Advanced; SSH credentials under Copyrights and licenses › GPLv3 Compliance | same | SS | New detail; out of scope (SSH not authorised). |
| K5 | SSH over USB at 10.11.99.1; SSH over Wi-Fi **off by default** | same | SS | Consistent with E16. |
| K6 | "Security in our products and services": SSH off by default on Paper Pro, **on by default on reMarkable 2** | support.remarkable.com (security article) | SS; **conflicts in emphasis** with K5 | Not resolved. Whatever the default, SSH stays unauthorised for this project. |
| K7 | One SDK per device (cross-compiler toolchain, libraries, headers); code names `rm2` = reMarkable 2, `ferrari` = Paper Pro | developer.remarkable.com/documentation/sdk | SS | Consistent with the F11.2 PS finding that the official examples run on rM2 and Paper Pro. |
| K8 | "There is currently no concept of a developer mode for reMarkable 1 or 2" | same | SS | **Discrepancy kept open**: an SDK exists for `rm2`, so the rM2 route to running SDK apps is presumably SSH-based, not a developer-mode toggle. Not verified. |
| K9 | `reMarkable/remarkable-developer-examples` last updated about 664 days ago | github.com search result | PS for the repo's existence (cloned in F11.2, last commit 2025-02-18); the age is consistent | None. Not re-cloned in F11.3 (other-repository rule). |
| K10 | SDK versions 3.28.0.172 and 3.29.1.0 | third-party Gentoo overlay | UV (not official) | Does not confirm 3.30 (C7 unchanged). |
| K11 | Any official API to write native, editable ink or text into a notebook | none found | NA | E13 and the native-inline conclusion unchanged. |

**Net effect:** uncertainty about firmware, wireless and developer mode is **preserved**. K1 moves "factory reset" from community-only to an official-page summary; it does not become OD. To confirm K1–K8, the owner could read the three pages or allow the two hosts for a research session.
