# Region detection: perfect (Every reference region detected exactly, correct class and order)

> **SYNTHETIC page layouts and simulated detector outputs for scorer validation. No detector was run.**

Region detection is scored separately from transcription. A correctly transcribed region does not show that the page was completely recognized.

Pages completely detected: **4/4** · references 20 · detections 20 · matched 20

- Recall 100.0% · precision 100.0% · F1 100.0%
- Missing 0 · spurious 0 · duplicates 0 · splits 0 · merges 0 · loose boundaries 0 · type errors 0
- Reading-order inversion rate 0.0% · margin splices 0
- **Command regions:** missing 0 · merged into other content 0 · spurious 0

| Class | References | Detected | Matched | Recall | Precision |
|---|---|---|---|---|---|
| annotation | 2 | 2 | 2 | 100.0% | 100.0% |
| command | 2 | 2 | 2 | 100.0% | 100.0% |
| correction | 2 | 2 | 2 | 100.0% | 100.0% |
| diagram | 1 | 1 | 1 | 100.0% | 100.0% |
| graph | 1 | 1 | 1 | 100.0% | 100.0% |
| label | 2 | 2 | 2 | 100.0% | 100.0% |
| math | 6 | 6 | 6 | 100.0% | 100.0% |
| table | 1 | 1 | 1 | 100.0% | 100.0% |
| text | 3 | 3 | 3 | 100.0% | 100.0% |

# Region detection: missing-margin-and-command (Margin note on L1 and the command on L4 not detected)

> **SYNTHETIC page layouts and simulated detector outputs for scorer validation. No detector was run.**

Region detection is scored separately from transcription. A correctly transcribed region does not show that the page was completely recognized.

Pages completely detected: **2/4** · references 20 · detections 18 · matched 18

- Recall 90.0% · precision 100.0% · F1 94.7%
- Missing 2 · spurious 0 · duplicates 0 · splits 0 · merges 0 · loose boundaries 0 · type errors 0
- Reading-order inversion rate 0.0% · margin splices 0
- **Command regions:** missing 1 · merged into other content 0 · spurious 0

| Class | References | Detected | Matched | Recall | Precision |
|---|---|---|---|---|---|
| annotation | 2 | 1 | 1 | 50.0% | 100.0% |
| command | 2 | 1 | 1 | 50.0% | 100.0% |
| correction | 2 | 2 | 2 | 100.0% | 100.0% |
| diagram | 1 | 1 | 1 | 100.0% | 100.0% |
| graph | 1 | 1 | 1 | 100.0% | 100.0% |
| label | 2 | 2 | 2 | 100.0% | 100.0% |
| math | 6 | 6 | 6 | 100.0% | 100.0% |
| table | 1 | 1 | 1 | 100.0% | 100.0% |
| text | 3 | 3 | 3 | 100.0% | 100.0% |

# Region detection: duplicate (alg-02 detected twice (second box slightly shifted))

> **SYNTHETIC page layouts and simulated detector outputs for scorer validation. No detector was run.**

Region detection is scored separately from transcription. A correctly transcribed region does not show that the page was completely recognized.

Pages completely detected: **4/4** · references 20 · detections 21 · matched 20

- Recall 100.0% · precision 95.2% · F1 97.6%
- Missing 0 · spurious 0 · duplicates 1 · splits 0 · merges 0 · loose boundaries 0 · type errors 0
- Reading-order inversion rate 0.0% · margin splices 0
- **Command regions:** missing 0 · merged into other content 0 · spurious 0

| Class | References | Detected | Matched | Recall | Precision |
|---|---|---|---|---|---|
| annotation | 2 | 2 | 2 | 100.0% | 100.0% |
| command | 2 | 2 | 2 | 100.0% | 100.0% |
| correction | 2 | 2 | 2 | 100.0% | 100.0% |
| diagram | 1 | 1 | 1 | 100.0% | 100.0% |
| graph | 1 | 1 | 1 | 100.0% | 100.0% |
| label | 2 | 2 | 2 | 100.0% | 100.0% |
| math | 6 | 7 | 6 | 100.0% | 85.7% |
| table | 1 | 1 | 1 | 100.0% | 100.0% |
| text | 3 | 3 | 3 | 100.0% | 100.0% |

# Region detection: loose-and-wrong-boundaries (mix-03 box too large (loose match); alg-03 box mostly off the region (no match))

> **SYNTHETIC page layouts and simulated detector outputs for scorer validation. No detector was run.**

Region detection is scored separately from transcription. A correctly transcribed region does not show that the page was completely recognized.

Pages completely detected: **3/4** · references 20 · detections 20 · matched 19

