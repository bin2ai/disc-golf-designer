# CLAUDE.md: Disc Golf Designer

Vite + TypeScript PWA (no framework). Run `npm test` (vitest) and `npm run build` before claiming done.
For UI changes, also run `npm run build && npx vite preview` and screenshot it with Playwright
(desktop 1400x900 and an iPhone device profile), then look at the screenshots.

## Architecture
- `src/core/` is pure, DOM-free, and tested in Node. ALL geometry and estimate math lives here.
  - `profile.ts`: parametric rim cross-section in PRINT coordinates (z=0 = top face on the bed),
    presets, Pappus volume, overhang check (must stay <= 45°).
  - `quantize.ts`: raster -> filament labels (nearest color, mode filter, islands, `removePinches`).
  - `contours.ts`: exact pixel-edge loop tracing (4-connectivity, right-turn rule).
  - `mesh.ts`: earcut extrusion (walls built from the cap's boundary edges, so parts are
    always watertight), revolve, manifold check.
  - `disc.ts`: assembles body + one part per color; art is mirrored in X (it prints face-down).
    `volumeModel()` gives the same volumes without meshing, for live estimates.
  - `estimate.ts` / `checks.ts`: grams, cost, time, purge, infill-for-weight, manufacturability.
- `src/export/`: Bambu 3MF (parts' AMS slots in `Metadata/model_settings.config`, the format
  read by BambuStudio `bbs_3mf.cpp`), binary STL, print guide markdown.
- `src/ui/` + `src/main.ts`: DOM UI, three.js preview (art is a texture there; real meshes
  are built only on export).
- `src/data/`: printers and the 8-line filament library (prices are editable estimates).

## Invariants (tests enforce them)
- Every exported part is manifold after welding vertices by position.
- Art parts tile the top slab exactly (sum of areas = pi * flatRadius^2).
- All presets print support-free and can reach their class weight via infill.
- All colors in one disc share one material family.

`legacy/streamlit/` is the old Python app. Don't extend it.
