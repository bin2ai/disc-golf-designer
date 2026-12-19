// Manufacturability and rules checks. Each check is pass / warn / fail with a
// plain-language fix. PDGA numbers come from the PDGA Technical Standards (diameter
// 21-30 cm, rim depth 5-12% of diameter and at least 1.1 cm, rim thickness at most
// 2.6 cm, inside rim diameter at least 15.8 cm, flight plate at most 0.5 cm, weight at
// most 8.3 g per cm of diameter and 200 g). Passing them does not make a home print
// legal for sanctioned play: only PDGA-approved discs from registered makers are.

import { getFilament, type Spool } from '../data/filaments';
import type { Printer } from '../data/printers';
import { luminance } from './color';
import type { Estimate } from './estimate';
import type { MoldParams } from './molds';
import { buildProfile, overhangReport, type ShoulderMode } from './profile';

export type Level = 'pass' | 'warn' | 'fail' | 'info';

export interface Check {
  id: string;
  level: Level;
  title: string;
  detail: string;
}

export interface CheckInput {
  params: MoldParams;
  shoulder: ShoulderMode;
  artDepth: number;
  printer: Printer;
  spools: Spool[];
  hexes: string[];
  usedColorIndices: number[];
  est: Estimate;
  targetWeight?: [number, number];
  islandsRemoved: number;
  isMini: boolean;
}

