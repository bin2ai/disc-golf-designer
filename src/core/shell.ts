// Slicer-style split of the disc's volume into solid shell (walls + top/bottom
// layers, printed 100% regardless of infill) and the sparse-infill core.
//
// Works on the (r, z) cross-section: a cell is sparse core when it is inside the
// part, at least `wallThickness` from the boundary horizontally within its layer,
// and at least `shellThickness` from open air vertically. Volumes are weighted by
// 2*pi*r. Validated against PrusaSlicer output (see docs/VALIDATION.md).

import type { MoldParams } from './molds';
import { buildProfile, type Pt, type ShoulderMode } from './profile';

export interface ShellSplit {
  total: number; // mm^3 (body + top slab)
  sparse: number; // mm^3 of core that gets sparse infill
  shell: number; // mm^3 printed solid
}

export function shellSplit(
  params: MoldParams,
  artDepth: number,
  walls: number,
  bottomLayers: number, // solid layers on the plate side (the art face)
  topLayers: number, // solid layers under open air above (rim bottom, plate underside)
  layerHeight: number,
  lineWidth = 0.45,
  mode: ShoulderMode = 'chamfer',
): ShellSplit {
  const prof = buildProfile(params, artDepth, mode);
  // The whole solid (art slab + body) is one cross-section.
  const poly: Pt[] = prof.solid;
  const R = params.d / 2 + 1;
  const H = params.h;
  const dr = 0.1;
  const nz = Math.round(H / layerHeight);
  const nr = Math.ceil(R / dr);
  const inside: Uint8Array[] = [];
  for (let k = 0; k < nz; k++) {
    // Scanline: crossings of this layer's mid-plane with the polygon, filled pairwise.
    const z = (k + 0.5) * layerHeight;
    const xs: number[] = [];
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [ri, zi] = poly[i], [rj, zj] = poly[j];
      if (zi > z !== zj > z) xs.push(((rj - ri) * (z - zi)) / (zj - zi) + ri);
    }
    xs.sort((a, b) => a - b);
    const row = new Uint8Array(nr);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const a = Math.max(0, Math.ceil(xs[q] / dr - 0.5));
      const b = Math.min(nr - 1, Math.floor(xs[q + 1] / dr - 0.5));
      for (let i = a; i <= b; i++) row[i] = 1;
    }
    inside.push(row);
  }
  const wallCells = Math.round((walls * lineWidth) / dr);
  // Run lengths of solid to the right / left of each cell (inclusive).
  const runR = inside.map((row) => {
    const o = new Uint16Array(nr);
    for (let i = nr - 1; i >= 0; i--) o[i] = row[i] ? (i + 1 < nr ? o[i + 1] : 0) + 1 : 0;
    return o;
  });
  const runL = inside.map((row) => {
    const o = new Uint16Array(nr);
    for (let i = 0; i < nr; i++) o[i] = row[i] ? (i > 0 ? o[i - 1] : 0) + 1 : 0;
    return o;
  });
  let total = 0, sparse = 0;
  for (let k = 0; k < nz; k++) {
    const row = inside[k];
    for (let i = 0; i < nr; i++) {
      if (!row[i]) continue;
      const vol = 2 * Math.PI * (i + 0.5) * dr * dr * layerHeight;
      total += vol;
      // Horizontal: wallCells of solid on both sides in this layer (r = 0 is not a boundary).
      let core = runR[k][i] > wallCells && (runL[k][i] > wallCells || runL[k][i] === i + 1);
      // Vertical: within bottomLayers of air/bed below, or topLayers of air above.
      for (let d = 1; d <= bottomLayers && core; d++) if (k - d < 0 || !inside[k - d][i]) core = false;
      for (let d = 1; d <= topLayers && core; d++) if (k + d >= nz || !inside[k + d][i]) core = false;
      if (core) sparse += vol;
    }
  }
  return { total, sparse, shell: total - sparse };
}

const cache = new Map<string, ShellSplit>();
/** Memoised shellSplit (the live UI calls it on every edit). */
export function shellSplitCached(...args: Parameters<typeof shellSplit>): ShellSplit {
  const key = JSON.stringify(args);
  let v = cache.get(key);
  if (!v) {
    v = shellSplit(...args);
    if (cache.size > 64) cache.clear();
    cache.set(key, v);
  }
  return v;
}
