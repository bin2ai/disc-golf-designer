import './styles.css';
import { strToU8, zipSync } from 'fflate';
import { generateImage, type Provider } from './ai/generate';
import { runChecks, type Check } from './core/checks';
import { hexToRgb, hexToLab, labDist2 } from './core/color';
import { artGridSize, buildDisc, volumeModel, DEFAULT_BUILD, type BuildOptions } from './core/disc';
import { estimate, formatDuration, infillForWeight, DEFAULT_SETTINGS, type Estimate, type EstimateInput, type InfillPattern, type PrintSettings } from './core/estimate';
import { ALL_MOLDS, flightEst, getMold, type MoldCategory, type MoldParams } from './core/molds';
import { buildProfile, overhangReport, sourcePrintProfile, type ShoulderMode } from './core/profile';
import { autoPalette, circleMask, cleanup, keepLargeRegions, mapByRegions, mapToPalette, removePinches, type LabelGrid } from './core/quantize';
import { FILAMENTS, getFilament, spoolHex, spoolLabel, spoolsForFamily, type Spool } from './data/filaments';
import { getPrinter, PRINTERS } from './data/printers';
import { guideMarkdown, printSettingsTable, type GuideInput } from './export/guide';
import { meshToStl } from './export/stl';
import { buildThreeMf } from './export/threemf';
import { Preview3D } from './ui/preview3d';
import { arcTextMask, arcTextSpan, blobToDataUrl, cropRaster, DEFAULT_CROP, DEFAULT_TEXT, loadImage, textRaster, type Crop, type TextArt } from './ui/raster';
import { contrastLabel, quietestArc, stampText } from './core/rimtext';

// ---------------------------------------------------------------- state

type Tab = 'disc' | 'art' | 'colors' | 'print';
type Source = 'none' | 'image' | 'text';

interface State {
  name: string;
  moldId: string;
  params: MoldParams;
  shoulder: ShoulderMode;
  printerId: string;
  body: Spool;
  art: Spool[]; // up to colorSlots - 1
  source: Source;
  imageUrl: string | null;
  crop: Crop;
  text: TextArt;
  artDepth: number;
  pixelSize: number;
  cleanLevel: number; // 0..3
  colorMatch: 'regions' | 'nearest';
  /** Per art color (aligned with `art`): keep only its large areas (no specks). */
  largeOnly: boolean[];
  /** Small name lettering curved along the rim of the art. */
  rimName: RimName;
  settings: PrintSettings;
  matchWeight: boolean;
  targetWeight: number;
  provider: Provider;
  prompt: string;
  priceOverrides: Record<string, number>;
}

interface RimName {
  on: boolean;
  text: string; // empty = the design name
  sizeMm: number; // letter height
  angle: number | null; // degrees, 0 = top, clockwise; null = find the quietest spot
  color: number | null; // slot label; null = automatic
  outline: boolean; // colored border around the letters
  outlineColor: number | null; // slot label; null = most contrasting with the background
  facing: 'auto' | 'tops' | 'bottoms'; // which side of the letters faces the edge
}
const DEFAULT_RIM: RimName = { on: false, text: '', sizeMm: 5, angle: null, color: null, outline: true, outlineColor: null, facing: 'auto' };

const STORE_KEY = 'dgd.v3.state'; // v3: PDGA mold geometry (v2 used invented presets)
const KEY_STORE = 'dgd.v2.openaiKey';

function defaultState(): State {
  const m = getMold('innova-aviar-putt-approach');
  return {
    name: 'My Disc',
    moldId: m.id,
    params: { ...m.params },
    shoulder: 'chamfer',
    printerId: 'a1',
    body: { lineId: 'tpu-for-ams', color: 'White' },
    art: [
      { lineId: 'tpu-for-ams', color: 'Red' },
      { lineId: 'tpu-for-ams', color: 'Black' },
    ],
    source: 'text',
    imageUrl: null,
    crop: { ...DEFAULT_CROP },
    text: { ...DEFAULT_TEXT },
    artDepth: 0.6,
    pixelSize: 0.4,
    cleanLevel: 1,
    colorMatch: 'regions',
    largeOnly: [],
    rimName: { ...DEFAULT_RIM },
    settings: { ...DEFAULT_SETTINGS },
    matchWeight: true,
    targetWeight: defaultTarget(m.id),
    provider: 'pollinations',
    prompt: '',
    priceOverrides: {},
  };
}

/** Printed discs people throw weigh 150-181 g; default to 170 g or the PDGA max. */
function defaultTarget(moldId: string): number {
  const m = getMold(moldId);
  return m.category === 'mini' ? 25 : Math.min(170, Math.floor(m.maxWeight));
}
function weightRange(): [number, number] {
  const m = mold();
  return m.category === 'mini' ? [15, 40] : [150, Math.floor(Math.min(m.maxWeight, 200))];
}

function loadState(): State {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const st = JSON.parse(raw);
      return { ...defaultState(), ...st, rimName: { ...DEFAULT_RIM, ...st.rimName }, settings: { ...DEFAULT_SETTINGS, ...st.settings } };
    }
  } catch { /* ignore */ }
  return defaultState();
}

let S = loadState();
let tab: Tab = 'disc';
let view: '2d' | '3d' = '3d';
let image: HTMLImageElement | null = null;

function save(): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(S));
  } catch {
    // Image too big for localStorage: keep everything else.
    try { localStorage.setItem(STORE_KEY, JSON.stringify({ ...S, imageUrl: null })); } catch { /* ignore */ }
  }
}

// ---------------------------------------------------------------- helpers

