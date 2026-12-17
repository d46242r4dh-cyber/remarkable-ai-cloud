# Comparison: results/cloud-probe-p71-rerun.json → results/cloud-probe-p72.json

Before heads: {"a1":"84c5fc53fdbd5d4b21201f4b015ad613485b99ca","a2":"0a9aa2661fc6d8f0144d514fa142d8dc441dc082","a3":"fd1e42a1d6c3a36fd64bf2684d6ee1cba2e8b99d","a4":"5f3840c7748a8ce050273a958a498a0bbc8e7f29"}
After heads: {"a1":"eb15e337f3b05fc55dba6425a1b6a3017b15ef90","a2":"6f586fcc1807c0c7488ebe9f4ceb4b08a307f5c7","a3":"b8cbdf68d2796cd7f3f6ef9a4e718d2e386fe103","a4":"06c240d7385c02b9b1b4fe73e6d31b5fb065f8bb"}

Noise rule: a change needs |relative| ≥ 25 % and |absolute| ≥ 1 ms. Output: SHA-256 digest of the first iteration's output (same = identical result).

| Scenario | Size | Before median ms | After median ms | Δ ms | Δ % | Δ peak RSS MB | Output | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|---|
| p-a1-diff-pages | 5 | 271.832 | 245.895 | -25.937 | -9 % | 5.56 | same | same |
| p-a1-diff-pages | 20 | 1077.357 | 996.654 | -80.703 | -7 % | 0.81 | same | same |
| p-a1-diff-pages | 60 | ERROR: heap limit exceeded (child --max-old-space-size=512) | ERROR: heap limit exceeded (child --max-old-space-size=512) |  |  |  | n/a | still-error |
| p-a1-diff-listings | 100 | 0.104 | 0.1 | -0.004 | -4 % | -2.88 | same | same |
| p-a1-diff-listings | 1000 | 0.613 | 0.64 | 0.027 | 4 % | -4.24 | same | same |
| p-a1-diff-listings | 10000 | 3.915 | 3.408 | -0.507 | -13 % | 0.6 | same | same |
| p-a2-sha256 | 0.0625 | 2.553 | 3.589 | 1.036 | 41 % | 10.83 | same | slower |
| p-a2-sha256 | 1 | 38.275 | 37.131 | -1.144 | -3 % | 8.48 | same | same |
| p-a2-sha256 | 4 | 150.353 | 158.696 | 8.343 | 6 % | 9.58 | same | same |
| p-a2-segment-lines | 40 | 0.145 | 0.123 | -0.022 | -15 % | -1.42 | same | same |
| p-a2-segment-lines | 250 | 0.899 | 0.791 | -0.108 | -12 % | 5.28 | same | same |
| p-a2-segment-lines | 700 | 2.821 | 2.611 | -0.21 | -7 % | 5.27 | same | same |
| p-a2-rasterize | 0.5 | 16.742 | 16.424 | -0.318 | -2 % | 1.87 | same | same |
| p-a2-rasterize | 1 | 20.806 | 20.377 | -0.429 | -2 % | 13.15 | same | same |
| p-a2-activation-batch | 5 | 3.004 | 3.117 | 0.113 | 4 % | 2.06 | same | same |
| p-a2-activation-batch | 20 | 4.094 | 3.923 | -0.171 | -4 % | 3.76 | same | same |
| p-a2-activation-batch | 60 | 3.85 | 3.48 | -0.37 | -10 % | 5.75 | same | same |
| p-a2-render-pdf | 5 | 1.38 | 1.167 | -0.213 | -15 % | -6.45 | same | same |
| p-a2-render-pdf | 50 | 8.031 | 8.591 | 0.56 | 7 % | 1.79 | same | same |
| p-a2-render-pdf | 400 | 42.988 | 37.336 | -5.652 | -13 % | 1.32 | same | same |
| p-a3-linear | 1 | 0.63 | 0.612 | -0.018 | -3 % | 1.62 | same | same |
| p-a3-quadratic | 1 | 1 | 0.897 | -0.103 | -10 % | 6.01 | same | same |
| p-a3-multiline | 1 | 0.722 | 0.711 | -0.011 | -1 % | -4.48 | same | same |
| p-a3-physics | 1 | 0.49 | 0.609 | 0.119 | 24 % | 4.99 | same | same |
| p-a3-biology | 1 | 0.874 | 0.879 | 0.005 | 1 % | -6.58 | size-changed | same |
| p-a3-hostile-power | 1 | 0.684 | 0.516 | -0.168 | -25 % | 5.22 | same | same |
| p-a3-hostile-expand | 1 | 0.499 | 0.496 | -0.003 | -1 % | 3.27 | same | same |
| p-a3-hostile-nesting | 1 | 0.403 | 0.289 | -0.114 | -28 % | 5.18 | same | same |
| p-a3-hostile-long | 1 | 0.153 | 0.132 | -0.021 | -14 % | 10.49 | same | same |
| p-a3-hostile-factorial | 1 | 0.315 | 0.269 | -0.046 | -15 % | 1.72 | same | same |
| p-a3-hostile-sqrt-graph | 1 | 2230.083 | 2208.584 | -21.499 | -1 % | -4.8 | same | same |
| p-a3-hostile-factor-composite | 1 | 206.314 | 204.011 | -2.303 | -1 % | 7.18 | same | same |
| p-a3-cancel-100ms | 100 | 2289.544 | 2216.047 | -73.497 | -3 % | 0.95 | same | same |
| p-a3-repeat-quadratic | 100 | 22.762 | 21.25 | -1.512 | -7 % | 15.27 | same | same |
| p-a4-deck-build | 100 | 2.856 | 2.304 | -0.552 | -19 % | -0.12 | same | same |
| p-a4-deck-build | 500 | 29.496 | 24.996 | -4.5 | -15 % | 4.94 | same | same |
| p-a4-deck-build | 2000 | 463.437 | 405.069 | -58.368 | -13 % | 3.51 | same | same |
| p-a4-review-due | 100 | 2.41 | 2.923 | 0.513 | 21 % | 4.31 | same | same |
| p-a4-review-due | 500 | 27.307 | 29.608 | 2.301 | 8 % | 4.46 | same | same |
| p-a4-review-due | 2000 | 403.977 | 404.918 | 0.941 | 0 % | 0.28 | same | same |
| p-a4-dedupe | 100 | 16.529 | 18.178 | 1.649 | 10 % | 9.3 | same | same |
| p-a4-dedupe | 500 | 373.032 | 374.728 | 1.696 | 1 % | 12.99 | same | same |
| p-a4-dedupe | 2000 | 6105.882 | 6155.659 | 49.777 | 1 % | 20.02 | same | same |
| p-a4-deck-persist | 100 | 0.987 | 0.94 | -0.047 | -5 % | 9.69 | same | same |
| p-a4-deck-persist | 500 | 3.935 | 4.008 | 0.073 | 2 % | 1.1 | same | same |
| p-a4-deck-persist | 2000 | 13.047 | 13.027 | -0.02 | 0 % | 10.92 | same | same |
| p-a4-revision-plan | 4 | 2.591 | 2.764 | 0.173 | 7 % | -6 | same | same |
| p-a4-revision-plan | 40 | 12.853 | 12.742 | -0.111 | -1 % | -6.97 | same | same |
| p-a4-memory-record | 100 | 25.218 | 24.43 | -0.788 | -3 % | 13.38 | same | same |
| p-a4-memory-record | 1000 | 107.837 | 108.016 | 0.179 | 0 % | 1.7 | same | same |
| p-a4-memory-record | 2000 | 181.801 | 175.932 | -5.869 | -3 % | 2.59 | same | same |
| p-a4-memory-disabled | 50 | 0.1 | 0.105 | 0.005 | 5 % | 14.59 | same | same |
| p-a4-exam-build | 500 | 1.041 | 1.118 | 0.077 | 7 % | 10.59 | same | same |
| p-a4-exam-build | 5000 | 18.579 | 18.276 | -0.303 | -2 % | 10.27 | same | same |
