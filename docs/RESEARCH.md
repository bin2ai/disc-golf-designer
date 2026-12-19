# What this app is based on

Every design decision below points at the source that proved it. Research was done on
2026-12-19. Some sites (makerworld.com, printables.com, pdga.com, reddit.com) could not be
fetched from the build environment, so claims about them come from search-engine summaries
and are marked *(search summary)*. Anything read directly is marked *(read)*.

## 1. Printed discs that work in practice

**3D-printed discs can be PDGA-approved, and the approved ones are TPU.**

| Disc | Evidence |
|---|---|
| Grassland Discs Mallard | PDGA-approved 2025-09-22 (cert 25-146, 21.6 cm, max 179.3 g). Grassland prints its discs in TPU and says every disc is "designed with FDM in mind". *(search summary of the PDGA page and grasslanddiscs.ca)* |
| PrintPractical Extruder | PDGA-approved 2023-12-04 (cert 23-266, max 174.3 g), reportedly printed in TPU on a home printer. *(search summary)* |
| Makers Mallard ([MakerWorld 2758775](https://makerworld.com/models/2758775)) | Grassland's maker release. It warns that printed discs "can fail differently than injection molded discs, especially if printed with poor layer adhesion or unsuitable materials". *(search summary)* |

Community designs that people have printed and thrown *(search summaries)*:

| Design | Material | Settings | Report |
|---|---|---|---|
| [Kitty Hawk](https://makerworld.com/en/models/2097041) | TPU 95A | 4 glued parts, 15-40% gyroid, 2 walls, 0.15 mm | 173 g; weigh the parts and tune infill to hit the weight |
| [Deuz "Worlds Most Overstable"](https://makerworld.com/en/models/435830) | TPU 90A/95A | 2-4 walls, gyroid ~50%, smooth/engineering plate | AMS-type TPU "doesn't seem to have the durability to hold up against trees" |
| [RxWoody TPU putter](https://makerworld.com/en/models/1842329) | TPU only ("PLA will break") | 0.2 mm, 2 walls, 100% | 181 g, ~12.9 h |
| [AlexA PETG putter](https://makerworld.com/en/models/485916) | PETG ("TPU may be better") | 6 walls, 27% | ~176 g; tune walls/infill to hit weight |
| [shawn.mek midrange](https://makerworld.com/en/models/467789) | TPU recommended | | the PETG print "exploded into a dozen pieces on first big tree hit" |
| [Mike Jackson driver](https://makerworld.com/en/models/391449) | TPU | | PLA/PETG "won't last" |

**Consensus recipe, and what the app does with it:**

| Finding (independent sources) | In the app |
|---|---|
| TPU 95A (90A OK) is the disc material (8+) | TPU 95A HF is the top-rated body (★5). |
| PLA and PETG crack or shatter on tree hits (5) | PETG ★2, PLA ★1-2, with that warning shown. |
| AMS-type TPU holds up worse (2) | TPU for AMS is ★3 and says so. It is the only way to get TPU with multi-color art on an AMS Lite, but nobody has reported throwing a full-size TPU disc with AMS art yet. |
| Print top face down with a flat top, no supports (RyanMarr; Deuz) | Flat top + 45° shoulder (below). |
| 2-4 walls, gyroid, tune infill to the target weight (3-5) | Defaults: 4 walls, gyroid, and "hit target weight" solves the infill. |
| 0.2 mm layers on a 0.4 nozzle is most common (4) | 0.2 mm. |
| Smooth PEI or engineering plate with glue stick for TPU (2) | Shown as the TPU plate. |
| 150-181 g, 3.3-13 h per disc (5) | Target weight defaults to 170 g (or the mold's PDGA max). |

## 2. Disc shapes

The molds come from [RyanMarr/parametric-disc-golf](https://github.com/RyanMarr/parametric-disc-golf)
(MIT, © 2026 Ryan Marr) *(read)*:

- **28 molds.** Diameter, height, rim depth and rim thickness were "scraped from each mold's
  official PDGA certification page" (July 2026). Max weights equal 8.3 g/cm × diameter,
  which cross-checks them.
- **Bezier cross-section** with nose, wing, bead and fillet parameters fitted to each
  mold's silhouette. This is a fit, not the manufacturer's CAD.
- **flat_top mode**, which that project offers because "discs print upside down (top on
  the plate)" and a domed top "touches the plate at a single point". The port is in
  `src/core/molds.ts`.
- **Flight estimate:** a least-squares fit on the same 28 molds. Leave-one-out error is
  ±0.56 speed, ±0.78 glide, ±0.75 turn and ±0.69 fade.

**The one change this app makes:** in flat-top mode the source's shoulder leaves the top
edge almost horizontally. Printed face-down, that steps 0.4-1.4 mm outward per 0.2 mm
layer (76-86° overhangs), which needs supports. `printSafeSolid()` replaces only that
edge with the smallest 45° shoulder that contains the original. Because this only adds
material, the nose, wing, bead, rim depth and plate are unchanged. The added width is
3-17 mm (17 mm on the Tilt, whose parting line sits at the top). The app shows the
original as a red dashed line and offers "Exact mold (needs supports)" instead. A split-
and-glue approach (Kitty Hawk) is the proven alternative and is on the roadmap.

## 3. PDGA rules

Sources: [PDGA Technical Standards guidelines](https://www.pdga.com/technical-standards/guidelines),
the [disc certification form](https://www.pdga.com/technical-standards/disc-certification-request)
and the [manufacturer guidelines](https://pdga.com/node/23182) *(search summaries; pdga.com was
blocked)*.

- Diameter 21-30 cm.
- Rim depth 5-12% of diameter and at least 1.1 cm. The 6.7% figure is for the Super Class only.
- Rim thickness at most 2.6 cm. Inside rim diameter at least 15.8 cm. Flight plate at most 0.5 cm.
- Weight at most 8.3 g per cm of diameter. A 200 g cap is likely (secondary sources).
- Not checked by the app: rim configuration ≥ 26 (a gauge procedure), the 1.6 mm
  leading-edge radius gauge, and flexibility ≤ 27 lb.
- 3D-printed discs can be approved, but only for registered manufacturers submitting
  samples. A home print is not legal for sanctioned play.

## 4. Filaments and printer data

Read from Bambu's own slicer profiles ([BambuStudio](https://github.com/bambulab/BambuStudio)
`resources/profiles/BBL/`) *(read)*: densities, default costs, temperatures and A1 max
volumetric speeds per filament (`Bambu <line> @base.json`, `@BBL A1`, `fdm_filament_*`).
Spool colors and hex codes come from `filament/filaments_color_codes.json`. A1 filament
change is `machine_load_filament_time` 25 s + unload 29 s. Flush volume is 60-900 mm³ per
change (`FlushVolCalc.cpp`).

Bambu's store lists **TPU for AMS** as "AMS & AMS lite Compatible"
([Bambu EU store](https://eu.store.bambulab.com/en-fi/collections/pc-tpu/products/tpu-for-ams)).
**TPU 95A HF** is not AMS / AMS Lite compatible
([Bambu forum](https://forum.bambulab.com/t/ams-ams-lite-not-compatible/114843)), so it prints
from the external spool and is single-color only.

## 5. Art and the Bambu 3MF

- **Face-down art:** MakerWorld's MakerLab keychain tool has a "facedown mode" with about
  1 mm image thickness *(search summary)*. The app prints the art as the first 2-5 layers
  (0.4-1.0 mm).
- **Minimum feature about 0.8 mm** (2 × 0.4 mm line width): the speck-cleanup default.
- **3MF reader:** BambuStudio `src/libslic3r/Format/bbs_3mf.cpp` *(read)*:
  - `model_settings.config` per-part `extruder` values are read for every file.
  - `project_settings.config` is ignored unless Application starts with `BambuStudio-`.
  - Color groups make Bambu Studio erase the part extruders.
- **3MF writer pattern:** [Kromacut](https://github.com/vycdev/Kromacut) (AGPL; studied for
  the file layout only, no code copied) *(read)*: `BambuStudio:3mfVersion`, one assembly
  object with per-part extruders, and `<plate>` / `<assemble>` blocks. Kromacut also
  writes a large project_settings.config for OrcaSlicer and documents crashes when its
  arrays are inconsistent. This app writes none.

## 6. Proven algorithms used

- Pappus's centroid theorem: exact volume of revolution.
- [earcut](https://github.com/mapbox/earcut) (Mapbox): polygon triangulation.
- CIE L\*a\*b\* color distance with k-means: palette matching.
- Pixel-edge contour tracing: exact, watertight art boundaries.