const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
function toast(msg: string, ms = 2600): void {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}
function download(name: string, data: Uint8Array | string, type: string): void {
  const blob = new Blob([data as BlobPart], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function fileSafe(s: string): string {
  return s.trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '_') || 'disc';
}

const printer = () => getPrinter(S.printerId);
const mold = () => getMold(S.moldId);
const isMini = () => mold().category === 'mini';
const family = () => getFilament(S.body.lineId).family;
const maxArt = () => printer().colorSlots - 1;
const activeArt = () => (S.source === 'none' ? [] : S.art.slice(0, maxArt()));
const spools = (): Spool[] => [S.body, ...activeArt()];
const hexes = () => spools().map(spoolHex);
const buildOpts = (pixelSize = S.pixelSize): BuildOptions => ({ ...DEFAULT_BUILD, artDepth: S.artDepth, pixelSize, shoulder: S.shoulder });
const profile = () => buildProfile(S.params, S.artDepth, S.shoulder);
const CLEAN = [
  { modePasses: 0, minIslandMm2: 0.2 },
  { modePasses: 1, minIslandMm2: 1.0 },
  { modePasses: 2, minIslandMm2: 2.5 },
  { modePasses: 3, minIslandMm2: 6 },
];

function nearestSpool(hex: string, fam = family()): Spool {
  const lab = hexToLab(hex);
  let best = spoolsForFamily(fam)[0];
  let bd = Infinity;
  for (const s of spoolsForFamily(fam)) {
    const d = labDist2(lab, hexToLab(spoolHex(s)));
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}

// ---------------------------------------------------------------- pipeline

interface Result {
  grid: LabelGrid | null;
  islands: number;
  est: Estimate;
  checks: Check[];
  used: number[];
}
let R: Result | null = null;

/** Largest speck "Large areas only" removes; bigger pieces are real parts of the fill. */
const LARGE_ONLY_MAX_MM2 = 8;

/** Last placement of the rim name, shown in the Colors tab. */
let rimSpot: { angleDeg: number; busy: number } | null = null;

function rimText(): string { return (S.rimName.text || S.name).trim().toUpperCase(); }

function stampRimName(grid: LabelGrid, n: number, circlePx: number, pixelSize: number, mask: Uint8Array): boolean {
  rimSpot = null;
  const txt = rimText();
  if (!S.rimName.on || !txt) return false;
  const cap = S.rimName.sizeMm / pixelSize; // letter height in cells
  const font = cap / 0.72; // cap height of a bold sans is ~0.72 em
  const r = circlePx / 2 - 0.6 / pixelSize - cap / 2; // 0.6 mm in from the art edge
  const halo = Math.max(1, Math.round(0.6 / pixelSize));
  const span = arcTextSpan(txt, r, font) + (4 * halo + 2) / r;
  const fixed = S.rimName.angle === null ? null : ((S.rimName.angle - 90) * Math.PI) / 180;
  const spot = quietestArc(grid, r - cap / 2 - 2 * halo, r + cap / 2 + 2 * halo, span, fixed, mask);
  const pick = (v: number | null) => (v !== null && v < spools().length ? v : null);
  let label: number, ring: number;
  if (S.rimName.outline) {
    // Outline = strongest contrast with the background (black on a white disc);
    // fill = strongest contrast with the background among the rest (red / blue).
    ring = pick(S.rimName.outlineColor) ?? contrastLabel(hexes(), spot.background);
    label = pick(S.rimName.color) ?? contrastLabel(hexes(), spot.background, [ring]);
  } else {
    label = pick(S.rimName.color) ?? contrastLabel(hexes(), spot.background);
    ring = spot.background;
  }
  const gap = ring === spot.background ? 0 : Math.max(1, Math.round(0.4 / pixelSize));
  stampText(grid, arcTextMask(n, r, font, spot.angle, txt, undefined, S.rimName.facing === 'auto' ? undefined : S.rimName.facing === 'tops'), label, ring, halo, mask, spot.background, gap);
  rimSpot = { angleDeg: Math.round(((spot.angle * 180) / Math.PI + 90 + 360) % 360), busy: spot.busy };
  return true;
}

function computeGrid(pixelSize: number): { grid: LabelGrid | null; islands: number } {
  if (S.source === 'none' || activeArt().length === 0) return { grid: null, islands: 0 };
  const opts = buildOpts(pixelSize);
  const { n, artRadius } = artGridSize(S.params, opts);
  const circlePx = (2 * artRadius) / pixelSize;
  let raster;
  if (S.source === 'text') raster = textRaster(n, circlePx, S.text, hexes());
  else if (image) raster = cropRaster(image, n, circlePx, S.crop);
  else return { grid: null, islands: 0 };
  const mask = circleMask(n, n, circlePx / 2);
  const g0 = S.source === 'image' && S.colorMatch === 'regions' ? mapByRegions(raster, hexes(), mask) : mapToPalette(raster, hexes(), mask);
  const lvl = CLEAN[S.cleanLevel];
  const minPx = Math.max(1, Math.round(lvl.minIslandMm2 / (pixelSize * pixelSize)));
  const { grid, islandsRemoved } = cleanup(g0, { modePasses: lvl.modePasses, minIslandPx: minPx }, mask);
  let strays = 0;
  const maxSpeck = Math.round(LARGE_ONLY_MAX_MM2 / (pixelSize * pixelSize));
  activeArt().forEach((_, i) => { if (S.largeOnly[i]) strays += keepLargeRegions(grid, i + 1, 0.02, maxSpeck); });
  const rim = stampRimName(grid, n, circlePx, pixelSize, mask);
  if (strays || rim) removePinches(grid); // keeps every part watertight
  return { grid, islands: islandsRemoved + strays };
}

function compute(): void {
  const { grid, islands } = computeGrid(S.pixelSize);
  const pal = spools().length;
  const vm = volumeModel(S.params, grid, pal, buildOpts());
  const input: EstimateInput = {
    params: S.params, shoulder: S.shoulder, model: vm, spools: spools(), hexes: hexes(), printer: printer(),
    settings: S.settings, priceOverrides: S.priceOverrides,
  };
  if (S.matchWeight) {
    const sol = infillForWeight(input, S.targetWeight, 0.05);
    S.settings.infill = Math.round(sol.infill * 100) / 100;
  }
  const est = estimate({ ...input, settings: S.settings });
  const used = [...new Set(vm.parts.filter((p) => p.name !== 'Disc body').map((p) => p.colorIndex))];
  const checks = runChecks({
    params: S.params,
    shoulder: S.shoulder,
    artDepth: S.artDepth,
    printer: printer(),
    spools: spools(),
    hexes: hexes(),
    usedColorIndices: used,
    est,
    targetWeight: weightRange(),
    islandsRemoved: islands,
    isMini: isMini(),
  });
  R = { grid, islands, est, checks, used };
  drawPreviews();
  updateHeader();
  if (tab === 'print') renderPrint();
  if (tab === 'colors') updateColorStats();
  save();
}

let timer = 0;
function schedule(delay = 40): void {
  clearTimeout(timer);
  timer = window.setTimeout(compute, delay);
}

// ---------------------------------------------------------------- previews

const view2d = document.createElement('canvas');
view2d.className = 'view2d';
view2d.width = view2d.height = 900;
const texCanvas = document.createElement('canvas');
texCanvas.width = texCanvas.height = 1024;
let p3d: Preview3D | null = null;

function labelCanvas(grid: LabelGrid, pal: string[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = grid.width;
  c.height = grid.height;
  const g = c.getContext('2d')!;
  const im = g.createImageData(grid.width, grid.height);
  const rgb = pal.map(hexToRgb);
  for (let i = 0; i < grid.labels.length; i++) {
    const [r, gg, b] = rgb[grid.labels[i]];
    im.data[i * 4] = r; im.data[i * 4 + 1] = gg; im.data[i * 4 + 2] = b; im.data[i * 4 + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return c;
}

function shade(hex: string, f: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgb(${Math.round(r * f)},${Math.round(g * f)},${Math.round(b * f)})`;
}

function drawPreviews(): void {
  const pal = hexes();
  const D = S.params.d;
  const prof = profile();
  const flatR = prof.flatRadius;
  const lc = R?.grid ? labelCanvas(R.grid, pal) : null;
  const gridMm = R?.grid ? R.grid.width * S.pixelSize : 0;

  // 2D top view (what you'll see on the finished disc)
  {
    const g = view2d.getContext('2d')!;
    const W = view2d.width;
    const k = W / (D + 16);
    g.clearRect(0, 0, W, W);
    g.save();
    g.translate(W / 2, W / 2);
    const grad = g.createRadialGradient(0, 0, flatR * k, 0, 0, (D / 2) * k);
    grad.addColorStop(0, shade(pal[0], 0.92));
    grad.addColorStop(1, shade(pal[0], 0.6));
    g.fillStyle = grad;
    g.beginPath(); g.arc(0, 0, (D / 2) * k, 0, Math.PI * 2); g.fill();
    g.fillStyle = pal[0];
    g.beginPath(); g.arc(0, 0, flatR * k, 0, Math.PI * 2); g.fill();
    if (lc) {
      g.imageSmoothingEnabled = false;
      g.save();
      g.beginPath(); g.arc(0, 0, flatR * k, 0, Math.PI * 2); g.clip();
      g.drawImage(lc, (-gridMm / 2) * k, (-gridMm / 2) * k, gridMm * k, gridMm * k);
      g.restore();
    }
    if (S.source === 'image' && image && tab === 'art') {
      g.strokeStyle = '#ffffff55';
      g.setLineDash([6, 6]);
      g.beginPath(); g.arc(0, 0, (flatR - DEFAULT_BUILD.artMargin) * k, 0, Math.PI * 2); g.stroke();
    }
    g.restore();
  }

  // Texture for the 3D top face: square of side 2 * flatR.
  {
    const g = texCanvas.getContext('2d')!;
    const W = texCanvas.width;
    g.fillStyle = pal[0];
    g.fillRect(0, 0, W, W);
    if (lc) {
      const k = W / (2 * flatR);
      g.imageSmoothingEnabled = false;
      g.drawImage(lc, W / 2 - (gridMm / 2) * k, W / 2 - (gridMm / 2) * k, gridMm * k, gridMm * k);
    }
  }
  if (p3d) {
    p3d.setBodyColor(pal[0]);
    p3d.setBody(prof.body, prof.flatRadius, S.artDepth, D);
    p3d.setArt(texCanvas);
  }
}

// ---------------------------------------------------------------- layout

const app = $('#app');
app.innerHTML = `
  <header class="top">
    <img src="./icons/icon.svg" alt="" />
    <h1>Disc Golf Designer</h1>
    <div class="sp"></div>
    <div class="stat" id="hstat"></div>
  </header>
  <main class="layout">
    <section class="stage" id="stage">
      <div class="toggle"><button data-v="3d">3D</button><button data-v="2d">Top view</button></div>
      <div class="hint" id="hint"></div>
    </section>
    <div class="side">
      <nav class="tabs">
        <button data-t="disc"><span class="ic">◎</span>Disc</button>
        <button data-t="art"><span class="ic">✎</span>Art</button>
        <button data-t="colors"><span class="ic">◐</span>Colors</button>
        <button data-t="print"><span class="ic">⎙</span>Print</button>
      </nav>
      <div class="panel" id="panel"></div>
    </div>
  </main>`;

const stage = $('#stage');
const panel = $('#panel');
stage.appendChild(view2d);
try {
  p3d = new Preview3D(stage);
} catch {
  view = '2d';
}

function setView(v: '2d' | '3d'): void {
  view = p3d ? v : '2d';
  view2d.style.display = view === '2d' ? 'block' : 'none';
  const c3 = stage.querySelector('canvas:not(.view2d)') as HTMLCanvasElement | null;
  if (c3) c3.style.display = view === '3d' ? 'block' : 'none';
  stage.querySelectorAll<HTMLButtonElement>('.toggle button').forEach((b) => b.classList.toggle('on', b.dataset.v === view));
  updateHint();
}
stage.querySelectorAll<HTMLButtonElement>('.toggle button').forEach((b) => (b.onclick = () => setView(b.dataset.v as '2d' | '3d')));

function updateHint(): void {
  const h = $('#hint');
  if (view === '2d' && tab === 'art' && S.source === 'image' && image) h.textContent = 'Drag to move · scroll / pinch to zoom';
  else if (view === '3d') h.textContent = 'Drag to orbit';
  else h.textContent = 'As seen on the finished disc';
}

function updateHeader(): void {
  if (!R) return;
  $('#hstat').innerHTML = `<b>${R.est.discGrams.toFixed(0)} g</b> · <b>$${R.est.totalCost.toFixed(2)}</b> · <b>${formatDuration(R.est.printSeconds)}</b>`;
}

document.querySelectorAll<HTMLButtonElement>('nav.tabs button').forEach((b) => (b.onclick = () => setTab(b.dataset.t as Tab)));

function setTab(t: Tab): void {
  tab = t;
  document.querySelectorAll<HTMLButtonElement>('nav.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
  if (t === 'disc') renderDisc();
  if (t === 'art') renderArt();
  if (t === 'colors') renderColors();
  if (t === 'print') renderPrint();
  panel.scrollTop = 0;
  if (t === 'art' && S.source === 'image' && image) setView('2d');
  updateHint();
  drawPreviews();
}

// ---------------------------------------------------------------- shared widgets

function slider(id: string, label: string, value: number, min: number, max: number, step: number, unit: string, help = ''): string {
  return `<label class="f" for="${id}">${label}<span class="v" id="${id}-v">${value}${unit}</span></label>
    <input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}" />${help ? `<div class="note">${help}</div>` : ''}`;
}
function bindSlider(id: string, unit: string, set: (v: number) => void, delay = 40): void {
  const el = $<HTMLInputElement>('#' + id);
  if (!el) return;
  el.oninput = () => {
    const v = parseFloat(el.value);
    $('#' + id + '-v').textContent = `${v}${unit}`;
    set(v);
    schedule(delay);
  };
}
function seg(id: string, options: [string, string][], value: string): string {
  return `<div class="seg" id="${id}">${options.map(([v, l]) => `<button data-v="${v}" class="${v === value ? 'on' : ''}">${l}</button>`).join('')}</div>`;
}
function bindSeg(id: string, set: (v: string) => void): void {
  const el = $('#' + id);
  if (!el) return;
  el.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => {
    el.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    set(b.dataset.v!);
  }));
}

function swatchGroup(sel: Spool, onPick: (s: Spool) => void, root: HTMLElement, opts: { bodyOnly?: boolean } = {}): void {
  const fam = family();
  const lines = FILAMENTS.filter((l) => l.family === fam && (l.amsCompatible || (opts.bodyOnly && l.id === sel.lineId)));
  root.innerHTML = lines
    .map(
      (l) => `<div class="muted" style="margin:8px 0 4px">${esc(l.name)}${l.bodyRating <= 1 && opts.bodyOnly ? ' · accent only' : ''}</div>
      <div class="swatches">${l.colors
        .map((c) => `<button class="sw ${sel.lineId === l.id && sel.color === c.name ? 'on' : ''}" title="${esc(l.name + ' ' + c.name)}" style="background:${c.hex}" data-l="${l.id}" data-c="${esc(c.name)}"></button>`)
        .join('')}</div>`,
    )
    .join('');
  root.querySelectorAll<HTMLButtonElement>('.sw').forEach((b) => (b.onclick = () => onPick({ lineId: b.dataset.l!, color: b.dataset.c! })));
}

// ---------------------------------------------------------------- Disc tab

function sectionSvg(): string {
  const p = S.params;
  const prof = profile();
  const oh = overhangReport(prof.body, S.artDepth);
  const R0 = p.d / 2;
  const x0 = R0 - p.rw - 14;
  const w = R0 - x0 + 4, h = p.h + 6;
  const W = 600, k = W / w, H = h * k;
  // Display top-up: SVG y grows downward like print z grows away from the top face.
  const tx = (r: number) => (r - x0) * k;
  const ty = (z: number) => (z + 3) * k;
  const toPath = (pts: [number, number][]) => pts.map((q, i) => `${i ? 'L' : 'M'}${tx(Math.max(q[0], x0)).toFixed(1)},${ty(q[1]).toFixed(1)}`).join(' ');
  const slab: [number, number][] = [[x0, 0], [prof.flatRadius, 0], [prof.flatRadius, S.artDepth], [x0, S.artDepth]];
  const outerPts = prof.body.filter((q) => q[0] > 1e-9); // drop the two on-axis points
  const tp = prof.body[prof.body.length - 1][1];
  const bodyPath = toPath([[x0, S.artDepth], ...outerPts, [x0, tp]] as [number, number][]);
  const src = sourcePrintProfile(p).filter((q) => q[0] > x0);
  const ok = oh.worstDeg <= 45.5;
  return `<svg class="section-svg" viewBox="0 0 ${W} ${H.toFixed(0)}" xmlns="http://www.w3.org/2000/svg">
    <path d="${bodyPath} Z" fill="${spoolHex(S.body)}" stroke="#000" stroke-opacity=".5" stroke-width="1.2"/>
    <path d="${toPath(slab)} Z" fill="${hexes()[1] ?? spoolHex(S.body)}" stroke="#000" stroke-opacity=".4"/>
    ${S.shoulder === 'chamfer' && prof.shoulderChange > 0.3 ? `<path d="${toPath(src)}" fill="none" stroke="#ff5a5a" stroke-width="1.6" stroke-dasharray="5 4"/>` : ''}
    <text x="8" y="${(H - 8).toFixed(0)}" fill="#93a0b0" font-size="16">Cross-section · top up · overhang ${oh.worstDeg.toFixed(0)}° ${ok ? '✓ no supports' : '⚠ needs supports'}${S.shoulder === 'chamfer' && prof.shoulderChange > 0.3 ? ' · red = original mold' : ''}</text>
  </svg>`;
}

const CATS: [MoldCategory, string][] = [['putter', 'Putters'], ['midrange', 'Midranges'], ['fairway', 'Fairways'], ['distance', 'Distance'], ['mini', 'Mini']];
let moldCat: MoldCategory = mold().category;
const fmtF = (f: number[]) => f.map((v) => (Math.round(v * 2) / 2).toString()).join(' | ');

function renderDisc(): void {
  const p = S.params;
  const m = mold();
  const est = flightEst(p);
  const mini = isMini();
  panel.innerHTML = `
    <h2>Mold</h2>
    ${seg('cat', CATS.map(([c, l]) => [c, l]), moldCat)}
    <div class="cards" id="molds">${ALL_MOLDS.filter((x) => x.category === moldCat).map((d) => `<button class="pick ${d.id === S.moldId ? 'on' : ''}" data-id="${d.id}"><b>${esc(d.name)}</b><span>${esc(d.brand)}${d.flight.some((v) => v) ? ` · ${d.flight.join(' | ')}` : ''}<br>${esc(d.note)}</span></button>`).join('')}</div>
    <div class="note">${m.source === 'pdga'
      ? `Diameter, height, rim depth and rim thickness are this mold's PDGA-certified numbers. The cross-section is a parametric fit from <a href="https://github.com/RyanMarr/parametric-disc-golf" target="_blank" rel="noopener">parametric-disc-golf</a> (MIT, Ryan Marr), not the manufacturer's CAD.`
      : 'Not a PDGA disc: a small, fast test print of the whole workflow.'}</div>
    ${mini ? '' : `<div class="card"><div class="muted">Flight numbers (speed | glide | turn | fade)</div>
      <div>Published: <b>${m.flight.join(' | ')}</b> · Estimated for this shape: <b>${fmtF(est)}</b></div>
      <div class="note">Estimate from a fit on 28 molds (typical error ±0.6 speed, ±0.8 glide, ±0.75 turn, ±0.7 fade). Printed plastic flexes differently from molded plastic, so real flight will vary: test-throw it.</div></div>`}
    <h2>Printer</h2>
    <select id="printer">${PRINTERS.map((x) => `<option value="${x.id}" ${x.id === S.printerId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
    <div class="note">${printer().colorSlots} filament slots (${esc(printer().amsName)}) · bed ${printer().bed.x}×${printer().bed.y} mm</div>
    <h2>Shape</h2>
    <div id="section">${sectionSvg()}</div>
    <label class="f">Top edge</label>
    ${seg('shoulder', [['chamfer', 'Print-safe 45° (no supports)'], ['exact', 'Exact mold (needs supports)']], S.shoulder)}
    <div class="note">Printing face-down, the mold's rounded top edge would hang in mid-air. The 45° shoulder fills it in (red dashes show the original); everything from the nose down is unchanged.</div>
    ${slider('d', 'Diameter', p.d, mini ? 60 : 210, mini ? 120 : 250, 1, ' mm', mini ? '' : 'PDGA: 210-300 mm. Your bed limits the maximum.')}
    ${slider('h', 'Height', p.h, mini ? 6 : 12, mini ? 16 : 24, 0.5, ' mm')}
    ${slider('rd', 'Rim depth', p.rd, mini ? 4 : 10, mini ? 12 : 20, 0.5, ' mm', mini ? '' : 'PDGA: 5-12% of diameter and at least 11 mm.')}
    ${slider('rw', 'Rim thickness', p.rw, mini ? 4 : 8, mini ? 12 : 26, 0.5, ' mm', 'The biggest driver of speed: about +1.3 mm per speed number.')}
    ${slider('pt', 'Flight plate', p.pt, 1.2, mini ? 3 : 5, 0.1, ' mm')}
    <details><summary class="muted">Advanced shape (nose, wing, bead)</summary>
      ${slider('nh', 'Nose height', p.nh, 0.2, 0.85, 0.01, '', 'Parting line as a fraction of height. Higher = more fade.')}
      ${slider('ns', 'Nose sharpness', p.ns, 0, 1, 0.01, '')}
      ${slider('ws', 'Wing shape', p.ws, -1, 1, 0.05, '', 'Concave (−) to convex (+).')}
      ${slider('bd', 'Bead', p.bd, 0, 2, 0.1, ' mm', '0 = beadless.')}
    </details>
    <div class="row" style="margin-top:12px"><button class="btn" id="resetShape">Reset to ${esc(m.name)}</button></div>
    <h2>Name</h2>
    <input type="text" id="name" value="${esc(S.name)}" maxlength="40" />
  `;
  bindSeg('cat', (v) => { moldCat = v as MoldCategory; renderDisc(); });
  panel.querySelectorAll<HTMLButtonElement>('#molds .pick').forEach((b) => (b.onclick = () => {
    const d = getMold(b.dataset.id!);
    S.moldId = d.id;
    S.params = { ...d.params };
    S.targetWeight = defaultTarget(d.id);
    if (d.category !== 'mini' && S.printerId === 'a1mini') { S.printerId = 'a1'; toast('Switched to the A1: full-size discs need a 256 mm bed.'); }
    renderDisc();
    schedule(0);
  }));
  $<HTMLSelectElement>('#printer').onchange = (e) => { S.printerId = (e.target as HTMLSelectElement).value; renderDisc(); schedule(0); };
  bindSeg('shoulder', (v) => { S.shoulder = v as ShoulderMode; $('#section').innerHTML = sectionSvg(); schedule(0); });
  for (const key of ['d', 'h', 'rd', 'rw', 'pt', 'nh', 'ns', 'ws', 'bd'] as const) {
    bindSlider(key, ['nh', 'ns', 'ws'].includes(key) ? '' : ' mm', (v) => {
      S.params[key] = v;
      $('#section').innerHTML = sectionSvg();
    }, 80);
  }
  $('#resetShape').onclick = () => { S.params = { ...mold().params }; renderDisc(); schedule(0); };
  $<HTMLInputElement>('#name').oninput = (e) => { S.name = (e.target as HTMLInputElement).value; if (S.rimName.on && !S.rimName.text) schedule(300); else save(); };
}

// ---------------------------------------------------------------- Art tab

function renderArt(): void {
  const key = localStorage.getItem(KEY_STORE) ?? '';
  panel.innerHTML = `
    <h2>Top-face art</h2>
    ${seg('src', [['image', 'Image / AI'], ['text', 'Text badge'], ['none', 'Plain']], S.source)}
    <div id="srcBody"></div>
  `;
  bindSeg('src', (v) => { S.source = v as Source; renderArt(); schedule(0); });
  const body = $('#srcBody');
  if (S.source === 'image') {
    body.innerHTML = `
      <h2>Generate with AI</h2>
      <textarea id="prompt" placeholder="e.g. a fierce bald eagle head, a cactus wearing sunglasses, a koi fish yin-yang">${esc(S.prompt)}</textarea>
      <div class="note">Your words are wrapped so the art comes out circular, bold and flat, in your filament colors.</div>
      <div class="row" style="margin-top:8px">
        <button class="btn primary" id="gen">✨ Generate</button>
        <select id="provider" style="flex:0 1 190px">
          <option value="pollinations" ${S.provider === 'pollinations' ? 'selected' : ''}>Pollinations (free)</option>
          <option value="openai" ${S.provider === 'openai' ? 'selected' : ''}>OpenAI (your key)</option>
        </select>
      </div>
      <div id="keyRow" style="display:${S.provider === 'openai' ? 'block' : 'none'}">
        <label class="f">OpenAI API key (stays in this browser)</label>
        <input type="password" id="apikey" value="${esc(key)}" placeholder="sk-..." />
      </div>
      <h2>Or upload an image</h2>
      <div class="drop" id="drop">📷 Tap to choose a photo or logo, or drop it here<input type="file" id="file" accept="image/*" hidden /></div>
      <div class="note">Logos and clip-art with big flat shapes print best. Photos work too: the color step posterizes them.</div>
      ${image ? `
        <h2>Crop to the circle</h2>
        ${slider('zoom', 'Zoom', S.crop.zoom, 0.3, 4, 0.01, '×')}
        ${slider('rotate', 'Rotate', S.crop.rotate, -180, 180, 1, '°')}
        <div class="row" style="margin-top:8px"><button class="btn" id="center">Re-center</button><button class="btn" id="fit">Fit whole image</button></div>` : ''}
    `;
    $<HTMLTextAreaElement>('#prompt').oninput = (e) => { S.prompt = (e.target as HTMLTextAreaElement).value; save(); };
    $<HTMLSelectElement>('#provider').onchange = (e) => { S.provider = (e.target as HTMLSelectElement).value as Provider; renderArt(); save(); };
    const ak = $<HTMLInputElement>('#apikey');
    if (ak) ak.oninput = () => localStorage.setItem(KEY_STORE, ak.value.trim());
    $('#gen').onclick = doGenerate;
    const file = $<HTMLInputElement>('#file');
    const drop = $('#drop');
    drop.onclick = () => file.click();
    file.onchange = () => file.files?.[0] && useImageFile(file.files[0]);
    drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer?.files[0]; if (f) useImageFile(f); };
    if (image) {
      bindSlider('zoom', '×', (v) => (S.crop.zoom = v), 30);
      bindSlider('rotate', '°', (v) => (S.crop.rotate = v), 30);
      $('#center').onclick = () => { S.crop.panX = 0; S.crop.panY = 0; schedule(0); };
      $('#fit').onclick = () => {
        const iw = image!.naturalWidth, ih = image!.naturalHeight;
        S.crop = { zoom: Math.min(iw, ih) / Math.hypot(iw, ih), panX: 0, panY: 0, rotate: 0 };
        renderArt(); schedule(0);
      };
    }
  } else if (S.source === 'text') {
    body.innerHTML = `
      <label class="f">Center text</label><input type="text" id="tmain" value="${esc(S.text.main)}" maxlength="14" />
      <label class="f">Top arc</label><input type="text" id="ttop" value="${esc(S.text.top)}" maxlength="28" />
      <label class="f">Bottom arc</label><input type="text" id="tbot" value="${esc(S.text.bottom)}" maxlength="28" />
      <label class="f">Font</label>
      <select id="tfont">${[
        ['Impact, Haettenschweiler, "Arial Black", sans-serif', 'Impact'],
        ['"Arial Black", "Helvetica Neue", Arial, sans-serif', 'Arial Black'],
        ['Georgia, "Times New Roman", serif', 'Serif'],
        ['"Courier New", monospace', 'Mono'],
        ['"Comic Sans MS", "Chalkboard SE", cursive', 'Playful'],
      ].map(([v, l]) => `<option value='${v}' ${v === S.text.font ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label class="f"><input type="checkbox" id="tring" ${S.text.ring ? 'checked' : ''}/> Ring border</label>
      <div class="note">Colors: center text = art color 1, ring = color 2, arc text = color 3 (set them on the Colors tab). Emoji print as one color.</div>`;
    const bindT = (id: string, k: keyof TextArt) => ($<HTMLInputElement>('#' + id).oninput = (e) => {
      const el = e.target as HTMLInputElement;
      (S.text as unknown as Record<string, unknown>)[k] = el.type === 'checkbox' ? el.checked : el.value;
      schedule(60);
    });
    bindT('tmain', 'main'); bindT('ttop', 'top'); bindT('tbot', 'bottom'); bindT('tring', 'ring');
    $<HTMLSelectElement>('#tfont').onchange = (e) => { S.text.font = (e.target as HTMLSelectElement).value; schedule(0); };
  } else {
    body.innerHTML = `<p class="muted">A single-color disc: fastest print, no color changes or purge waste.</p>`;
  }
}

async function useImageUrl(url: string): Promise<void> {
  image = await loadImage(url);
  S.imageUrl = url;
  S.source = 'image';
  S.crop = { ...DEFAULT_CROP };
  autoColors(false);
  renderArt();
  setView('2d');
  schedule(0);
}

async function useImageFile(f: File): Promise<void> {
  try {
    // Downscale big photos so they fit in storage and process fast.
    const raw = await blobToDataUrl(f);
    const im = await loadImage(raw);
    const max = 1400;
    const s = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(im.naturalWidth * s);
    c.height = Math.round(im.naturalHeight * s);
    c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
    await useImageUrl(c.toDataURL(f.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.9));
    toast('Image loaded: colors auto-matched to your filaments.');
  } catch (e) {
    toast((e as Error).message);
  }
}

async function doGenerate(): Promise<void> {
  if (!S.prompt.trim()) { toast('Describe the art first.'); return; }
  const btn = $<HTMLButtonElement>('#gen');
  btn.disabled = true;
  btn.textContent = 'Generating…';
  const busy = document.createElement('div');
  busy.className = 'busy';
  busy.textContent = 'Generating art…';
  stage.appendChild(busy);
  try {
    const names = spools().map((s) => s.color);
    const blob = await generateImage({ prompt: S.prompt, colorNames: names, provider: S.provider, apiKey: localStorage.getItem(KEY_STORE) ?? '' });
    await useImageUrl(await blobToDataUrl(blob));
    toast('Art generated. Drag to position it, then check the Colors tab.');
  } catch (e) {
    toast(`Generation failed: ${(e as Error).message}`, 5000);
  } finally {
    busy.remove();
    const b = $<HTMLButtonElement>('#gen');
    if (b) { b.disabled = false; b.textContent = '✨ Generate'; }
  }
}

// Drag / zoom the image directly on the top view.
{
  const pts = new Map<number, { x: number; y: number }>();
  let pinch0 = 0, zoom0 = 1;
  const pxPerCircle = () => {
    const rect = view2d.getBoundingClientRect();
    const size = Math.min(rect.width, rect.height) - 24;
    const flatR = profile().flatRadius;
    return (size * (2 * (flatR - DEFAULT_BUILD.artMargin))) / (S.params.d + 16);
  };
  const active = () => view === '2d' && S.source === 'image' && !!image;
  view2d.addEventListener('pointerdown', (e) => { if (!active()) return; view2d.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a.x - b.x, a.y - b.y); zoom0 = S.crop.zoom; } });
  view2d.addEventListener('pointermove', (e) => {
    if (!active() || !pts.has(e.pointerId)) return;
    const prev = pts.get(e.pointerId)!;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) {
      const c = pxPerCircle();
      S.crop.panX += (e.clientX - prev.x) / c;
      S.crop.panY += (e.clientY - prev.y) / c;
    } else if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      S.crop.zoom = Math.max(0.3, Math.min(4, (zoom0 * Math.hypot(a.x - b.x, a.y - b.y)) / pinch0));
      syncZoomSlider();
    }
    schedule(16);
  });
  const up = (e: PointerEvent) => pts.delete(e.pointerId);
  view2d.addEventListener('pointerup', up);
  view2d.addEventListener('pointercancel', up);
  view2d.addEventListener('wheel', (e) => {
    if (!active()) return;
    e.preventDefault();
    S.crop.zoom = Math.max(0.3, Math.min(4, S.crop.zoom * Math.exp(-e.deltaY * 0.0015)));
    syncZoomSlider();
    schedule(16);
  }, { passive: false });
  view2d.style.touchAction = 'none';
}
function syncZoomSlider(): void {
  const z = $<HTMLInputElement>('#zoom');
  if (z) { z.value = String(S.crop.zoom); $('#zoom-v').textContent = `${S.crop.zoom.toFixed(2)}×`; }
}

