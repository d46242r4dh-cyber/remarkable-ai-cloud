# Rasterization comparison (SYNTHETIC)

SYNTHETIC rasterization comparison (Agent 8, R8.4 Part E). Geometric font and invented shapes; evaluation rasterizer only. Not a measurement of any device, renderer or recognizer.

Page: E2 size 445 x 594 pt. Ink threshold: grey < 128. Continuity: fraction of centre-line samples on ink pixels, with the fixed threshold (grey < 128) and with an ink-relative threshold (midway between paper and ink). Components: 8-connected ink components (ink-relative threshold) at this DPI vs a 600 DPI reference of the same outlines; a difference means strokes merged or split by resolution. Resolution metrics use the TRUE ink (union of pen-width capsules); "outline vs ink IoU" measures how faithfully an even-odd filled outline (E2 encoding) reproduces that ink at this DPI.

## Page geometry and bitmap memory per page

| DPI | px | MP | 8-bit grey | RGBA | 4x4 supersample buffer | aspect error |
|---|---|---|---|---|---|---|
| 96 | 593 x 792 | 0.47 | 0.4 MB | 1.8 MB | 7.2 MB | 0.056 % |
| 150 | 927 x 1238 | 1.15 | 1.1 MB | 4.4 MB | 17.5 MB | 0.049 % |
| 200 | 1236 x 1650 | 2.04 | 1.9 MB | 7.8 MB | 31.1 MB | 0.009 % |
| 300 | 1854 x 2475 | 4.59 | 4.4 MB | 17.5 MB | 70.0 MB | 0.009 % |
| 400 | 2472 x 3300 | 8.16 | 7.8 MB | 31.1 MB | 124.5 MB | 0.009 % |

## Regions

