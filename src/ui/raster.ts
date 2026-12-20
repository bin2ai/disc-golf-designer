// Browser-side rasterizers that feed the pure pipeline: the circle-cropped photo /
// AI image, and the built-in text badge generator.

import type { Raster } from '../core/quantize';

export interface Crop {
  zoom: number; // 1 = image's short side spans the circle
  panX: number; // fraction of the circle diameter
  panY: number;
  rotate: number; // degrees
}

export const DEFAULT_CROP: Crop = { zoom: 1, panX: 0, panY: 0, rotate: 0 };

function ctx2d(n: number): { c: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const c = document.createElement('canvas');
  c.width = n;
  c.height = n;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  return { c, g };
}

/**
 * Draw `img` into an n x n raster. `circlePx` is the art circle diameter in pixels
 * (the grid has a small border around it).
 */
export function cropRaster(img: CanvasImageSource & { width: number; height: number }, n: number, circlePx: number, crop: Crop, smooth = false): Raster {
  const { g } = ctx2d(n);
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  const iw = (img as HTMLImageElement).naturalWidth || img.width;
  const ih = (img as HTMLImageElement).naturalHeight || img.height;
  const scale = (crop.zoom * circlePx) / Math.min(iw, ih);
  g.translate(n / 2 + crop.panX * circlePx, n / 2 + crop.panY * circlePx);
  g.rotate((crop.rotate * Math.PI) / 180);
  g.scale(scale, scale);
  if (smooth) g.filter = 'blur(0.4px)';
  g.drawImage(img, -iw / 2, -ih / 2);
  const d = g.getImageData(0, 0, n, n);
  return { width: n, height: n, data: d.data };
}

export interface TextArt {
  main: string;
  top: string;
  bottom: string;
  ring: boolean;
  font: string;
}

export const DEFAULT_TEXT: TextArt = { main: 'ACE', top: 'DISC GOLF DESIGNER', bottom: '★ 2026 ★', ring: true, font: 'Impact, Haettenschweiler, "Arial Black", sans-serif' };

/** Draw `text` along a circle of radius r, centered on angle `mid` (canvas radians).
 * Upper half reads clockwise; lower half reads counter-clockwise so it stays upright. */
function arcTextAt(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, r: number, size: number, mid: number, font: string, spacing = 1.08, outward?: boolean): void {
  if (!text) return;
  // top = letter tops face the edge (reads clockwise); otherwise bottoms face the edge.
  const top = outward ?? Math.sin(mid) <= 0;
  g.font = `bold ${size}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const chars = [...text];
  const widths = chars.map((ch) => g.measureText(ch).width * spacing);
  const total = widths.reduce((a, b) => a + b, 0);
  let ang = mid + (top ? -1 : 1) * (total / r) / 2;
  for (let i = 0; i < chars.length; i++) {
    const a = ang + (top ? 1 : -1) * (widths[i] / r) / 2;
    g.save();
    g.translate(cx + r * Math.cos(a), cy + r * Math.sin(a));
    g.rotate(a + (top ? Math.PI / 2 : -Math.PI / 2));
    g.fillText(chars[i], 0, 0);
    g.restore();
    ang += (top ? 1 : -1) * (widths[i] / r);
  }
}

function arcText(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, r: number, size: number, top: boolean, font: string): void {
  arcTextAt(g, text, cx, cy, r, size, top ? -Math.PI / 2 : Math.PI / 2, font);
}

export const RIM_FONT = '"Arial Black", "Helvetica Neue", Arial, "DejaVu Sans", sans-serif';
const RIM_SPACING = 1.14; // a little extra tracking keeps small letters from merging

/** Angle (radians) that `text` spans on a circle of radius r at font size `size`. */
export function arcTextSpan(text: string, r: number, size: number, font = RIM_FONT): number {
  const { g } = ctx2d(4);
  g.font = `bold ${size}px ${font}`;
  let w = 0;
  for (const ch of text) w += g.measureText(ch).width * RIM_SPACING;
  return w / r;
}

/** 1 = ink: `text` curved along radius r around angle `mid`, in an n x n grid.
 * `outward`: true = letter tops toward the edge, false = bottoms toward the edge,
 * undefined = whichever reads upright there. */
export function arcTextMask(n: number, r: number, size: number, mid: number, text: string, font = RIM_FONT, outward?: boolean): Uint8Array {
  const { g } = ctx2d(n);
  g.fillStyle = '#000';
  arcTextAt(g, text, n / 2, n / 2, r, size, mid, font, RIM_SPACING, outward);
  const d = g.getImageData(0, 0, n, n).data;
  const m = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) m[i] = d[i * 4 + 3] >= 128 ? 1 : 0;
  return m;
}

/** Badge artwork drawn directly in filament colors (so quantization is exact). */
export function textRaster(n: number, circlePx: number, t: TextArt, colors: string[]): Raster {
  const { c, g } = ctx2d(n);
  const cx = n / 2, cy = n / 2, R = circlePx / 2;
  const c1 = colors[1] ?? '#000000';
  const c2 = colors[2] ?? c1;
  const c3 = colors[3] ?? c2;
  if (t.ring) {
    g.lineWidth = R * 0.05;
    g.strokeStyle = c2;
    g.beginPath();
    g.arc(cx, cy, R * 0.95, 0, Math.PI * 2);
    g.stroke();
    if (t.top || t.bottom) {
      g.lineWidth = R * 0.025;
      g.beginPath();
      g.arc(cx, cy, R * 0.68, 0, Math.PI * 2);
      g.stroke();
    }
  }
  g.fillStyle = c3;
  const ringText = R * 0.815;
  const ringSize = R * 0.13;
  arcText(g, t.top, cx, cy, ringText, ringSize, true, t.font);
  arcText(g, t.bottom, cx, cy, ringText, ringSize, false, t.font);
  if (t.main) {
    g.fillStyle = c1;
    const maxW = (t.top || t.bottom ? R * 1.15 : R * 1.6);
    let size = R * 0.6;
    g.font = `bold ${size}px ${t.font}`;
    const w = g.measureText(t.main).width;
    if (w > maxW) size *= maxW / w;
    g.font = `bold ${size}px ${t.font}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t.main, cx, cy + size * 0.04);
  }
  const d = g.getImageData(0, 0, n, n);
  void c;
  return { width: n, height: n, data: d.data };
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image();
    im.crossOrigin = 'anonymous';
    im.onload = () => res(im);
    im.onerror = () => rej(new Error('Could not load that image.'));
    im.src = src;
  });
}

export function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}
