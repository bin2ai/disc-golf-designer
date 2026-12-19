// Manufacturability and flight sanity checks. Each check is pass / warn / fail with a
// plain-language fix. PDGA-style numbers are sanity checks only: a home-printed disc
// is not PDGA-approved for sanctioned play.

import { getFilament, type Spool } from '../data/filaments';
import type { Printer } from '../data/printers';
import { luminance } from './color';
import type { Estimate } from './estimate';
import { buildProfile, overhangReport, rimDepth, type DiscParams } from './profile';

export type Level = 'pass' | 'warn' | 'fail' | 'info';

export interface Check {
  id: string;
  level: Level;
  title: string;
  detail: string;
}

export interface CheckInput {
  params: DiscParams;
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
  if (p.diameter > bedMin - margin) {
    out.push({
      id: 'fit',
      level: 'fail',
      title: `Too big for the ${c.printer.name}`,
      detail: `Disc is ${p.diameter} mm; the bed is ${bedMin} mm. Pick a larger printer or a smaller disc (A1 mini: up to ~${180 - margin} mm).`,
    });
  } else {
    out.push({ id: 'fit', level: 'pass', title: 'Fits the build plate', detail: `${p.diameter} mm disc on a ${bedMin} mm bed.` });
  }

  // Overhangs (print orientation: top face down)
  const prof = buildProfile(p, c.artDepth);
  const oh = overhangReport(prof.body, c.artDepth);
  const ohLevel: Level = oh.worstDeg <= 45 ? 'pass' : oh.worstDeg <= 52 ? 'warn' : 'fail';
  out.push({
    id: 'overhang',
    level: ohLevel,
    title: ohLevel === 'pass' ? 'Prints without supports' : 'Steep overhang',
    detail:
      ohLevel === 'pass'
        ? `Worst overhang ${oh.worstDeg.toFixed(0)}° from vertical (limit 45°), printed top-face-down.`
        : `Worst overhang ${oh.worstDeg.toFixed(0)}°. Increase nose height or reduce the shoulder / inner-rim undercut so it stays under 45°.`,
  });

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

  const notAms = c.spools.filter((s) => !getFilament(s.lineId).amsCompatible);
  if (notAms.length) {
    out.push({ id: 'ams', level: 'fail', title: 'Filament not AMS-compatible', detail: 'TPU cannot feed through the AMS Lite. Choose PETG or PLA.' });
  }

  // Body material
  const body = getFilament(c.spools[0].lineId);
  out.push({
    id: 'body',
    level: body.bodyRating >= 4 ? 'pass' : body.bodyRating === 3 ? 'info' : 'warn',
    title: `Body: ${body.name}`,
    detail: body.notes,
  });

  // Weight
  const w = c.est.discGrams;
  const pdgaMax = Math.min(200, 8.3 * (p.diameter / 10));
  if (!c.isMini) {
    out.push({
      id: 'weight',
      level: w <= pdgaMax ? 'pass' : 'warn',
      title: `Estimated weight ${w.toFixed(0)} g`,
      detail:
        w <= pdgaMax
          ? `Under the PDGA-style maximum of ${pdgaMax.toFixed(0)} g for ${(p.diameter / 10).toFixed(1)} cm.`
          : `Over ${pdgaMax.toFixed(0)} g: thin the flight plate or narrow the rim.`,
    });
    if (c.targetWeight) {
      const [lo, hi] = c.targetWeight;
      if (w < lo - 10 || w > hi + 10) {
        out.push({
          id: 'target',
          level: 'info',
          title: `Outside the typical ${lo}-${hi} g range`,
          detail: w < lo ? 'Lighter discs turn over more; add plate thickness or rim width for a heavier disc.' : 'Heavier than typical: fine for wind, but tiring to throw.',
        });
      }
    }
    const rd = rimDepth(p);
    const pct = (100 * rd) / p.diameter;
    const lvl: Level = pct >= 6.7 && rd >= 11 ? 'pass' : pct >= 5 && rd >= 11 ? 'info' : 'warn';
    out.push({
      id: 'rimdepth',
      level: lvl,
      title: `Rim depth ${rd.toFixed(1)} mm (${pct.toFixed(1)}% of diameter)`,
      detail:
        lvl === 'pass'
          ? 'Within PDGA-style limits (at least 6.7% of the diameter and 1.1 cm).'
          : 'PDGA rules have required 5% (older text) or 6.7% (later amendment) of the diameter, and at least 1.1 cm. Raise the height or thin the plate if that matters to you.',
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
        detail: `At ${c.artDepth} mm the dark body can show through light colors. Use 0.8 mm art depth or a lighter body.`,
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