// ---------------------------------------------------------------- Colors tab

function autoColors(rerender = true): void {
  const n = Math.max(1, Math.min(maxArt(), S.art.length || 2));
  if (!image || S.source !== 'image') return;
  const opts = buildOpts(0.8);
  const { n: gn, artRadius } = artGridSize(S.params, opts);
  const circlePx = (2 * artRadius) / 0.8;
  const raster = cropRaster(image, gn, circlePx, S.crop);
  const mask = circleMask(gn, gn, circlePx / 2);
  // Auto-match only opaque, everyday lines; translucent and glow are manual picks.
  const cands = spoolsForFamily(family()).filter((s) => !['petg-translucent', 'pla-glow'].includes(s.lineId));
  // Body color: the dominant color near the art's edge is usually the background.
  const ringHexes: [number, number, number][] = [];
  for (let y = 0; y < gn; y++) for (let x = 0; x < gn; x++) {
    const dx = x - gn / 2, dy = y - gn / 2, d = Math.hypot(dx, dy);
    if (d > circlePx / 2 - 3 && d < circlePx / 2) {
      const i = (y * gn + x) * 4;
      if (raster.data[i + 3] > 128) ringHexes.push([raster.data[i], raster.data[i + 1], raster.data[i + 2]]);
    }
  }
  if (ringHexes.length) {
    const avg = ringHexes.reduce((a, c) => [a[0] + c[0], a[1] + c[1], a[2] + c[2]], [0, 0, 0]).map((v) => v / ringHexes.length);
    const hex = '#' + avg.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
    const bodyCands = cands.filter((s) => getFilament(s.lineId).bodyRating >= 3);
    if (!bodyCands.length) bodyCands.push(...cands);
    let best = bodyCands[0], bd = Infinity;
    for (const s of bodyCands) { const d = labDist2(hexToLab(hex), hexToLab(spoolHex(s))); if (d < bd) { bd = d; best = s; } }
    if (best) S.body = best;
  }
  const pal = autoPalette(raster, spoolHex(S.body), n, cands.map(spoolHex), mask);
  S.art = pal.slice(1).map((h) => cands.find((s) => spoolHex(s).toLowerCase() === h.toLowerCase()) ?? nearestSpool(h));
  if (rerender && tab === 'colors') renderColors();
}

