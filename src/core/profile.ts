// Printable disc cross-section in PRINT coordinates (z' = 0 is the build plate =
// the disc's top face; z' grows toward the rim bottom).
//
// Geometry comes from the PDGA-verified mold models in molds.ts (ported from
// RyanMarr/parametric-disc-golf, flat-top mode). Two print-driven changes are applied
// and reported to the user:
//   1. Flat top (as in the source's flat_top mode): the dome is filled so the art
//      face lies flat on the plate.
//   2. 45° shoulder: the source's flat-top shoulder leaves the top edge horizontally,
//      which steps 0.4-1.4 mm per 0.2 mm layer near the plate (unprintable without
//      supports). The top edge is replaced by a 45° chamfer that meets the original
//      profile at or above the nose; everything below that (nose, wing, bead, rim
//      depth, inner wall, plate underside) is the original mold.

import { moldProfile, type MoldParams } from './molds';

export type Pt = [number, number]; // [r, z']

/** 'chamfer': print-safe 45° top edge (default). 'exact': the source mold, which needs supports. */
export type ShoulderMode = 'chamfer' | 'exact';

export interface ProfileGeometry {
  /** Full solid cross-section, closed, CCW, starting at the top center (0, 0). */
  solid: Pt[];
  /** Body polygon: the solid above the art slab (z' >= artDepth), CCW. */
  body: Pt[];
  /** Radius of the solid at mid-slab height: the art slab's outer radius. */
  flatRadius: number;
  /** Radius of the flat top face on the plate. */
  topRadius: number;
  artDepth: number;
  /** Max radial change (mm) the 45° shoulder made vs. the source mold. */
  shoulderChange: number;
}

/** Source profile converted to print coordinates (no printability changes). */
export function sourcePrintProfile(p: MoldParams, n = 48): Pt[] {
  return moldProfile(p, n).map(([r, z]) => [Math.max(0, r), p.h - z] as Pt);
}

function interpR(seg: Pt[], z: number): number {
  for (let i = 0; i < seg.length - 1; i++) {
    const [r1, z1] = seg[i], [r2, z2] = seg[i + 1];
    if ((z1 - z) * (z2 - z) <= 0 && z1 !== z2) return r1 + ((r2 - r1) * (z - z1)) / (z2 - z1);
  }
  return seg[seg.length - 1][0];
}

/** Apply the 45° shoulder. Returns the closed solid polygon and the change made. */
export function printSafeSolid(p: MoldParams): { solid: Pt[]; topRadius: number; change: number } {
  const src = sourcePrintProfile(p, 64);
  let iNose = 0;
  for (let i = 0; i < src.length; i++) if (src[i][0] > src[iNose][0]) iNose = i;
  let iEdge = 0; // last point on the flat top (z' = 0)
  for (let i = 0; i < iNose; i++) if (src[i][1] < 1e-9) iEdge = i;
  const shoulder = src.slice(iEdge, iNose + 1);
  const zN = src[iNose][1];
  // Backward pass: the smallest profile that contains the source shoulder and never
  // grows outward faster than 45° (dr/dz' <= 1). Purely additive: it only widens
  // the top edge, so the nose and everything below it are unchanged.
  const steps = Math.max(8, Math.ceil(zN / 0.1));
  const dz = zN / steps;
  const rs: number[] = [];
  for (let k = 0; k <= steps; k++) rs.push(interpR(shoulder, k * dz));
  const out: Pt[] = rs.map((r, k) => [r, k * dz] as Pt);
  for (let k = steps - 1; k >= 0; k--) out[k][0] = Math.max(rs[k], out[k + 1][0] - dz);
  let change = 0;
  for (let k = 0; k <= steps; k++) change = Math.max(change, out[k][0] - rs[k]);
  const rTop = out[0][0];
  const solid: Pt[] = [[0, 0], ...out, ...src.slice(iNose + 1, -1), [0, src[src.length - 1][1]]];
  return { solid: dedupe(solid), topRadius: rTop, change };
}

/** Clip a polygon to z' >= c (Sutherland-Hodgman against one half-plane). */
function clipAbove(poly: Pt[], c: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const ain = a[1] >= c, bin = b[1] >= c;
    if (ain) out.push(a);
    if (ain !== bin) {
      const t = (c - a[1]) / (b[1] - a[1]);
      out.push([a[0] + t * (b[0] - a[0]), c]);
    }
  }
  return out;
}

function exactSolid(p: MoldParams): { solid: Pt[]; topRadius: number; change: number } {
  const src = sourcePrintProfile(p, 64);
  let iEdge = 0;
  for (let i = 0; i < src.length && src[i][1] < 1e-9; i++) iEdge = i;
  const solid = dedupe([...src.slice(0, -1), [0, src[src.length - 1][1]]]);
  return { solid, topRadius: src[iEdge][0], change: 0 };
}

export function buildProfile(p: MoldParams, artDepth: number, mode: ShoulderMode = 'chamfer'): ProfileGeometry {
  const { solid, topRadius, change } = mode === 'exact' ? exactSolid(p) : printSafeSolid(p);
  let body = dedupe(clipAbove(solid, artDepth));
  if (signedArea(body) < 0) body = body.reverse();
  let iNose = 0;
  for (let i = 0; i < solid.length; i++) if (solid[i][0] > solid[iNose][0]) iNose = i;
  const flatRadius = interpR(solid.slice(1, iNose + 1), artDepth / 2);
  return { solid, body, flatRadius, topRadius, artDepth, shoulderChange: change };
}

function dedupe(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const q of pts) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(q[0] - last[0], q[1] - last[1]) > 1e-6) out.push(q);
  }
  if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-6) out.pop();
  return out;
}

/** Signed area in the (r, z) plane (positive = counter-clockwise). */
export function signedArea(poly: Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

/** Volume of the solid of revolution (Pappus), mm^3. */
export function revolvedVolume(poly: Pt[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    s += (x1 + x2) * (x1 * y2 - x2 * y1);
  }
  return Math.abs((2 * Math.PI * s) / 6);
}

export interface OverhangReport {
  worstDeg: number; // from vertical; > 45 needs supports
  worstAt: Pt | null;
}

/**
 * Overhang analysis in print orientation: a surface overhangs when its outward
 * normal points down (-z'). Faces resting on the plate or slab (z' <= supportedBelowZ)
 * are excluded.
 */
export function overhangReport(poly: Pt[], supportedBelowZ = 0): OverhangReport {
  const ccw = signedArea(poly) > 0;
  let worst = 0;
  let worstAt: Pt | null = null;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const dr = q[0] - p[0];
    const dz = q[1] - p[1];
    const len = Math.hypot(dr, dz);
    if (len < 1e-9) continue;
    if (p[0] < 1e-9 && q[0] < 1e-9) continue;
    let nz = -dr / len;
    if (!ccw) nz = -nz;
    if (nz >= -1e-9) continue;
    if (Math.max(p[1], q[1]) <= supportedBelowZ + 1e-6) continue;
    const fromVertical = (Math.asin(Math.min(1, -nz)) * 180) / Math.PI;
    if (fromVertical > worst) {
      worst = fromVertical;
      worstAt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    }
  }
  return { worstDeg: worst, worstAt };
}
