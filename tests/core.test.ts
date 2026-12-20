import { unzipSync, strFromU8 } from 'fflate';
import { tracePolygons } from '../src/core/contours';
import { artGridSize, buildDisc, DEFAULT_BUILD } from '../src/core/disc';
import { estimate, infillForWeight, DEFAULT_SETTINGS, type EstimateInput } from '../src/core/estimate';
import { extrudeInto, manifoldReport, signedVolume, type Mesh } from '../src/core/mesh';
import { ALL_MOLDS, MOLDS, MINI, getMold } from '../src/core/molds';
import { buildProfile, overhangReport, revolvedVolume } from '../src/core/profile';
import { circleMask, cleanup, mapToPalette, mapByRegions, keepLargeRegions, autoPalette, removePinches, type Raster } from '../src/core/quantize';
import { runChecks } from '../src/core/checks';
import { buildThreeMf } from '../src/export/threemf';
import { meshToStl } from '../src/export/stl';
import { getPrinter } from '../src/data/printers';
import { spoolHex, type Spool } from '../src/data/filaments';

function maskFrom(rows: string[]): { mask: Uint8Array; w: number; h: number } {
  const h = rows.length, w = rows[0].length;
  const mask = new Uint8Array(w * h);
  rows.forEach((r, y) => [...r].forEach((c, x) => (mask[y * w + x] = c === '#' ? 1 : 0)));
  return { mask, w, h };
}

const AVIAR = getMold('innova-aviar-putt-approach');
const printerA1 = getPrinter('a1');

function input(params = AVIAR.params, spools: Spool[] = [{ lineId: 'petg-hf', color: 'White' }], settings = DEFAULT_SETTINGS): EstimateInput {
  const model = buildDisc(params, null, 1);
  return { params, shoulder: 'chamfer', model, spools, hexes: spools.map(spoolHex), printer: printerA1, settings };
}

describe('molds and profile', () => {
  it('ships the 28 PDGA-verified molds plus the mini', () => {
    expect(MOLDS.length).toBe(28);
    expect(ALL_MOLDS).toContain(MINI);
  });

  for (const mold of ALL_MOLDS) {
    it(`${mold.id}: print-safe shoulder prints support-free top-face-down`, () => {
      const prof = buildProfile(mold.params, 0.6);
      const oh = overhangReport(prof.body, 0.6);
      expect(oh.worstDeg).toBeLessThanOrEqual(45.5);
      expect(revolvedVolume(prof.body)).toBeGreaterThan(0);
      // The chamfer only adds material at the top edge: the nose (max radius) is kept.
      expect(Math.max(...prof.solid.map((q) => q[0]))).toBeCloseTo(mold.params.d / 2, 1);
    });
  }

  it('exact mold mode keeps the source shoulder (which needs supports)', () => {
    const exact = buildProfile(AVIAR.params, 0.6, 'exact');
    expect(exact.shoulderChange).toBe(0);
    expect(overhangReport(exact.body, 0.6).worstDeg).toBeGreaterThan(60);
  });

  it('every PDGA mold is inside the PDGA dimension limits', () => {
    for (const m of MOLDS) {
      const p = m.params;
      const pct = (100 * p.rd) / p.d;
      expect(p.d, m.id).toBeGreaterThanOrEqual(210);
      expect(pct, m.id).toBeGreaterThanOrEqual(5);
      expect(pct, m.id).toBeLessThanOrEqual(12);
      expect(p.rd, m.id).toBeGreaterThanOrEqual(11);
      expect(p.rw, m.id).toBeLessThanOrEqual(26);
      expect(p.d - 2 * p.rw, m.id).toBeGreaterThanOrEqual(158);
    }
  });

  it('Pappus volume matches the revolved mesh volume', () => {
    const disc = buildDisc(AVIAR.params, null, 1, { ...DEFAULT_BUILD, segments: 720 });
    const body = disc.parts[0];
    expect(signedVolume(body.mesh)).toBeGreaterThan(0);
    expect(Math.abs(signedVolume(body.mesh) - body.volume) / body.volume).toBeLessThan(0.002);
    expect(manifoldReport(body.mesh)).toEqual({ boundaryEdges: 0, nonManifoldEdges: 0 });
  });
});