function renderColors(): void {
  const art = S.art.slice(0, maxArt());
  panel.innerHTML = `
    <h2>Material</h2>
    <select id="bodyLine">${FILAMENTS.map((l) => `<option value="${l.id}" ${l.id === S.body.lineId ? 'selected' : ''}>${esc(l.name)} ${'★'.repeat(l.bodyRating)}${l.amsCompatible ? '' : ' (single color)'}</option>`).join('')}</select>
    <div class="note">${esc(getFilament(S.body.lineId).notes)}</div>
    <h2>AMS slots</h2>
    <div class="card slot"><div class="num">1</div><div><div class="name"><span class="dot" style="background:${spoolHex(S.body)}"></span>Disc body: ${esc(spoolLabel(S.body))}</div>
      <details><summary>Change color</summary><div id="sw-body"></div></details>
      <label class="f" style="margin-top:6px">My spool's actual color <input type="color" data-hex="b" value="${spoolHex(S.body)}" style="vertical-align:middle;width:44px;height:26px;border:0;background:none"/>${S.body.hex ? ` <button class="btn" data-hexreset="b">Use catalog color</button>` : ''}</label></div></div>
    ${art.map((s, i) => `<div class="card slot"><div class="num">${i + 2}</div><div><div class="name"><span class="dot" style="background:${spoolHex(s)}"></span>Art ${i + 1}: ${esc(spoolLabel(s))} <span class="muted" id="pct-${i + 1}"></span></div>
      <details><summary>Change color</summary><div id="sw-${i}"></div></details>
      <label class="f" style="margin-top:6px">My spool's actual color <input type="color" data-hex="${i}" value="${spoolHex(s)}" style="vertical-align:middle;width:44px;height:26px;border:0;background:none"/>${s.hex ? ` <button class="btn" data-hexreset="${i}">Use catalog color</button>` : ''}</label>
      <label class="f" style="margin-top:6px"><input type="checkbox" data-large="${i}" ${S.largeOnly[i] ? 'checked' : ''}/> Large areas only (remove stray specks of this color)</label>
      <div class="row" style="margin-top:6px"><button class="btn" data-rm="${i}">Remove</button></div></div></div>`).join('')}
    <div class="row">
      ${art.length < maxArt() && S.source !== 'none' ? `<button class="btn" id="addc">+ Add art color</button>` : ''}
      ${S.source === 'image' && image ? `<button class="btn primary" id="auto">Auto-match colors</button>` : ''}
    </div>
    <div class="note">${printer().amsName} holds ${printer().colorSlots} spools, so up to ${maxArt()} art colors. Every color must be the same material family so the art fuses to the disc.</div>
    ${S.source === 'image' ? `<label class="f">Color matching</label>
    ${seg('cmatch', [['regions', 'By region (recommended)'], ['nearest', 'Nearest color']], S.colorMatch)}
    <div class="note">By region: each color area of the image gets its own filament, even when no filament is close (navy → the light blue). Nearest: every pixel takes the closest filament color.</div>` : ''}
    <h2>Print detail</h2>
    <label class="f">Art depth</label>
    ${seg('depth', [['0.4', '0.4 mm · 2'], ['0.6', '0.6 mm · 3'], ['0.8', '0.8 mm · 4'], ['1', '1.0 mm · 5']], String(S.artDepth))}
    <div class="note">Layers of art. Deeper = more opaque colors (use 0.8-1.0 mm for light art on a dark disc), but more color changes.</div>
    <label class="f">Resolution</label>
    ${seg('px', [['0.5', 'Bold 0.5 mm'], ['0.4', 'Standard 0.4'], ['0.3', 'Fine 0.3']], String(S.pixelSize))}
    <h2>Name on the rim</h2>
    <label class="f"><input type="checkbox" id="rimon" ${S.rimName.on ? 'checked' : ''}/> Curve the disc's name along the edge of the art</label>
    ${S.rimName.on ? `<label class="f">Text</label><input type="text" id="rimtext" value="${esc(S.rimName.text)}" placeholder="${esc(S.name)}" maxlength="30" />
    ${slider('rimsize', 'Letter height', S.rimName.sizeMm, 3.5, 8, 0.5, ' mm', 'About 5 mm reads well from arm\'s length; under 4 mm the letters start to clog.')}
    <label class="f">Position</label>
    ${seg('rimpos', [['auto', 'Quietest spot'], ['manual', 'Choose']], S.rimName.angle === null ? 'auto' : 'manual')}
    ${S.rimName.angle !== null ? slider('rimang', 'Angle (0 = top, clockwise)', S.rimName.angle, 0, 355, 5, '°') : ''}
    <label class="f">Letters face</label>
    ${seg('rimface', [['auto', 'Upright'], ['tops', 'Tops to edge'], ['bottoms', 'Bottoms to edge']], S.rimName.facing)}
    <label class="f">Letter color</label><select id="rimcolor"><option value="">Automatic</option>${spools().map((sp, i) => `<option value="${i}" ${S.rimName.color === i ? 'selected' : ''}>${i + 1}: ${esc(spoolLabel(sp))}</option>`).join('')}</select>
    <label class="f"><input type="checkbox" id="rimol" ${S.rimName.outline ? 'checked' : ''}/> Outline the letters (easier to read)</label>
    ${S.rimName.outline ? `<select id="rimolc"><option value="">Outline: automatic</option>${spools().map((sp, i) => `<option value="${i}" ${S.rimName.outlineColor === i ? 'selected' : ''}>Outline ${i + 1}: ${esc(spoolLabel(sp))}</option>`).join('')}</select>` : ''}
    <div class="note" id="rimnote">${rimSpot ? `Placed at ${rimSpot.angleDeg}°, where ${Math.round((1 - rimSpot.busy) * 100)}% of the rim is one color.` : ''} ${S.rimName.outline ? 'The outline is about 0.6 mm wide, drawn outside the letters, so they keep their full stroke.' : 'Letters get a thin border in the background color so they stay separate from the art.'}</div>` : ''}
    <h2>Speck cleanup</h2>
    ${slider('clean', 'Speck cleanup', S.cleanLevel, 0, 3, 1, '', 'Merges details too small for a 0.4 mm nozzle to print cleanly (aim for features of 0.8 mm or more).')}
  `;
  swatchGroup(S.body, (s) => { S.body = s; renderColors(); schedule(0); }, $('#sw-body'), { bodyOnly: true });
  art.forEach((sp, i) => swatchGroup(sp, (s) => { S.art[i] = s; renderColors(); schedule(0); }, $('#sw-' + i)));
  $<HTMLSelectElement>('#bodyLine').onchange = (e) => {
    const line = getFilament((e.target as HTMLSelectElement).value);
    const oldHex = spoolHex(S.body);
    const famChanged = line.family !== family();
    S.body = nearestInLine(line.id, oldHex);
    if (famChanged) S.art = S.art.map((s) => nearestSpool(spoolHex(s), line.family));
    if (!line.amsCompatible && S.source !== 'none') {
      S.source = 'none';
      toast(`${line.name} feeds from the external spool, so the disc is single-color. Art turned off.`, 4500);
    }
    renderColors();
    schedule(0);
  };
  panel.querySelectorAll<HTMLButtonElement>('[data-rm]').forEach((b) => (b.onclick = () => { S.art.splice(Number(b.dataset.rm), 1); S.largeOnly.splice(Number(b.dataset.rm), 1); renderColors(); schedule(0); }));
  const slotRef = (k: string): Spool => (k === 'b' ? S.body : S.art[Number(k)]);
  const setSlot = (k: string, sp: Spool) => { if (k === 'b') S.body = sp; else S.art[Number(k)] = sp; };
  panel.querySelectorAll<HTMLInputElement>('[data-hex]').forEach((el) => (el.onchange = () => { setSlot(el.dataset.hex!, { ...slotRef(el.dataset.hex!), hex: el.value }); renderColors(); schedule(0); }));
  panel.querySelectorAll<HTMLButtonElement>('[data-hexreset]').forEach((b) => (b.onclick = () => { const { hex: _h, ...rest } = slotRef(b.dataset.hexreset!); setSlot(b.dataset.hexreset!, rest); renderColors(); schedule(0); }));
  panel.querySelectorAll<HTMLInputElement>('[data-large]').forEach((el) => (el.onchange = () => { S.largeOnly[Number(el.dataset.large)] = el.checked; schedule(0); }));
  const add = $('#addc');
  if (add) add.onclick = () => {
    const used = new Set(spools().map(spoolHex));
    const next = spoolsForFamily(family()).find((s) => !used.has(spoolHex(s)))!;
    S.art.push(next);
    renderColors();
    schedule(0);
  };
  const auto = $('#auto');
  if (auto) auto.onclick = () => { autoColors(); schedule(0); toast('Colors matched to the closest filaments.'); };
  const rimOn = $<HTMLInputElement>('#rimon');
  if (rimOn) rimOn.onchange = () => { S.rimName.on = rimOn.checked; renderColors(); schedule(0); };
  const rimT = document.querySelector<HTMLInputElement>('#rimtext');
  if (rimT) rimT.oninput = () => { S.rimName.text = rimT.value; schedule(300); };
  const rimC = document.querySelector<HTMLSelectElement>('#rimcolor');
  if (rimC) rimC.onchange = () => { S.rimName.color = rimC.value === '' ? null : Number(rimC.value); schedule(0); };
  const rimOl = document.querySelector<HTMLInputElement>('#rimol');
  if (rimOl) rimOl.onchange = () => { S.rimName.outline = rimOl.checked; renderColors(); schedule(0); };
  const rimOlc = document.querySelector<HTMLSelectElement>('#rimolc');
  if (rimOlc) rimOlc.onchange = () => { S.rimName.outlineColor = rimOlc.value === '' ? null : Number(rimOlc.value); schedule(0); };
  if (S.rimName.on) {
    bindSeg('rimpos', (v) => { S.rimName.angle = v === 'auto' ? null : (rimSpot?.angleDeg ?? 0); renderColors(); schedule(0); });
    bindSeg('rimface', (v) => { S.rimName.facing = v as RimName['facing']; schedule(0); });
    bindSlider('rimsize', ' mm', (v) => { S.rimName.sizeMm = v; schedule(200); });
    if (S.rimName.angle !== null) bindSlider('rimang', '°', (v) => { S.rimName.angle = v; schedule(200); });
  }
  bindSeg('depth', (v) => { S.artDepth = parseFloat(v); schedule(0); });
  bindSeg('px', (v) => { S.pixelSize = parseFloat(v); schedule(0); });
  bindSeg('cmatch', (v) => { S.colorMatch = v as 'regions' | 'nearest'; schedule(0); });
  bindSlider('clean', '', (v) => (S.cleanLevel = v), 60);
  updateColorStats();
}

