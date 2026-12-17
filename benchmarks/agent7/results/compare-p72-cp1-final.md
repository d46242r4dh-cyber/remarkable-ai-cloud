# Comparison: results/cloud-probe-p72.json → results/cloud-probe-p72-final.json

Before heads: {"a1":"eb15e337f3b05fc55dba6425a1b6a3017b15ef90","a2":"6f586fcc1807c0c7488ebe9f4ceb4b08a307f5c7","a3":"b8cbdf68d2796cd7f3f6ef9a4e718d2e386fe103","a4":"06c240d7385c02b9b1b4fe73e6d31b5fb065f8bb"}
After heads: {"a1":"be2bd555e3f56627dc5bb6be29989287469fc1f3","a2":"43cd500baef8dc0891108a2877da37d8837fd9f4","a3":"d4ac3ea9275dc101536c9bd68360457bbf7a4cd0","a4":"1590b786f15619dc5300ecc1c4d2814c1e07ac95"}

Noise rule: a change needs |relative| ≥ 25 % and |absolute| ≥ 1 ms. Output: SHA-256 digest of the first iteration's output (same = identical result).

| Scenario | Size | Before median ms | After median ms | Δ ms | Δ % | Δ peak RSS MB | Output | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|---|
| p-a1-diff-pages | 5 | 245.895 | 256.74 | 10.845 | 4 % | -2.02 | same | same |
| p-a1-diff-pages | 20 | 996.654 | 1067.686 | 71.032 | 7 % | -3.26 | same | same |
| p-a1-diff-pages | 60 | ERROR: heap limit exceeded (child --max-old-space-size=512) | ERROR: heap limit exceeded (child --max-old-space-size=512) |  |  |  | n/a | still-error |
| p-a1-diff-listings | 100 | 0.1 | 0.114 | 0.014 | 14 % | 8.99 | same | same |
| p-a1-diff-listings | 1000 | 0.64 | 0.682 | 0.042 | 7 % | 10.18 | same | same |
| p-a1-diff-listings | 10000 | 3.408 | 3.715 | 0.307 | 9 % | 7.53 | same | same |
| p-a2-sha256 | 0.0625 | 3.589 | 2.681 | -0.908 | -25 % | -0.07 | same | same |
| p-a2-sha256 | 1 | 37.131 | 38.819 | 1.688 | 5 % | -3.52 | same | same |
| p-a2-sha256 | 4 | 158.696 | 170.651 | 11.955 | 8 % | 0.96 | same | same |
| p-a2-segment-lines | 40 | 0.123 | 0.173 | 0.05 | 41 % | 5.43 | same | same |
| p-a2-segment-lines | 250 | 0.791 | 0.839 | 0.048 | 6 % | 4.03 | same | same |
| p-a2-segment-lines | 700 | 2.611 | 2.707 | 0.096 | 4 % | 2.11 | same | same |
| p-a2-rasterize | 0.5 | 16.424 | 19.491 | 3.067 | 19 % | -10.17 | same | same |
| p-a2-rasterize | 1 | 20.377 | 20.768 | 0.391 | 2 % | 0.39 | same | same |
| p-a2-activation-batch | 5 | 3.117 | 44.77 | 41.653 | 1336 % | 16.34 | size-changed | slower |
| p-a2-activation-batch | 20 | 3.923 | 170.323 | 166.4 | 4242 % | 5.95 | size-changed | slower |
| p-a2-activation-batch | 60 | 3.48 | 537.376 | 533.896 | 15342 % | 13.84 | size-changed | slower |
| p-a2-render-pdf | 5 | 1.167 | 1.54 | 0.373 | 32 % | 12.14 | same | same |
| p-a2-render-pdf | 50 | 8.591 | 9.334 | 0.743 | 9 % | 0.75 | same | same |
| p-a2-render-pdf | 400 | 37.336 | 51.474 | 14.138 | 38 % | 12.89 | same | slower |
| p-a3-linear | 1 | 0.612 | 0.703 | 0.091 | 15 % | 2.05 | size-changed | same |
| p-a3-quadratic | 1 | 0.897 | 1.02 | 0.123 | 14 % | 1.4 | size-changed | same |
| p-a3-multiline | 1 | 0.711 | 0.86 | 0.149 | 21 % | 2.52 | size-changed | same |
| p-a3-physics | 1 | 0.609 | 1 | 0.391 | 64 % | 5.1 | size-changed | same |
| p-a3-biology | 1 | 0.879 | 1.03 | 0.151 | 17 % | 6.88 | size-changed | same |
| p-a3-hostile-power | 1 | 0.516 | 0.59 | 0.074 | 14 % | -0.28 | size-changed | same |
| p-a3-hostile-expand | 1 | 0.496 | 0.572 | 0.076 | 15 % | 3.45 | size-changed | same |
| p-a3-hostile-nesting | 1 | 0.289 | 0.324 | 0.035 | 12 % | 0.43 | size-changed | same |
| p-a3-hostile-long | 1 | 0.132 | 0.206 | 0.074 | 56 % | 2.8 | size-changed | same |
| p-a3-hostile-factorial | 1 | 0.269 | 0.328 | 0.059 | 22 % | 4.38 | size-changed | same |
| p-a3-hostile-sqrt-graph | 1 | 2208.584 | 2008.614 | -199.97 | -9 % | 10.48 | size-changed | same |
| p-a3-hostile-factor-composite | 1 | 204.011 | 217.159 | 13.148 | 6 % | 3.35 | size-changed | same |
| p-a3-cancel-100ms | 100 | 2216.047 | 2002.705 | -213.342 | -10 % | 3.55 | same | same |
| p-a3-repeat-quadratic | 100 | 21.25 | 24.177 | 2.927 | 14 % | 5.52 | size-changed | same |
| p-a4-deck-build | 100 | 2.304 | 2.438 | 0.134 | 6 % | 5.37 | same | same |
| p-a4-deck-build | 500 | 24.996 | 27.97 | 2.974 | 12 % | 5.33 | same | same |
| p-a4-deck-build | 2000 | 405.069 | 459.931 | 54.862 | 14 % | 9.84 | same | same |
| p-a4-review-due | 100 | 2.923 | 2.621 | -0.302 | -10 % | 3.22 | same | same |
| p-a4-review-due | 500 | 29.608 | 29.543 | -0.065 | 0 % | 5.71 | same | same |
| p-a4-review-due | 2000 | 404.918 | 451.334 | 46.416 | 12 % | 12.47 | same | same |
| p-a4-dedupe | 100 | 18.178 | 21.407 | 3.229 | 18 % | 1.19 | same | same |
| p-a4-dedupe | 500 | 374.728 | 466.147 | 91.419 | 24 % | -1.27 | same | same |
| p-a4-dedupe | 2000 | 6155.659 | 7344.541 | 1188.882 | 19 % | 3.03 | same | same |
| p-a4-deck-persist | 100 | 0.94 | 3.047 | 2.107 | 224 % | 7.98 | size-changed | slower |
| p-a4-deck-persist | 500 | 4.008 | 15.368 | 11.36 | 283 % | 11.97 | size-changed | slower |
| p-a4-deck-persist | 2000 | 13.027 | 56.312 | 43.285 | 332 % | 25.31 | size-changed | slower |
| p-a4-revision-plan | 4 | 2.764 | 3.115 | 0.351 | 13 % | 3.82 | same | same |
| p-a4-revision-plan | 40 | 12.742 | 14.768 | 2.026 | 16 % | 10.58 | same | same |
| p-a4-memory-record | 100 | 24.43 | 75.86 | 51.43 | 211 % | -1.96 | size-changed | slower |
| p-a4-memory-record | 1000 | 108.016 | 339.568 | 231.552 | 214 % | 8.39 | size-changed | slower |
| p-a4-memory-record | 2000 | 175.932 | 604.781 | 428.849 | 244 % | 19.85 | size-changed | slower |
| p-a4-memory-disabled | 50 | 0.105 | 0.135 | 0.03 | 29 % | -0.05 | same | same |
| p-a4-exam-build | 500 | 1.118 | 1.252 | 0.134 | 12 % | -3.75 | size-changed | same |
| p-a4-exam-build | 5000 | 18.276 | 16.863 | -1.413 | -8 % | 2.82 | size-changed | same |
| p-a2-helper-bitmap | 256 | — | 3.666 |  |  |  | n/a | added |
| p-a2-helper-bitmap | 1024 | — | 126.817 |  |  |  | n/a | added |
| p-a2-helper-bitmap | 2048 | — | 696.921 |  |  |  | n/a | added |
| p-a2-helper-strokes | 10000 | — | 2.665 |  |  |  | n/a | added |
| p-a2-helper-strokes | 63000 | — | 10.848 |  |  |  | n/a | added |
| p-a2-helper-strokes | 200000 | — | 33.066 |  |  |  | n/a | added |
| p-a2-helper-parse | 5 | — | 0.07 |  |  |  | n/a | added |
