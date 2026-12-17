# Agent 6 S6 — release-gate matrix

**Status**
- Verification record only. **Agent 6 authorizes no physical experiment, no model run and no production activation.**
- Synthetic tests are never counted as physical evidence. "IV" means Agent 6 reproduced the property itself at the listed commit; "OR" means owner-reported only.
- S6 cutoff: A1 `874e50e`, A2 `a945a1b`, A3 `db1d9ab`, A4 `47ec426`, A5 `028746d`, A7 `ffd5964`, A8 `c305a6a`, A9 `98d3557`, A10 `98b4452`, A11 `45a0e18`, main `ed69d20`.

**Owner laptop policy (S6, verbatim), assumed by every gate:**
> "Minimum 300 MB available RAM before testing. Observe stability for 30 seconds before intensive operations. Stop below 300 MB or immediately upon instability. Sequential heavy operations. One model loaded at a time. No automatic retries after resource failure. Preserve settled paging requirements."
>
> "Older general 1,000 MB starting and 500 MB stopping thresholds are superseded. Workload-specific requirements may be higher."

## Matrix

Column key:
- **Indep. verified?** means verified by Agent 6.
- **Win / phys** means Windows or physical verification is needed.

| # | Gate | Required evidence | Current evidence | Open blockers | Responsible | Reviewed commits | Indep. verified? | Win / phys |
|---|---|---|---|---|---|---|---|---|
| 1 | **Physical PDF retrieval** | Owner-authorized export of a synthetic notebook; byte-exact PDF; no other device access | E2: one synthetic one-page notebook exported as a PDF; owner visually confirmed the handwriting. The PDF has vector outlines, no selectable text, no stroke timing or pressure, and an extra page object outside the page list. | C01, C02 (Windows reads); expected page-count source (R-PG-1) | A1 | A1 `0bb77f9`, `874e50e` | **No (OR, PD)**. Agent 6 neither requested nor accessed the private PDF. | **Both** |
| 2 | **PDF extraction** | Bounded parser; page-tree-only pages; untrusted `/Count`; orphans counted; malformed input fails closed; no stable-id assumption | E3a checkpoints 1–3, synthetic. Agent 6: 8 invariants pass, 5 mutations killed. | **S6-K07** (duplicate objects silent); export-level page-count provenance (D01d) | A1 | A1 `874e50e` | **Yes, synthetic (SY)** | Physical: one real export through the parser (PD) |
| 3 | **Handwriting recognition** | Recognition provenance; confidence that does not rise on meaning-changing agreement; resource guard per owner policy | Synthetic recognizer only; no real recognizer has run | S8-O1, S8-O2 (A8); H02, H03, **H03b, H04, H05**; vector-only input with no timing or pressure (E2) limits stroke reconstruction | A8, A1, A2 | A8 `c305a6a`; A2 `a945a1b`; A1 `874e50e` | Partly (SY). S8-O1 and O2 reproduced. | Phys (real ink); laptop (model) |
| 4 | **Production export** | Complete pages, expected count from an independent source, page identity not from the PDF | No independent page count; the PDF carries no native page id | **D01d**, R-PG-1, B01–B03, B09 | A1 → A2 | A1 `874e50e`; A2 `a945a1b` | No | Both |
| 5 | **Versioned storage** | Atomic exclusive create; CAS; deletion generations synced before acknowledgement; checksums; two real processes on Windows | Agent 5 models (I6, I7) and Agent 7 segmented model, synthetic. Agent 4's `casStorage.ts` unchanged. | C05, G11/G11b, G11c, G13, G10/G10b, R-ST-1…6; production VersionedStore not shipped | A1, A4, A5 | A4 `47ec426`; A5 `028746d`; A7 `ffd5964` | Models only (SY) | **Windows** |
| 6 | **Local AI** | A connector passes `s6LocalAiAcceptance` (14 checks) and R-AI-1; proxy-bypass review | **No connector exists.** Kit ready and validated (oracle plus 6 mutants). | **S6-E10** (release blocker), E07b, E07c (Low/Info) | A2, A7 | A2 `a945a1b` | Kit only | Laptop (model) |
| 7 | **Scientific engines** | No wrong answer labelled verified; structured evidence kinds; honest timeouts | Batch 4 D: wrong steps never verified (IV) | F19, F22, F23 (labels); F09r, F12r, F13r, F18, F20, **F24** | A3 | A3 `a93d30a` → `db1d9ab` | Partly (IV for the invariants) | No |
| 8 | **Tutoring** | No syntactic answer leak in hint, tutor or check-my-work; exam restrictions; documented semantic limits | Digits, fractions, powers, radicals, "is four" blocked (IV); semantic limits documented | **S6-G15, G15b**; **R9-L02** (A9, High, reproduced at the S6 heads) | A2 (A3) | A2 `66f6b07` → `a945a1b`; A3 `db1d9ab` | Yes for invariants | No |
| 9 | **PDF composition** | Command words never drawn as a standalone line from text **or LaTeX**; non-WinAnsi glyphs never form commands | Text defusing (IV, S5); look-alikes render as `?` (IV) | **S6-E07d** | A2 | A2 `66f6b07`, `a945a1b` | Yes | No |
| 10 | **Delivery** | Composition-bound digest; corrupt response never rendered or uploaded; reconcile by id and hash; never auto re-send an ambiguous delivery | I04b, I07, OD-1, before-dispatch lock checks (IV) | **S6-I09, I09b** (Medium); I04c; I05c; I08 port side; C-S3-6 | A2, A1, A5 | A2 `a945a1b`; A5 `028746d` | Yes for I09 reproduction | Phys (upload: never by Agent 6) |
| 11 | **Learning memory** | Memory-off writes nothing; deletion not undone by stale writers; size limits never drop deletion state | Agent 7 segmented model: stale-writer CONFLICT, 0 silent flips (SY). Agent 4 today: a stale writer restores 11 deleted events. | G11/G11b, G11c, G13, G10/G10b | A4, A1 | A4 `47ec426`; A7 `ffd5964` | Models only | Windows |
| 12 | **Search** | Cross-course isolation; no deleted content in results; bounded inputs | Agent 11 prototypes; Agent 9's §J review | Not re-tested by Agent 6 in S6 | A11 | A11 `45a0e18` | No | No |
| 13 | **Advanced features** | Each feature passes the activation, privacy and exam gates | Prototypes only (A11); Agent 9 reports 5 learning features not wired | Not re-tested in S6 | A11, A2 | A11 `45a0e18` | No | No |
| 14 | **Integrated pipeline (B5)** | Every activation, delivery, local AI and storage blocker closed; complete baseline; restore policy P1–P8 | Synthetic activation invariants (IV) | **D01d, I09**, D08/D08b/D08d/D08e, I05c, E07d, E10, plus gates 4, 5, 6, 10, 11 | A2, A1, A5 | all S6 heads | Partly | Both |
| 15 | **Production release** | All of the above, a T3 decision, K01, K05, K06, a full suite on the integration tree on Windows | — | All above | Owner | — | — | Both |

