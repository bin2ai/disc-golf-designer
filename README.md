<div align="center">
  <img src="public/icons/icon-192.png" alt="" width="80" height="80">
  <h1>Disc Golf Designer</h1>
  <p><b>Design a custom multi-color 3D-printed disc golf disc from a photo, an AI prompt, or text, then export a Bambu Studio project that's ready to print.</b></p>
</div>

Think MakerWorld's keychain maker, but for a disc you can actually throw:

1. **Pick a mold**: putter, midrange, fairway driver or mini marker. You can tune diameter, height, rim, plate, nose, shoulder and inner lip, with a live cross-section.
2. **Add top-face art**: upload an image, **generate one with AI** (your prompt is wrapped so the art comes out circular, bold and flat), or build a **text badge** with arc text and a ring.
3. **Pick colors**: one disc-body color plus up to 3 art colors (AMS Lite = 4 slots). Colors are **auto-matched to real Bambu filaments** in the same material family, so the art fuses to the disc.
4. **Print**: see the weight, filament cost, print time, color changes and purge waste, plus a manufacturability checklist. Then export a **Bambu Studio `.3mf`** with every color pre-assigned to its AMS slot (or an STL per color), plus a print guide with the exact settings.

It runs in the browser on desktop or phone, installs as a **PWA**, and works offline. Everything is processed on your device.

## Why it prints well

The disc prints **upside-down, top face on the textured plate**. That one decision is what makes the art practical:

- The art lives in the **first 2–4 layers only** (0.4 / 0.6 / 0.8 mm), like MakerWorld coasters. Color changes happen only there, so a 3-color disc costs about 6 changes, not hundreds.
- The top face comes out perfectly flat with the plate texture, and the art is inlaid flush (it isn't a raised sticker, so it won't wear off).
- The cavity opens upward, so the rim and flight plate need **no supports**. Every shape is checked so the shoulder stays at or under 45° from vertical.
- Art is cleaned for a 0.4 mm nozzle: nearest-filament mapping (no dithering noise), a majority filter, removal of specks too small to print, and diagonal-pinch repair.
- Each color is an exact, **watertight** extruded part that tiles the top slab with no gaps or overlaps. That's verified in the tests by welding vertices the way a slicer does.
- **Target weight → infill**: pick a weight (for example 168 g) and the app solves for the infill that hits it. Walls and shells stay solid.

## Filament library (8 lines)

| Line | Role |
|---|---|
| **Bambu PETG HF** ★★★★★ | Recommended body: tough, survives trees and cold |
| Bambu PETG Translucent | Glassy body, pairs with PETG HF art |
| Bambu PLA Tough+ | Easiest strong-ish body, PLA art colors |
| Bambu PLA Basic / Matte | Widest colors; brittle as a body (casual / wall-hanger) |
| Bambu PLA Silk+ / Glow | Accent art only |
| Bambu TPU 95A HF | Single-color flexible experiments (not AMS Lite) |

Prices are editable estimates ($/kg) on the Print tab. Mixing PLA and PETG in one disc is flagged as a failure, because the art layer would peel.

## Printers

Bambu Lab A1 (Combo), A1 mini, P1S, X1C and H2D. A full-size disc (~212 mm) needs a 256 mm bed. The A1 mini fits the mini marker disc.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # geometry, topology, estimates, 3MF structure
npm run build      # static site in dist/ (deploys to GitHub Pages via CI)
```

## AI art

- **Pollinations** (default): free, no key.
- **OpenAI** (`gpt-image-1`): paste your key on the Art tab. It's stored only in your browser's localStorage and sent only to api.openai.com.

## Roadmap

- Side-rim and underside art; a bead option; domed tops via variable-height art.
- Vector smoothing of the art edges (currently exact 0.3–0.5 mm pixel steps).
- Web Worker for the export mesh on very fine art.
- iOS / Android app: wrap `dist/` with [Capacitor](https://capacitorjs.com/) (`npx cap add ios`). The app is already offline-capable and touch-first.

## Notes and caveats

- Weight, cost and time are transparent planning estimates (see `src/core/estimate.ts`). Bambu Studio's slice preview is the final word.
- PDGA numbers are sanity checks. A home-printed disc is not PDGA-approved for sanctioned play.
- The previous Python/Streamlit version lives in [`legacy/streamlit/`](legacy/streamlit/).

MIT licensed.
