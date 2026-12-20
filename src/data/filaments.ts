// Curated filament library: 9 Bambu Lab product lines.
//
// Sources (Bambu Studio's own profiles, github.com/bambulab/BambuStudio, master,
// resources/profiles/BBL/filament, read December 2026):
//   - density, default cost (filament_cost) and temperatures: "Bambu <line> @base.json"
//     and the fdm_filament_* files they inherit from; A1 overrides from "@BBL A1".
//   - max volumetric speed: the A1 profiles (used by the time estimate).
//   - color names and hex codes: filaments_color_codes.json (the official spool colors).
// Prices are the slicer's default filament_cost (USD/kg); store prices differ, so the
// app lets the user override them.
//
// Body ratings summarise what people who have printed and thrown discs report
// (see docs/RESEARCH.md): TPU is the only printed material with a PDGA-approved
// track record (Grassland Discs' Mallard, printed in TPU); PETG and PLA discs are
// widely reported to crack or shatter on tree hits.

export type MaterialFamily = 'PLA' | 'PETG' | 'TPU';

export interface FilamentColor {
  name: string;
  hex: string;
}

export interface FilamentLine {
  id: string;
  name: string;
  family: MaterialFamily;
  density: number; // g/cm^3 (Bambu Studio filament_density)
  pricePerKg: number; // USD, Bambu Studio default filament_cost (editable)
  /** A1 max volumetric speed from Bambu Studio, mm^3/s. */
  maxVolumetric: number;
  nozzleTemp: string;
  bedTemp: string;
  plate: string;
  /** Bambu Studio filament preset name. */
  studioPreset: string;
  /** Suitability as the disc body (flight plate + rim), from field reports. */
  bodyRating: 1 | 2 | 3 | 4 | 5;
  /** Feeds through the AMS / AMS Lite (multi-color). */
  amsCompatible: boolean;
  notes: string;
  colors: FilamentColor[];
}

