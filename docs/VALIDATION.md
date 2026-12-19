# Validation

## Estimates vs. a real slicer

Weight and time come from a model (`src/core/estimate.ts`) fitted to PrusaSlicer 2.7.2
output. Bambu Studio has no Linux CLI build in this environment, so the config
(`calibration/prusaslicer_a1_like.ini`) copies the Bambu A1 "0.20mm Standard" numbers
from BambuStudio's profiles:

- Speeds: outer wall 200, inner wall 300, sparse infill 270, solid infill 250, first
  layer 50, travel 700 mm/s.
- Acceleration 6000. Max volumetric speed 18 mm³/s.
- 4 walls, 5 top / 3 bottom shell layers, 0.2 mm layers.
- PETG at 1.28 g/cm³.

Molds were exported with `npx tsx scripts/export-molds.ts` (print-safe shoulder, plain
top) and sliced at three infill densities in two patterns.

| Mold | Pattern | Infill | Slicer g | Slicer time |
|---|---|---|---|---|
| Aviar | grid | 15% | 155.33 | 3h 24m 46s |
| Aviar | grid | 30% | 179.03 | 3h 57m 20s |
| Aviar | grid | 50% | 211.52 | 4h 40m 9s |
| Aviar | gyroid | 15% | 151.83 | 3h 51m 38s |
| Aviar | gyroid | 30% | 176.56 | 5h 46m 38s |
| Aviar | gyroid | 50% | 207.43 | 8h 10m 48s |
| Destroyer | grid | 15% | 121.00 | 2h 22m 40s |
| Destroyer | grid | 30% | 138.81 | 2h 46m 36s |
| Destroyer | grid | 50% | 164.87 | 3h 26m 11s |
| Destroyer | gyroid | 15% | 120.70 | 2h 52m 14s |
| Destroyer | gyroid | 30% | 137.07 | 4h 9m 43s |
| Destroyer | gyroid | 50% | 162.13 | 6h 7m 41s |
| Teebird | grid | 15% | 132.67 | 2h 52m 59s |
| Teebird | grid | 30% | 154.27 | 3h 24m 12s |
| Teebird | grid | 50% | 182.07 | 3h 58m 22s |
| Teebird | gyroid | 15% | 130.42 | 3h 21m 19s |
| Teebird | gyroid | 30% | 152.18 | 4h 56m 34s |
| Teebird | gyroid | 50% | 178.43 | 6h 57m 27s |
| Mini marker | grid | 30% | 27.03 | 39m 26s |
| Mini marker | gyroid | 20% | 24.95 | 38m 31s |
| Mini marker | gyroid | 50% | 29.03 | 57m 9s |

`npx tsx scripts/calibrate.ts <gcode dir>` fits:

- effective wall width 0.64 mm (shell/core split);
- infill k: grid 1.115, gyroid 1.059;
- shell flow 12.1 mm³/s, grid 7.78 mm³/s, gyroid 3.07 mm³/s;
- slicer fixed time 231 s.

**Result:** weight RMS error 3.3 g (worst 5%). Time is within ±14% (worst: mini marker −14%,
Teebird grid 15% −11%).

The app adds 5 min of A1 start-up (homing, bed leveling, wipe) that the slicer leaves
out. It scales flow down for slower filaments (TPU 95A HF: 12 mm³/s max, so ×0.67).
Color changes are counted per art layer × (colors − 1), at 85 s and 0.5 g each.

Tests pin four of these slicer results (weight within 6%, time within 20%).

**Not validated:**
- Bambu Studio's own estimate, which differs from PrusaSlicer.
- TPU-specific speeds beyond the max-volumetric scaling.
- A real print on a scale.

## Geometry

- All 28 molds and the mini print with no overhang over 45° in print-safe mode (test).
  The nose radius equals the PDGA diameter / 2.
- Every exported part is watertight after welding vertices the way a slicer does (test).
  It was also checked with trimesh on a downloaded 3-color export.
- Art parts tile the top slab exactly.

## Not validated yet

- Opening the `.3mf` in the Bambu Studio GUI. The structure follows Bambu Studio's reader
  source and Kromacut's proven layout, but has not been opened by hand.
- A physical print, its weight and a throw.
