// ============================================================
// js/math/zonotope.js — the cut-and-project acceptance window
// ------------------------------------------------------------
// The canonical window is the projection of the unit hypercube into E⊥:
//   W = c + { Σ u_j h_j : u_j ∈ [0,1] }
// a zonotope (zonogon in 2D, zonohedron in 3D — the decagon for the
// Penrose plane, the octagon for Ammann–Beenker, the rhombic
// triacontahedron for the icosahedral 6D → 3D cut).
// A zonotope's facet normals are the perpendiculars of its generators
// (2D) or the cross products of generator pairs (3D), so membership is a
// short list of slab tests.
// ============================================================

const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Build a zonotope from generators h (2D or 3D vectors) and offset c. */
export function zonotope(h, c) {
  const d = h[0].length;
  const centre = c.map((x, a) => x + 0.5 * h.reduce((s, v) => s + v[a], 0));
  const normals = [];
  if (d === 1) normals.push([1]);
  else if (d === 2) {
    for (const v of h) {
      const n = [-v[1], v[0]], l = Math.hypot(...n);
      if (l > 1e-12) normals.push(n.map((x) => x / l));
    }
  } else {
    for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) {
      const n = cross(h[i], h[j]), l = Math.hypot(...n);
      if (l > 1e-9) normals.push(n.map((x) => x / l));
    }
  }
  const half = normals.map((n) => 0.5 * h.reduce((s, v) => s + Math.abs(dot(n, v)), 0));
  return { d, h, c, centre, normals, half };
}

/** Is x inside the window? scale shrinks/grows the window about its centre. */
export function inside(z, x, scale = 1, eps = 1e-9) {
  const { centre, normals, half } = z;
  for (let k = 0; k < normals.length; k++) {
    let s = 0;
    const n = normals[k];
    for (let a = 0; a < n.length; a++) s += n[a] * (x[a] - centre[a]);
    if (Math.abs(s) > half[k] * scale + eps) return false;
  }
  return true;
}

/** Convex polygon (counter-clockwise) of a 2D zonotope. */
export function zonogonPolygon(z) {
  // Sort the generators by angle in a half-plane, then walk them twice.
  const g = z.h.map((v) => (v[1] < 0 || (v[1] === 0 && v[0] < 0) ? [-v[0], -v[1]] : v.slice()))
    .filter((v) => Math.hypot(...v) > 1e-12)
    .sort((a, b) => Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
  const half = g.reduce((s, v) => [s[0] + v[0] / 2, s[1] + v[1] / 2], [0, 0]);
  let p = [z.centre[0] + half[0], z.centre[1] + half[1]];
  // Start at the vertex reached by +½Σg and walk -g then +g: an anticlockwise loop.
  const pts = [];
  for (const v of g) { pts.push(p); p = [p[0] - v[0], p[1] - v[1]]; }
  for (const v of g) { pts.push(p); p = [p[0] + v[0], p[1] + v[1]]; }
  return pts;
}

/** Faces (parallelograms) of a 3D zonohedron whose generators are in general position. */
export function zonohedronFaces(z) {
  const faces = [];
  const h = z.h;
  for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) {
    const n = cross(h[i], h[j]);
    if (Math.hypot(...n) < 1e-9) continue;
    for (const sg of [1, -1]) {
      const c = z.centre.slice();
      for (let k = 0; k < h.length; k++) {
        if (k === i || k === j) continue;
        const s = Math.sign(dot(n, h[k])) * sg * 0.5;
        for (let a = 0; a < 3; a++) c[a] += s * h[k][a];
      }
      const hi = h[i].map((x) => x / 2), hj = h[j].map((x) => x / 2);
      faces.push([
        c.map((x, a) => x - hi[a] - hj[a]), c.map((x, a) => x + hi[a] - hj[a]),
        c.map((x, a) => x + hi[a] + hj[a]), c.map((x, a) => x - hi[a] + hj[a]),
      ]);
    }
  }
  return faces;
}