describe('estimates (calibrated against PrusaSlicer, see docs/VALIDATION.md)', () => {
  // PrusaSlicer 2.7.2, A1-like config, PETG 1.28 g/cm3, 4 walls, 5 top / 3 bottom layers.
  const slicer: [string, 'grid' | 'gyroid', number, number, number][] = [
    ['innova-aviar-putt-approach', 'gyroid', 0.3, 176.56, 347],
    ['innova-teebird', 'grid', 0.3, 154.27, 204],
    ['innova-destroyer', 'gyroid', 0.5, 162.13, 368],
    ['mini-marker', 'gyroid', 0.2, 24.95, 39],
  ];
  for (const [id, pattern, infill, grams, minutes] of slicer) {
    it(`${id} ${pattern} ${infill * 100}%: within 6% weight and 20% time of the slicer`, () => {
      const e = estimate(input(getMold(id).params, undefined, { ...DEFAULT_SETTINGS, pattern, infill }));
      expect(Math.abs(e.discGrams - grams) / grams).toBeLessThan(0.06);
      // Our time adds 5 min of printer start-up that the slicer leaves out.
      expect(Math.abs((e.printSeconds - 300) / 60 - minutes) / minutes).toBeLessThan(0.2);
    });
  }

  it('every PDGA mold reaches 170 g (or its max) in TPU for AMS by tuning infill', () => {
    for (const m of MOLDS) {
      const target = Math.min(170, Math.floor(m.maxWeight));
      const inp = input(m.params, [{ lineId: 'tpu-for-ams', color: 'White' }]);
      const sol = infillForWeight(inp, target, 0.05);
      const est = estimate({ ...inp, settings: { ...inp.settings, infill: sol.infill } });
      // eslint-disable-next-line no-console
      console.log(`${m.name}: ${est.discGrams.toFixed(1)} g @ ${(sol.infill * 100).toFixed(0)}% gyroid, ${(est.printSeconds / 3600).toFixed(1)} h`);
      if (sol.reachable) expect(Math.abs(est.discGrams - target)).toBeLessThan(0.5);
      else expect(est.discGrams).toBeGreaterThan(target); // shell alone is heavier than the target
    }
  });
});

describe('region color matching', () => {
  const flat = (cols: number[][]): Raster => {
    const n = 40, data = new Uint8ClampedArray(n * n * 4);
    for (let i = 0; i < n * n; i++) data.set([...cols[Math.floor((i % n) / (n / cols.length))], 255], i * 4);
    return { width: n, height: n, data };
  };
  const pal = ['#FFFFFF', '#ED0000', '#5898DD', '#000000']; // TPU for AMS white/red/blue/black

  it('a navy flag field goes to the light-blue filament, not black', () => {
    const img = flat([[255, 255, 255], [190, 20, 40], [30, 40, 95], [5, 5, 5]]);
    const near = new Set(mapToPalette(img, pal).labels);
    expect(near.has(2)).toBe(false); // nearest-color merges navy into black
    expect([...new Set(mapByRegions(img, pal).labels)].sort()).toEqual([0, 1, 2, 3]);
  });

  it('gray shading does not steal the slot from a dark navy (line-art flag)', () => {
    // white 50%, red, black, near-black navy, plus gray anti-aliasing between black and white
    const img = flat([[250, 250, 250], [250, 250, 250], [250, 250, 250], [200, 20, 30], [5, 5, 5], [29, 31, 69], [150, 150, 150]]);
    const labels = mapByRegions(img, pal).labels;
    const n = 40, col = (x: number) => labels[5 * n + x];
    expect(col(31)).toBe(2); // navy column -> blue filament
    expect(col(26)).toBe(3); // black column -> black
    expect([0, 3]).toContain(col(37)); // gray -> white or black, never blue/red
  });

  it('keeps a real gray when a gray filament is loaded (3-tone portrait)', () => {
    const img = flat([[250, 250, 250], [250, 250, 250], [147, 147, 147], [5, 5, 5], [144, 255, 26]]);
    const grayPal = ['#FFFFFF', '#90FF1A', '#939393', '#000000'];
    expect([...new Set(mapByRegions(img, grayPal).labels)].sort()).toEqual([0, 1, 2, 3]);
  });

  it('a black-and-white image uses only two filaments', () => {
    const img = flat([[250, 250, 250], [10, 10, 10]]);
    expect([...new Set(mapByRegions(img, pal).labels)].sort()).toEqual([0, 3]);
  });
});

