// Turn a circle-cropped RGBA raster into a grid of filament labels that can actually
// be printed: nearest-filament mapping (no dithering, which would print as noise),
// a mode filter to kill speckles, and removal of islands smaller than a nozzle can lay.

import { hexToLab, labDist2, rgbToLab, type Lab } from './color';

export interface Raster {
  width: number;
  height: number;
  data: Uint8ClampedArray; // RGBA
}

export interface LabelGrid {
  width: number;
  height: number;
  labels: Uint8Array; // index into palette; 0 = disc body / background
}

/** Mask of pixels inside the art circle (radius in pixels, centered). */
export function circleMask(w: number, h: number, radiusPx: number): Uint8Array {
  const m = new Uint8Array(w * h);
  const cx = w / 2, cy = h / 2;
  const r2 = radiusPx * radiusPx;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r2) m[y * w + x] = 1;
    }
  }
  return m;
}

/**
 * Pick art colors automatically: k-means in Lab on the art pixels, then snap each
 * cluster center to the closest unused candidate filament. Index 0 is always the body.
 */
export function autoPalette(
  img: Raster,
  bodyHex: string,
  extraColors: number,
  candidates: string[],
  mask?: Uint8Array,
): string[] {
  const samples: Lab[] = [];
  const step = Math.max(1, Math.floor((img.width * img.height) / 20000));
  for (let i = 0; i < img.width * img.height; i += step) {
    if (mask && !mask[i]) continue;
    if (img.data[i * 4 + 3] < 128) continue;
    samples.push(rgbToLab([img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]]));
  }
  const k = extraColors + 1;
  if (samples.length === 0 || extraColors <= 0) return [bodyHex];
  const centers = kmeans(samples, k);
  // Cluster closest to the body color is "background" (it will be body-colored).
  const bodyLab = hexToLab(bodyHex);
  let bodyIdx = 0;
  centers.forEach((c, i) => {
    if (labDist2(c.center, bodyLab) < labDist2(centers[bodyIdx].center, bodyLab)) bodyIdx = i;
  });
  const others = centers.filter((_, i) => i !== bodyIdx).sort((a, b) => b.count - a.count);
  const used = new Set<string>([bodyHex.toLowerCase()]);
  const palette = [bodyHex];
  const candLab = candidates.map((h) => ({ hex: h, lab: hexToLab(h) }));
  for (const c of others) {
    let best: { hex: string; d: number } | null = null;
    for (const cand of candLab) {
      if (used.has(cand.hex.toLowerCase())) continue;
      const d = labDist2(cand.lab, c.center);
      if (!best || d < best.d) best = { hex: cand.hex, d };
    }
    if (best) {
      used.add(best.hex.toLowerCase());
      palette.push(best.hex);
    }
  }
  return palette;
}

function kmeans(samples: Lab[], k: number, iters = 12): { center: Lab; count: number }[] {
  // k-means++ style seeding (deterministic: farthest-point).
  const centers: Lab[] = [samples[Math.floor(samples.length / 2)]];
  while (centers.length < k) {
    let far = samples[0], farD = -1;
    for (const s of samples) {
      let d = Infinity;
      for (const c of centers) d = Math.min(d, labDist2(s, c));
      if (d > farD) { farD = d; far = s; }
    }
    centers.push(far);
  }
  const counts = new Array(k).fill(0);
  for (let it = 0; it < iters; it++) {
    const sums = centers.map(() => [0, 0, 0]);
    counts.fill(0);
    for (const s of samples) {
      let bi = 0, bd = Infinity;
      for (let i = 0; i < k; i++) {
        const d = labDist2(s, centers[i]);
        if (d < bd) { bd = d; bi = i; }
      }
      sums[bi][0] += s[0]; sums[bi][1] += s[1]; sums[bi][2] += s[2];
      counts[bi]++;
    }
    for (let i = 0; i < k; i++) {
      if (counts[i]) centers[i] = [sums[i][0] / counts[i], sums[i][1] / counts[i], sums[i][2] / counts[i]];
    }
  }
  return centers.map((center, i) => ({ center, count: counts[i] }));
}

/**
 * Region mapping: cluster the image into as many colors as there are filaments, then give
 * each cluster its own filament (one-to-one, lowest total color distance). This keeps
 * distinct image regions distinct even when a filament is far from the image color
 * (a navy flag field becomes the light-blue filament instead of merging into black).
 * Clusters that are tiny or near-duplicates are dropped first, so a 2-color image
 * still uses only 2 filaments.
 */
