// Planning estimates: filament grams and cost per spool, purge waste and print time.
//
// The model mirrors what a slicer does, and its constants are fitted to real slicer
// output (PrusaSlicer 2.7 with Bambu A1 "0.20mm Standard" speeds; see
// docs/VALIDATION.md and scripts/calibrate.ts):
//   - the cross-section is split into solid shell (walls + top/bottom layers, always
//     100%) and a sparse core that gets the infill percentage (shell.ts);
//   - grams = density * (shell + k_pattern * infill * core);
//   - time = overhead + shell / shellFlow + infill*core / sparseFlow(pattern)
//            + first-layer time + color changes.
// Bambu Studio's slice preview is the final word; the app says so.

import { getFilament, spoolLabel, type Spool } from '../data/filaments';
import type { Printer } from '../data/printers';
import type { DiscModel } from './disc';
import type { MoldParams } from './molds';
import type { ShoulderMode } from './profile';
import { shellSplitCached } from './shell';

export type InfillPattern = 'grid' | 'gyroid';

export interface PrintSettings {
  layerHeight: number; // mm
  infill: number; // 0..1 sparse infill density
  walls: number;
  topLayers: number; // Bambu "top shell layers" (rim bottom / plate underside)
  bottomLayers: number; // Bambu "bottom shell layers" (the art face on the plate)
  pattern: InfillPattern;
}

/** Bambu A1 "0.20mm Standard" defaults, with 4 walls (disc printers use 2-4). */
export const DEFAULT_SETTINGS: PrintSettings = { layerHeight: 0.2, infill: 0.3, walls: 4, topLayers: 5, bottomLayers: 3, pattern: 'gyroid' };

// ---- fitted constants (scripts/calibrate.ts prints the fit; docs/VALIDATION.md) ----
/** Effective perimeter width for the shell split, mm. */
export const CAL_WALL_WIDTH = 0.64;
/** Sparse-core grams per unit infill, relative to solid. */
export const CAL_INFILL_K: Record<InfillPattern, number> = { grid: 1.115, gyroid: 1.059 };
/** Shell (perimeters + solid layers) flow at an 18 mm^3/s max volumetric speed, mm^3/s. */
export const CAL_SHELL_FLOW = 12.1;
/** Sparse infill flow by pattern, mm^3/s. */
export const CAL_SPARSE_FLOW: Record<InfillPattern, number> = { grid: 7.78, gyroid: 3.07 };
/** Flow of the calibration filament profile, mm^3/s. */
const CAL_MAX_VOLUMETRIC = 18;
/** Slicer-reported fixed time (231 s, fitted) plus ~5 min of A1 start-up (homing, bed
 *  leveling, nozzle wipe), s. */
export const CAL_OVERHEAD_S = 231 + 300;

/** Purge per filament change (Bambu default flush volumes are ~60-900 mm^3; typical 0.3-0.7 g). */
const FLUSH_GRAMS = 0.5;
/** Prime tower material for multi-color prints, g (it only rises through the art layers). */
const PRIME_TOWER_GRAMS = 1.5;

export interface SpoolUsage {
  spool: Spool;
  label: string;
  hex: string;
  modelGrams: number;
  wasteGrams: number;
  grams: number;
  cost: number;
}

export interface Estimate {
  usage: SpoolUsage[];
  discGrams: number; // what the finished disc weighs
  wasteGrams: number;
  totalGrams: number;
  totalCost: number;
  colorChanges: number;
  artLayers: number;
  printSeconds: number;
  /** Plastic volumes, mm^3. */
  shellVolume: number;
  coreVolume: number;
}

export interface EstimateInput {
  params: MoldParams;
  shoulder: ShoulderMode;
  model: DiscModel;
  spools: Spool[]; // index-aligned with palette; spools[0] = body
  hexes: string[];
  printer: Printer;
  settings: PrintSettings;
  priceOverrides?: Record<string, number>;
}

