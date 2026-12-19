// Disc geometry and mold presets ported from RyanMarr/parametric-disc-golf
// (MIT License, Copyright (c) 2026 Ryan Marr), https://github.com/RyanMarr/parametric-disc-golf
//
// - The four PDGA numbers per mold (diameter, height, rim depth, rim thickness) were
//   "scraped from each mold's official PDGA certification page" (July 2026) by that
//   project. Max weights match the PDGA rule of 8.3 g per cm of diameter.
// - Shape-character values (dome, nose height, sharpness, wing...) are that project's
//   silhouette fits, not PDGA data.
// - flightEst() is that project's least-squares fit on the same 28 molds
//   (leave-one-out MAE: speed 0.56, glide 0.78, turn 0.75, fade 0.69).
//
// The profile is in that project's convention: z = 0 is the resting plane (rim
// bottom), z = H is the top. We always use flat-top mode, which that project
// provides precisely so discs print top-face-down without supports.

export interface MoldParams {
  d: number; // diameter mm (PDGA "Diameter")
  h: number; // height mm (PDGA "Height")
  rd: number; // rim depth mm (PDGA "Rim Depth")
  rw: number; // rim width mm (PDGA "Rim Thickness")
  dm: number; // dome 0..1 (ignored in flat-top mode except for flight estimate)
  sr: number; // shoulder roll 0..1
  nh: number; // nose height (parting line) as fraction of height
  ns: number; // nose sharpness 0..1
  ws: number; // wing shape -1..1
  bl: number; // bottom land mm
  bd: number; // bead mm (0 = beadless)
  ba: number; // bead angle deg
  pt: number; // plate thickness mm
  dr: number; // inner wall draft deg
  wf: number; // wall fillet spread mm
  wh: number; // wall fillet height mm
}

export type MoldCategory = 'putter' | 'midrange' | 'fairway' | 'distance' | 'mini';

export interface MoldPreset {
  id: string;
  name: string;
  brand: string;
  category: MoldCategory;
  maxWeight: number; // g, PDGA max for this diameter
  flight: [number, number, number, number]; // manufacturer-published
  note: string;
  params: MoldParams;
  source: 'pdga' | 'custom';
}

type Shape = Partial<MoldParams> & Pick<MoldParams, 'dm' | 'nh' | 'ns' | 'ws' | 'bl' | 'bd' | 'pt'>;

