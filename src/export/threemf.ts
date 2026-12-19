// Bambu Studio project 3MF.
//
// One object made of several parts (body + one part per art color). Each part's
// filament slot is set in Metadata/model_settings.config, which Bambu Studio reads
// (see BambuStudio src/libslic3r/Format/bbs_3mf.cpp: <object id> / <part id subtype>
// / <metadata key="extruder">; part id = the component's objectid). Opening the file
// gives a ready-to-slice disc with every color already on the right AMS slot.
//
// Layout follows the shape that Kromacut (github.com/vycdev/Kromacut, a widely used
// open-source multi-color 3MF generator) ships to Bambu Studio and OrcaSlicer users:
// BambuStudio:3mfVersion metadata, one assembly object with per-part extruders, and a
// <plate> + <assemble> block in model_settings.config. We deliberately write no
// project_settings.config: Bambu Studio ignores it for files from other applications,
// and a partial one is a known way to crash OrcaSlicer. Users pick printer, process
// and filament presets in the slicer, as the print guide says.

import { zipSync, strToU8 } from 'fflate';
import type { DiscModel } from '../core/disc';
import type { Mesh } from '../core/mesh';

function num(v: number): string {
  const s = v.toFixed(4);
  return s.replace(/\.?0+$/, '') || '0';
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function meshXml(mesh: Mesh): string {
  const parts: string[] = ['<mesh><vertices>'];
  const P = mesh.positions;
  for (let i = 0; i < P.length; i += 3) parts.push(`<vertex x="${num(P[i])}" y="${num(P[i + 1])}" z="${num(P[i + 2])}"/>`);
  parts.push('</vertices><triangles>');
  const I = mesh.indices;
  for (let t = 0; t < I.length; t += 3) parts.push(`<triangle v1="${I[t]}" v2="${I[t + 1]}" v3="${I[t + 2]}"/>`);
  parts.push('</triangles></mesh>');
  return parts.join('');
}

export interface ThreeMfOptions {
  name: string;
  /** AMS slot (1-based) for each palette index. */
  slotForColor: number[];
  bedCenter: [number, number];
  /** Optional PNG thumbnail (shown by Bambu Studio / the printer). */
  thumbnailPng?: Uint8Array;
  description?: string;
}

export function buildThreeMf(model: DiscModel, opts: ThreeMfOptions): Uint8Array {
  const parts = model.parts;
  const assemblyId = parts.length + 1;
  const objects = parts
    .map((p, i) => `<object id="${i + 1}" name="${esc(p.name)}" type="model">${meshXml(p.mesh)}</object>`)
    .join('\n');
  const components = parts.map((_, i) => `<component objectid="${i + 1}"/>`).join('');
  const [cx, cy] = opts.bedCenter;
  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021">
<metadata name="BambuStudio:3mfVersion">1</metadata>
<metadata name="Application">DiscGolfDesigner-2.0</metadata>
<metadata name="Title">${esc(opts.name)}</metadata>
<metadata name="Description">${esc(opts.description ?? 'Custom disc designed with Disc Golf Designer. Prints top-face-down, no supports.')}</metadata>
<metadata name="CreationDate">${new Date().toISOString().slice(0, 10)}</metadata>
<resources>
${objects}
<object id="${assemblyId}" name="${esc(opts.name)}" type="model"><components>${components}</components></object>
</resources>
<build><item objectid="${assemblyId}" transform="1 0 0 0 1 0 0 0 1 ${num(cx)} ${num(cy)} 0" printable="1"/></build>
</model>`;

  const partCfg = parts
    .map(
      (p, i) =>
        `    <part id="${i + 1}" subtype="normal_part">\n      <metadata key="name" value="${esc(p.name)}"/>\n      <metadata key="extruder" value="${opts.slotForColor[p.colorIndex] ?? 1}"/>\n    </part>`,
    )
    .join('\n');
  const modelSettings = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <object id="${assemblyId}">
    <metadata key="name" value="${esc(opts.name)}"/>
    <metadata key="extruder" value="${opts.slotForColor[0] ?? 1}"/>
${partCfg}
  </object>
  <plate>
    <metadata key="plater_id" value="1"/>
    <metadata key="plater_name" value=""/>
    <metadata key="locked" value="false"/>${opts.thumbnailPng ? '\n    <metadata key="thumbnail_file" value="Metadata/plate_1.png"/>' : ''}
    <model_instance>
      <metadata key="object_id" value="${assemblyId}"/>
      <metadata key="instance_id" value="0"/>
    </model_instance>
  </plate>
  <assemble>
    <assemble_item object_id="${assemblyId}" instance_id="0" transform="1 0 0 0 1 0 0 0 1 ${num(cx)} ${num(cy)} 0" offset="0 0 0"/>
  </assemble>
</config>
`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
  <Default Extension="png" ContentType="image/png"/>
</Types>`;
  const thumbRel = opts.thumbnailPng
    ? `\n  <Relationship Target="/Metadata/plate_1.png" Id="rel-2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail"/>`
    : '';
  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>${thumbRel}
</Relationships>`;

  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(contentTypes),
    '_rels/.rels': strToU8(rels),
    '3D/3dmodel.model': strToU8(modelXml),
    'Metadata/model_settings.config': strToU8(modelSettings),
  };
  if (opts.thumbnailPng) files['Metadata/plate_1.png'] = opts.thumbnailPng;
  return zipSync(files, { level: 6 });
}