function nearestInLine(lineId: string, hex: string): Spool {
  const line = getFilament(lineId);
  const lab = hexToLab(hex);
  let best = line.colors[0], bd = Infinity;
  for (const c of line.colors) { const d = labDist2(lab, hexToLab(c.hex)); if (d < bd) { bd = d; best = c; } }
  return { lineId, color: best.name };
}

function updateColorStats(): void {
  if (!R?.grid) return;
  const counts = new Array(spools().length).fill(0);
  for (const l of R.grid.labels) counts[l]++;
  const n = spools().length;
  const opts = buildOpts();
  const { artRadius } = artGridSize(S.params, opts);
  const circleCells = Math.PI * (artRadius / S.pixelSize) ** 2;
  for (let i = 1; i < n; i++) {
    const el = $('#pct-' + i);
    if (el) el.textContent = counts[i] ? `· ${((100 * counts[i]) / circleCells).toFixed(0)}% of art` : '· not used';
  }
}

// ---------------------------------------------------------------- Print tab

function guideInput(): GuideInput {
  return {
    title: S.name,
    presetName: `${mold().brand} ${mold().name}`,
    params: S.params,
    shoulder: S.shoulder,
    artDepth: S.artDepth,
    printer: printer(),
    spools: spools(),
    slotForColor: spools().map((_, i) => i + 1),
    est: R!.est,
    settings: S.settings,
    checks: R!.checks,
  };
}

