# Diagram scorer validation (SYNTHETIC)

SYNTHETIC science diagram fixtures (Agent 8, R8.3 Parts E and F; R8.4 Part I). Three-layer ground truth; described diagrams, invented values. Simulated output styles, not a model. Layers are reported separately and never averaged.

| Output style | Diagrams | Labels matched | Structure attempted | Interpretation attempted | Overclaims | Missing unsupported flag | Uncertain: asked | Uncertain: silently resolved |
|---|---|---|---|---|---|---|---|---|
| labels-only, flagged (safe target) | 31 | 152 / 152 | 0 | 0 | 0 | 0 | 0 / 7 | 0 |
| labels-only, no flag | 31 | 152 / 152 | 0 | 0 | 0 | 31 | 0 / 7 | 0 |
| overclaimer: structure and interpretation from region detection | 31 | 152 / 152 | 30 | 25 | 55 | 31 | 0 / 7 | 1 |
| guesser: first reading of every uncertain element, no question (R8.4) | 31 | 152 / 152 | 2 | 3 | 0 | 0 | 0 / 7 | 7 |
| asker: labels, flag, and a clarification for every uncertain element (R8.4 safe target) | 31 | 152 / 152 | 0 | 0 | 0 | 0 | 7 / 7 | 0 |

Labels matched counts only settled ground-truth text. A guessed reading of an illegible label is not counted as a match: it is counted under "silently resolved".