export function estimate(e: EstimateInput): Estimate {
  const { model, spools, settings } = e;
  const split = shellSplitCached(
    e.params, model.artDepth, settings.walls, settings.bottomLayers, settings.topLayers, settings.layerHeight, CAL_WALL_WIDTH, e.shoulder,
  );
  // Scale the split so the total matches the exact (Pappus) volume of this model.
  const scale = split.total > 0 ? model.totalVolume / split.total : 1;
  const shellVolume = split.shell * scale;
  const coreVolume = split.sparse * scale;
  const k = CAL_INFILL_K[settings.pattern];
  const discVolume = shellVolume + k * settings.infill * coreVolume;

  // Art parts sit in the solid first layers; the body color gets the rest.
  const volByColor = new Array(spools.length).fill(0);
  let artVol = 0;
  for (const p of model.parts) {
    if (p.colorIndex > 0) {
      volByColor[p.colorIndex] += p.volume;
      artVol += p.volume;
    }
  }
  volByColor[0] = discVolume - artVol;

  const usedColors = model.parts.filter((p) => p.name !== 'Disc body').map((p) => p.colorIndex);
  const nArt = new Set(usedColors).size;
  const artLayers = Math.max(1, Math.round(model.artDepth / settings.layerHeight));
  // Per art layer every present color prints once; layers chain so each starts with
  // the previous layer's last color and the last art layer ends on the body color.
  const colorChanges = nArt > 1 ? artLayers * (nArt - 1) : 0;
  const multi = nArt > 1;
  const totalWaste = multi ? colorChanges * FLUSH_GRAMS + PRIME_TOWER_GRAMS : 0;

  const usage: SpoolUsage[] = spools.map((spool, i) => {
    const line = getFilament(spool.lineId);
    const modelGrams = (volByColor[i] / 1000) * line.density;
    const wasteGrams = multi && usedColors.includes(i) ? totalWaste / nArt : 0;
    const grams = modelGrams + wasteGrams;
    const price = e.priceOverrides?.[line.id] ?? line.pricePerKg;
    return { spool, label: spoolLabel(spool), hex: e.hexes[i], modelGrams, wasteGrams, grams, cost: (grams / 1000) * price };
  });

  // The slowest filament in the print limits flow (TPU 95A HF: 12 mm^3/s).
  const slowest = Math.min(...[...new Set(usedColors.concat(0))].map((i) => getFilament(spools[i].lineId).maxVolumetric));
  const flowScale = Math.min(1, slowest / CAL_MAX_VOLUMETRIC);
  const printSeconds =
    CAL_OVERHEAD_S +
    shellVolume / (CAL_SHELL_FLOW * flowScale) +
    (settings.infill * k * coreVolume) / (CAL_SPARSE_FLOW[settings.pattern] * flowScale) +
    colorChanges * e.printer.changeSeconds;

  return {
    usage,
    discGrams: usage.reduce((s, u) => s + u.modelGrams, 0),
    wasteGrams: totalWaste,
    totalGrams: usage.reduce((s, u) => s + u.grams, 0),
    totalCost: usage.reduce((s, u) => s + u.cost, 0),
    colorChanges,
    artLayers,
    printSeconds,
    shellVolume,
    coreVolume,
  };
}

export function formatDuration(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

/**
 * Infill (0..1) that makes the finished disc hit `targetGrams`, clamped to [minInfill, 1].
 * This is how people who print discs set weight (tune infill to a target weight).
 * Weight is linear in infill, so two evaluations solve it exactly.
 */
export function infillForWeight(e: EstimateInput, targetGrams: number, minInfill = 0.1): { infill: number; reachable: boolean } {
  const g0 = estimate({ ...e, settings: { ...e.settings, infill: 0 } }).discGrams;
  const g1 = estimate({ ...e, settings: { ...e.settings, infill: 1 } }).discGrams;
  const raw = (targetGrams - g0) / (g1 - g0);
  const infill = Math.min(1, Math.max(minInfill, raw));
  return { infill, reachable: raw >= minInfill - 1e-9 && raw <= 1 + 1e-9 };
}
