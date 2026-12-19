// Write molds (plain top, print orientation) as merged STLs for slicer calibration.
// Usage: npx tsx scripts/export-molds.ts <outDir> [moldId ...]
import { writeFileSync, mkdirSync } from 'node:fs';
import { buildDisc, DEFAULT_BUILD } from '../src/core/disc';
import { ALL_MOLDS } from '../src/core/molds';
import { meshToStl } from '../src/export/stl';
import type { Mesh } from '../src/core/mesh';

const [out = 'calib', ...ids] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
for (const mold of ALL_MOLDS.filter((m) => !ids.length || ids.includes(m.id))) {
  const d = buildDisc(mold.params, null, 1, DEFAULT_BUILD);
  const m: Mesh = { positions: [], indices: [] };
  for (const part of d.parts) {
    const base = m.positions.length / 3;
    for (const v of part.mesh.positions) m.positions.push(v);
    for (const i of part.mesh.indices) m.indices.push(base + i);
  }
  writeFileSync(`${out}/${mold.id}.stl`, meshToStl(m, mold.id));
  console.log(mold.id, 'volume cm3', (d.totalVolume / 1000).toFixed(2));
}
