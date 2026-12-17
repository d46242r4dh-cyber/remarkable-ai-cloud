# Comparison: results/cloud-probe-p72-final.json → results/cloud-probe-p73.json

Before heads: {"a1":"be2bd555e3f56627dc5bb6be29989287469fc1f3","a2":"43cd500baef8dc0891108a2877da37d8837fd9f4","a3":"d4ac3ea9275dc101536c9bd68360457bbf7a4cd0","a4":"1590b786f15619dc5300ecc1c4d2814c1e07ac95"}
After heads: {"a1":"874e50ee7f38bd7f11f77587e9e46af04b32e036","a2":"a945a1b3f3b526b8d8802b03760d311f39bbaaa9","a3":"db1d9ab5114de78d51b9ea9154ea7ad11604a079","a4":"47ec426ff5a9db5e51b344bf3df88b5435c3ab68"}

Noise rule: a change needs |relative| ≥ 25 % and |absolute| ≥ 1 ms. Output: SHA-256 digest of the first iteration's output (same = identical result).

| Scenario | Size | Before median ms | After median ms | Δ ms | Δ % | Δ peak RSS MB | Output | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|---|
| p-a1-diff-pages | 5 | 256.74 | 249.137 | -7.603 | -3 % | 2.56 | same | same |
| p-a1-diff-pages | 20 | 1067.686 | 981.516 | -86.17 | -8 % | 1.3 | same | same |
| p-a1-diff-pages | 60 | ERROR: heap limit exceeded (child --max-old-space-size=512) | ERROR: heap limit exceeded (child --max-old-space-size=512) |  |  |  | n/a | still-error |
| p-a1-diff-listings | 100 | 0.114 | 0.105 | -0.009 | -8 % | 3.43 | same | same |
| p-a1-diff-listings | 1000 | 0.682 | 0.645 | -0.037 | -5 % | -4.65 | same | same |
| p-a1-diff-listings | 10000 | 3.715 | 3.506 | -0.209 | -6 % | -0.6 | same | same |
| p-a2-sha256 | 0.0625 | 2.681 | 2.438 | -0.243 | -9 % | 2.74 | same | same |
| p-a2-sha256 | 1 | 38.819 | 39.731 | 0.912 | 2 % | 8.84 | same | same |
| p-a2-sha256 | 4 | 170.651 | 175.341 | 4.69 | 3 % | 1.19 | same | same |
| p-a2-segment-lines | 40 | 0.173 | 0.132 | -0.041 | -24 % | 3.33 | same | same |
| p-a2-segment-lines | 250 | 0.839 | 0.776 | -0.063 | -7 % | -1.3 | same | same |
| p-a2-segment-lines | 700 | 2.707 | 2.874 | 0.167 | 6 % | -9.29 | same | same |
| p-a2-rasterize | 0.5 | 19.491 | 16.597 | -2.894 | -15 % | 1.43 | same | same |
| p-a2-rasterize | 1 | 20.768 | 20.639 | -0.129 | -1 % | -4.03 | same | same |
| p-a2-activation-batch | 5 | 44.77 | 39.586 | -5.184 | -12 % | 0.18 | same | same |
| p-a2-activation-batch | 20 | 170.323 | 156.686 | -13.637 | -8 % | 0.55 | same | same |
| p-a2-activation-batch | 60 | 537.376 | 479.984 | -57.392 | -11 % | 0.43 | same | same |
| p-a2-helper-bitmap | 256 | 3.666 | 1.955 | -1.711 | -47 % | 3.83 | same | faster |
| p-a2-helper-bitmap | 1024 | 126.817 | 106.498 | -20.319 | -16 % | -3.03 | same | same |
| p-a2-helper-bitmap | 2048 | 696.921 | 640.944 | -55.977 | -8 % | -1.57 | same | same |
| p-a2-helper-strokes | 10000 | 2.665 | 2.489 | -0.176 | -7 % | 0.91 | same | same |
| p-a2-helper-strokes | 63000 | 10.848 | 10.187 | -0.661 | -6 % | -1.69 | same | same |
| p-a2-helper-strokes | 200000 | 33.066 | 28.7 | -4.366 | -13 % | 1.69 | same | same |
| p-a2-helper-parse | 5 | 0.07 | 0.076 | 0.006 | 9 % | 0.69 | same | same |
| p-a2-render-pdf | 5 | 1.54 | 1.276 | -0.264 | -17 % | -1.21 | same | same |
| p-a2-render-pdf | 50 | 9.334 | 8.49 | -0.844 | -9 % | -6.53 | same | same |
| p-a2-render-pdf | 400 | 51.474 | 33.124 | -18.35 | -36 % | 1 | same | faster |
| p-a3-linear | 1 | 0.703 | 0.764 | 0.061 | 9 % | -0.1 | same | same |
| p-a3-quadratic | 1 | 1.02 | 1.147 | 0.127 | 13 % | -1.15 | same | same |
| p-a3-multiline | 1 | 0.86 | 0.889 | 0.029 | 3 % | 8.23 | same | same |
| p-a3-physics | 1 | 1 | 0.818 | -0.182 | -18 % | -3.06 | size-changed | same |
| p-a3-biology | 1 | 1.03 | 1.179 | 0.149 | 14 % | 5.53 | same | same |
| p-a3-hostile-power | 1 | 0.59 | 0.625 | 0.035 | 6 % | 1.24 | same | same |
| p-a3-hostile-expand | 1 | 0.572 | 0.855 | 0.283 | 50 % | -7.58 | same | same |
| p-a3-hostile-nesting | 1 | 0.324 | 0.364 | 0.04 | 12 % | 1.66 | same | same |
| p-a3-hostile-long | 1 | 0.206 | 0.233 | 0.027 | 13 % | -1.05 | same | same |
| p-a3-hostile-factorial | 1 | 0.328 | 0.354 | 0.026 | 8 % | 2.08 | same | same |
| p-a3-hostile-sqrt-graph | 1 | 2008.614 | 2015.162 | 6.548 | 0 % | -0.34 | same | same |
| p-a3-hostile-factor-composite | 1 | 217.159 | 205.298 | -11.861 | -5 % | -3.75 | same | same |
| p-a3-cancel-100ms | 100 | 2002.705 | 2012.251 | 9.546 | 1 % | -10.81 | same | same |
| p-a3-repeat-quadratic | 100 | 24.177 | 25.64 | 1.463 | 6 % | -5.74 | same | same |
| p-a4-deck-build | 100 | 2.438 | 2.369 | -0.069 | -3 % | 3.5 | same | same |
| p-a4-deck-build | 500 | 27.97 | 25.889 | -2.081 | -7 % | 0.73 | same | same |
| p-a4-deck-build | 2000 | 459.931 | 431.788 | -28.143 | -6 % | -7.12 | same | same |
| p-a4-review-due | 100 | 2.621 | 2.465 | -0.156 | -6 % | 2.73 | same | same |
| p-a4-review-due | 500 | 29.543 | 27.871 | -1.672 | -6 % | -1.23 | same | same |
| p-a4-review-due | 2000 | 451.334 | 453.123 | 1.789 | 0 % | -0.66 | same | same |
| p-a4-dedupe | 100 | 21.407 | 20.204 | -1.203 | -6 % | 0.34 | same | same |
| p-a4-dedupe | 500 | 466.147 | 377.18 | -88.967 | -19 % | -4.94 | same | same |
| p-a4-dedupe | 2000 | 7344.541 | 7235.882 | -108.659 | -1 % | -1.42 | same | same |
| p-a4-deck-persist | 100 | 3.047 | 3.081 | 0.034 | 1 % | -1.04 | same | same |
| p-a4-deck-persist | 500 | 15.368 | 17.528 | 2.16 | 14 % | 0.03 | same | same |
| p-a4-deck-persist | 2000 | 56.312 | 78.046 | 21.734 | 39 % | 1.67 | same | slower |
| p-a4-revision-plan | 4 | 3.115 | 2.961 | -0.154 | -5 % | 3.41 | same | same |
| p-a4-revision-plan | 40 | 14.768 | 14.488 | -0.28 | -2 % | 2.16 | same | same |
| p-a4-memory-record | 100 | 75.86 | 72.73 | -3.13 | -4 % | 0.71 | same | same |
| p-a4-memory-record | 1000 | 339.568 | 344.927 | 5.359 | 2 % | -0.8 | same | same |
| p-a4-memory-record | 2000 | 604.781 | 581.159 | -23.622 | -4 % | 4.05 | same | same |
| p-a4-memory-disabled | 50 | 0.135 | 0.132 | -0.003 | -2 % | -0.25 | same | same |
| p-a4-exam-build | 500 | 1.252 | 1.197 | -0.055 | -4 % | 7.78 | same | same |
| p-a4-exam-build | 5000 | 16.863 | 17.848 | 0.985 | 6 % | -0.17 | same | same |
