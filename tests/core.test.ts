import { unzipSync, strFromU8 } from 'fflate';
import { tracePolygons } from '../src/core/contours';
import { artGridSize, buildDisc, DEFAULT_BUILD } from '../src/core/disc';
import { estimate, infillForWeight, DEFAULT_SETTINGS } from '../src/core/estimate';
import { extrudeInto, manifoldReport, signedVolume, type Mesh } from '../src/core/mesh';
import { buildProfile, DISC_PRESETS, overhangReport, revolvedVolume } from '../src/core/profile';
import { circleMask, cleanup, mapToPalette, autoPalette, removePinches, type Raster } from '../src/core/quantize';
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

describe('profile', () => {
  for (const preset of DISC_PRESETS) {
    it(`${preset.id}: prints support-free top-face-down`, () => {
      const prof = buildProfile(preset.params, 0.6);
      const oh = overhangReport(prof.body, 0.6);
      expect(oh.worstDeg).toBeLessThanOrEqual(45.5);
      expect(revolvedVolume(prof.body)).toBeGreaterThan(0);
    });
  }

  it('Pappus volume matches the revolved mesh volume', () => {
    const p = DISC_PRESETS[0].params;
    const disc = buildDisc(p, null, 1, { ...DEFAULT_BUILD, segments: 720 });
    const body = disc.parts[0];
    expect(signedVolume(body.mesh)).toBeGreaterThan(0);
    expect(Math.abs(signedVolume(body.mesh) - body.volume) / body.volume).toBeLessThan(0.002);
    expect(manifoldReport(body.mesh)).toEqual({ boundaryEdges: 0, nonManifoldEdges: 0 });
  });

  it('every preset can hit its class weight in PETG HF via infill', () => {
    const printer = getPrinter('a1');
    for (const preset of DISC_PRESETS) {
      const disc = buildDisc(preset.params, null, 1);
      const spools: Spool[] = [{ lineId: 'petg-hf', color: 'White' }];
      const hexes = [spoolHex(spools[0])];
      const [lo, hi] = preset.targetWeight;
      const target = (lo + hi) / 2;
      const sol = infillForWeight(disc, spools, hexes, printer, DEFAULT_SETTINGS, target);
      const est = estimate(disc, spools, hexes, printer, { ...DEFAULT_SETTINGS, infill: sol.infill });
      // eslint-disable-next-line no-console
      console.log(`${preset.id}: ${est.discGrams.toFixed(1)} g @ ${(sol.infill * 100).toFixed(0)}% infill, ${(est.printSeconds / 3600).toFixed(2)} h`);
      expect(sol.reachable).toBe(true);
      expect(Math.abs(est.discGrams - target)).toBeLessThan(0.5);
    }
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
  const preset = DISC_PRESETS[0];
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
    const est = estimate(disc, spools, hexes, printer, DEFAULT_SETTINGS);
    expect(est.colorChanges).toBe(3 * 2);
    expect(est.totalCost).toBeGreaterThan(1);
    expect(est.totalCost).toBeLessThan(10);
    const checks = runChecks({
      params: preset.params, artDepth: 0.6, printer, spools, hexes,
      usedColorIndices: [0, 1, 2], est, targetWeight: preset.targetWeight, islandsRemoved, isMini: false,
    });
    expect(checks.filter((c) => c.level === 'fail')).toEqual([]);
    const mixed = runChecks({
      params: preset.params, artDepth: 0.6, printer: getPrinter('a1mini'),
      spools: [spools[0], { lineId: 'pla-basic', color: 'Red' }], hexes,
      usedColorIndices: [0, 1], est, islandsRemoved: 0, isMini: false,
    });
    const fails = mixed.filter((c) => c.level === 'fail').map((c) => c.id).sort();
    expect(fails).toEqual(['family', 'fit']);
  });

  it('writes a Bambu Studio 3MF with per-part AMS slots', () => {
    const zip = buildThreeMf(disc, { name: 'Test Disc', slotForColor: [1, 2, 3], bedCenter: [128, 128] });
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual(
      ['3D/3dmodel.model', 'Metadata/model_settings.config', '[Content_Types].xml', '_rels/.rels'].sort(),
    );
    const cfg = strFromU8(files['Metadata/model_settings.config']);
    expect(cfg).toContain('<object id="5">');
    expect((cfg.match(/<part id=/g) ?? []).length).toBe(4);
    expect(cfg).toMatch(/Art 2: Blue"\/>\s*<metadata key="extruder" value="3"/);
    const model = strFromU8(files['3D/3dmodel.model']);
    expect(model).toContain('<component objectid="4"/>');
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
    const p = DISC_PRESETS[3].params; // mini: small grid, fast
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
