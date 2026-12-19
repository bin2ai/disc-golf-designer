// Print guide: which spool goes in which AMS slot and the Bambu Studio settings that
// make the disc come out right. Rendered in-app and exported as Markdown.

import { getFilament, type Spool } from '../data/filaments';
import type { Printer } from '../data/printers';
import type { Check } from '../core/checks';
import { formatDuration, type Estimate, type PrintSettings } from '../core/estimate';
import type { MoldParams } from '../core/molds';
import type { ShoulderMode } from '../core/profile';

export interface GuideInput {
  title: string;
  presetName: string;
  params: MoldParams;
  shoulder: ShoulderMode;
  artDepth: number;
  printer: Printer;
  spools: Spool[];
  slotForColor: number[];
  est: Estimate;
  settings: PrintSettings;
  checks: Check[];
}

export function printSettingsTable(g: GuideInput): [string, string][] {
  const body = getFilament(g.spools[0].lineId);
  const tpu = body.family === 'TPU';
  return [
    ['Printer preset', g.printer.studioPreset],
    ['Build plate', body.plate],
    ['Process preset', `0.20mm Standard @BBL ${g.printer.id === 'a1mini' ? 'A1M' : g.printer.id.toUpperCase()}`],
    ['Layer height / first layer', `${g.settings.layerHeight} mm / ${g.settings.layerHeight} mm (keeps art layers exact)`],
    ['Wall loops', `${g.settings.walls} (disc printers use 2-4)`],
    ['Top / bottom shell layers', `${g.settings.topLayers} / ${g.settings.bottomLayers}`],
    ['Sparse infill pattern', g.settings.pattern === 'gyroid' ? 'Gyroid (most used for printed discs; even flex)' : 'Grid (Bambu default; faster)'],
    ['Sparse infill density', `${Math.round(g.settings.infill * 100)}% (tuned so the disc hits its target weight)`],
    ['Bottom surface pattern', 'Monotonic line (the bottom IS your art face)'],
    ['Elephant foot compensation', '0.15 mm (crisp art edges)'],
    ['Supports', g.shoulder === 'exact' ? 'On: tree supports, "Support on build plate only" (exact mold top edge overhangs)' : 'Off (print-safe 45° shoulder, top-face-down)'],
    ['Brim', tpu ? 'None (TPU sticks well)' : 'None; add a "Mouse ear" brim only if the rim lifts'],
    ['Prime tower', g.est.colorChanges > 0 ? 'On (default)' : 'Off'],
    ['Flushing volumes', 'Default; Bambu Studio auto-calculates by color pair'],
    ['Nozzle / bed temp', `${body.nozzleTemp} / ${body.bedTemp} (use the filament preset)`],
    ...(tpu ? ([['Filament', 'Dry TPU first (TPU absorbs moisture); keep the filament preset\'s speeds']] as [string, string][]) : []),
  ];
}

export function guideMarkdown(g: GuideInput): string {
  const lines: string[] = [];
  lines.push(`# ${g.title}: print guide`, '');
  lines.push(`Designed with Disc Golf Designer. ${g.presetName}, ${g.params.d} mm, art depth ${g.artDepth} mm.`, '');
  lines.push('## Load the AMS', '', '| Slot | Filament | Bambu Studio preset | Used for | Est. grams |', '|---|---|---|---|---|');
  g.spools.forEach((s, i) => {
    const line = getFilament(s.lineId);
    const u = g.est.usage[i];
    lines.push(
      `| ${g.slotForColor[i]} | ${line.name} ${s.color} | ${line.studioPreset} | ${i === 0 ? 'Disc body + art background' : `Art color ${i}`} | ${u.grams.toFixed(1)} g |`,
    );
  });
  lines.push('', '## Estimates', '');
  lines.push(`- Finished disc weight: **${g.est.discGrams.toFixed(0)} g**`);
  lines.push(`- Filament incl. purge: ${g.est.totalGrams.toFixed(0)} g (purge/prime tower ${g.est.wasteGrams.toFixed(1)} g)`);
  lines.push(`- Filament cost: **$${g.est.totalCost.toFixed(2)}**`);
  lines.push(`- Print time: **~${formatDuration(g.est.printSeconds)}** (${g.est.colorChanges} color changes over ${g.est.artLayers} art layers)`);
  lines.push('', 'Estimates are planning numbers; Bambu Studio\'s slice preview is the final word.', '');
  lines.push('## Bambu Studio settings', '', '| Setting | Value |', '|---|---|');
  for (const [k, v] of printSettingsTable(g)) lines.push(`| ${k} | ${v} |`);
  lines.push('', '## Steps', '');
  lines.push(
    '1. Open the `.3mf` in Bambu Studio (File > Open project). The disc is one object with one part per color, already assigned to the slots above.',
    '2. In the Filament list, set each slot to the filament preset and color in the table (or sync from the AMS).',
    '3. Select the printer and process presets above, apply the settings table, then Slice.',
    '4. In the preview, scrub the first layers: the art colors should appear only in the bottom layers, and the body color above them.',
    '5. Print. Let the plate cool fully before flexing it to release the disc (the art face stays perfect).',
    '6. Weigh the disc. If it is off target, set the measured weight aside, adjust the target weight in the app (it re-solves the infill) and reprint.',
    '7. Lightly deburr the rim and leading edge with a blade or fine sandpaper for a comfortable grip.',
    '8. Inspect before throwing hard: flex the rim and look for layer cracks. Printed discs are not PDGA legal for sanctioned play.',
    '',
    'Fallback: if the 3MF opens without per-part colors, use the STL zip: select all STLs and drag them in together, answer **Yes** to "load as a single object with multiple parts", then set each part\'s filament.',
  );
  lines.push('', '## Checks', '');
  for (const c of g.checks) lines.push(`- **${c.level.toUpperCase()}** ${c.title}: ${c.detail}`);
  lines.push('');
  return lines.join('\n');
}