describe('large areas only', () => {
  it('removes stray specks of one color and leaves its big area and other colors alone', () => {
    const n = 30, labels = new Uint8Array(n * n).fill(0);
    for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) labels[y * n + x] = 2; // flag field
    labels[20 * n + 20] = 2; labels[20 * n + 21] = 2; // stray blue speck in the art
    labels[25 * n + 5] = 3; // a tiny black detail (another color)
    const g = { width: n, height: n, labels };
    expect(keepLargeRegions(g, 2)).toBe(1);
    expect(labels[20 * n + 20]).toBe(0);
    expect(labels[5 * n + 5]).toBe(2);
    expect(labels[25 * n + 5]).toBe(3);
  });

  it('keeps real slivers of the fill (flag between rotor blades) under the size cap', () => {
    const n = 100, labels = new Uint8Array(n * n).fill(0);
    for (let y = 0; y < 60; y++) for (let x = 0; x < 100; x++) labels[y * n + x] = 2; // flag field 6000
    for (let y = 70; y < 73; y++) for (let x = 10; x < 50; x++) labels[y * n + x] = 2; // sliver 120 (<2%)
    labels[90 * n + 90] = 2; labels[90 * n + 91] = 2; // speck
    const g = { width: n, height: n, labels };
    expect(keepLargeRegions(g, 2, 0.02, 89)).toBe(1);
    expect(labels[71 * n + 20]).toBe(2);
    expect(labels[90 * n + 90]).toBe(0);
  });
});

describe('contours', () => {
  it('traces a ring with a hole and extrudes it watertight with exact area', () => {
    const { mask, w, h } = maskFrom([
      '.......',
      '.#####.',
      '.#...#.',
      '.#.#.#.',
      '.#...#.',
      '.#####.',
      '.......',
    ]);
    const polys = tracePolygons(mask, w, h);
    expect(polys.length).toBe(2); // ring + center dot
    const ring = polys.find((p) => p.holes.length === 1)!;
    expect(ring).toBeTruthy();
    const m: Mesh = { positions: [], indices: [] };
    for (const p of polys) extrudeInto(m, p, 0, 1);
    expect(manifoldReport(m)).toEqual({ boundaryEdges: 0, nonManifoldEdges: 0 });
    expect(signedVolume(m)).toBeCloseTo(17, 6); // 16 ring pixels + 1 dot
  });

  it('keeps diagonal-only contact as separate, manifold pieces', () => {
    const { mask, w, h } = maskFrom(['#.', '.#']);
    const polys = tracePolygons(mask, w, h);
    expect(polys.length).toBe(2);
    const m: Mesh = { positions: [], indices: [] };
    for (const p of polys) extrudeInto(m, p, 0, 1);
    expect(manifoldReport(m).boundaryEdges).toBe(0);
    expect(signedVolume(m)).toBeCloseTo(2, 6);
  });

  it('handles a diagonal pinch inside one component (hole touching at a corner)', () => {
    const { mask, w, h } = maskFrom(['####', '#.##', '##.#', '####']);
    const polys = tracePolygons(mask, w, h);
    const m: Mesh = { positions: [], indices: [] };
    for (const p of polys) extrudeInto(m, p, 0, 1);
    expect(signedVolume(m)).toBeCloseTo(14, 6);
    expect(manifoldReport(m).boundaryEdges).toBe(0);
  });
});

function syntheticArt(n: number): Raster {
  // White background, red disc, blue bar: three colors.
  const data = new Uint8ClampedArray(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4;
    const dx = x - n / 2, dy = y - n / 2;
    let c = [255, 255, 255];
    if (dx * dx + dy * dy < (n * 0.3) ** 2) c = [200, 20, 30];
    if (Math.abs(dy) < n * 0.05 && Math.abs(dx) < n * 0.4) c = [10, 60, 180];
    data.set([c[0], c[1], c[2], 255], i);
  }
  return { width: n, height: n, data };
}