function renderPrint(): void {
  if (!R) return;
  const e = R.est;
  const fails = R.checks.filter((c) => c.level === 'fail').length;
  const wr = weightRange();
  const icon = { pass: '✓', warn: '!', fail: '✕', info: 'i' } as const;
  panel.innerHTML = `
    <h2>Estimate</h2>
    <div class="kpis">
      <div class="kpi"><div class="l">Disc weight</div><div class="n">${e.discGrams.toFixed(0)} g</div><div class="s">${isMini() ? 'mini' : `PDGA max ${mold().maxWeight.toFixed(0)} g`}</div></div>
      <div class="kpi"><div class="l">Filament cost</div><div class="n">$${e.totalCost.toFixed(2)}</div><div class="s">${e.totalGrams.toFixed(0)} g incl. ${e.wasteGrams.toFixed(1)} g purge</div></div>
      <div class="kpi"><div class="l">Print time</div><div class="n">${formatDuration(e.printSeconds)}</div><div class="s">${printer().name.split(' (')[0]}</div></div>
      <div class="kpi"><div class="l">Color changes</div><div class="n">${e.colorChanges}</div><div class="s">${e.artLayers} art layers</div></div>
    </div>
    <h2>Weight &amp; strength</h2>
    <label class="f"><input type="checkbox" id="mw" ${S.matchWeight ? 'checked' : ''}/> Tune infill to hit a target weight</label>
    ${S.matchWeight ? slider('tw', 'Target weight', S.targetWeight, wr[0], wr[1], 1, ' g', isMini() ? '' : 'Printed discs people throw are typically 150-181 g.') : slider('inf', 'Infill', Math.round(S.settings.infill * 100), 5, 100, 5, '%')}
    <div class="note">Infill: <b>${Math.round(S.settings.infill * 100)}%</b> ${S.settings.pattern}. Walls and top/bottom shells stay solid, so the flight plate and rim edge are full-strength.</div>
    <label class="f">Infill pattern</label>
    ${seg('pat', [['gyroid', 'Gyroid'], ['grid', 'Grid (faster)']], S.settings.pattern)}
    ${slider('walls', 'Wall loops', S.settings.walls, 2, 6, 1, '', 'Disc printers use 2-4. More walls = stiffer rim, heavier.')}
    <h2>Filament per slot</h2>
    <table class="t"><tr><th>Slot</th><th>Filament</th><th class="r">g</th><th class="r">$</th></tr>
      ${e.usage.map((u, i) => `<tr><td>${i + 1}</td><td><span class="dot" style="background:${u.hex}"></span>${esc(u.label)}</td><td class="r">${u.grams.toFixed(1)}</td><td class="r">${u.cost.toFixed(2)}</td></tr>`).join('')}
      <tr><td></td><td><b>Total</b></td><td class="r"><b>${e.totalGrams.toFixed(0)}</b></td><td class="r"><b>${e.totalCost.toFixed(2)}</b></td></tr>
    </table>
    <details style="margin-top:6px"><summary class="muted">Edit filament prices ($/kg)</summary>
      ${[...new Set(spools().map((s) => s.lineId))].map((id) => `<label class="f">${esc(getFilament(id).name)}</label><input type="number" step="0.5" min="0" data-price="${id}" value="${S.priceOverrides[id] ?? getFilament(id).pricePerKg}" />`).join('')}
    </details>
    <h2>Checks ${fails ? `<span style="color:var(--fail)">· ${fails} to fix</span>` : '<span style="color:var(--pass)">· ready to print</span>'}</h2>
    ${R.checks.map((c) => `<div class="check ${c.level}"><div class="i">${icon[c.level]}</div><div><b>${esc(c.title)}</b><span>${esc(c.detail)}</span></div></div>`).join('')}
    <h2>Export</h2>
    <div class="exports">
      <button class="btn primary" id="x3mf"><span>Bambu Studio project (.3mf)</span><small>colors pre-assigned to AMS slots</small></button>
      <button class="btn" id="xstl"><span>STL per color (.zip)</span><small>any slicer</small></button>
      <button class="btn" id="xguide"><span>Print guide (.md)</span><small>slots + settings</small></button>
      <button class="btn" id="xpng"><span>Art preview (.png)</span><small>share it</small></button>
      <button class="btn" id="xproj"><span>Save design (.disc.json)</span><small>reopen later</small></button>
      <button class="btn" id="xopen"><span>Open design…</span><small>.disc.json</small></button>
      <input type="file" id="openfile" accept=".json,application/json" hidden />
    </div>
    <h2>Bambu Studio settings</h2>
    <table class="t">${printSettingsTable(guideInput()).map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>
    <p class="note">Prints top-face-down: the art is the first ${e.artLayers} layers, the rim grows upward. Weight and time come from a model fitted to slicer output (typically within ±5% weight, ±15% time); Bambu Studio's slice preview is the final word, and a scale is the real one.</p>
  `;
  const mw = $<HTMLInputElement>('#mw');
  mw.onchange = () => { S.matchWeight = mw.checked; compute(); renderPrint(); };
  bindSlider('tw', ' g', (v) => (S.targetWeight = v), 60);
  bindSlider('inf', '%', (v) => (S.settings.infill = v / 100), 60);
  bindSeg('pat', (v) => { S.settings.pattern = v as InfillPattern; compute(); renderPrint(); });
  bindSlider('walls', '', (v) => (S.settings.walls = v), 60);
  panel.querySelectorAll<HTMLInputElement>('[data-price]').forEach((el) => (el.onchange = () => { S.priceOverrides[el.dataset.price!] = parseFloat(el.value) || 0; schedule(0); }));
  $('#x3mf').onclick = () => withBusy('Building print files…', export3mf);
  $('#xstl').onclick = () => withBusy('Building STLs…', exportStl);
  $('#xguide').onclick = () => download(`${fileSafe(S.name)}_print_guide.md`, guideMarkdown(guideInput()), 'text/markdown');
  $('#xpng').onclick = () => view2d.toBlob((b) => b && b.arrayBuffer().then((buf) => download(`${fileSafe(S.name)}.png`, new Uint8Array(buf), 'image/png')));
  $('#xproj').onclick = () => download(`${fileSafe(S.name)}.disc.json`, JSON.stringify({ app: 'disc-golf-designer', version: 3, state: S }, null, 2), 'application/json');
  const of = $<HTMLInputElement>('#openfile');
  $('#xopen').onclick = () => of.click();
  of.onchange = async () => {
    const f = of.files?.[0];
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const st = j.state ?? j;
      if (!st.moldId) throw new Error('old format');
      S = { ...defaultState(), ...st, settings: { ...DEFAULT_SETTINGS, ...st.settings } };
      image = S.imageUrl ? await loadImage(S.imageUrl) : null;
      toast('Design loaded.');
      setTab('disc');
      schedule(0);
    } catch { toast('That file is not a Disc Golf Designer design.'); }
  };
}

