// Planning estimates: filament grams and cost per spool, color changes, purge waste
// and print time. These are deliberately simple, transparent models; Bambu Studio's
// slice preview is the final word. Every assumption is a named constant.

import { getFilament, spoolLabel, type Spool } from '../data/filaments';
import type { Printer } from '../data/printers';
import type { DiscModel } from './disc';

export interface PrintSettings {
  layerHeight: number; // mm (art layers use this too)
  infill: number; // 0..1 (body interior)
  walls: number;
}

export const DEFAULT_SETTINGS: PrintSettings = { layerHeight: 0.2, infill: 1.0, walls: 4 };

/** Share of the body volume that is walls/top/bottom (printed solid regardless of infill). */
const SHELL_FRACTION = 0.6;
/** Average purge per filament change on Bambu printers with default flush volumes, g. */
const FLUSH_GRAMS = 0.45;
/** Prime tower material for multi-color prints, g (it only rises through the art layers). */
const PRIME_TOWER_GRAMS = 1.5;
/** Fixed overhead: heating, bed leveling, flow calibration, s. */
const OVERHEAD_S = 6 * 60;
/** Art layers print slower (first layer speed, many small regions). */
const ART_FLOW_FACTOR = 0.35;
/** Real extrusion fills slightly less than the CAD volume. */
const EXTRUSION_FILL = 0.97;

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
}

export function estimate(
  model: DiscModel,
  spools: Spool[], // index-aligned with palette; spools[0] = body
  hexes: string[],
  printer: Printer,
  settings: PrintSettings,
  priceOverrides: Record<string, number> = {},
): Estimate {
  const fill = SHELL_FRACTION + (1 - SHELL_FRACTION) * settings.infill;
  const volByColor = new Array(spools.length).fill(0); // mm^3 of plastic actually laid
  for (const p of model.parts) {
    const isBodyShell = p.name === 'Disc body';
    volByColor[p.colorIndex] += p.volume * EXTRUSION_FILL * (isBodyShell ? fill : 1);
  }
  const usedColors = model.parts.filter((p) => p.name !== 'Disc body').map((p) => p.colorIndex);
  const nArt = new Set(usedColors).size; // colors present in the art layers (incl. body color)
  const artLayers = Math.max(1, Math.round(model.artDepth / settings.layerHeight));
  // Per art layer every present color prints once; ordering chains layers so each
  // layer starts with the previous layer's last color and the last layer ends on the body.
  const colorChanges = nArt > 1 ? artLayers * (nArt - 1) : 0;
  const multi = nArt > 1;
  const totalWaste = multi ? colorChanges * FLUSH_GRAMS + PRIME_TOWER_GRAMS : 0;

  const usage: SpoolUsage[] = spools.map((spool, i) => {
    const line = getFilament(spool.lineId);
    const modelGrams = (volByColor[i] / 1000) * line.density;
    // Purge is split across the colors present in the art.
    const wasteGrams = multi && usedColors.includes(i) ? totalWaste / nArt : 0;
    const grams = modelGrams + wasteGrams;
    const price = priceOverrides[line.id] ?? line.pricePerKg;
    return { spool, label: spoolLabel(spool), hex: hexes[i], modelGrams, wasteGrams, grams, cost: (grams / 1000) * price };
  });

  const discGrams = usage.reduce((s, u) => s + u.modelGrams, 0);
  const totalGrams = usage.reduce((s, u) => s + u.grams, 0);
  const totalCost = usage.reduce((s, u) => s + u.cost, 0);

  const artVolume = model.parts.filter((p) => p.name !== 'Disc body').reduce((s, p) => s + p.volume, 0);
  const bodyVolume = model.bodyVolume * fill;
  const printSeconds =
    OVERHEAD_S +
    bodyVolume / printer.effectiveFlow +
    artVolume / (printer.effectiveFlow * ART_FLOW_FACTOR) +
    colorChanges * printer.changeSeconds;

  return {
    usage,
    discGrams,
    wasteGrams: totalWaste,
    totalGrams,
    totalCost,
    colorChanges,
    artLayers,
    printSeconds,
  };
}

export function formatDuration(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}

/**
 * Infill (0..1) that makes the finished disc hit `targetGrams`, clamped to [minInfill, 1].
 * Weight is linear in infill, so two evaluations solve it exactly.
 */
export function infillForWeight(
  model: DiscModel,
  spools: Spool[],
  hexes: string[],
  printer: Printer,
  settings: PrintSettings,
  targetGrams: number,
  minInfill = 0.15,
): { infill: number; reachable: boolean } {
  const g0 = estimate(model, spools, hexes, printer, { ...settings, infill: 0 }).discGrams;
  const g1 = estimate(model, spools, hexes, printer, { ...settings, infill: 1 }).discGrams;
  const raw = (targetGrams - g0) / (g1 - g0);
  const infill = Math.min(1, Math.max(minInfill, raw));
  return { infill, reachable: raw >= minInfill - 1e-9 && raw <= 1 + 1e-9 };
}
