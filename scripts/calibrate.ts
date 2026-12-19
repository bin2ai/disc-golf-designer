// Fit the estimate constants (src/core/estimate.ts) to slicer output.
// Usage: npx tsx scripts/calibrate.ts <dir with out_<mold>_<pattern>_<infill>.gcode>
// The gcode comes from PrusaSlicer with an A1-like config (docs/VALIDATION.md).
import { readdirSync, readFileSync } from 'node:fs';
import { getMold } from '../src/core/molds';
import { shellSplit } from '../src/core/shell';
import { buildProfile, revolvedVolume } from '../src/core/profile';

const dir = process.argv[2];
const DENSITY = 1.28; // the config's filament_density
const SETTINGS = { walls: 4, bottom: 3, top: 5, lh: 0.2, artDepth: 0.6 };

interface Row { mold: string; pattern: string; f: number; grams: number; secs: number }
const rows: Row[] = [];
for (const f of readdirSync(dir).filter((x) => /^out_.*\.gcode$/.test(x))) {
  const [, mold, pattern, inf] = f.match(/^out_(.+)_(grid|gyroid)_(\d+)\.gcode$/)!;
  const g = readFileSync(`${dir}/${f}`, 'utf8');
  const grams = +g.match(/filament used \[g\] = ([\d.]+)/)![1];
  const t = g.match(/estimated printing time \(normal mode\) = (.*)/)![1];
  const secs = [...t.matchAll(/(\d+)([dhms])/g)].reduce((s, [, v, u]) => s + +v * { d: 86400, h: 3600, m: 60, s: 1 }[u as 'd']!, 0);
  rows.push({ mold, pattern, f: +inf / 100, grams, secs });
}

function lstsq(A: number[][], b: number[]): number[] {
  const n = A[0].length;
  const M = Array.from({ length: n }, () => new Array(n + 1).fill(0));
  A.forEach((r, k) => { for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) M[i][j] += r[i] * r[j]; M[i][n] += r[i] * b[k]; } });
  for (let i = 0; i < n; i++) {
    let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(M[k][i]) > Math.abs(M[p][i])) p = k;
    [M[i], M[p]] = [M[p], M[i]];
    for (let k = 0; k < n; k++) if (k !== i) { const c = M[k][i] / M[i][i]; for (let j = i; j <= n; j++) M[k][j] -= c * M[i][j]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}

let best: { w: number; err: number; k: Record<string, number> } | null = null;
const splits = new Map<string, ReturnType<typeof shellSplit>>();
for (let w = 0.4; w <= 0.9; w += 0.02) {
  const k: Record<string, number> = {};
  let err = 0;
  for (const pat of ['grid', 'gyroid']) {
    const rs = rows.filter((r) => r.pattern === pat);
    // grams/rho - shell = k * f * core
    let num = 0, den = 0;
    const data = rs.map((r) => {
      const p = getMold(r.mold).params;
      const s = shellSplit(p, SETTINGS.artDepth, SETTINGS.walls, SETTINGS.bottom, SETTINGS.top, SETTINGS.lh, w);
      const exact = revolvedVolume(buildProfile(p, SETTINGS.artDepth).solid);
      const sc = exact / s.total;
      splits.set(`${r.mold}|${w.toFixed(2)}`, { total: exact, shell: s.shell * sc, sparse: s.sparse * sc });
      return { r, shell: s.shell * sc, core: s.sparse * sc };
    });
    for (const d of data) { num += d.r.f * d.core * (d.r.grams * 1000 / DENSITY - d.shell); den += (d.r.f * d.core) ** 2; }
    k[pat] = num / den;
    for (const d of data) err += ((d.shell + k[pat] * d.r.f * d.core) * DENSITY / 1000 - d.r.grams) ** 2;
  }
  if (!best || err < best.err) best = { w, err, k };
}
const W = best!.w.toFixed(2);
console.log(`wall width ${W} mm, k`, best!.k, `grams RMS ${Math.sqrt(best!.err / rows.length).toFixed(2)} g`);

// Time: t = O + shell*a + f*k*core*b_pattern
const A: number[][] = [], b: number[] = [];
for (const r of rows) {
  const s = splits.get(`${r.mold}|${W}`)!;
  const kc = best!.k[r.pattern] * r.f * s.sparse;
  A.push([1, s.shell, r.pattern === 'grid' ? kc : 0, r.pattern === 'gyroid' ? kc : 0]);
  b.push(r.secs);
}
const [O, a, bg, by] = lstsq(A, b);
console.log(`overhead ${O.toFixed(0)} s, shell flow ${(1 / a).toFixed(2)}, grid flow ${(1 / bg).toFixed(2)}, gyroid flow ${(1 / by).toFixed(2)} mm^3/s`);
console.log('mold                         pattern f    slicer g  model g   slicer t  model t');
for (let i = 0; i < rows.length; i++) {
  const r = rows[i], s = splits.get(`${r.mold}|${W}`)!;
  const g = (s.shell + best!.k[r.pattern] * r.f * s.sparse) * DENSITY / 1000;
  const t = A[i][0] * O + A[i][1] * a + A[i][2] * bg + A[i][3] * by;
  console.log(`${r.mold.padEnd(28)} ${r.pattern.padEnd(7)} ${r.f.toFixed(2)} ${r.grams.toFixed(1).padStart(8)} ${g.toFixed(1).padStart(8)} ${(r.secs / 60).toFixed(0).padStart(8)}m ${(t / 60).toFixed(0).padStart(7)}m  (${((100 * (t - r.secs)) / r.secs).toFixed(0)}%)`);
}