| Region | Category | DPI | continuity (fixed / ink-relative) | components (this DPI / 600 ref) | outline vs ink IoU | height px | thinnest stroke px | mapping error pt |
|---|---|---|---|---|---|---|---|---|
| rs-01 | thin-strokes | 96 | 0.211 / 0.054 | 2/5 | 0.947 | 13.9 | 0.40 | 0.0e+0 |
| rs-01 | thin-strokes | 150 | 0.877 / 0.428 | 7/5 | 0.969 | 21.7 | 0.63 | 0.0e+0 |
| rs-01 | thin-strokes | 200 | 0.946 / 0.858 | 8/5 | 0.944 | 28.9 | 0.83 | 0.0e+0 |
| rs-01 | thin-strokes | 300 | 0.997 / 0.997 | 5/5 | 0.971 | 43.3 | 1.25 | 0.0e+0 |
| rs-01 | thin-strokes | 400 | 1.000 / 1.000 | 5/5 | 0.966 | 57.8 | 1.67 | 0.0e+0 |
| rs-02 | thin-strokes | 96 | 0.593 / 0.545 | 5/5 | 0.982 | 13.9 | 0.67 | 0.0e+0 |
| rs-02 | thin-strokes | 150 | 0.988 / 0.931 | 5/5 | 0.958 | 21.7 | 1.04 | 0.0e+0 |
| rs-02 | thin-strokes | 200 | 1.000 / 0.997 | 5/5 | 0.951 | 29.0 | 1.39 | 0.0e+0 |
| rs-02 | thin-strokes | 300 | 1.000 / 1.000 | 5/5 | 0.932 | 43.5 | 2.08 | 0.0e+0 |
| rs-02 | thin-strokes | 400 | 1.000 / 1.000 | 5/5 | 0.964 | 57.9 | 2.78 | 0.0e+0 |
| rs-03 | small-symbols | 96 | 0.912 / 0.752 | 5/6 | 0.949 | 4.0 | 0.80 | 0.0e+0 |
| rs-03 | small-symbols | 150 | 1.000 / 0.992 | 6/6 | 0.987 | 6.3 | 1.25 | 0.0e+0 |
| rs-03 | small-symbols | 200 | 1.000 / 1.000 | 6/6 | 0.980 | 8.4 | 1.67 | 0.0e+0 |
| rs-03 | small-symbols | 300 | 1.000 / 1.000 | 6/6 | 0.974 | 12.5 | 2.50 | 0.0e+0 |
| rs-03 | small-symbols | 400 | 1.000 / 1.000 | 6/6 | 0.965 | 16.7 | 3.33 | 0.0e+0 |
| rs-04 | superscripts | 96 | 0.849 / 0.810 | 3/2 | 1.000 | 16.0 | 0.80 | 0.0e+0 |
| rs-04 | superscripts | 150 | 1.000 / 1.000 | 2/2 | 0.963 | 25.0 | 1.25 | 0.0e+0 |
| rs-04 | superscripts | 200 | 1.000 / 1.000 | 2/2 | 0.958 | 33.3 | 1.67 | 0.0e+0 |
| rs-04 | superscripts | 300 | 1.000 / 1.000 | 2/2 | 0.965 | 49.9 | 2.50 | 0.0e+0 |
| rs-04 | superscripts | 400 | 1.000 / 1.000 | 2/2 | 0.952 | 66.6 | 3.33 | 0.0e+0 |
| rs-05 | subscripts | 96 | 0.979 / 0.929 | 2/2 | 0.897 | 11.7 | 0.80 | 0.0e+0 |
| rs-05 | subscripts | 150 | 1.000 / 1.000 | 2/2 | 0.856 | 18.4 | 1.25 | 0.0e+0 |
| rs-05 | subscripts | 200 | 1.000 / 1.000 | 2/2 | 0.886 | 24.5 | 1.67 | 0.0e+0 |
| rs-05 | subscripts | 300 | 1.000 / 1.000 | 2/2 | 0.893 | 36.7 | 2.50 | 0.0e+0 |
| rs-05 | subscripts | 400 | 1.000 / 1.000 | 2/2 | 0.906 | 49.0 | 3.33 | 0.0e+0 |
| rs-06 | fraction-bars | 96 | 0.639 / 0.628 | 2/3 | 1.000 | 26.7 | 0.67 | 0.0e+0 |
| rs-06 | fraction-bars | 150 | 0.995 / 0.702 | 2/3 | 0.994 | 41.7 | 1.04 | 0.0e+0 |
| rs-06 | fraction-bars | 200 | 1.000 / 1.000 | 3/3 | 0.991 | 55.6 | 1.39 | 0.0e+0 |
| rs-06 | fraction-bars | 300 | 1.000 / 1.000 | 3/3 | 0.980 | 83.3 | 2.08 | 0.0e+0 |
| rs-06 | fraction-bars | 400 | 1.000 / 1.000 | 3/3 | 0.984 | 111.1 | 2.78 | 0.0e+0 |
| rs-07 | greek-letters | 96 | 0.907 / 0.826 | 4/2 | 0.923 | 8.4 | 0.80 | 0.0e+0 |
| rs-07 | greek-letters | 150 | 1.000 / 0.994 | 2/2 | 0.939 | 13.1 | 1.25 | 0.0e+0 |
| rs-07 | greek-letters | 200 | 1.000 / 1.000 | 2/2 | 0.939 | 17.5 | 1.67 | 0.0e+0 |
| rs-07 | greek-letters | 300 | 1.000 / 1.000 | 2/2 | 0.933 | 26.2 | 2.50 | 0.0e+0 |
| rs-07 | greek-letters | 400 | 1.000 / 1.000 | 2/2 | 0.940 | 35.0 | 3.33 | 0.0e+0 |
| rs-08 | diagram-labels | 96 | 0.882 / 0.850 | 5/3 | 0.940 | 8.0 | 0.67 | 0.0e+0 |
| rs-08 | diagram-labels | 150 | 0.994 / 0.975 | 3/3 | 0.929 | 12.5 | 1.04 | 0.0e+0 |
| rs-08 | diagram-labels | 200 | 1.000 / 1.000 | 3/3 | 0.949 | 16.7 | 1.39 | 0.0e+0 |
| rs-08 | diagram-labels | 300 | 1.000 / 1.000 | 3/3 | 0.780 | 25.0 | 2.08 | 0.0e+0 |
| rs-08 | diagram-labels | 400 | 1.000 / 1.000 | 3/3 | 0.828 | 33.3 | 2.78 | 0.0e+0 |
| rs-09 | cropped-regions | 96 | 0.976 / 0.963 | 4/3 | 0.917 | 19.9 | 1.07 | 0.0e+0 |
| rs-09 | cropped-regions | 150 | 1.000 / 1.000 | 3/3 | 0.938 | 31.2 | 1.67 | 0.0e+0 |
| rs-09 | cropped-regions | 200 | 1.000 / 1.000 | 3/3 | 0.933 | 41.6 | 2.22 | 0.0e+0 |
| rs-09 | cropped-regions | 300 | 1.000 / 1.000 | 3/3 | 0.923 | 62.3 | 3.33 | 0.0e+0 |
| rs-09 | cropped-regions | 400 | 1.000 / 1.000 | 3/3 | 0.927 | 83.1 | 4.44 | 0.0e+0 |
| rs-10 | low-contrast | 96 | 0.000 / 0.629 | 18/4 | 0.911 | 13.3 | 0.67 | 0.0e+0 |
| rs-10 | low-contrast | 150 | 0.000 / 0.887 | 4/4 | 0.938 | 20.8 | 1.04 | 0.0e+0 |
| rs-10 | low-contrast | 200 | 0.000 / 1.000 | 4/4 | 0.956 | 27.7 | 1.39 | 0.0e+0 |
| rs-10 | low-contrast | 300 | 0.000 / 1.000 | 4/4 | 0.949 | 41.6 | 2.08 | 0.0e+0 |
| rs-10 | low-contrast | 400 | 0.000 / 1.000 | 4/4 | 0.950 | 55.5 | 2.78 | 0.0e+0 |
| rs-11 | low-contrast | 96 | 0.000 / 0.998 | 6/6 | 0.942 | 19.9 | 1.33 | 0.0e+0 |
| rs-11 | low-contrast | 150 | 0.000 / 1.000 | 6/6 | 0.942 | 31.2 | 2.08 | 0.0e+0 |
| rs-11 | low-contrast | 200 | 0.000 / 1.000 | 6/6 | 0.948 | 41.6 | 2.78 | 0.0e+0 |
| rs-11 | low-contrast | 300 | 0.000 / 1.000 | 6/6 | 0.949 | 62.3 | 4.17 | 0.0e+0 |
| rs-11 | low-contrast | 400 | 0.000 / 1.000 | 6/6 | 0.945 | 83.1 | 5.56 | 0.0e+0 |

