// Exact pixel-boundary ("crack following") contour tracing.
//
// Loops run along pixel edges, so the region of one color shares its boundary exactly
// with its neighbors: the per-color parts tile the art layer with no gaps or overlaps.
// Diagonal-only contact is treated as NOT connected (4-connectivity) everywhere, by
// always taking the right-most turn at ambiguous corners.

export type Ring = [number, number][]; // grid coordinates (x right, y down), vertices on pixel corners

export interface GridPolygon {
  outer: Ring; // positive shoelace area in grid coords
  holes: Ring[]; // negative shoelace area
  /** True when this component touches the grid border (used for the background). */
  touchesBorder: boolean;
}

function ringArea(r: Ring): number {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const [x1, y1] = r[i];
    const [x2, y2] = r[(i + 1) % r.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

// Directions: 0:+x 1:+y 2:-x 3:-y (y down). Right turn = (d+1)%4 in y-down coords.
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];

/**
 * Trace all boundary loops of `mask` (1 = inside) and group them into polygons
 * (one per 4-connected component: an outer ring plus its holes).
 */
export function tracePolygons(mask: Uint8Array, w: number, h: number): GridPolygon[] {
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
  const W1 = w + 1;
  // Outgoing edges per vertex: bitmask of directions.
  const out = new Uint8Array(W1 * (h + 1));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      // Pixel boundary traversed TL->TR->BR->BL (material on the right in y-down coords).
      if (!inside(x, y - 1)) out[y * W1 + x] |= 1 << 0; // top: TL -> TR (+x)
      if (!inside(x + 1, y)) out[y * W1 + x + 1] |= 1 << 1; // right: TR -> BR (+y)
      if (!inside(x, y + 1)) out[(y + 1) * W1 + x + 1] |= 1 << 2; // bottom: BR -> BL (-x)
      if (!inside(x - 1, y)) out[(y + 1) * W1 + x] |= 1 << 3; // left: BL -> TL (-y)
    }
  }

  // Connected components (4-connectivity) to group loops.
  const comp = new Int32Array(w * h).fill(-1);
  const compTouches: boolean[] = [];
  let nComp = 0;
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (mask[s] !== 1 || comp[s] !== -1) continue;
    let touches = false;
    comp[s] = nComp;
    stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w, y = (i / w) | 0;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touches = true;
      const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
      for (const j of nb) if (j >= 0 && mask[j] === 1 && comp[j] === -1) { comp[j] = nComp; stack.push(j); }
    }
    compTouches.push(touches);
    nComp++;
  }

  const polys: GridPolygon[] = Array.from({ length: nComp }, (_, i) => ({
    outer: [] as Ring,
    holes: [] as Ring[],
    touchesBorder: compTouches[i],
  }));

  for (let v = 0; v < out.length; v++) {
    while (out[v]) {
      // Start a loop at the lowest set direction.
      let d = 0;
      while (!(out[v] & (1 << d))) d++;
      const sx = v % W1, sy = (v / W1) | 0;
      // Pixel on the right of the first edge identifies the component.
      const px = d === 0 ? sx : d === 1 ? sx - 1 : d === 2 ? sx - 1 : sx;
      const py = d === 0 ? sy : d === 1 ? sy : d === 2 ? sy - 1 : sy - 1;
      const cid = comp[py * w + px];

      const ring: Ring = [];
      let x = sx, y = sy;
      let prevDir = -1;
      for (;;) {
        const vi = y * W1 + x;
        // Choose outgoing: prefer right turn, then straight, then left.
        let nd = -1;
        if (prevDir < 0) nd = d;
        else {
          for (const cand of [(prevDir + 1) % 4, prevDir, (prevDir + 3) % 4]) {
            if (out[vi] & (1 << cand)) { nd = cand; break; }
          }
        }
        if (nd < 0) break; // should not happen for valid masks
        out[vi] &= ~(1 << nd);
        if (nd !== prevDir) ring.push([x, y]);
        x += DX[nd];
        y += DY[nd];
        prevDir = nd;
        if (x === sx && y === sy) {
          // Close: drop the start vertex if the loop continues straight through it.
          if (ring.length > 1 && nd === d) ring.shift();
          break;
        }
      }
      if (ring.length < 4) continue;
      const area = ringArea(ring);
      if (area > 0) polys[cid].outer = ring;
      else polys[cid].holes.push(ring);
    }
  }
  return polys.filter((p) => p.outer.length > 0);
}

export function ringSignedArea(r: Ring): number {
  return ringArea(r);
}
