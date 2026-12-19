# CLAUDE.md: Disc Golf Designer

Vite + TypeScript PWA (no framework). Run `npm test` (vitest) and `npm run build` before claiming done.
For UI changes, also run `npm run build && npx vite preview` and screenshot it with Playwright
(desktop 1400x900 and an iPhone device profile), then look at the screenshots.

## Architecture
- `src/core/` is pure, DOM-free, and tested in Node. ALL geometry and estimate math lives here.
  - `molds.ts`: port of RyanMarr/parametric-disc-golf (MIT): 28 PDGA-verified molds, Bezier
    profile (flat-top), flight estimate. Keep the attribution header.
  - `profile.ts`: mold -> PRINT coordinates (z=0 = top face on the bed); `printSafeSolid()` adds
    the minimal 45° shoulder (additive only); Pappus volume; overhang check (<= 45°).
  - `shell.ts`: slicer-style shell/sparse-core split of the cross-section (scanline raster).
  - `quantize.ts`: raster -> filament labels (nearest color, mode filter, islands, `removePinches`).
  - `contours.ts`: exact pixel-edge loop tracing (4-connectivity, right-turn rule).
  - `mesh.ts`: earcut extrusion (walls built from the cap's boundary edges, so parts are
    always watertight), revolve, manifold check.
  - `disc.ts`: assembles body + one part per color; art is mirrored in X (it prints face-down).
    `volumeModel()` gives the same volumes without meshing, for live estimates.
  - `estimate.ts`: grams/time with constants FITTED to PrusaSlicer (`scripts/calibrate.ts`,
    `docs/VALIDATION.md`). Don't hand-tune them; re-run the calibration instead.
  - `checks.ts`: PDGA Technical Standards limits + manufacturability.
- `src/export/`: Bambu 3MF (parts' AMS slots in `Metadata/model_settings.config`, the format
  read by BambuStudio `bbs_3mf.cpp`), binary STL, print guide markdown.
- `src/ui/` + `src/main.ts`: DOM UI, three.js preview (art is a texture there; real meshes
  are built only on export).
- `src/data/`: printers and the 9-line filament library. Densities, temps, speeds, costs and hex
  colors come from BambuStudio's profiles; body ratings from field reports (docs/RESEARCH.md).

## Rule: proven sources only
Shapes, formulas and constants must come from a cited source or a measured fit (docs/RESEARCH.md,
docs/VALIDATION.md). If something is a guess, label it as one in the code and the UI.

## Invariants (tests enforce them)
- Every exported part is manifold after welding vertices by position.
- Art parts tile the top slab exactly (sum of areas = pi * flatRadius^2).
- All molds print support-free in print-safe mode; the nose radius stays d/2.
- Estimates stay within 6% weight / 20% time of the pinned PrusaSlicer results.
- All colors in one disc share one material family.

`legacy/streamlit/` is the old Python app. Don't extend it.