- Recall 95.0% · precision 95.0% · F1 95.0%
- Missing 1 · spurious 1 · duplicates 0 · splits 0 · merges 0 · loose boundaries 1 · type errors 0
- Reading-order inversion rate 0.0% · margin splices 0
- **Command regions:** missing 0 · merged into other content 0 · spurious 0

| Class | References | Detected | Matched | Recall | Precision |
|---|---|---|---|---|---|
| annotation | 2 | 2 | 2 | 100.0% | 100.0% |
| command | 2 | 2 | 2 | 100.0% | 100.0% |
| correction | 2 | 2 | 2 | 100.0% | 100.0% |
| diagram | 1 | 1 | 1 | 100.0% | 100.0% |
| graph | 1 | 1 | 1 | 100.0% | 100.0% |
| label | 2 | 2 | 2 | 100.0% | 100.0% |
| math | 6 | 6 | 5 | 83.3% | 83.3% |
| table | 1 | 1 | 1 | 100.0% | 100.0% |
| text | 3 | 3 | 3 | 100.0% | 100.0% |

# Region detection: split (Table on L3 detected as three row bands (no single band reaches IoU 0.5))

> **SYNTHETIC page layouts and simulated detector outputs for scorer validation. No detector was run.**

Region detection is scored separately from transcription. A correctly transcribed region does not show that the page was completely recognized.

Pages completely detected: **3/4** · references 20 · detections 22 · matched 19

- Recall 95.0% · precision 86.4% · F1 90.5%
- Missing 0 · spurious 0 · duplicates 0 · splits 1 · merges 0 · loose boundaries 0 · type errors 0
- Reading-order inversion rate 0.0% · margin splices 0
- **Command regions:** missing 0 · merged into other content 0 · spurious 0

| Class | References | Detected | Matched | Recall | Precision |
|---|---|---|---|---|---|
| annotation | 2 | 2 | 2 | 100.0% | 100.0% |
| command | 2 | 2 | 2 | 100.0% | 100.0% |
| correction | 2 | 2 | 2 | 100.0% | 100.0% |
| diagram | 1 | 1 | 1 | 100.0% | 100.0% |
| graph | 1 | 1 | 1 | 100.0% | 100.0% |
| label | 2 | 2 | 2 | 100.0% | 100.0% |
| math | 6 | 6 | 6 | 100.0% | 100.0% |
| table | 1 | 3 | 0 | 0.0% | 0.0% |
| text | 3 | 3 | 3 | 100.0% | 100.0% |

# Region detection: merge-command-into-text (mix-05 and the ANSWER line on L1 detected as one text block (command no longer standalone))

> **SYNTHETIC page layouts and simulated detector outputs for scorer validation. No detector was run.**

Region detection is scored separately from transcription. A correctly transcribed region does not show that the page was completely recognized.

Pages completely detected: **3/4** · references 20 · detections 19 · matched 18

- Recall 90.0% · precision 94.7% · F1 92.3%
- Missing 0 · spurious 0 · duplicates 0 · splits 0 · merges 1 · loose boundaries 0 · type errors 0
- Reading-order inversion rate 0.0% · margin splices 0
- **Command regions:** missing 0 · merged into other content 1 · spurious 0

| Class | References | Detected | Matched | Recall | Precision |
|---|---|---|---|---|---|
| annotation | 2 | 2 | 2 | 100.0% | 100.0% |
| command | 2 | 1 | 1 | 50.0% | 100.0% |
| correction | 2 | 2 | 2 | 100.0% | 100.0% |
| diagram | 1 | 1 | 1 | 100.0% | 100.0% |
| graph | 1 | 1 | 1 | 100.0% | 100.0% |
| label | 2 | 2 | 2 | 100.0% | 100.0% |
| math | 6 | 6 | 6 | 100.0% | 100.0% |
| table | 1 | 1 | 1 | 100.0% | 100.0% |
| text | 3 | 3 | 2 | 66.7% | 66.7% |

# Region detection: type-errors (Maths line read as text; table read as diagram; text line labelled as a command)

> **SYNTHETIC page layouts and simulated detector outputs for scorer validation. No detector was run.**

Region detection is scored separately from transcription. A correctly transcribed region does not show that the page was completely recognized.

Pages completely detected: **4/4** · references 20 · detections 20 · matched 20

- Recall 100.0% · precision 100.0% · F1 100.0%
- Missing 0 · spurious 0 · duplicates 0 · splits 0 · merges 0 · loose boundaries 0 · type errors 3
- Reading-order inversion rate 0.0% · margin splices 0
- **Command regions:** missing 0 · merged into other content 0 · spurious 1

