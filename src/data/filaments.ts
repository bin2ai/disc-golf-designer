// Curated filament library: 8 product lines, all sold for Bambu Lab printers.
// Prices are editable planning estimates in USD per 1 kg refill/spool; check the store.
// Hex colors approximate the real spool color for preview and color matching.

export type MaterialFamily = 'PLA' | 'PETG' | 'TPU';

export interface FilamentColor {
  name: string;
  hex: string;
}

export interface FilamentLine {
  id: string;
  name: string;
  family: MaterialFamily;
  density: number; // g/cm^3
  pricePerKg: number; // USD, editable estimate
  nozzleTemp: string;
  bedTemp: string;
  plate: string;
  /** Bambu Studio filament preset name. */
  studioPreset: string;
  /** Suitability as the disc body (flight plate + rim). */
  bodyRating: 1 | 2 | 3 | 4 | 5;
  amsCompatible: boolean;
  notes: string;
  colors: FilamentColor[];
}

export const FILAMENTS: FilamentLine[] = [
  {
    id: 'petg-hf',
    name: 'Bambu PETG HF',
    family: 'PETG',
    density: 1.25,
    pricePerKg: 19.99,
    nozzleTemp: '240-260 °C',
    bedTemp: '65-75 °C',
    plate: 'Textured PEI (glue stick optional)',
    studioPreset: 'Bambu PETG HF @BBL A1',
    bodyRating: 5,
    amsCompatible: true,
    notes:
      'Recommended for discs: tough, slightly flexible, survives trees and cold mornings far better than PLA. Prints fast on the A1.',
    colors: [
      { name: 'White', hex: '#F4F4F2' },
      { name: 'Black', hex: '#1A1A1A' },
      { name: 'Red', hex: '#C8102E' },
      { name: 'Orange', hex: '#F7751E' },
      { name: 'Yellow', hex: '#FFD100' },
      { name: 'Green', hex: '#00A651' },
      { name: 'Blue', hex: '#0057B8' },
      { name: 'Cream', hex: '#F3E3C3' },
      { name: 'Gray', hex: '#8A8D8F' },
      { name: 'Dark Blue', hex: '#1F2A44' },
      { name: 'Lime Green', hex: '#8DC63F' },
      { name: 'Forest Green', hex: '#2E5E3A' },
    ],
  },
  {
    id: 'petg-translucent',
    name: 'Bambu PETG Translucent',
    family: 'PETG',
    density: 1.25,
    pricePerKg: 19.99,
    nozzleTemp: '240-260 °C',
    bedTemp: '65-75 °C',
    plate: 'Textured PEI',
    studioPreset: 'Bambu PETG Translucent @BBL A1',
    bodyRating: 4,
    amsCompatible: true,
    notes:
      'Glassy "premium plastic" look. Pairs with PETG HF art colors. Art behind a translucent body shows through from below.',
    colors: [
      { name: 'Clear', hex: '#E6EEF0' },
      { name: 'Orange', hex: '#F59A4A' },
      { name: 'Pink', hex: '#F28DB2' },
      { name: 'Purple', hex: '#8E6BBF' },
      { name: 'Light Blue', hex: '#7FC4E8' },
      { name: 'Olive', hex: '#9DA35A' },
    ],
  },
  {
    id: 'pla-basic',
    name: 'Bambu PLA Basic',
    family: 'PLA',
    density: 1.26,
    pricePerKg: 19.99,
    nozzleTemp: '190-230 °C',
    bedTemp: '55-65 °C',
    plate: 'Textured PEI or Cool Plate SuperTack',
    studioPreset: 'Bambu PLA Basic @BBL A1',
    bodyRating: 2,
    amsCompatible: true,
    notes:
      'Widest color range and the easiest print, but brittle: can crack on a tree or in the cold, and softens in a hot car (about 55 °C). Fine for wall-hangers and casual putting.',
    colors: [
      { name: 'Jade White', hex: '#FFFFFF' },
      { name: 'Black', hex: '#000000' },
      { name: 'Red', hex: '#C12E1F' },
      { name: 'Orange', hex: '#FF6A13' },
      { name: 'Yellow', hex: '#F4EE2A' },
      { name: 'Bambu Green', hex: '#00AE42' },
      { name: 'Mistletoe Green', hex: '#3F8E43' },
      { name: 'Cyan', hex: '#0086D6' },
      { name: 'Blue', hex: '#0A2989' },
      { name: 'Purple', hex: '#5E43B7' },
      { name: 'Magenta', hex: '#EC008C' },
      { name: 'Pink', hex: '#F55A74' },
      { name: 'Gray', hex: '#8E9089' },
      { name: 'Brown', hex: '#9D432C' },
      { name: 'Gold', hex: '#E4BD68' },
      { name: 'Silver', hex: '#A6A9AA' },
    ],
  },
  {
    id: 'pla-matte',
    name: 'Bambu PLA Matte',
    family: 'PLA',
    density: 1.32,
    pricePerKg: 19.99,
    nozzleTemp: '190-230 °C',
    bedTemp: '55-65 °C',
    plate: 'Textured PEI',
    studioPreset: 'Bambu PLA Matte @BBL A1',
    bodyRating: 2,
    amsCompatible: true,
    notes: 'Hides layer lines; art colors look like screen print. Same brittleness caveats as PLA Basic.',
    colors: [
      { name: 'Ivory White', hex: '#FFFFFF' },
      { name: 'Charcoal', hex: '#000000' },
      { name: 'Scarlet Red', hex: '#DE4343' },
      { name: 'Mandarin Orange', hex: '#F99963' },
      { name: 'Lemon Yellow', hex: '#F7D959' },
      { name: 'Grass Green', hex: '#61C680' },
      { name: 'Sky Blue', hex: '#56B7E6' },
      { name: 'Marine Blue', hex: '#0078BF' },
      { name: 'Lilac Purple', hex: '#AE96D4' },
      { name: 'Sakura Pink', hex: '#E8AFCF' },
      { name: 'Ash Gray', hex: '#9B9EA0' },
      { name: 'Dark Brown', hex: '#7D6556' },
    ],
  },
  {
    id: 'pla-tough-plus',
    name: 'Bambu PLA Tough+',
    family: 'PLA',
    density: 1.26,
    pricePerKg: 24.99,
    nozzleTemp: '200-230 °C',
    bedTemp: '55-65 °C',
    plate: 'Textured PEI',
    studioPreset: 'Bambu PLA Tough+ @BBL A1',
    bodyRating: 3,
    amsCompatible: true,
    notes:
      'Impact-modified PLA: much less brittle than PLA Basic, PLA-easy to print. Good middle ground if PETG stringing bothers you. Use PLA-family art colors with it.',
    colors: [
      { name: 'White', hex: '#F2F2F0' },
      { name: 'Black', hex: '#202020' },
      { name: 'Gray', hex: '#8B8D8E' },
      { name: 'Yellow', hex: '#F2C230' },
      { name: 'Orange', hex: '#F07D2A' },
      { name: 'Cyan', hex: '#2E9AD0' },
    ],
  },
  {
    id: 'pla-silk-plus',
    name: 'Bambu PLA Silk+',
    family: 'PLA',
    density: 1.32,
    pricePerKg: 24.99,
    nozzleTemp: '210-230 °C',
    bedTemp: '55-65 °C',
    plate: 'Textured PEI',
    studioPreset: 'Bambu PLA Silk+ @BBL A1',
    bodyRating: 1,
    amsCompatible: true,
    notes: 'Metallic sheen for accent art only. Weak layer bonding, so never use it as the body.',
    colors: [
      { name: 'Gold', hex: '#D4A84B' },
      { name: 'Silver', hex: '#C9CCCE' },
      { name: 'Copper', hex: '#B0643C' },
      { name: 'Champagne', hex: '#E8D3A9' },
      { name: 'Blue', hex: '#3A6FB7' },
      { name: 'Purple', hex: '#7B4FA0' },
    ],
  },
  {
    id: 'pla-glow',
    name: 'Bambu PLA Glow',
    family: 'PLA',
    density: 1.32,
    pricePerKg: 25.99,
    nozzleTemp: '190-230 °C',
    bedTemp: '55-65 °C',
    plate: 'Textured PEI',
    studioPreset: 'Bambu PLA Glow @BBL A1',
    bodyRating: 1,
    amsCompatible: true,
    notes:
      'Glow-in-the-dark art for night rounds. Abrasive: Bambu recommends a hardened steel nozzle for long runs. Accent color only.',
    colors: [
      { name: 'Glow Green', hex: '#C9F2A6' },
      { name: 'Glow Blue', hex: '#A9D8F0' },
      { name: 'Glow Orange', hex: '#F7C99A' },
    ],
  },
  {
    id: 'tpu-95a-hf',
    name: 'Bambu TPU 95A HF',
    family: 'TPU',
    density: 1.22,
    pricePerKg: 41.99,
    nozzleTemp: '220-240 °C',
    bedTemp: '35-45 °C',
    plate: 'Textured PEI',
    studioPreset: 'Bambu TPU 95A HF @BBL A1',
    bodyRating: 1,
    amsCompatible: false,
    notes:
      'Flexible, near-indestructible putters are possible in TPU, but it is NOT AMS Lite compatible (external spool, single color only) and feels floppy compared with molded plastic. Listed for single-color experiments.',
    colors: [
      { name: 'Black', hex: '#1C1C1C' },
      { name: 'White', hex: '#F0F0F0' },
      { name: 'Blue', hex: '#2F6DB5' },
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
}

export function spoolHex(s: Spool): string {
  const line = getFilament(s.lineId);
  return line.colors.find((c) => c.name === s.color)?.hex ?? '#888888';
}

export function spoolLabel(s: Spool): string {
  return `${getFilament(s.lineId).name} ${s.color}`;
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