export function runChecks(c: CheckInput): Check[] {
  const out: Check[] = [];
  const p = c.params;
  const margin = 4;
  const bedMin = Math.min(c.printer.bed.x, c.printer.bed.y);

  // Fit
  if (p.d > bedMin - margin) {
    out.push({
      id: 'fit',
      level: 'fail',
      title: `Too big for the ${c.printer.name}`,
      detail: `Disc is ${p.d} mm; the bed is ${bedMin} mm. Pick a larger printer or a smaller disc (A1 mini: up to ~${180 - margin} mm).`,
    });
  } else {
    out.push({ id: 'fit', level: 'pass', title: 'Fits the build plate', detail: `${p.d} mm disc on a ${bedMin} mm bed.` });
  }

  // Overhangs (print orientation: top face down)
  const prof = buildProfile(p, c.artDepth, c.shoulder);
  const oh = overhangReport(prof.body, c.artDepth);
  // Exact-mold mode is a deliberate choice to print with supports: warn, don't block.
  const ohLevel: Level = oh.worstDeg <= 45.5 ? 'pass' : c.shoulder === 'exact' || oh.worstDeg <= 52 ? 'warn' : 'fail';
  out.push({
    id: 'overhang',
    level: ohLevel,
    title: ohLevel === 'pass' ? 'Prints without supports' : 'Needs supports',
    detail:
      ohLevel === 'pass'
        ? `Worst overhang ${oh.worstDeg.toFixed(0)}° from vertical (limit 45°), printed top-face-down.`
        : `The exact mold's top edge overhangs ${oh.worstDeg.toFixed(0)}°. Turn on supports in Bambu Studio, or use the print-safe 45° shoulder.`,
  });
  if (c.shoulder === 'chamfer' && prof.shoulderChange > 0.5) {
    out.push({
      id: 'shoulder',
      level: 'info',
      title: `Top edge widened up to ${prof.shoulderChange.toFixed(1)} mm for printing`,
      detail:
        'The source mold leaves the top edge almost horizontally, which cannot print face-down without supports. A 45° shoulder adds material there; the rim, nose, wing and rim depth are unchanged. Flight may differ slightly from the original mold.',
    });
  }

  // Color slots
  const nColors = new Set(c.usedColorIndices).size;
  out.push({
    id: 'slots',
    level: nColors <= c.printer.colorSlots ? 'pass' : 'fail',
    title: `${nColors} of ${c.printer.colorSlots} ${c.printer.amsName} slots`,
    detail:
      nColors <= c.printer.colorSlots
        ? 'Every color loads at once: no manual swaps.'
        : `Reduce to ${c.printer.colorSlots} colors (body + ${c.printer.colorSlots - 1} art colors).`,
  });

  // Material compatibility
  const fams = new Set(c.spools.map((s) => getFilament(s.lineId).family));
  out.push({
    id: 'family',
    level: fams.size === 1 ? 'pass' : 'fail',
    title: fams.size === 1 ? `Single material family (${[...fams][0]})` : 'Mixed materials will delaminate',
    detail:
      fams.size === 1
        ? 'Art and body fuse into one solid part.'
        : 'PLA and PETG do not bond: the art layer would peel off. Use one family for every color.',
  });

  const notAms = c.spools.filter((s, i) => c.usedColorIndices.includes(i) && !getFilament(s.lineId).amsCompatible);
  if (notAms.length && nColors > 1) {
    out.push({
      id: 'ams',
      level: 'fail',
      title: `${getFilament(notAms[0].lineId).name} cannot feed through the ${c.printer.amsName}`,
      detail: 'It prints from the external spool, so it can only make single-color discs. For TPU with art, use Bambu TPU for AMS.',
    });
  } else if (notAms.length) {
    out.push({ id: 'ams', level: 'info', title: 'Load it on the external spool holder', detail: `${getFilament(notAms[0].lineId).name} is not ${c.printer.amsName} compatible: feed it from the external spool.` });
  }

  // Body material
  const body = getFilament(c.spools[0].lineId);
  out.push({
    id: 'body',
    level: body.bodyRating >= 4 ? 'pass' : body.bodyRating === 3 ? 'info' : 'warn',
    title: `Body: ${body.name}`,
    detail: body.notes,
  });

  // Weight and PDGA dimensions
  const w = c.est.discGrams;
  const pdgaMax = Math.min(200, 8.3 * (p.d / 10));
  if (!c.isMini) {
    out.push({
      id: 'weight',
      level: w <= pdgaMax ? 'pass' : 'warn',
      title: `Estimated weight ${w.toFixed(0)} g`,
      detail:
        w <= pdgaMax
          ? `Under the PDGA maximum of ${pdgaMax.toFixed(1)} g for ${(p.d / 10).toFixed(1)} cm.`
          : `Over ${pdgaMax.toFixed(1)} g: lower the infill (or use "Hit target weight").`,
    });
    if (c.targetWeight) {
      const [lo, hi] = c.targetWeight;
      if (w < lo - 10 || w > hi + 10) {
        out.push({
          id: 'target',
          level: 'info',
          title: `Outside the typical ${lo}-${hi} g range`,
          detail: w < lo ? 'Lighter discs turn over more: raise the infill.' : 'Heavier than typical: lower the infill.',
        });
      }
    }
    const pct = (100 * p.rd) / p.d;
    const dims: [boolean, string][] = [
      [p.d >= 210 && p.d <= 300, `diameter ${p.d} mm (21-30 cm)`],
      [pct >= 5 && pct <= 12 && p.rd >= 11, `rim depth ${p.rd} mm = ${pct.toFixed(1)}% (5-12%, at least 1.1 cm)`],
      [p.rw <= 26, `rim thickness ${p.rw} mm (at most 2.6 cm)`],
      [p.d - 2 * p.rw >= 158, `inside rim diameter ${p.d - 2 * p.rw} mm (at least 15.8 cm)`],
      [p.pt <= 5, `flight plate ${p.pt} mm (at most 0.5 cm)`],
    ];
    const bad = dims.filter(([ok]) => !ok);
    out.push({
      id: 'pdga',
      level: bad.length ? 'warn' : 'pass',
      title: bad.length ? `Outside PDGA dimensions: ${bad.map(([, t]) => t.split(' (')[0]).join(', ')}` : 'Within PDGA dimension limits',
      detail: dims.map(([ok, t]) => `${ok ? '✓' : '✗'} ${t}`).join('; ') + '. Not checked: rim configuration, leading-edge radius gauge, flexibility.',
    });
  }

  // Art layer show-through
  if (nColors > 1) {
    const bodyL = luminance(c.hexes[0]);
    const lightOnDark = c.usedColorIndices.some((i) => i > 0 && luminance(c.hexes[i]) - bodyL > 0.35);
    if (lightOnDark && c.artDepth < 0.8) {
      out.push({
        id: 'showthrough',
        level: 'warn',
        title: 'Light art over a dark body may look washed out',
        detail: `At ${c.artDepth} mm the dark body can show through light colors. Use 0.8-1.0 mm art depth or a lighter body.`,
      });
    } else {
      out.push({ id: 'showthrough', level: 'pass', title: 'Art opacity OK', detail: `${c.artDepth} mm art layer (${c.est.artLayers} layers).` });
    }
  }

  if (c.islandsRemoved > 0) {
    out.push({
      id: 'islands',
      level: 'info',
      title: `${c.islandsRemoved} specks cleaned up`,
      detail: 'Regions smaller than the nozzle can lay down were merged into their neighbors.',
    });
  }

  if (body.family === 'PLA') {
    out.push({ id: 'heat', level: 'info', title: 'PLA heat limit', detail: 'Do not leave a PLA disc in a hot car: it warps around 55 °C.' });
  }
  return out;
}