describe('full pipeline', () => {
  const preset = AVIAR;
  const { n, artRadius } = artGridSize(preset.params, DEFAULT_BUILD);
  const img = syntheticArt(n);
  const mask = circleMask(n, n, artRadius / DEFAULT_BUILD.pixelSize);
  const spools: Spool[] = [
    { lineId: 'petg-hf', color: 'White' },
    { lineId: 'petg-hf', color: 'Red' },
    { lineId: 'petg-hf', color: 'Blue' },
  ];
  const hexes = spools.map(spoolHex);
  const grid0 = mapToPalette(img, hexes, mask);
  const { grid, islandsRemoved } = cleanup(grid0, { modePasses: 1, minIslandPx: 6 }, mask);
  const disc = buildDisc(preset.params, grid, hexes.length, DEFAULT_BUILD, ['White', 'Red', 'Blue']);

  it('auto palette snaps clusters to the right filaments', () => {
    const cands = ['#F4F4F2', '#C8102E', '#0057B8', '#FFD100', '#00A651'];
    const pal = autoPalette(img, '#F4F4F2', 2, cands, mask);
    expect(pal).toEqual(['#F4F4F2', '#C8102E', '#0057B8']);
  });

  it('every part is closed and manifold, and art tiles the top slab', () => {
    expect(disc.parts.map((p) => p.colorIndex)).toEqual([0, 0, 1, 2]);
    for (const p of disc.parts) {
      expect(manifoldReport(p.mesh), p.name).toEqual({ boundaryEdges: 0, nonManifoldEdges: 0 });
      expect(signedVolume(p.mesh), p.name).toBeGreaterThan(0);
      // Body: faceted revolve vs exact Pappus volume; art: exact.
      expect(Math.abs(signedVolume(p.mesh) - p.volume) / p.volume).toBeLessThan(p.name === 'Disc body' ? 2e-3 : 1e-6);
    }
    const slab = Math.PI * disc.flatRadius ** 2 * disc.artDepth;
    const art = disc.parts.slice(1).reduce((s, p) => s + p.volume, 0);
    expect(Math.abs(art - slab) / slab).toBeLessThan(0.002);
    expect(islandsRemoved).toBeGreaterThanOrEqual(0);
  });

  it('art is mirrored for top-face-down printing', () => {
    // The blue bar is horizontal and centered, the red disc centered: both symmetric,
    // so check an asymmetric case directly via grid -> print mapping.
    const rows = new Uint8Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < 20; x++) rows[y * n + x + 10] = 1; // stripe near grid LEFT
    const g = { width: n, height: n, labels: rows };
    const d = buildDisc(preset.params, g, 2, DEFAULT_BUILD);
    const art = d.parts.find((p) => p.colorIndex === 1)!;
    let sx = 0;
    for (let i = 0; i < art.mesh.positions.length; i += 3) sx += art.mesh.positions[i];
    expect(sx).toBeGreaterThan(0); // image-left ends up at +X in print coordinates
  });

  it('estimates and checks are sane for a 3-color A1 print', () => {
    const printer = getPrinter('a1');
    const est = estimate({ params: preset.params, shoulder: 'chamfer', model: disc, spools, hexes, printer, settings: DEFAULT_SETTINGS });
    expect(est.colorChanges).toBe(3 * 2);
    expect(est.totalCost).toBeGreaterThan(1);
    expect(est.totalCost).toBeLessThan(10);
    const checks = runChecks({
      params: preset.params, shoulder: 'chamfer', artDepth: 0.6, printer, spools, hexes,
      usedColorIndices: [0, 1, 2], est, targetWeight: [150, 176], islandsRemoved, isMini: false,
    });
    expect(checks.filter((c) => c.level === 'fail')).toEqual([]);
    const mixed = runChecks({
      params: preset.params, shoulder: 'chamfer', artDepth: 0.6, printer: getPrinter('a1mini'),
      spools: [spools[0], { lineId: 'pla-basic', color: 'Red' }], hexes,
      usedColorIndices: [0, 1], est, islandsRemoved: 0, isMini: false,
    });
    const fails = mixed.filter((c) => c.level === 'fail').map((c) => c.id).sort();
    expect(fails).toEqual(['family', 'fit']);
    // TPU 95A HF cannot feed through the AMS Lite: fine alone, a failure with art.
    const tpu: Spool = { lineId: 'tpu-95a-hf', color: 'Black' };
    const base = { params: preset.params, shoulder: 'chamfer' as const, artDepth: 0.6, printer, hexes, est, islandsRemoved: 0, isMini: false };
    const single = runChecks({ ...base, spools: [tpu], usedColorIndices: [0] });
    expect(single.filter((c) => c.level === 'fail')).toEqual([]);
    const multi = runChecks({ ...base, spools: [tpu, { lineId: 'tpu-for-ams', color: 'Red' }], usedColorIndices: [0, 1] });
    expect(multi.filter((c) => c.level === 'fail').map((c) => c.id)).toEqual(['ams']);
    expect(runChecks({ ...base, spools, usedColorIndices: [0, 1, 2] }).find((c) => c.id === 'pdga')?.level).toBe('pass');
  });

  it('writes a Bambu Studio 3MF with per-part AMS slots', () => {
    const zip = buildThreeMf(disc, { name: 'Test Disc', slotForColor: [1, 2, 3], bedCenter: [128, 128] });
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual(
      ['3D/3dmodel.model', 'Metadata/model_settings.config', '[Content_Types].xml', '_rels/.rels'].sort(),
    );
    const cfg = strFromU8(files['Metadata/model_settings.config']);
    expect(cfg).toContain('<object id="5">');
    expect(cfg).toContain('<metadata key="object_id" value="5"/>');
    expect(cfg).toContain('<assemble_item object_id="5"');
    expect((cfg.match(/<part id=/g) ?? []).length).toBe(4);
    expect(cfg).toMatch(/Art 2: Blue"\/>\s*<metadata key="extruder" value="3"/);
    const model = strFromU8(files['3D/3dmodel.model']);
    expect(model).toContain('<component objectid="4"/>');
    expect(model).toContain('<metadata name="BambuStudio:3mfVersion">1</metadata>');
    expect(meshToStl(disc.parts[0].mesh).length).toBe(84 + (disc.parts[0].mesh.indices.length / 3) * 50);
  });
});