## Lowest passing DPI per region (ink-relative continuity ≥ 0.98 and components equal to the 600 DPI reference, at that DPI and every higher one)

| Region | Category | Lowest passing DPI | Fixed threshold (grey < 128) ever passes? |
|---|---|---|---|
| rs-01 | thin-strokes | 300 | yes |
| rs-02 | thin-strokes | 200 | yes |
| rs-03 | small-symbols | 150 | yes |
| rs-04 | superscripts | 150 | yes |
| rs-05 | subscripts | 150 | yes |
| rs-06 | fraction-bars | 200 | yes |
| rs-07 | greek-letters | 150 | yes |
| rs-08 | diagram-labels | 200 | yes |
| rs-09 | cropped-regions | 150 | yes |
| rs-10 | low-contrast | 200 | **no** |
| rs-11 | low-contrast | 96 | **no** |

Region descriptions:

- rs-01: word at 0.3 pt pen width
- rs-02: word at 0.5 pt pen width
- rs-03: + - = < > at 5 pt
- rs-04: exponent 2 at 5 pt, 1.5 pt from its base x
- rs-05: subscript n at 5 pt beside a
- rs-06: fraction bar 0.5 pt thick between 1 and 2, 2 pt gaps
- rs-07: alpha-like symbol at 6 pt next to a 6 pt a (confusable pair)
- rs-08: diagram label F_N at 6 pt next to an arrow
- rs-09: word cut by a crop window at its middle (must be reported as cut, mapped exactly)
- rs-10: grey ink (level 160) at 0.5 pt (pencil- or highlighter-like; unverified on the device)
- rs-11: light ink (level 200) at 1.0 pt
