// ============================================================
// js/math/stars.js — the lattice embeddings Z^N → E∥ ⊕ E⊥
// ------------------------------------------------------------
// Every tiling here is a cut through a periodic hypercubic lattice Z^N.
// A "star" is the pair of projections of the N unit vectors e_j:
//   par[j]  — e_j projected into physical space E∥ (the tile edges)
//   perp[j] — e_j projected into (part of) perpendicular space E⊥
//
// 2D, N grids: the planar N-fold star and its Galois-conjugate star.
// 3D, icosahedral: the 6D → 3D embedding used by the DMS project
// (DMSAnalysis/ts_quasi.py Projection6d; m6d · mmm, Elser → Cahn).
// ============================================================

export const TAU = 0.5 + 0.5 * Math.sqrt(5);

/** Angles of the planar star. Odd N: 2πj/N. Even N: πj/N (else e_j ∥ -e_{j+N/2}). */
export function starAngles(N) {
  const step = N % 2 ? (2 * Math.PI) / N : Math.PI / N;
  return Array.from({ length: N }, (_, j) => j * step);
}

/**
 * Multiplier k of the perpendicular star: e_j⊥ = (cos kθ_j, sin kθ_j).
 * N=5 → 2 (Penrose), N=4 → 3 (Ammann–Beenker), N=6 → 5 (12-fold).
 * For N > 5 (odd) or N > 6 (even) E⊥ has more than two dimensions and this
 * is only its first plane — enough to show the window, not to define it.
 */
export function perpMultiplier(N) { return N % 2 ? 2 : N - 1; }

/** Planar N-fold star with unit edges. */
export function planarStar(N) {
  const th = starAngles(N), k = perpMultiplier(N);
  return {
    d: 2, N,
    par: th.map((t) => [Math.cos(t), Math.sin(t)]),
    perp: th.map((t) => [Math.cos(k * t), Math.sin(k * t)]),
  };
}

// --- icosahedral (DMS) ---------------------------------------------------
const CONST = 1.0 / Math.sqrt(2.0 * (2.0 + TAU));
const MMM = [
  [1, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 1],
  [0, 0, 0, 0, 1, 0],
  [0, 0, 1, 0, 0, 0],
  [0, 0, 0, -1, 0, 0],
];
const M6D = [
  [1, TAU, 0, -1, TAU, 0],
  [TAU, 0, 1, TAU, 0, -1],
  [0, 1, TAU, 0, -1, TAU],
  [-TAU, 1, 0, TAU, 1, 0],
  [1, 0, -TAU, 1, 0, TAU],
  [0, -TAU, 1, 0, TAU, 1],
].map((r) => r.map((v) => v * CONST));

/** The 6×6 orthonormal matrix m6d·mmm (rows 0-2 → E∥, rows 3-5 → E⊥). */
export const M6 = M6D.map((row) => {
  const out = new Array(6).fill(0);
  for (let j = 0; j < 6; j++) for (let k = 0; k < 6; k++) out[j] += row[k] * MMM[k][j];
  return out;
});

/**
 * Icosahedral star: the columns of M6, rescaled so tile edges have unit
 * length (each column half lies at |·| = 1/√2 in the orthonormal matrix).
 */
export function icosahedralStar() {
  const s = Math.SQRT2;
  const par = [], perp = [];
  for (let j = 0; j < 6; j++) {
    par.push([M6[0][j] * s, M6[1][j] * s, M6[2][j] * s]);
    perp.push([M6[3][j] * s, M6[4][j] * s, M6[5][j] * s]);
  }
  return { d: 3, N: 6, par, perp };
}

/** Unit symmetry axes of the icosahedral star, for slab cuts. */
export function icosahedralAxes() {
  const { par } = icosahedralStar();
  const n = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
  const sum = (a, b, c) => a.map((x, i) => x + b[i] + (c ? c[i] : 0));
  // Find a pair and a triple of star vectors at the right mutual angles.
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  let two = null, three = null;
  for (let i = 0; i < 6 && !two; i++) for (let j = i + 1; j < 6; j++) {
    const c = dot(par[i], par[j]);
    if (Math.abs(c - 1 / Math.sqrt(5)) < 1e-9) { two = n(sum(par[i], par[j])); break; }
    if (Math.abs(c + 1 / Math.sqrt(5)) < 1e-9) { two = n(sum(par[i], par[j].map((x) => -x))); break; }
  }
  // A threefold axis: sum of three mutually adjacent vertices (pairwise dot +1/√5).
  const sgn = [1, -1];
  outer: for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) for (let k = j + 1; k < 6; k++)
    for (const sj of sgn) for (const sk of sgn) {
      const a = par[i], b = par[j].map((x) => x * sj), c = par[k].map((x) => x * sk);
      const t = 1 / Math.sqrt(5);
      if ([dot(a, b), dot(b, c), dot(a, c)].every((v) => Math.abs(v - t) < 1e-9)) {
        three = n(sum(a, b, c)); break outer;
      }
    }
  return { five: n(par[0]), three, two };
}

/** Project an integer N-vector with a star: [Σ n_j par_j, Σ n_j perp_j]. */
export function project(star, n) {
  const d = star.d, dp = star.perp[0].length;
  const par = new Array(d).fill(0), perp = new Array(dp).fill(0);
  for (let j = 0; j < star.N; j++) {
    if (!n[j]) continue;
    for (let a = 0; a < d; a++) par[a] += n[j] * star.par[j][a];
    for (let a = 0; a < dp; a++) perp[a] += n[j] * star.perp[j][a];
  }
  return { par, perp };
}