/** Merge vertices by position, as slicers do when they load an STL. */
function weld(m: Mesh): Mesh {
  const map = new Map<string, number>();
  const pos: number[] = [];
  const remap: number[] = [];
  for (let i = 0; i < m.positions.length; i += 3) {
    const k = `${m.positions[i].toFixed(5)},${m.positions[i + 1].toFixed(5)},${m.positions[i + 2].toFixed(5)}`;
    let id = map.get(k);
    if (id === undefined) { id = pos.length / 3; map.set(k, id); pos.push(m.positions[i], m.positions[i + 1], m.positions[i + 2]); }
    remap.push(id);
  }
  return { positions: pos, indices: m.indices.map((i) => remap[i]) };
}

describe('slicer-grade topology', () => {
  it('random noisy art: every part stays manifold after welding vertices', () => {
    const p = MINI.params; // small grid, fast
    const opts = { ...DEFAULT_BUILD, pixelSize: 0.5 };
    const { n } = artGridSize(p, opts);
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const labels = new Uint8Array(n * n);
    for (let i = 0; i < labels.length; i++) labels[i] = Math.floor(rnd() * 3);
    const grid = { width: n, height: n, labels };
    const { artRadius } = artGridSize(p, opts);
    const mask = circleMask(n, n, artRadius / opts.pixelSize);
    for (let i = 0; i < labels.length; i++) if (!mask[i]) labels[i] = 0;
    removePinches(grid);
    const disc = buildDisc(p, grid, 3, opts);
    for (const part of disc.parts) {
      expect(manifoldReport(weld(part.mesh)), part.name).toEqual({ boundaryEdges: 0, nonManifoldEdges: 0 });
    }
  });
});

describe('name on the rim', () => {
  it('finds the calm part of the rim and stamps outlined letters there', async () => {
    const { quietestArc, contrastLabel, stampText } = await import('../src/core/rimtext');
    const n = 100, labels = new Uint8Array(n * n);
    // busy checkerboard everywhere except the top of the disc
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (y > 30 && (x + y) % 2) labels[y * n + x] = 3;
    const g = { width: n, height: n, labels };
    const spot = quietestArc(g, 38, 46, 0.8);
    expect(Math.abs(spot.angle + Math.PI / 2)).toBeLessThan(0.5); // near the top
    expect(spot.background).toBe(0);
    const pal = ['#FFFFFF', '#ED0000', '#0A2989', '#000000'];
    const ring = contrastLabel(pal, 0);
    expect(ring).toBe(3); // black outline on white
    expect(contrastLabel(pal, 0, [ring])).toBe(1); // red fill, not navy (too close to black)
    const text = new Uint8Array(n * n); text[8 * n + 50] = 1;
    stampText(g, text, 1, 3, 1);
    expect(labels[8 * n + 50]).toBe(1);
    expect(labels[8 * n + 51]).toBe(3);
  });
});
