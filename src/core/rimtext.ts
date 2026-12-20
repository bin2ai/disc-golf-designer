// Small name lettering curved along the rim of the art. The pure parts live here:
// finding the quietest stretch of the rim, picking a readable color for it, and
// stamping a rasterized text mask (drawn in the browser) into the label grid.

import { hexToLab, type Lab } from './color';

/** Color distance weighted toward lightness, which is what makes small text readable. */
const readDist = (a: Lab, b: Lab): number => 2 * (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
import type { LabelGrid } from './quantize';

export interface ArcSpot {
  /** Center angle of the window, radians, canvas convention (y down, -PI/2 = top). */
  angle: number;
  /** Most common label in the window: what the text sits on. */
  background: number;
  /** 0 = one flat color, 1 = nothing but detail. */
  busy: number;
}

const TOP = -Math.PI / 2;

/**
 * Score every angular window of width `span` in the ring r0..r1 (pixels from the
 * grid center) by how much is going on: the share of cells that are not the
 * window's majority color. Returns the calmest window, nudged toward the top of
 * the disc on near-ties. With `fixed` set, just reports that window.
 */
export function quietestArc(g: LabelGrid, r0: number, r1: number, span: number, fixed: number | null = null, mask?: Uint8Array): ArcSpot {
  const { width: w, height: h, labels } = g;
  const cx = w / 2, cy = h / 2;
  const BINS = 360;
  let maxLabel = 0;
  for (const l of labels) if (l > maxLabel) maxLabel = l;
  const L = maxLabel + 1;
  const hist = new Float64Array(BINS * L);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const r = Math.hypot(dx, dy);
      if (r < r0 || r > r1) continue;
      const i = y * w + x;
      if (mask && !mask[i]) continue;
      const b = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * BINS) % BINS;
      hist[b * L + labels[i]]++;
    }
  }
  const half = Math.max(1, Math.round((span / (2 * Math.PI)) * BINS / 2));
  const window = (center: number): ArcSpot => {
    const cb = Math.round(((center + Math.PI) / (2 * Math.PI)) * BINS);
    const counts = new Float64Array(L);
    for (let k = -half; k <= half; k++) {
      const b = (((cb + k) % BINS) + BINS) % BINS;
      for (let l = 0; l < L; l++) counts[l] += hist[b * L + l];
    }
    let total = 0, bg = 0;
    for (let l = 0; l < L; l++) { total += counts[l]; if (counts[l] > counts[bg]) bg = l; }
    return { angle: center, background: bg, busy: total ? 1 - counts[bg] / total : 1 };
  };
  if (fixed !== null) return window(fixed);
  let best: ArcSpot | null = null, bestScore = Infinity;
  for (let deg = -180; deg < 180; deg += 3) {
    const s = window((deg * Math.PI) / 180);
    // Prefer where text reads level (top or bottom, not up the sides), then the top.
    const score = s.busy + 0.15 * Math.cos(s.angle) ** 2 + 0.04 * (1 - Math.cos(s.angle - TOP)) / 2;
    if (score < bestScore) { bestScore = score; best = s; }
  }
  return best!;
}

/** The palette entry that stands out most against `background` (and against every
 * `exclude` color too, e.g. the outline, so a fill never melts into its outline). */
export function contrastLabel(palette: string[], background: number, exclude: number[] = []): number {
  const bg = hexToLab(palette[background] ?? '#ffffff');
  let best = background === 0 ? 1 : 0, bd = -1;
  palette.forEach((hex, i) => {
    if (i === background || exclude.includes(i)) return;
    const lab = hexToLab(hex);
    const d = Math.min(readDist(lab, bg), ...exclude.map((e) => readDist(lab, hexToLab(palette[e]))));
    if (d > bd) { bd = d; best = i; }
  });
  return best;
}

/** Cells within `radius` of any ink cell (not counting the ink itself). */
function ringAround(text: Uint8Array, w: number, h: number, radius: number): Uint8Array {
  const out = new Uint8Array(w * h);
  if (radius <= 0) return out;
  const r2 = radius * radius + radius;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!text[y * w + x]) continue;
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > r2) continue;
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h && !text[yy * w + xx]) out[yy * w + xx] = 1;
    }
  }
  return out;
}

/**
 * Stamp `text` (1 = ink) into the grid as `label`, ringed by a `halo`-pixel outline of
 * `haloLabel`. With `gap` > 0, a further `gap` pixels of `gapLabel` go outside the
 * outline so it never merges with art of the same color (a black outline next to a
 * black helicopter).
 */
export function stampText(g: LabelGrid, text: Uint8Array, label: number, haloLabel: number, halo: number, mask?: Uint8Array, gapLabel = haloLabel, gap = 0): void {
  const { width: w, height: h, labels } = g;
  const set = (m: Uint8Array, l: number) => { for (let i = 0; i < w * h; i++) if (m[i] && (!mask || mask[i])) labels[i] = l; };
  if (gap > 0) set(ringAround(text, w, h, halo + gap), gapLabel);
  set(ringAround(text, w, h, halo), haloLabel);
  set(text, label);
}