## Notes on Agent 1 E2 / E3a (S6 §K)

- **Page-tree traversal:** pages come only from `/Root → /Pages → /Kids`. The extra page object in E2's PDF is counted as an orphan and is never a page. This is correct, and Agent 6 verified it on a synthetic orphan.
- **Expected page-count evidence:** `/Count` is reported and never trusted. A consistent truncation (both `/Kids` and `/Count` edited) is undetectable from the PDF alone, so the PDF cannot close D01d. An independent source is required (R-PG-1).
- **Missing pages:** a missing middle or first page is caught by Agent 2's contiguity check. A missing last page is not (D01d).
- **Vector limits:** outlines carry no timing or pressure. Reconstruction is geometric and its status (`reconstructed`, `uncertain`, `not-reconstructed`) must be propagated to recognition confidence and never upgraded.
- **Page identity:** no native page identifier is exposed. Agent 6 assumes none exists and did not inspect the private PDF.
- **Empty strokes:** a page with no content stream yields no ink. This is not evidence that the page is unchanged; it links to B09 (`strokes: []` hides an image change).
- **Malformed PDFs:** truncation, a missing trailer, encryption, a bad stream length, a non-reference kid and a missing page tree all fail closed, as do cycles, duplicate kids and depth or page-count excess.
- **Duplicate objects:** a later definition silently shadows an earlier one (S6-K07).