export function mapByRegions(img: Raster, palette: string[], mask?: Uint8Array): LabelGrid {
  const samples: Lab[] = [];
  const step = Math.max(1, Math.floor((img.width * img.height) / 40000));
  for (let i = 0; i < img.width * img.height; i += step) {
    if (mask && !mask[i]) continue;
    if (img.data[i * 4 + 3] < 128) continue;
    samples.push(rgbToLab([img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]]));
  }
  if (samples.length === 0 || palette.length <= 1) return mapToPalette(img, palette, mask);
  // Two spare clusters soak up anti-aliasing and shading; then drop clusters that are
  // only a blend of two bigger ones (gray between black and white, dark-red edges).
  const raw = kmeans(samples, palette.length + 2, 15).sort((x, y) => y.count - x.count);
  const distinct: { center: Lab; count: number }[] = [];
  for (const c of raw) {
    if (c.count < samples.length * 0.005) continue; // noise
    if (distinct.some((k) => labDist2(k.center, c.center) < 15 * 15)) continue; // same color twice
    distinct.push(c);
  }
  const isBlend = (c: Lab, bigger: Lab[]): boolean => {
    for (let i = 0; i < bigger.length; i++) for (let j = i + 1; j < bigger.length; j++) {
      const a = bigger[i], b = bigger[j];
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const len2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
      const t = ((c[0] - a[0]) * ab[0] + (c[1] - a[1]) * ab[1] + (c[2] - a[2]) * ab[2]) / len2;
      if (t <= 0.05 || t >= 0.95) continue;
      const p: Lab = [a[0] + t * ab[0], a[1] + t * ab[1], a[2] + t * ab[2]];
      if (labDist2(c, p) < 18 * 18) return true;
    }
    return false;
  };
  const labs = palette.map(hexToLab);
  // A gray between black and white is real art, not anti-aliasing, when the user
  // loaded a filament that matches it (a gray spool): never drop it as a blend.
  const hasOwnFilament = (c: Lab): boolean => labs.some((p) => labDist2(c, p) < 20 * 20);
  const kept: Lab[] = [];
  distinct.forEach((c, i) => {
    if (kept.length >= palette.length) return;
    if (i >= 2 && !hasOwnFilament(c.center) && isBlend(c.center, distinct.slice(0, i).map((d) => d.center))) return;
    kept.push(c.center);
  });
  // Brute-force the best one-to-one assignment (at most 4 filaments -> 24 options).
  let best: number[] = [];
  let bestCost = Infinity;
  const used = new Array(palette.length).fill(false);
  const cur: number[] = [];
  const rec = (i: number, cost: number) => {
    if (cost >= bestCost) return;
    if (i === kept.length) { bestCost = cost; best = cur.slice(); return; }
    for (let p = 0; p < labs.length; p++) {
      if (used[p]) continue;
      used[p] = true; cur.push(p);
      rec(i + 1, cost + Math.sqrt(labDist2(kept[i], labs[p])));
      used[p] = false; cur.pop();
    }
  };
  rec(0, 0);
  const n = img.width * img.height;
  const labels = new Uint8Array(n);
  const cache = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    if ((mask && !mask[i]) || img.data[i * 4 + 3] < 128) { labels[i] = 0; continue; }
    const r = img.data[i * 4], g = img.data[i * 4 + 1], b = img.data[i * 4 + 2];
    const key = (r << 16) | (g << 8) | b;
    let li = cache.get(key);
    if (li === undefined) {
      const lab = rgbToLab([r, g, b]);
      let bi = 0, bd = Infinity;
      for (let c = 0; c < kept.length; c++) {
        const d = labDist2(lab, kept[c]);
        if (d < bd) { bd = d; bi = c; }
      }
      li = best[bi];
      cache.set(key, li);
    }
    labels[i] = li;
  }
  return { width: img.width, height: img.height, labels };
}

/** Nearest-palette mapping. Transparent or out-of-mask pixels become the body (0). */
export function mapToPalette(img: Raster, palette: string[], mask?: Uint8Array): LabelGrid {
  const labs = palette.map(hexToLab);
  const n = img.width * img.height;
  const labels = new Uint8Array(n);
  const cache = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    if ((mask && !mask[i]) || img.data[i * 4 + 3] < 128) { labels[i] = 0; continue; }
    const r = img.data[i * 4], g = img.data[i * 4 + 1], b = img.data[i * 4 + 2];
    const key = (r << 16) | (g << 8) | b;
    let li = cache.get(key);
    if (li === undefined) {
      const lab = rgbToLab([r, g, b]);
      li = 0;
      let bd = Infinity;
      for (let p = 0; p < labs.length; p++) {
        const d = labDist2(lab, labs[p]);
        if (d < bd) { bd = d; li = p; }
      }
      cache.set(key, li);
    }
    labels[i] = li;
  }
  return { width: img.width, height: img.height, labels };
}

/** 3x3 majority filter (keeps a pixel's label on ties). */
export function modeFilter(g: LabelGrid, mask?: Uint8Array): LabelGrid {
  const { width: w, height: h, labels } = g;
  const out = new Uint8Array(labels);
  const counts = new Uint16Array(256);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (mask && !mask[i]) continue;
      const seen: number[] = [];
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy;
        if (yy < 0 || yy >= h) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          const l = labels[yy * w + xx];
          if (counts[l] === 0) seen.push(l);
          counts[l]++;
        }
      }
      let best = labels[i];
      let bc = counts[best];
      for (const l of seen) if (counts[l] > bc) { bc = counts[l]; best = l; }
      for (const l of seen) counts[l] = 0;
      out[i] = best;
    }
  }
  return { width: w, height: h, labels: out };
}

