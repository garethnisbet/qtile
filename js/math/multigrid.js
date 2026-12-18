// ============================================================
// js/math/multigrid.js — de Bruijn's dual (multigrid) method
// ------------------------------------------------------------
// For N families of parallel grid lines (2D) or planes (3D)
//     { x : x·g_j = n + γ_j },  n ∈ Z,
// every point where d of them cross becomes one tile: a rhombus (d=2)
// or a rhombohedron (d=3). Its corners are the integer lattice points
//     K_m = ⌈P·g_m − γ_m⌉   (m not crossing at P)
//     K_s ∈ {n_s, n_s + 1}  (the d families crossing at P)
// projected into E∥ with the edge star e_j. This is exactly the
// cut-and-project construction: every K lands in the window
//     π⊥(K) ∈ −Σ γ_j h_j + π⊥([0,1]^N)
// (de Bruijn 1981; for 3D, the Ammann–Kramer–Neri tiling).
//
// With g_j = e_j the tiling is the canonical one. Phason strain tilts the
// cut: g_j = e_j + Mᵀ h_j, a linear phason field.
// ============================================================

/** Inverse of a 2×2 or 3×3 matrix (rows), or null when singular. */
function inverse(m) {
  if (m.length === 2) {
    const [[a, b], [c, d]] = m, det = a * d - b * c;
    if (Math.abs(det) < 1e-9) return null;
    return [[d / det, -b / det], [-c / det, a / det]];
  }
  const [[a, b, c], [d, e, f], [g, h, i]] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-9) return null;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
}

function subsets(N, d) {
  const out = [];
  const rec = (start, cur) => {
    if (cur.length === d) { out.push(cur.slice()); return; }
    for (let i = start; i < N; i++) { cur.push(i); rec(i + 1, cur); cur.pop(); }
  };
  rec(0, []);
  return out;
}

/**
 * Generate tiles.
 * @param {object} o
 *   star   { d, N, par, perp }  edge star (par) and perpendicular star
 *   grids  optional grid normals g_j (default: star.par)
 *   gamma  offsets γ_j (length N)
 *   radius keep tiles whose centre is within this distance of the origin
 * @returns {{tiles: Array, R: number}}
 *   tile = { S: subset indices, K: Int32Array lift of corner 0,
 *            centre: [..], verts: [[..]] (2^d corners, binary order over S) }
 */
export function multigrid(o) {
  const { star, gamma, radius } = o;
  const { d, N } = star;
  const g = o.grids || star.par;
  const e = star.par;
  // Tile positions are ≈ (Σ e gᵀ) P; for a unit star that is (N/d) P.
  const spread = N / d;
  const gmax = Math.max(...g.map((v) => Math.hypot(...v)));
  const R = Math.ceil((radius / spread) * gmax) + 2;
  const tiles = [];
  const r2 = radius * radius;
  const K = new Int32Array(N);
  const corners = 1 << d;

  for (const S of subsets(N, d)) {
    const inv = inverse(S.map((s) => g[s]));
    if (!inv) continue;
    const inS = new Array(N).fill(false);
    S.forEach((s) => { inS[s] = true; });
    const n = new Array(d).fill(-R);
    // Iterate over the d-tuple of grid indices n ∈ [-R, R]^d.
    for (;;) {
      // P solves g_s · P = n_s + γ_s for s ∈ S.
      const rhs = S.map((s, a) => n[a] + gamma[s]);
      const P = inv.map((row) => row.reduce((acc, v, b) => acc + v * rhs[b], 0));
      const c = new Array(d).fill(0);
      for (let m = 0; m < N; m++) {
        if (inS[m]) continue;
        let t = -gamma[m];
        for (let a = 0; a < d; a++) t += P[a] * g[m][a];
        K[m] = Math.ceil(t);
      }
      S.forEach((s, a) => { K[s] = n[a]; });
      for (let m = 0; m < N; m++) {
        const w = K[m] + (inS[m] ? 0.5 : 0);
        for (let a = 0; a < d; a++) c[a] += w * e[m][a];
      }
      if (c.reduce((s, x) => s + x * x, 0) <= r2) {
        const base = new Array(d).fill(0);
        for (let m = 0; m < N; m++) for (let a = 0; a < d; a++) base[a] += K[m] * e[m][a];
        const verts = [];
        for (let b = 0; b < corners; b++) {
          const v = base.slice();
          S.forEach((s, a) => { if (b & (1 << a)) for (let q = 0; q < d; q++) v[q] += e[s][q]; });
          verts.push(v);
        }
        tiles.push({ S: S.slice(), K: Int32Array.from(K), centre: c, verts });
      }
      // next tuple
      let a = 0;
      while (a < d && ++n[a] > R) { n[a] = -R; a++; }
      if (a === d) break;
    }
  }
  return { tiles, R };
}

/** The 2^d lifted corners of a tile (integer N-vectors, binary order over S). */
export function tileLifts(tile) {
  const d = tile.S.length, out = [];
  for (let b = 0; b < 1 << d; b++) {
    const k = Array.from(tile.K);
    tile.S.forEach((s, a) => { if (b & (1 << a)) k[s] += 1; });
    out.push(k);
  }
  return out;
}

/** Unique vertices and edges of a tile set, keyed by their integer lifts. */
export function graphOf(tiles, star) {
  const vmap = new Map(), verts = [], edges = new Map();
  const key = (k) => k.join(',');
  const vid = (k, pos) => {
    const s = key(k);
    let i = vmap.get(s);
    if (i === undefined) { i = verts.length; vmap.set(s, i); verts.push({ k, pos }); }
    return i;
  };
  for (const t of tiles) {
    const lifts = tileLifts(t);
    const ids = lifts.map((k, b) => vid(k, t.verts[b]));
    const d = t.S.length;
    for (let b = 0; b < ids.length; b++) for (let a = 0; a < d; a++) {
      if (b & (1 << a)) continue;
      const i = ids[b], j = ids[b | (1 << a)];
      edges.set(i < j ? `${i}_${j}` : `${j}_${i}`, [i, j, t.S[a]]);
    }
  }
  return { verts, edges: [...edges.values()] };
}

/** Rhombus vertices in drawing order (corners 0,1,3,2 of the binary order). */
export function rhombusPolygon(tile) {
  const v = tile.verts;
  return [v[0], v[1], v[3], v[2]];
}

/** The six faces of a rhombohedron, as corner-index quads (binary order). */
export const RHOMBOHEDRON_FACES = [
  [0, 1, 3, 2], [4, 6, 7, 5], // a2 = 0 / 1
  [0, 4, 5, 1], [2, 3, 7, 6], // a1 = 0 / 1
  [0, 2, 6, 4], [1, 5, 7, 3], // a0 = 0 / 1
];
