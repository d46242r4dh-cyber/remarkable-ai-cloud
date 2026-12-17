# Wireless and Native Inline Answers — F11.3 Evidence Update (Agent 11, Part K)

**Status:** desk research only · **Date:** 2026-12-15 · No device, SSH, root access, firmware change or unofficial wireless connection was attempted.
**Evidence:** [`research/agent11/EXTERNAL-EVIDENCE.md` §9](../../research/agent11/EXTERNAL-EVIDENCE.md) (K1–K11). Earlier work is preserved in [`WIRELESS-CONNECTIVITY-RESEARCH.md`](WIRELESS-CONNECTIVITY-RESEARCH.md) and [`NATIVE-INLINE-RESPONSE-RESEARCH.md`](NATIVE-INLINE-RESPONSE-RESEARCH.md).

## 1. What was possible

- Official pages could not be read: both official hosts fail in this session's network policy (F11.2: proxy 403; F11.3: DNS `ENOTFOUND`).
- Search summaries of official pages were obtained. These are classed **secondary-source** (SS), never "officially documented".
- The only **primary-source** item remains the official examples repository read in F11.2.

## 2. Five-way evidence classification (current)

| Class | Items |
|---|---|
| Officially documented (read directly) | none in F11.3 |
| Primary-source | official SDK examples run on rM2 and Paper Pro (F11.2, cloned) |
| Secondary-source | K1 factory reset on enabling developer mode; K3 authenticity checks and warranty; K4 menu path; K5 SSH over USB, Wi-Fi off by default; K6 rM2 SSH on by default (older security page); K7 SDK per device and code names; K8 no developer mode for rM1/rM2 |
| Unverified | K2 "Paper Pro Move" and "Paper Pure"; K10 SDK 3.28/3.29 versions; owner-reported firmware 3.30.0.117 (C7) |
| Unsupported or inaccessible | K11 official API for native editable ink or text; official public cloud API (E13); the official pages themselves |

## 3. Discrepancies kept open

1. **Factory reset:** official-page summary says yes (K1); F11.2 had no official source. Treated as likely but unconfirmed.
2. **rM2 and the SDK:** an `rm2` SDK exists (K7, PS) but the docs reportedly say rM2 has no developer mode (K8). The supported route for running apps on rM2 is therefore unclear and appears to depend on SSH, which this project does not authorise.
3. **SSH default on rM2:** "Wi-Fi off by default" (K5) versus "on by default for reMarkable 2" (K6). Irrelevant to policy: SSH stays unauthorised.

## 4. Conclusions (unchanged in substance)

- **Wireless (F08):** no documented programmatic wireless route for the rM2. USB stays the production transport; the owner-mediated watched-folder route (W2) remains the lowest-risk cable-free option. Classes and recommendations in the F11.2 document stand.
- **Native inline answers (F15, long-term objective):** no official API writes editable content into a notebook (K11). The annotated page copy (`annotated-v1`, F11.3 Part H) remains the delivery form, clearly labelled as not native. Native inline answers are **preserved as a long-term objective**, gated on either an official API or an owner-approved SDK route on supported hardware.
- **Developer mode** is a hardware- and owner-level decision (factory reset, authenticity checks, warranty). Agent 11 makes no recommendation to enable it.

## 5. Next acceptance criteria

1. Owner reads, or allows a research session to read, the developer-mode, SDK and security pages; K1–K8 are re-classified as OD or corrected.
2. Owner confirms the tablet model and firmware from the device's own settings screen.
3. Any SDK experiment needs a separate owner authorisation, a supported device and an Agent 6 threat model, and takes place outside this branch.