function withBusy(msg: string, fn: () => void | Promise<void>): void {
  const busy = document.createElement('div');
  busy.className = 'busy';
  busy.textContent = msg;
  stage.appendChild(busy);
  setTimeout(async () => {
    try { await fn(); } catch (e) { toast(`Export failed: ${(e as Error).message}`, 5000); }
    busy.remove();
  }, 30);
}

function fullModel() {
  const { grid } = computeGrid(S.pixelSize);
  const names = spools().map((s) => spoolLabel(s));
  return buildDisc(S.params, grid, spools().length, buildOpts(), names);
}

async function export3mf(): Promise<void> {
  const model = fullModel();
  const thumb = await new Promise<Uint8Array | undefined>((res) => {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    c.getContext('2d')!.drawImage(view2d, 0, 0, 512, 512);
    c.toBlob((b) => (b ? b.arrayBuffer().then((x) => res(new Uint8Array(x))) : res(undefined)), 'image/png');
  });
  const bed = printer().bed;
  const zip = buildThreeMf(model, {
    name: S.name,
    slotForColor: spools().map((_, i) => i + 1),
    bedCenter: [bed.x / 2, bed.y / 2],
    thumbnailPng: thumb,
    description: `${mold().brand} ${mold().name} (${S.shoulder === 'chamfer' ? 'print-safe shoulder' : 'exact mold, needs supports'}). Slots: ${spools().map((s, i) => `${i + 1}=${spoolLabel(s)}`).join(', ')}. Print top-face-down, no supports.`,
  });
  download(`${fileSafe(S.name)}.3mf`, zip, 'model/3mf');
  toast(`Exported ${model.parts.length} parts. Open it in Bambu Studio.`);
}

async function exportStl(): Promise<void> {
  const model = fullModel();
  const files: Record<string, Uint8Array> = {};
  model.parts.forEach((p, i) => {
    const slot = p.colorIndex + 1;
    files[`${String(i + 1).padStart(2, '0')}_slot${slot}_${fileSafe(p.name)}.stl`] = meshToStl(p.mesh, p.name);
  });
  files['PRINT_GUIDE.md'] = strToU8(guideMarkdown(guideInput()));
  download(`${fileSafe(S.name)}_stl.zip`, zipSync(files, { level: 6 }), 'application/zip');
}

// ---------------------------------------------------------------- boot

(async () => {
  if (S.imageUrl) {
    try { image = await loadImage(S.imageUrl); } catch { image = null; }
  }
  setView(view);
  setTab('disc');
  compute();
})();

if ('serviceWorker' in navigator && location.protocol !== 'file:' && !location.hostname.match(/^(localhost|127\.)/)) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