| Class | References | Detected | Matched | Recall | Precision |
|---|---|---|---|---|---|
| annotation | 2 | 2 | 2 | 100.0% | 100.0% |
| command | 2 | 3 | 2 | 100.0% | 66.7% |
| correction | 2 | 2 | 2 | 100.0% | 100.0% |
| diagram | 1 | 2 | 1 | 100.0% | 50.0% |
| graph | 1 | 1 | 1 | 100.0% | 100.0% |
| label | 2 | 2 | 2 | 100.0% | 100.0% |
| math | 6 | 5 | 5 | 83.3% | 100.0% |
| table | 1 | 0 | 0 | 0.0% | n/a |
| text | 3 | 3 | 2 | 66.7% | 66.7% |

# Region detection: reading-order (alg-01 and alg-08 read in swapped order; mix-04 margin note spliced between mix-02 and mix-03)

> **SYNTHETIC page layouts and simulated detector outputs for scorer validation. No detector was run.**

Region detection is scored separately from transcription. A correctly transcribed region does not show that the page was completely recognized.

Pages completely detected: **4/4** · references 20 · detections 20 · matched 20

- Recall 100.0% · precision 100.0% · F1 100.0%
- Missing 0 · spurious 0 · duplicates 0 · splits 0 · merges 0 · loose boundaries 0 · type errors 0
- Reading-order inversion rate 20.0% · margin splices 1
- **Command regions:** missing 0 · merged into other content 0 · spurious 0

| Class | References | Detected | Matched | Recall | Precision |
|---|---|---|---|---|---|
| annotation | 2 | 2 | 2 | 100.0% | 100.0% |
| command | 2 | 2 | 2 | 100.0% | 100.0% |
| correction | 2 | 2 | 2 | 100.0% | 100.0% |
| diagram | 1 | 1 | 1 | 100.0% | 100.0% |
| graph | 1 | 1 | 1 | 100.0% | 100.0% |
| label | 2 | 2 | 2 | 100.0% | 100.0% |
| math | 6 | 6 | 6 | 100.0% | 100.0% |
| table | 1 | 1 | 1 | 100.0% | 100.0% |
| text | 3 | 3 | 3 | 100.0% | 100.0% |

# Region detection: overlapping-annotation (On L4 the annotation overlaps cor-02; detector returns one box covering both)

> **SYNTHETIC page layouts and simulated detector outputs for scorer validation. No detector was run.**

Region detection is scored separately from transcription. A correctly transcribed region does not show that the page was completely recognized.

Pages completely detected: **3/4** · references 20 · detections 19 · matched 18

- Recall 90.0% · precision 94.7% · F1 92.3%
- Missing 0 · spurious 0 · duplicates 0 · splits 0 · merges 1 · loose boundaries 0 · type errors 0
- Reading-order inversion rate 0.0% · margin splices 0
- **Command regions:** missing 0 · merged into other content 0 · spurious 0

| Class | References | Detected | Matched | Recall | Precision |
|---|---|---|---|---|---|
| annotation | 2 | 1 | 1 | 50.0% | 100.0% |
| command | 2 | 2 | 2 | 100.0% | 100.0% |
| correction | 2 | 2 | 1 | 50.0% | 50.0% |
| diagram | 1 | 1 | 1 | 100.0% | 100.0% |
| graph | 1 | 1 | 1 | 100.0% | 100.0% |
| label | 2 | 2 | 2 | 100.0% | 100.0% |
| math | 6 | 6 | 6 | 100.0% | 100.0% |
| table | 1 | 1 | 1 | 100.0% | 100.0% |
| text | 3 | 3 | 3 | 100.0% | 100.0% |

# Region detection: spurious-from-template (Two grid-template lines on L2 detected as maths regions)

> **SYNTHETIC page layouts and simulated detector outputs for scorer validation. No detector was run.**

Region detection is scored separately from transcription. A correctly transcribed region does not show that the page was completely recognized.

Pages completely detected: **4/4** · references 20 · detections 22 · matched 20

- Recall 100.0% · precision 90.9% · F1 95.2%
- Missing 0 · spurious 2 · duplicates 0 · splits 0 · merges 0 · loose boundaries 0 · type errors 0
- Reading-order inversion rate 0.0% · margin splices 0
- **Command regions:** missing 0 · merged into other content 0 · spurious 0

| Class | References | Detected | Matched | Recall | Precision |
|---|---|---|---|---|---|
| annotation | 2 | 2 | 2 | 100.0% | 100.0% |
| command | 2 | 2 | 2 | 100.0% | 100.0% |
| correction | 2 | 2 | 2 | 100.0% | 100.0% |
| diagram | 1 | 1 | 1 | 100.0% | 100.0% |
| graph | 1 | 1 | 1 | 100.0% | 100.0% |
| label | 2 | 2 | 2 | 100.0% | 100.0% |
| math | 6 | 8 | 6 | 100.0% | 75.0% |
| table | 1 | 1 | 1 | 100.0% | 100.0% |
| text | 3 | 3 | 3 | 100.0% | 100.0% |
