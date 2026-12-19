// Printer capabilities used for fit checks, color-slot limits and time estimates.
// Build volumes are Bambu Lab published specs. Filament change time on the A1 is about
// 25 s load + 29 s unload (Bambu wiki), plus purging at the default flush volumes.

export interface Printer {
  id: string;
  name: string;
  bed: { x: number; y: number; z: number }; // mm
  /** Filament slots available for one print (AMS Lite = 4, AMS = 4 per unit). */
  colorSlots: number;
  amsName: string;
  enclosed: boolean;
  /** Average seconds per filament change (cut, retract, load, flush). */
  changeSeconds: number;
  /** Bambu Studio printer preset name, used in the print guide. */
  studioPreset: string;
}

export const PRINTERS: Printer[] = [
  {
    id: 'a1',
    name: 'Bambu Lab A1 (Combo, AMS Lite)',
    bed: { x: 256, y: 256, z: 256 },
    colorSlots: 4,
    amsName: 'AMS Lite',
    enclosed: false,
    changeSeconds: 85,
    studioPreset: 'Bambu Lab A1 0.4 nozzle',
  },
  {
    id: 'a1mini',
    name: 'Bambu Lab A1 mini (Combo, AMS Lite)',
    bed: { x: 180, y: 180, z: 180 },
    colorSlots: 4,
    amsName: 'AMS Lite',
    enclosed: false,
    changeSeconds: 85,
    studioPreset: 'Bambu Lab A1 mini 0.4 nozzle',
  },
  {
    id: 'p1s',
    name: 'Bambu Lab P1S (AMS)',
    bed: { x: 256, y: 256, z: 256 },
    colorSlots: 4,
    amsName: 'AMS',
    enclosed: true,
    changeSeconds: 80,
    studioPreset: 'Bambu Lab P1S 0.4 nozzle',
  },
  {
    id: 'x1c',
    name: 'Bambu Lab X1 Carbon (AMS)',
    bed: { x: 256, y: 256, z: 256 },
    colorSlots: 4,
    amsName: 'AMS',
    enclosed: true,
    changeSeconds: 80,
    studioPreset: 'Bambu Lab X1 Carbon 0.4 nozzle',
  },
  {
    id: 'h2d',
    name: 'Bambu Lab H2D (AMS 2 Pro)',
    bed: { x: 350, y: 320, z: 325 },
    colorSlots: 4,
    amsName: 'AMS 2 Pro',
    enclosed: true,
    changeSeconds: 60,
    studioPreset: 'Bambu Lab H2D 0.4 nozzle',
  },
];

export function getPrinter(id: string): Printer {
  return PRINTERS.find((p) => p.id === id) ?? PRINTERS[0];
}