export const FILAMENTS: FilamentLine[] = [
  {
    id: 'tpu-95a-hf',
    name: 'Bambu TPU 95A HF',
    family: 'TPU',
    density: 1.22,
    pricePerKg: 38.99,
    maxVolumetric: 12,
    nozzleTemp: '230 °C (200-250)',
    bedTemp: '45 °C',
    plate: 'Smooth PEI with glue stick as a release layer (glossy art face); Textured PEI also works (matte face)',
    studioPreset: 'Bambu TPU 95A HF @BBL A1',
    bodyRating: 5,
    amsCompatible: false,
    notes:
      "The proven disc material: flexible, survives trees and cold. Grassland Discs' PDGA-approved Mallard is printed TPU. Not AMS / AMS Lite compatible, so it prints from the external spool: single color only (no inlaid art).",
    colors: [
      { name: 'Blue', hex: '#0072CE' },
      { name: 'Gray', hex: '#898D8D' },
      { name: 'Black', hex: '#101820' },
      { name: 'Red', hex: '#C8102E' },
      { name: 'White', hex: '#FFFFFF' },
      { name: 'Yellow', hex: '#F3E600' },
    ],
  },
  {
    id: 'tpu-for-ams',
    name: 'Bambu TPU for AMS',
    family: 'TPU',
    density: 1.26,
    pricePerKg: 34.99,
    maxVolumetric: 18,
    nozzleTemp: '230 °C (220-240)',
    bedTemp: '35 °C',
    plate: 'Smooth PEI with glue stick as a release layer (glossy art face); Textured PEI also works (matte face)',
    studioPreset: 'Bambu TPU for AMS @BBL A1',
    bodyRating: 3,
    amsCompatible: true,
    notes:
      'The way to get TPU with multi-color art: Bambu lists it as AMS and AMS Lite compatible. Less proven than TPU 95A: it is harder (68D), and disc printers report AMS-type TPU holding up worse against trees. No full-size TPU disc with AMS art has been reported in use yet. Dry the spool; not for 0.2 mm nozzles.',
    colors: [
      { name: 'Blue', hex: '#5898DD' },
      { name: 'Gray', hex: '#939393' },
      { name: 'Neon Green', hex: '#90FF1A' },
      { name: 'Black', hex: '#000000' },
      { name: 'Red', hex: '#ED0000' },
      { name: 'White', hex: '#FFFFFF' },
      { name: 'Yellow', hex: '#F9EF41' },
    ],
  },
  {
    id: 'petg-hf',
    name: 'Bambu PETG HF',
    family: 'PETG',
    density: 1.28,
    pricePerKg: 15.99,
    maxVolumetric: 18,
    nozzleTemp: '245 °C (230-270)',
    bedTemp: '70 °C',
    plate: 'Textured PEI',
    studioPreset: 'Bambu PETG HF @BBL A1',
    bodyRating: 2,
    amsCompatible: true,
    notes:
      'Cheap, fast, easy multi-color. Fine for minis, markers, display and light putting, but printed PETG discs are reported to explode on tree hits. Inspect before throwing hard.',
    colors: [
      { name: 'Orange', hex: '#F75403' },
      { name: 'Blue', hex: '#002E96' },
      { name: 'Lake Blue', hex: '#1F79E5' },
      { name: 'Gray', hex: '#ADB1B2' },
      { name: 'Dark Gray', hex: '#515151' },
      { name: 'Green', hex: '#00AE42' },
      { name: 'Lime Green', hex: '#6EE53C' },
      { name: 'Forest Green', hex: '#39541A' },
      { name: 'Black', hex: '#000000' },
      { name: 'Peanut Brown', hex: '#875718' },
      { name: 'Red', hex: '#BC0900' },
      { name: 'White', hex: '#FFFFFF' },
      { name: 'Yellow', hex: '#FFD00B' },
      { name: 'Cream', hex: '#F9DFB9' },
    ],
  },
  {
    id: 'petg-translucent',
    name: 'Bambu PETG Translucent',
    family: 'PETG',
    density: 1.25,
    pricePerKg: 15.99,
    maxVolumetric: 6,
    nozzleTemp: '245 °C (230-270)',
    bedTemp: '70 °C',
    plate: 'Textured PEI',
    studioPreset: 'Bambu PETG Translucent @BBL A1',
    bodyRating: 2,
    amsCompatible: true,
    notes:
      'Glassy translucent look; same durability caveats as PETG HF. Slow (6 mm^3/s max volumetric speed). Pairs with PETG HF art colors.',
    colors: [
      { name: 'Orange', hex: '#FF911A' },
      { name: 'Light Blue', hex: '#61B0FF' },
      { name: 'Clear', hex: '#E6EEF0' },
      { name: 'Gray', hex: '#8E8E8E' },
      { name: 'Olive', hex: '#748C45' },
      { name: 'Teal', hex: '#77EDD7' },
      { name: 'Brown', hex: '#C9A381' },
      { name: 'Purple', hex: '#D6ABFF' },
      { name: 'Pink', hex: '#F9C1BD' },
    ],
  },
  {
    id: 'pla-tough-plus',
    name: 'Bambu PLA Tough+',
    family: 'PLA',
    density: 1.21,
    pricePerKg: 20.99,
    maxVolumetric: 21,
    nozzleTemp: '245 °C (220-250)',
    bedTemp: '55 °C',
    plate: 'Textured PEI',
    studioPreset: 'Bambu PLA Tough+ @BBL A1',
    bodyRating: 2,
    amsCompatible: true,
    notes:
      'The least brittle PLA, still PLA: risks cracking on trees and warps in a hot car (about 55 °C). Display discs and minis.',
    colors: [
      { name: 'Black', hex: '#000000' },
      { name: 'Gray', hex: '#AFB1AE' },
      { name: 'Silver', hex: '#959698' },
      { name: 'White', hex: '#FFFFFF' },
      { name: 'Orange', hex: '#DC3A27' },
      { name: 'Yellow', hex: '#F4D53F' },
      { name: 'Cyan', hex: '#009BD8' },
    ],
  },
  {
    id: 'pla-basic',
    name: 'Bambu PLA Basic',
    family: 'PLA',
    density: 1.26,
    pricePerKg: 15.99,
    maxVolumetric: 21,
    nozzleTemp: '220 °C (190-240)',
    bedTemp: '55 °C',
    plate: 'Textured PEI',
    studioPreset: 'Bambu PLA Basic @BBL A1',
    bodyRating: 1,
    amsCompatible: true,
    notes:
      'Widest color range and the easiest print, but brittle: printed PLA discs are widely reported to shatter on tree hits. Wall-hangers, minis and markers.',
    colors: [
      { name: 'Orange', hex: '#FF6A13' },
      { name: 'Pumpkin Orange', hex: '#FF9016' },
      { name: 'Blue Gray', hex: '#5B6579' },
      { name: 'Cobalt Blue', hex: '#0056B8' },
      { name: 'Turquoise', hex: '#00B1B7' },
      { name: 'Cyan', hex: '#0086D6' },
      { name: 'Blue', hex: '#0A2989' },
      { name: 'Gray', hex: '#8E9089' },
      { name: 'Silver', hex: '#A6A9AA' },
      { name: 'Light Gray', hex: '#D1D3D5' },
      { name: 'Dark Gray', hex: '#545454' },
      { name: 'Mistletoe Green', hex: '#3F8E43' },
      { name: 'Bright Green', hex: '#BECF00' },
      { name: 'Bambu Green', hex: '#00AE42' },
      { name: 'Black', hex: '#000000' },
      { name: 'Brown', hex: '#9D432C' },
      { name: 'Cocoa Brown', hex: '#6F5034' },
      { name: 'Beige', hex: '#F7E6DE' },
      { name: 'Pink', hex: '#F55A74' },
      { name: 'Indigo Purple', hex: '#482960' },
      { name: 'Purple', hex: '#5E43B7' },
      { name: 'Magenta', hex: '#EC008C' },
      { name: 'Red', hex: '#C12E1F' },
      { name: 'Maroon Red', hex: '#9D2235' },
      { name: 'Hot Pink', hex: '#F5547C' },
      { name: 'Jade White', hex: '#FFFFFF' },
      { name: 'Yellow', hex: '#F4EE2A' },
      { name: 'Sunflower Yellow', hex: '#FEC600' },
      { name: 'Bronze', hex: '#847D48' },
      { name: 'Gold', hex: '#E4BD68' },
    ],
  },
  {
    id: 'pla-matte',
    name: 'Bambu PLA Matte',
    family: 'PLA',
    density: 1.32,
    pricePerKg: 15.99,
    maxVolumetric: 22,
    nozzleTemp: '220 °C (190-240)',
    bedTemp: '55 °C',
    plate: 'Textured PEI',
    studioPreset: 'Bambu PLA Matte @BBL A1',
    bodyRating: 1,
    amsCompatible: true,
    notes:
      'Matte pastel colors for art and display pieces. More brittle than PLA Basic.',
    colors: [
      { name: 'Mandarin Orange', hex: '#F99963' },
      { name: 'Sky Blue', hex: '#56B7E6' },
      { name: 'Marine Blue', hex: '#0078BF' },
      { name: 'Ice Blue', hex: '#A3D8E1' },
      { name: 'Dark Blue', hex: '#042F56' },
      { name: 'Nardo Gray', hex: '#757575' },
      { name: 'Ash Gray', hex: '#9B9EA0' },
      { name: 'Apple Green', hex: '#C2E189' },
      { name: 'Grass Green', hex: '#61C680' },
      { name: 'Dark Green', hex: '#68724D' },
      { name: 'Charcoal', hex: '#000000' },
      { name: 'Dark Chocolate', hex: '#4D3324' },
      { name: 'Latte Brown', hex: '#D3B7A7' },
      { name: 'Dark Brown', hex: '#7D6556' },
      { name: 'Caramel', hex: '#AE835B' },
      { name: 'Sakura Pink', hex: '#E8AFCF' },
      { name: 'Lilac Purple', hex: '#AE96D4' },
      { name: 'Scarlet Red', hex: '#DE4343' },
      { name: 'Terracotta', hex: '#B15533' },
      { name: 'Plum', hex: '#950051' },
      { name: 'Dark Red', hex: '#BB3D43' },
      { name: 'Ivory White', hex: '#FFFFFF' },
      { name: 'Bone White', hex: '#CBC6B8' },
      { name: 'Lemon Yellow', hex: '#F7D959' },
      { name: 'Desert Tan', hex: '#E8DBB7' },
    ],
  },
  {
    id: 'pla-silk-plus',
    name: 'Bambu PLA Silk+',
    family: 'PLA',
    density: 1.27,
    pricePerKg: 15.99,
    maxVolumetric: 12,
    nozzleTemp: '230 °C (190-240)',
    bedTemp: '55 °C',
    plate: 'Textured PEI',
    studioPreset: 'Bambu PLA Silk+ @BBL A1',
    bodyRating: 1,
    amsCompatible: true,
    notes:
      'Shiny metallic art accents. Weak layer bonding: accent color only.',
    colors: [
      { name: 'Baby Blue', hex: '#A8C6EE' },
      { name: 'Blue', hex: '#008BDA' },
      { name: 'Titan Gray', hex: '#5F6367' },
      { name: 'Silver', hex: '#C8C8C8' },
      { name: 'Candy Green', hex: '#018814' },
      { name: 'Mint', hex: '#96DCB9' },
      { name: 'Purple', hex: '#8671CB' },
      { name: 'Candy Red', hex: '#D02727' },
      { name: 'Rose Gold', hex: '#BA9594' },
      { name: 'Pink', hex: '#F7ADA6' },
      { name: 'White', hex: '#FFFFFF' },
      { name: 'Champagne', hex: '#F3CFB2' },
      { name: 'Gold', hex: '#F4A925' },
    ],
  },
  {
    id: 'pla-glow',
    name: 'Bambu PLA Glow',
    family: 'PLA',
    density: 1.26,
    pricePerKg: 21.99,
    maxVolumetric: 18,
    nozzleTemp: '220 °C (190-240)',
    bedTemp: '55 °C',
    plate: 'Textured PEI',
    studioPreset: 'Bambu PLA Glow @BBL A1',
    bodyRating: 1,
    amsCompatible: true,
    notes:
      'Glow-in-the-dark art accents. Abrasive: Bambu recommends a hardened steel nozzle for long runs.',
    colors: [
      { name: 'Glow Orange', hex: '#FF9D5B' },
      { name: 'Glow Blue', hex: '#7AC0E9' },
      { name: 'Glow Green', hex: '#A1FFAC' },
      { name: 'Glow Pink', hex: '#F17B8F' },
      { name: 'Glow Yellow', hex: '#F8FF80' },
    ],
  },
];

export function getFilament(id: string): FilamentLine {
  return FILAMENTS.find((f) => f.id === id) ?? FILAMENTS[0];
}

/** A concrete spool: product line + color. */
export interface Spool {
  lineId: string;
  color: string; // color name
  /** The user's actual spool color when it differs from the catalog swatch. */
  hex?: string;
}

export function spoolHex(s: Spool): string {
  if (s.hex) return s.hex;
  const line = getFilament(s.lineId);
  return line.colors.find((c) => c.name === s.color)?.hex ?? '#888888';
}

export function spoolLabel(s: Spool): string {
  return `${getFilament(s.lineId).name} ${s.color}${s.hex ? ` (my spool ${s.hex.toUpperCase()})` : ''}`;
}

/** Every spool whose family matches (multi-material bonding needs the same family). */
export function spoolsForFamily(family: MaterialFamily): Spool[] {
  const out: Spool[] = [];
  for (const line of FILAMENTS) {
    if (line.family !== family || !line.amsCompatible) continue;
    for (const c of line.colors) out.push({ lineId: line.id, color: c.name });
  }
  return out;
}
