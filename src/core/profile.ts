// Parametric disc cross-section in PRINT coordinates.
//
// The disc prints upside-down: the top face (with the art) lies flat on the build
// plate at z = 0, and the rim grows upward. This orientation is what makes the
// design manufacturable:
//   * the flat top gives a perfect, plate-textured art surface,
//   * multi-color art lives only in the first few layers (like MakerWorld coasters),
//   * the cavity opens upward, so the rim and flight plate need NO supports as long
//     as the shoulder (top edge -> nose) stays within 45° of vertical.
//
// The profile is a closed polygon in (r, z), revolved around the z axis.

export interface DiscParams {
  diameter: number; // outer diameter, mm
  height: number; // total height, mm
  rimWidth: number; // radial width of the rim at the foot, mm
  plateThickness: number; // flight plate thickness, mm
  noseHeight: number; // distance from the top face to the nose (widest point), mm
  shoulder: number; // radial distance from the flat top's edge to the nose, mm
  footRound: number; // rounding radius at the rim foot, mm
  innerLean: number; // degrees. >0: inner rim wall leans out going up (print-safe); <0: lip/undercut
  plateFillet: number; // fillet between flight plate and inner rim wall, mm
}

export interface DiscPreset {
  id: string;
  name: string;
  blurb: string;
  params: DiscParams;
  targetWeight: [number, number]; // grams, typical range for the class
}

export const DISC_PRESETS: DiscPreset[] = [
  {
    id: 'putter',
    name: 'Putter (flat top, beadless)',
    blurb: 'Deep, blunt-nosed, straight flier. The most forgiving shape to print and throw.',
    params: {
      diameter: 212,
      height: 19.5,
      rimWidth: 10,
      plateThickness: 2.4,
      noseHeight: 11,
      shoulder: 7,
      footRound: 2.5,
      innerLean: -8,
      plateFillet: 2.5,
    },
    targetWeight: [160, 175],
  },
  {
    id: 'midrange',
    name: 'Midrange',
    blurb: 'Shallower with a moderate nose. Straight-to-stable mid-range flights.',
    params: {
      diameter: 216,
      height: 18,
      rimWidth: 12,
      plateThickness: 2.0,
      noseHeight: 9,
      shoulder: 6,
      footRound: 2.2,
      innerLean: -10,
      plateFillet: 2.5,
    },
    targetWeight: [160, 178],
  },
  {
    id: 'fairway',
    name: 'Fairway driver',
    blurb: 'Wider rim and lower nose. Needs more arm speed; print solid for weight.',
    params: {
      diameter: 211,
      height: 15,
      rimWidth: 16,
      plateThickness: 1.8,
      noseHeight: 7.5,
      shoulder: 5,
      footRound: 2.0,
      innerLean: -12,
      plateFillet: 2.0,
    },
    targetWeight: [160, 175],
  },
  {
    id: 'mini',
    name: 'Mini marker disc',
    blurb: 'Lie marker / keychain-size disc. Fits the A1 mini; quick multicolor test print.',
    params: {
      diameter: 90,
      height: 11,
      rimWidth: 7,
      plateThickness: 1.8,
      noseHeight: 6,
      shoulder: 3.5,
      footRound: 1.5,
      innerLean: -5,
      plateFillet: 1.2,
    },
    targetWeight: [15, 30],
  },
];

export type Pt = [number, number]; // [r, z]

function cubic(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n: number, includeStart: boolean): Pt[] {
  const out: Pt[] = [];
  for (let i = includeStart ? 0 : 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
    out.push([
      a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
      a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
    ]);
  }
  return out;
}

export interface ProfileGeometry {
  /** Closed body polygon (z >= artDepth), counter-clockwise in (r, z). */
  body: Pt[];
  /** Radius of the flat top face = radius of the art slab. */
  flatRadius: number;
  artDepth: number;
}

/**
 * Build the body cross-section. The art slab occupies 0 <= z <= artDepth, r <= flatRadius,
 * and the body starts on top of it.
 */
export function buildProfile(p: DiscParams, artDepth: number, seg = 10): ProfileGeometry {
  const R = p.diameter / 2;
  const Rf = R - p.shoulder;
  const a = artDepth;
  const H = p.height;
  const zn = Math.max(p.noseHeight, a + 0.5);
  const tp = Math.max(p.plateThickness, a + 0.4);
  const RiFoot = R - p.rimWidth;
  const fr = Math.min(p.footRound, p.rimWidth / 3, (H - zn) / 2);
  const RoFoot = R - Math.min(1.5, p.rimWidth * 0.12);
  const lean = (p.innerLean * Math.PI) / 180;
  const innerZTop = H - fr; // where the inner wall meets the foot rounding
  const innerZBot = tp + p.plateFillet;
  // Inner wall radius at the plate: positive lean -> wall leans outward going up.
  const Rpl = RiFoot - (innerZTop - innerZBot) * Math.tan(lean);

  const pts: Pt[] = [];
  pts.push([0, a]);
  pts.push([Rf, a]);

  // Shoulder: vertical tangent at the flat-top edge, 45° tangent arriving at the nose.
  const rise = zn - a;
  const m = 0.3 * p.shoulder;
  const k = Math.max(0, 0.25 * (rise - p.shoulder));
  pts.push(...cubic([Rf, a], [Rf, a + k], [R - m, zn - m], [R, zn], seg, false));

  // Nose -> rounded foot (outer wall above the nose leans inward: always print-safe).
  const up = H - zn;
  pts.push(
    ...cubic([R, zn], [R, zn + 0.45 * up], [RoFoot + fr, H], [RoFoot, H], seg, false),
  );

  // Flat foot, then rounded inner edge.
  pts.push([RiFoot + fr, H]);
  pts.push(...cubic([RiFoot + fr, H], [RiFoot, H], [RiFoot, H], [RiFoot, innerZTop], 6, false));

  // Inner wall down to the plate fillet.
  pts.push([Rpl, innerZBot]);
  const f = p.plateFillet;
  pts.push(...cubic([Rpl, innerZBot], [Rpl, tp], [Rpl, tp], [Rpl - f, tp], 6, false));

  pts.push([0, tp]);

  return { body: dedupe(pts), flatRadius: Rf, artDepth: a };
}

function dedupe(pts: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const q of pts) {
    const last = out[out.length - 1];
    if (!last || Math.hypot(q[0] - last[0], q[1] - last[1]) > 1e-6) out.push(q);
  }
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
  /** Worst overhang, degrees from vertical, over downward-facing surfaces (0 = vertical wall). */
  worstDeg: number;
  worstAt: Pt | null;
}

/**
 * Overhang analysis in print orientation. A surface overhangs when its outward normal
 * points downward (-z). The angle is measured from vertical: > 45° needs supports.
 * Faces resting on the build plate or on the art slab (z <= supportedBelowZ) are excluded.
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
    if (p[0] < 1e-9 && q[0] < 1e-9) continue; // on the axis
    // Outward normal for CCW polygon is (dz, -dr) / len.
    let nz = -dr / len;
    if (!ccw) nz = -nz;
    if (nz >= -1e-9) continue; // faces up or sideways
    if (Math.max(p[1], q[1]) <= supportedBelowZ + 1e-6) continue; // on the bed / on the art slab
    const fromVertical = (Math.asin(Math.min(1, -nz)) * 180) / Math.PI;
    if (fromVertical > worst) {
      worst = fromVertical;
      worstAt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    }
  }
  return { worstDeg: worst, worstAt };
}

/** Rim depth (normal orientation): from the plate underside to the foot. */
export function rimDepth(p: DiscParams): number {
  return p.height - p.plateThickness;
}