function P(
  name: string,
  brand: string,
  category: MoldCategory,
  dims: [number, number, number, number],
  maxWeight: number,
  flight: [number, number, number, number],
  s: Shape,
  note: string,
): MoldPreset {
  return {
    id: `${brand}-${name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name,
    brand,
    category,
    maxWeight,
    flight,
    note,
    source: 'pdga',
    params: {
      d: dims[0], h: dims[1], rd: dims[2], rw: dims[3],
      dm: s.dm, sr: s.sr ?? 0.35, nh: s.nh, ns: s.ns, ws: s.ws, bl: s.bl, bd: s.bd,
      ba: s.ba ?? 0, pt: s.pt, dr: 2, wf: 3, wh: 3,
    },
  };
}

export const MOLDS: MoldPreset[] = [
  P('Aviar Putt & Approach', 'Innova', 'putter', [212, 20, 15, 9], 176, [2, 3, 0, 1], { dm: 0.5, nh: 0.5, ns: 0.14, ws: 0.6, bl: 4, bd: 0, pt: 3 }, 'beadless, rounded shoulder: the benchmark putter'),
  P('Judge', 'Dynamic Discs', 'putter', [212, 20, 15, 11], 176, [2, 4, 0, 1], { dm: 0.3, nh: 0.5, ns: 0.08, ws: 0.6, bl: 4, bd: 0.8, pt: 3 }, 'beaded, flat-ish top, deep rim'),
  P('P2', 'Discmania', 'putter', [212, 21, 15, 10], 176, [2, 3, 0, 1], { dm: 0.25, nh: 0.5, ns: 0.08, ws: 0.55, bl: 4, bd: 0, pt: 3 }, 'beadless, taller flat top'),
  P('Luna', 'Discraft', 'putter', [211, 20, 14, 11], 175.1, [3, 3, 0, 2], { dm: 0.2, nh: 0.5, ns: 0.05, ws: 0.7, bl: 4.5, bd: 0, pt: 3 }, 'flat top, very blunt nose'),
  P('Zone', 'Discraft', 'putter', [211, 20, 13, 12], 175.1, [4, 3, 0, 3], { dm: 0.25, nh: 0.42, ns: 0.36, ws: 0.3, bl: 3.5, bd: 0, pt: 2.8 }, 'low, thick wing, overstable approach'),
  P('Envy', 'Axiom', 'putter', [210, 18, 14, 11], 174.3, [3, 3, -1, 2], { dm: 0.3, nh: 0.5, ns: 0.22, ws: 0.5, bl: 4, bd: 0, pt: 3 }, 'low flat top'),
  P('Wizard', 'Gateway', 'putter', [210, 21, 18, 10], 174.3, [2, 3, 0, 2], { dm: 0.55, sr: 0.5, nh: 0.5, ns: 0.06, ws: 0.65, bl: 4, bd: 0.9, pt: 2.6 }, 'the archetypal beaded putter, extra-deep dish'),
  P('Buzzz', 'Discraft', 'midrange', [217, 19, 13, 12], 180.1, [5, 4, -1, 1], { dm: 0.2, nh: 0.45, ns: 0.4, ws: 0.35, bl: 3.5, bd: 0, pt: 2.6 }, 'flat top, beadless: dead straight'),
  P('Roc3', 'Innova', 'midrange', [218, 20, 13, 14], 180.9, [5, 4, 0, 3], { dm: 0.15, nh: 0.45, ns: 0.42, ws: 0.35, bl: 3.5, bd: 0.6, pt: 2.6 }, 'puddle-top Roc, beaded blunt rim'),
  P('Mako3', 'Innova', 'midrange', [217, 19, 14, 14], 180.1, [5, 5, 0, 0], { dm: 0.6, sr: 0.5, nh: 0.45, ns: 0.21, ws: 0.5, bl: 3.5, bd: 0, pt: 2.6 }, 'smooth dome, rounded beadless rim'),
  P('MD3', 'Discmania', 'midrange', [218, 19, 13, 14], 180.9, [5, 5, 0, 2], { dm: 0.3, nh: 0.45, ns: 0.39, ws: 0.35, bl: 3.5, bd: 0.5, pt: 2.6 }, 'moderately flat, beaded rim'),
  P('Hex', 'Axiom', 'midrange', [214, 16, 13, 14], 177.6, [5, 5, -1, 1], { dm: 0.25, nh: 0.45, ns: 0.38, ws: 0.3, bl: 3, bd: 0, pt: 2.2 }, 'very low flat profile'),
  P('EMAC Truth', 'Dynamic Discs', 'midrange', [217, 18, 12, 15], 180.1, [5, 5, 0, 2], { dm: 0.3, nh: 0.45, ns: 0.44, ws: 0.25, bl: 3.5, bd: 0.4, pt: 2.4 }, 'flat-ish top, small bead'),
  P('Paradox', 'Axiom', 'midrange', [215, 18, 13, 13], 178.5, [5, 4, -4, 0], { dm: 0.3, nh: 0.15, ns: 0.3, ws: 0.3, bl: 3.5, bd: 0, pt: 2.4 }, 'parting line hugs the bottom: very flippy'),
  P('Teebird', 'Innova', 'fairway', [212, 15, 11, 17], 176, [7, 5, 0, 2], { dm: 0.25, nh: 0.36, ns: 0.73, ws: -0.1, bl: 3, bd: 0, pt: 2.2 }, 'low flat workhorse fairway'),
  P('Leopard', 'Innova', 'fairway', [212, 16, 11, 16], 176, [6, 5, -2, 1], { dm: 0.45, nh: 0.36, ns: 0.73, ws: -0.1, bl: 3, bd: 0, pt: 2.2 }, 'slightly domed, understable'),
  P('Eagle', 'Innova', 'fairway', [212, 16, 12, 17], 176, [7, 4, -1, 3], { dm: 0.3, nh: 0.36, ns: 0.72, ws: -0.15, bl: 3, bd: 0, pt: 2.2 }, 'flat, deeper rim, dependable fade'),
  P('River', 'Latitude 64', 'fairway', [215, 19, 12, 18], 178.5, [7, 7, -1, 1], { dm: 0.6, sr: 0.5, nh: 0.36, ns: 0.7, ws: -0.1, bl: 3, bd: 0, pt: 2.2 }, 'tall, domey, max glide'),
  P('Undertaker', 'Discraft', 'fairway', [211, 18, 11, 19], 175.1, [9, 5, -1, 2], { dm: 0.45, nh: 0.35, ns: 0.69, ws: -0.15, bl: 3, bd: 0, pt: 2.2 }, 'slight dome, wider rim'),
  P('FD', 'Discmania', 'fairway', [212, 18, 11, 18], 176, [7, 6, -1, 1], { dm: 0.35, nh: 0.36, ns: 0.61, ws: -0.1, bl: 3, bd: 0, pt: 2.2 }, 'flat-top gliding control driver'),
  P('Roadrunner', 'Innova', 'fairway', [211, 14, 12, 18], 175.1, [9, 5, -4, 1], { dm: 0.4, nh: 0.28, ns: 0.7, ws: -0.2, bl: 3, bd: 0, pt: 2 }, 'low parting line: understable'),
  P('Tilt', 'Discmania', 'fairway', [211, 16, 12, 20], 175.1, [9, 1, 1, 6], { dm: 0.7, sr: 0.5, nh: 0.8, ns: 0.3, ws: -0.2, bl: 3, bd: 0, pt: 2.5 }, 'parting line at the top: hyzer-only utility'),
  P('Destroyer', 'Innova', 'distance', [211, 14, 12, 22], 175.1, [12, 5, -1, 3], { dm: 0.2, nh: 0.3, ns: 0.7, ws: -0.3, bl: 2.5, bd: 0, pt: 2 }, 'benchmark power distance driver'),
  P('Wraith', 'Innova', 'distance', [211, 14, 12, 21], 175.1, [11, 5, -1, 3], { dm: 0.25, nh: 0.3, ns: 0.78, ws: -0.3, bl: 2.5, bd: 0, pt: 2 }, 'sleek low profile'),
  P('Zeus', 'Discraft', 'distance', [211, 16, 12, 23], 175.1, [12, 5, -1, 3], { dm: 0.4, nh: 0.3, ns: 0.74, ws: -0.3, bl: 2.5, bd: 0, pt: 2 }, 'power driver, blunter wing'),
  P('Shryke', 'Innova', 'distance', [211, 17, 12, 23], 175.1, [13, 6, -2, 2], { dm: 0.55, sr: 0.5, nh: 0.3, ns: 0.8, ws: -0.35, bl: 2.5, bd: 0, pt: 2 }, 'tall domey glider'),
  P('DD3', 'Discmania', 'distance', [210, 18, 12, 24], 174.3, [12, 5, -1, 3], { dm: 0.6, sr: 0.5, nh: 0.3, ns: 0.7, ws: -0.35, bl: 2.5, bd: 0, pt: 2 }, 'tall dome'),
  P('Nuke', 'Discraft', 'distance', [212, 16, 12, 25], 176, [13, 5, -1, 3], { dm: 0.4, nh: 0.3, ns: 0.75, ws: -0.3, bl: 2.5, bd: 0, pt: 2 }, 'max-legal 25 mm rim'),
];

/** Small marker disc (not a PDGA class): a cheap first test print of the whole workflow. */
export const MINI: MoldPreset = {
  id: 'mini-marker',
  name: 'Mini marker',
  brand: 'Generic',
  category: 'mini',
  maxWeight: 40,
  flight: [0, 0, 0, 0],
  note: 'lie marker: 45-minute test print that fits the A1 mini',
  source: 'custom',
  params: { d: 90, h: 10, rd: 7, rw: 7, dm: 0, sr: 0.35, nh: 0.5, ns: 0.1, ws: 0.5, bl: 2, bd: 0, ba: 0, pt: 1.8, dr: 2, wf: 1.2, wh: 1.2 },
};

export const ALL_MOLDS: MoldPreset[] = [...MOLDS, MINI];

export function getMold(id: string): MoldPreset {
  return ALL_MOLDS.find((m) => m.id === id) ?? MOLDS[0];
}

// ---------------------------------------------------------------- geometry

type V2 = [number, number];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp2 = (p: V2, q: V2, t: number): V2 => [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
const rad = (a: number) => (a * Math.PI) / 180;
function bez3(p0: V2, p1: V2, p2: V2, p3: V2, t: number): V2 {
  const u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ];
}
function bezpts(p0: V2, p1: V2, p2: V2, p3: V2, n: number, skipFirst: boolean): V2[] {
  const out: V2[] = [];
  for (let i = skipFirst ? 1 : 0; i <= n; i++) out.push(bez3(p0, p1, p2, p3, i / n));
  return out;
}

/**
 * Half cross-section (r, z) in the source project's convention (z = 0 resting plane,
 * z = H top), flat-top mode. Starts at the top center, ends at the plate underside center.
 */
export function moldProfile(p: MoldParams, n = 48): V2[] {
  const D = p.d, H = p.h, RD = p.rd, RW = p.rw;
  const R = D / 2, r_in = R - RW;
  const z_nose = H * p.nh;
  const z_S = Math.min(RD + p.pt, H);
  const z_top = H; // flat top
  const flat = lerp(0.8, 0.3, p.dm);
  const sa = rad(p.sr * 22 * Math.min(1, (H - z_top) / 2.5)); // = 0 for flat top
  const tilt = Math.min(0.15 * r_in * Math.sin(sa), 0.8 * (H - z_top)); // 0 for flat top
  const T: V2 = [0, H], S: V2 = [r_in, z_top], t1: V2 = [flat * r_in, H];
  const t2: V2 = [r_in - 0.15 * r_in * Math.cos(sa), z_top + tilt];
  const N: V2 = [R, z_nose];
  const nose_r = (z_top - z_nose) * lerp(0.65, 0.12, p.ns);
  const shoff = lerp(0.3, 0.55, 1 - p.ns) * RW;
  const sh1: V2 = [r_in + shoff * Math.cos(sa), z_top - shoff * Math.sin(sa)];
  const sh2: V2 = [R, z_nose + nose_r];
  const r_wall_b = r_in + Math.tan(rad(p.dr)) * RD;
  const land_out = r_wall_b + p.bl;
  const ba = p.ba;
  const lift = p.bd > 0 ? 0.8 * p.bd * Math.cos(rad(ba)) : 0;
  const B1: V2 = [land_out, lift];
  const s1 = lerp2(N, B1, 1 / 3), s2 = lerp2(N, B1, 2 / 3);
  const v1: V2 = [R, z_nose * (1 - lerp(0.35, 0.65, 1 - p.ns))];
  const v2: V2 = [land_out + 0.6 * (R - land_out), lift];
  const w1 = lerp2(s1, p.ws >= 0 ? v1 : [2 * s1[0] - v1[0], 2 * s1[1] - v1[1]], Math.abs(p.ws));
  const w2 = lerp2(s2, p.ws >= 0 ? v2 : [2 * s2[0] - v2[0], 2 * s2[1] - v2[1]], Math.abs(p.ws));
  const bd = p.bd;
  let beadPts: V2[] = [[r_wall_b, 0]];
  if (bd > 0) {
    const rb = 0.85 * bd, Cx = r_wall_b - bd * Math.sin(rad(ba)) + rb, Cz = rb;
    const xj = Math.min(Cx + Math.sqrt(Math.max(0, rb * rb - (rb - lift) * (rb - lift))), land_out - 0.3);
    const th_L = -Math.acos(Math.min(1, Math.max(-1, (xj - Cx) / rb)));
    const z_j = Cz + Math.sqrt(Math.max(0, rb * rb - (Cx - r_wall_b) * (Cx - r_wall_b)));
    const th_W = Math.atan2(z_j - Cz, r_wall_b - Cx) - 2 * Math.PI;
    beadPts = [];
    for (let t = 0; t <= 24; t++) {
      const th = th_L + ((th_W - th_L) * t) / 24;
      beadPts.push([Cx + rb * Math.cos(th), Cz + rb * Math.sin(th)]);
    }
  }
  const zU = z_S - p.pt;
  const filc = Math.max(0, Math.min(p.wf, 0.8 * RW));
  const filh = Math.max(0, Math.min(p.wh, zU - (p.bd > 0 ? 2 * p.bd : 0) - 1));
  const hasFil = filc > 0.01 || filh > 0.01;
  const W: V2 = [r_in, zU - filh];
  const q1: V2 = [r_in - 0.5 * filh * Math.sin(rad(p.dr)), zU - filh + 0.5 * filh * Math.cos(rad(p.dr))];
  const F: V2 = [r_in - filc, zU];
  const q2: V2 = [F[0] + 0.5 * filc * Math.cos(sa), zU - 0.5 * filc * Math.sin(sa)];
  const C: V2 = [0, H - p.pt];
  const f1m = 0.15 * (r_in - filc);
  const f1: V2 = [F[0] - f1m * Math.cos(sa), Math.min(zU + f1m * Math.sin(sa), H - p.pt)];
  const f2: V2 = [flat * r_in, H - p.pt];
  return ([] as V2[]).concat(
    bezpts(T, t1, t2, S, n, false),
    bezpts(S, sh1, sh2, N, n, true),
    bezpts(N, w1, w2, B1, n, true),
    beadPts,
    [W],
    hasFil ? bezpts(W, q1, q2, F, 12, true) : [],
    bezpts(hasFil ? F : W, f1, f2, C, n, true),
  );
}

/**
 * Flight-number estimate (speed, glide, turn, fade) from the source project's fit.
 * Flat-top printing removes the dome, so dome terms are zero, as the source does.
 */
export function flightEst(p: MoldParams): [number, number, number, number] {
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const domeH = 0;
  const dm = 0;
  return [
    clamp(-5.386 + 0.7475 * p.rw, 1, 14.5),
    clamp(5.249 + 0.151 * domeH + 0.086 * p.rw - 0.434 * ((100 * p.rd) / p.d), 1, 7),
    clamp(-8.869 - 1.954 * dm + 8.935 * p.nh + 3.095 * p.ws + 0.289 * p.rw, -5, 1.5),
    clamp(-4.554 + 0.243 * p.rw + 8.955 * p.nh - 2.395 * dm, 0, 6),
  ];
}
