// Triangle meshes: polygon extrusion (art parts) and revolution (disc body).
// Every mesh produced here is closed and edge-manifold so slicers accept it as-is.

import earcut from 'earcut';
import type { Pt } from './profile';

export interface Mesh {
  positions: number[]; // xyz triples, mm
  indices: number[]; // triangle vertex indices, CCW = outward
}

export type Ring2 = [number, number][];
export interface Polygon2 {
  outer: Ring2;
  holes: Ring2[];
}

function area2(r: Ring2): number {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const [x1, y1] = r[i];
    const [x2, y2] = r[(i + 1) % r.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

function oriented(r: Ring2, ccw: boolean): Ring2 {
  return (area2(r) > 0) === ccw ? r : [...r].reverse();
}

/** Append an extrusion of `poly` between z0 and z1 to `mesh`. */
export function extrudeInto(mesh: Mesh, poly: Polygon2, z0: number, z1: number): void {
  const outer = oriented(poly.outer, true);
  const holes = poly.holes.map((h) => oriented(h, false));
  const rings = [outer, ...holes];
  const flat: number[] = [];
  const holeIdx: number[] = [];
  for (const r of rings) {
    if (r !== outer) holeIdx.push(flat.length / 2);
    for (const [x, y] of r) flat.push(x, y);
  }
  const n = flat.length / 2;
  const tris = earcut(flat, holeIdx, 2);
  const base = mesh.positions.length / 3;
  for (let i = 0; i < n; i++) mesh.positions.push(flat[2 * i], flat[2 * i + 1], z0);
  for (let i = 0; i < n; i++) mesh.positions.push(flat[2 * i], flat[2 * i + 1], z1);
  // Earcut may drop collinear vertices, so the walls are built from the cap's own
  // boundary edges (used by exactly one triangle) rather than from the input rings.
  // That keeps caps and walls in perfect agreement: the part is always watertight.
  const directed = new Set<number>();
  const capEdges: [number, number][] = [];
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t], b = tris[t + 1], c = tris[t + 2];
    const ax = flat[2 * a], ay = flat[2 * a + 1];
    const cross = (flat[2 * b] - ax) * (flat[2 * c + 1] - ay) - (flat[2 * b + 1] - ay) * (flat[2 * c] - ax);
    if (cross === 0) continue; // degenerate sliver
    const [p, q, r] = cross > 0 ? [a, b, c] : [a, c, b]; // make CCW from above
    mesh.indices.push(base + n + p, base + n + q, base + n + r); // top (+z)
    mesh.indices.push(base + p, base + r, base + q); // bottom (-z)
    for (const [u, v] of [[p, q], [q, r], [r, p]]) {
      directed.add(u * n + v);
      capEdges.push([u, v]);
    }
  }
  for (const [u, v] of capEdges) {
    if (directed.has(v * n + u)) continue; // interior edge
    const a0 = base + u, b0 = base + v, a1 = base + n + u, b1 = base + n + v;
    mesh.indices.push(a0, b0, b1, a0, b1, a1); // outward: boundary runs CCW around material
  }
}

/**
 * Revolve a closed (r, z) profile around the z axis with `segments` slices.
 * Vertices with r = 0 are collapsed onto the axis (fans), keeping the mesh manifold.
 */
export function revolve(profile: Pt[], segments: number): Mesh {
  const mesh: Mesh = { positions: [], indices: [] };
  const ids: number[][] = []; // ids[i][k]
  for (const [r, z] of profile) {
    const row: number[] = [];
    if (r < 1e-9) {
      const id = mesh.positions.length / 3;
      mesh.positions.push(0, 0, z);
      for (let k = 0; k < segments; k++) row.push(id);
    } else {
      for (let k = 0; k < segments; k++) {
        const t = (2 * Math.PI * k) / segments;
        row.push(mesh.positions.length / 3);
        mesh.positions.push(r * Math.cos(t), r * Math.sin(t), z);
      }
    }
    ids.push(row);
  }
  const n = profile.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const pi = profile[i], pj = profile[j];
    if (pi[0] < 1e-9 && pj[0] < 1e-9) continue;
    for (let k = 0; k < segments; k++) {
      const k1 = (k + 1) % segments;
      const a = ids[i][k], b = ids[j][k], c = ids[j][k1], d = ids[i][k1];
      if (pi[0] < 1e-9) mesh.indices.push(a, b, c);
      else if (pj[0] < 1e-9) mesh.indices.push(a, b, d);
      else mesh.indices.push(a, b, c, a, c, d);
    }
  }
  if (signedVolume(mesh) < 0) flip(mesh);
  return mesh;
}

export function flip(mesh: Mesh): void {
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const tmp = mesh.indices[t + 1];
    mesh.indices[t + 1] = mesh.indices[t + 2];
    mesh.indices[t + 2] = tmp;
  }
}

export function signedVolume(mesh: Mesh): number {
  const P = mesh.positions;
  let v = 0;
  for (let t = 0; t < mesh.indices.length; t += 3) {
    const a = mesh.indices[t] * 3, b = mesh.indices[t + 1] * 3, c = mesh.indices[t + 2] * 3;
    v +=
      P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) -
      P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) +
      P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]);
  }
  return v / 6;
}

/** Edge-manifold check: every directed edge has exactly one opposite partner. */
export function manifoldReport(mesh: Mesh): { boundaryEdges: number; nonManifoldEdges: number } {
  const count = new Map<string, number>();
  const I = mesh.indices;
  for (let t = 0; t < I.length; t += 3) {
    for (let e = 0; e < 3; e++) {
      const a = I[t + e], b = I[t + ((e + 1) % 3)];
      const key = `${a},${b}`;
      count.set(key, (count.get(key) ?? 0) + 1);
    }
  }
  let boundary = 0, nonManifold = 0;
  for (const [key, c] of count) {
    const [a, b] = key.split(',');
    const opp = count.get(`${b},${a}`) ?? 0;
    if (c > 1) nonManifold++;
    else if (opp === 0) boundary++;
  }
  return { boundaryEdges: boundary, nonManifoldEdges: nonManifold };
}

export function bounds(mesh: Mesh): { min: [number, number, number]; max: [number, number, number] } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const P = mesh.positions;
  for (let i = 0; i < P.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      if (P[i + k] < min[k]) min[k] = P[i + k];
      if (P[i + k] > max[k]) max[k] = P[i + k];
    }
  }
  return { min, max };
}
