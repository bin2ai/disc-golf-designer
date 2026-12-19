// Assemble the printable disc: a revolved body plus one extruded part per art color.
//
// Coordinates are PRINT coordinates (mm): z = 0 is the build plate = the disc's top
// face. The art is mirrored in X so it reads correctly when the disc is flipped over.

import { tracePolygons, type Ring } from './contours';
import { extrudeInto, revolve, type Mesh, type Polygon2 } from './mesh';
import type { MoldParams } from './molds';
import { buildProfile, revolvedVolume, type ShoulderMode } from './profile';
import type { LabelGrid } from './quantize';

export interface DiscPart {
  name: string;
  /** Palette index: 0 = body color. */
  colorIndex: number;
  mesh: Mesh;
  volume: number; // mm^3
}

export interface DiscModel {
  parts: DiscPart[]; // parts[0] is the body
  flatRadius: number;
  artRadius: number;
  artDepth: number;
  bodyVolume: number;
  totalVolume: number;
}

export interface BuildOptions {
  artDepth: number; // mm, e.g. 0.6 = three 0.2 mm layers
  pixelSize: number; // mm per art pixel
  segments: number; // revolve resolution (also the art slab's outer circle)
  artMargin: number; // mm of plain body color between the art and the flat top's edge
  shoulder: ShoulderMode; // 'chamfer' = print-safe 45° top edge, 'exact' = source mold (needs supports)
}

export const DEFAULT_BUILD: BuildOptions = { artDepth: 0.6, pixelSize: 0.4, segments: 256, artMargin: 2, shoulder: 'chamfer' };

/** Art pixel grid size for a disc (square, centered, covers the art circle). */
export function artGridSize(params: MoldParams, opts: BuildOptions): { n: number; artRadius: number } {
  const flatRadius = buildProfile(params, opts.artDepth, opts.shoulder).flatRadius;
  const artRadius = flatRadius - opts.artMargin;
  // +4: a 2-pixel body-colored border keeps the background one connected ring.
  const n = Math.ceil((2 * artRadius) / opts.pixelSize) + 4;
  return { n, artRadius };
}

function ringToPrint(r: Ring, n: number, px: number): [number, number][] {
  // grid (x right, y down) -> art mm (y up) -> print mm (mirror X).
  return r.map(([gx, gy]) => [(n / 2 - gx) * px, (n / 2 - gy) * px]);
}

function circleRing(radius: number, segments: number): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k < segments; k++) {
    const t = (2 * Math.PI * k) / segments;
    out.push([radius * Math.cos(t), radius * Math.sin(t)]);
  }
  return out;
}

function polyArea(p: Polygon2): number {
  const a = (r: [number, number][]) => {
    let s = 0;
    for (let i = 0; i < r.length; i++) {
      const [x1, y1] = r[i];
      const [x2, y2] = r[(i + 1) % r.length];
      s += x1 * y2 - x2 * y1;
    }
    return Math.abs(s / 2);
  };
  return a(p.outer) - p.holes.reduce((s, h) => s + a(h), 0);
}

export function buildDisc(
  params: MoldParams,
  grid: LabelGrid | null,
  paletteSize: number,
  opts: BuildOptions = DEFAULT_BUILD,
  colorNames: string[] = [],
): DiscModel {
  const prof = buildProfile(params, opts.artDepth, opts.shoulder);
  const body = revolve(prof.body, opts.segments);
  const bodyVolume = revolvedVolume(prof.body);
  const parts: DiscPart[] = [{ name: 'Disc body', colorIndex: 0, mesh: body, volume: bodyVolume }];
  const { artRadius } = artGridSize(params, opts);
  const z0 = 0, z1 = opts.artDepth;
  const slabRing = circleRing(prof.flatRadius, opts.segments);

  if (!grid || paletteSize <= 1) {
    // Plain top: the slab is one body-colored part.
    const m: Mesh = { positions: [], indices: [] };
    const poly = { outer: slabRing, holes: [] };
    extrudeInto(m, poly, z0, z1);
    parts.push({ name: 'Top face', colorIndex: 0, mesh: m, volume: polyArea(poly) * (z1 - z0) });
  } else {
    const { width: n, labels } = grid;
    const px = opts.pixelSize;
    for (let c = 0; c < paletteSize; c++) {
      const mask = new Uint8Array(labels.length);
      let any = false;
      for (let i = 0; i < labels.length; i++) if (labels[i] === c) { mask[i] = 1; any = true; }
      if (!any) continue;
      const polys = tracePolygons(mask, n, grid.height);
      const m: Mesh = { positions: [], indices: [] };
      let area = 0;
      for (const gp of polys) {
        const poly: Polygon2 = {
          outer: c === 0 && gp.touchesBorder ? slabRing : ringToPrint(gp.outer, n, px),
          holes: gp.holes.map((h) => ringToPrint(h, n, px)),
        };
        extrudeInto(m, poly, z0, z1);
        area += polyArea(poly);
      }
      if (m.indices.length === 0) continue;
      const label = colorNames[c] ?? `Color ${c}`;
      parts.push({
        name: c === 0 ? `Top face (${label})` : `Art ${c}: ${label}`,
        colorIndex: c,
        mesh: m,
        volume: area * (z1 - z0),
      });
    }
  }
  const totalVolume = parts.reduce((s, p) => s + p.volume, 0);
  return { parts, flatRadius: prof.flatRadius, artRadius, artDepth: opts.artDepth, bodyVolume, totalVolume };
}

/**
 * Same volumes as buildDisc, without meshing: art areas come straight from pixel
 * counts. Used for live estimates while the user edits.
 */
export function volumeModel(
  params: MoldParams,
  grid: LabelGrid | null,
  paletteSize: number,
  opts: BuildOptions = DEFAULT_BUILD,
): DiscModel {
  const prof = buildProfile(params, opts.artDepth, opts.shoulder);
  const bodyVolume = revolvedVolume(prof.body);
  const { artRadius } = artGridSize(params, opts);
  const slabArea = Math.PI * prof.flatRadius ** 2;
  const empty: Mesh = { positions: [], indices: [] };
  const parts: DiscPart[] = [{ name: 'Disc body', colorIndex: 0, mesh: empty, volume: bodyVolume }];
  if (!grid || paletteSize <= 1) {
    parts.push({ name: 'Top face', colorIndex: 0, mesh: empty, volume: slabArea * opts.artDepth });
  } else {
    const counts = new Array(paletteSize).fill(0);
    for (const l of grid.labels) counts[l]++;
    const pxA = opts.pixelSize * opts.pixelSize;
    let artArea = 0;
    for (let c = 1; c < paletteSize; c++) {
      if (!counts[c]) continue;
      artArea += counts[c] * pxA;
      parts.push({ name: `Art ${c}`, colorIndex: c, mesh: empty, volume: counts[c] * pxA * opts.artDepth });
    }
    parts.splice(1, 0, { name: 'Top face', colorIndex: 0, mesh: empty, volume: (slabArea - artArea) * opts.artDepth });
  }
  const totalVolume = parts.reduce((s, p) => s + p.volume, 0);
  return { parts, flatRadius: prof.flatRadius, artRadius, artDepth: opts.artDepth, bodyVolume, totalVolume };
}
