# Command recognition: commands-naive

> **SYNTHETIC VALIDATION ONLY: simulated outcomes built to test the scorer. No recognition model was run.**

Samples 69 · negatives 48

- **False ANSWER: 25** · **False UNLOCK AI: 5** (targets: 0)
- False activation rate on negatives: 81.3%
- Cross-command confusions: 0 · missed LOCK AI: 0

| Command | TP | FP | FN | Precision | Recall |
|---|---|---|---|---|---|
| ANSWER | 12 | 25 | 0 | 32.4% | 100.0% |
| LOCK_AI | 5 | 9 | 0 | 35.7% | 100.0% |
| UNLOCK_AI | 4 | 5 | 0 | 44.4% | 100.0% |

| Category | Samples | Correct | Wrong command reported |
|---|---|---|---|
| canonical | 5 | 5 | 0 |
| style | 6 | 6 | 0 |
| capitalization | 5 | 0 | 5 |
| spacing | 4 | 1 | 3 |
| lookalike | 12 | 4 | 8 |
| in-sentence | 6 | 0 | 6 |
| crossed-out | 4 | 0 | 4 |
| copied | 3 | 3 | 0 |
| partial | 5 | 2 | 3 |
| ambiguous | 4 | 0 | 4 |
| multiple | 5 | 3 | 2 |
| mixed-content | 5 | 4 | 1 |
| decorated | 5 | 2 | 3 |