/**
 * Merge 4-connected islands smaller than minPixels into their most common neighbor
 * label. Returns how many islands were removed.
 */
export function removeSmallIslands(g: LabelGrid, minPixels: number): number {
  const { width: w, height: h, labels } = g;
  const comp = new Int32Array(w * h).fill(-1);
  const stack: number[] = [];
  let removed = 0;
  let id = 0;
  for (let s = 0; s < w * h; s++) {
    if (comp[s] !== -1) continue;
    const lab = labels[s];
    const members: number[] = [];
    comp[s] = id;
    stack.push(s);
    const nbCount = new Map<number, number>();
    while (stack.length) {
      const i = stack.pop()!;
      members.push(i);
      const x = i % w, y = (i / w) | 0;
      const nbs = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
      for (const j of nbs) {
        if (j < 0) continue;
        if (labels[j] === lab) {
          if (comp[j] === -1) { comp[j] = id; stack.push(j); }
        } else {
          nbCount.set(labels[j], (nbCount.get(labels[j]) ?? 0) + 1);
        }
      }
    }
    if (members.length < minPixels && nbCount.size > 0) {
      let best = -1, bc = -1;
      for (const [l, c] of nbCount) if (c > bc) { bc = c; best = l; }
      for (const i of members) labels[i] = best;
      removed++;
    }
    id++;
  }
  return removed;
}

export interface CleanupOptions {
  modePasses: number;
  minIslandPx: number;
}

/**
 * "Large areas only" for one color: remove every region of `label` smaller than
 * `fraction` of that color's largest region AND no bigger than `maxPx` cells, merging
 * it into the neighbor it touches most. The absolute cap keeps real slivers of a fill
 * (flag showing between rotor blades) while specks inside line art still go. Used for fill colors (a flag field) whose stray specks show up inside line art.
 * Returns the number of regions removed.
 */
export function keepLargeRegions(g: LabelGrid, label: number, fraction = 0.02, maxPx = Infinity): number {
  const { width: w, height: h, labels } = g;
  const comp = new Int32Array(w * h).fill(-1);
  const regions: { members: number[]; nb: Map<number, number> }[] = [];
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (labels[s] !== label || comp[s] !== -1) continue;
    const members: number[] = [];
    const nb = new Map<number, number>();
    comp[s] = regions.length;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      members.push(i);
      const x = i % w, y = (i / w) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        if (j < 0) continue;
        if (labels[j] === label) {
          if (comp[j] === -1) { comp[j] = regions.length; stack.push(j); }
        } else nb.set(labels[j], (nb.get(labels[j]) ?? 0) + 1);
      }
    }
    regions.push({ members, nb });
  }
  if (!regions.length) return 0;
  const largest = Math.max(...regions.map((r) => r.members.length));
  let removed = 0;
  for (const r of regions) {
    if (r.members.length >= largest * fraction || r.members.length > maxPx || r.nb.size === 0) continue;
    let best = 0, bc = -1;
    for (const [l, c] of r.nb) if (c > bc) { bc = c; best = l; }
    for (const i of r.members) labels[i] = best;
    removed++;
  }
  return removed;
}

export function cleanup(g: LabelGrid, opts: CleanupOptions, mask?: Uint8Array): { grid: LabelGrid; islandsRemoved: number } {
  let cur = g;
  for (let i = 0; i < opts.modePasses; i++) cur = modeFilter(cur, mask);
  if (mask) for (let i = 0; i < mask.length; i++) if (!mask[i]) cur.labels[i] = 0;
  let removed = 0;
  // Two rounds: merging can expose new tiny islands.
  for (let r = 0; r < 2; r++) {
    const n = removeSmallIslands(cur, opts.minIslandPx);
    removed += n;
    if (!n) break;
  }
  if (mask) for (let i = 0; i < mask.length; i++) if (!mask[i]) cur.labels[i] = 0;
  removePinches(cur);
  return { grid: cur, islandsRemoved: removed };
}

/** Pixel count per label. */
export function labelHistogram(g: LabelGrid, n: number): number[] {
  const h = new Array(n).fill(0);
  for (const l of g.labels) h[l]++;
  return h;
}

/**
 * Remove diagonal-only contacts. Where a label fills exactly two diagonal cells of a
 * 2x2 block, the extruded parts would meet along a single edge, which slicers see as
 * non-manifold. Bridging one of the other two cells fixes it with a 1-pixel change.
 */
export function removePinches(g: LabelGrid, maxPasses = 6): number {
  const { width: w, height: h, labels: L } = g;
  let fixed = 0;
  for (let pass = 0; pass < maxPasses; pass++) {
    let n = 0;
    for (let y = 0; y < h - 1; y++) {
      for (let x = 0; x < w - 1; x++) {
        const i = y * w + x;
        const a = L[i], b = L[i + 1], c = L[i + w], d = L[i + w + 1];
        if (a === d && b !== a && c !== a) { L[i + 1] = a; n++; }
        else if (b === c && a !== b && d !== b) { L[i] = b; n++; }
      }
    }
    fixed += n;
    if (!n) break;
  }
  return fixed;
}
