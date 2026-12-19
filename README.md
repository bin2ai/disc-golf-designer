<div align="center">
  <img src="public/icons/icon-192.png" alt="" width="80" height="80">
  <h1>Disc Golf Designer</h1>
  <p><b>Design a custom multi-color 3D-printed disc golf disc from a photo, an AI prompt, or text, then export a Bambu Studio project that's ready to print.</b></p>
</div>

Think MakerWorld's keychain maker, but for a disc you can actually throw, built on what has been shown to work. See [docs/RESEARCH.md](docs/RESEARCH.md) for the sources behind every choice and [docs/VALIDATION.md](docs/VALIDATION.md) for how the numbers were checked.

1. **Pick a real mold.** Choose from 28 PDGA-certified molds (Aviar, Buzzz, Teebird, Destroyer and more) whose diameter, height, rim depth and rim thickness come from their PDGA certification pages, with cross-sections from [parametric-disc-golf](https://github.com/RyanMarr/parametric-disc-golf) (MIT). You can tweak them with PDGA limit checks and see estimated flight numbers next to the published ones.
2. **Add top-face art.** Upload an image, **generate one with AI** (your prompt is wrapped so the art comes out circular, bold and flat), or build a **text badge**.
3. **Pick colors.** One body color plus up to 3 art colors (AMS Lite = 4 slots), auto-matched to **official Bambu spool colors**.
4. **Print.** Pick a target weight and the app solves the infill, then shows cost, print time and checks. Export a **Bambu Studio `.3mf`** with every color pre-assigned to its AMS slot, STLs, and a print guide.

It runs in the browser on desktop or phone, installs as a **PWA**, and works offline.

## What it's based on

| Decision | Why |
|---|---|
| **TPU body** (TPU 95A HF ★5, TPU for AMS ★3) | The 3D-printed discs that are PDGA-approved (Grassland Mallard, PrintPractical Extruder) are TPU. Disc printers report PLA/PETG shattering on tree hits. |
| **Top face down, flat top** | How printed discs are made (parametric-disc-golf's flat-top mode, MakerLab's facedown mode). The art is the first 2-5 layers, inlaid flush. |
| **45° shoulder** | The molds' top edge would overhang 76-86° face-down. The app adds the smallest 45° shoulder; the rim, nose, wing and depth are untouched. You can also choose "Exact mold" and print with supports. |
| **2-4 walls, gyroid, tune infill to weight** | The recipe people who print discs converge on; 150-181 g is the reported weight range. |
| **Estimates fitted to slicer output** | Weight within ~5% and time within ~15% of PrusaSlicer with Bambu A1 speeds, across 4 molds × 2 patterns × 3 densities. |
| **Bambu data from Bambu's own profiles** | Densities, temperatures, max speeds, costs and spool hex colors are read from BambuStudio's profile files. |
| **3MF layout** | Follows Bambu Studio's reader source and Kromacut's proven file layout. |

## Filament library (9 Bambu lines)

| Line | As the disc body |
|---|---|
| **TPU 95A HF** ★★★★★ | The proven disc material. External spool, so **single color only**. |
| **TPU for AMS** ★★★ | TPU with multi-color art on the AMS Lite. Harder (68D) and less proven. |
| PETG HF / PETG Translucent ★★ | Easy multi-color; fine for minis and light putting, but shatters on trees. |
| PLA Tough+ ★★, PLA Basic / Matte / Silk+ / Glow ★ | Display, minis and accent art. |

Prices default to Bambu Studio's filament costs and can be edited. All colors in a disc must share one material family.

## Printers

Bambu Lab A1 (Combo), A1 mini, P1S, X1C and H2D. A full-size disc (~212 mm) needs a 256 mm bed. The A1 mini fits the mini marker disc.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # molds, topology, slicer-calibrated estimates, 3MF structure
npm run build      # static site in dist/ (deploys to GitHub Pages via CI)
```

## AI art

- **Pollinations** (default): free, no key.
- **OpenAI** (`gpt-image-1`): paste your key on the Art tab. It's stored only in your browser's localStorage and sent only to api.openai.com.

## Roadmap

- Split-and-glue print mode (Kitty Hawk's method) to keep the exact mold shoulder without supports.
- Import your own mold STL.
- Side-rim and underside art.
- Vector smoothing of the art edges (currently exact 0.3–0.5 mm pixel steps).
- Web Worker for the export mesh on very fine art.
- iOS / Android app: wrap `dist/` with [Capacitor](https://capacitorjs.com/) (`npx cap add ios`). The app is already offline-capable and touch-first.

## Notes and caveats

- **Not yet done:** a physical print, weigh-in and throw of a disc from this app, and opening its `.3mf` in the Bambu Studio GUI by hand. Weight and time are validated against PrusaSlicer, not Bambu Studio.
- Cross-sections are parametric fits to PDGA numbers, not manufacturers' CAD. With the print-safe shoulder, and in printed plastic, flight will differ from the molded disc. Test-throw it, and inspect before throwing hard.
- PDGA numbers are checks only. A home-printed disc is not PDGA-approved for sanctioned play.
- Mold data and flight fit: [parametric-disc-golf](https://github.com/RyanMarr/parametric-disc-golf), MIT, © 2026 Ryan Marr.
- The previous Python/Streamlit version lives in [`legacy/streamlit/`](legacy/streamlit/).

MIT licensed.
