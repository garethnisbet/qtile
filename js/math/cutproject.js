// ============================================================
// js/math/cutproject.js — strict cut-and-project (window method)
// ------------------------------------------------------------
// The DMS way: enumerate integer indices n ∈ Z^N, project each with the
// star into E∥ (position) and E⊥ (phason coordinate), and keep n when its
// phason coordinate lies in the acceptance window W:
//     π⊥(n) − M·π∥(n) ∈ W,     |π∥(n)| ≤ radius
// M is the phason strain (a tilt of the cut). Edges join accepted points
// that differ by one unit vector e_j.
// ============================================================

import { inside } from './zonotope.js';

/**
 * @param {object} o
 *   star    { d, N, par, perp }   (perp may have more dims than d)
 *   window  zonotope from zonotope.js, or { sphere: radius, centre }
 *   scale   window scale factor (1 = canonical)
 *   radius  E∥ radius to keep
 *   strain  optional M, rows = perp dims, cols = d
 *   rho     optional bound on |n| (default from the star's metric)
 *   metric  optional s with |par|²+|perp|² ≥ s|n|² (default |par_0|²+|perp_0|²)
 *   offset  optional site offset o (length N): the sites are n + o (e.g. ½(1,…,1)
 *           for body centres); each point then carries site = n + o
 *   parity  optional 0 / 1: keep only n with Σn ≡ parity (mod 2), as for the
 *           two node classes of the F-type (face-centred) 6D lattice
 * @returns {{ points: Array<{n, par, perp}>, edges: Array<[i,j,axis]> }}
 */
export function cutProject(o) {
  const { star, window: W, radius } = o;
  const scale = o.scale ?? 1;
  const { N, d } = star;
  const dp = star.perp[0].length;
  const M = o.strain;
  // Bound on |n|: the star's metric G = Σ (par par + perp perp) per axis.
  // For a combined orthogonal embedding |par|² + |perp|² = s|n|² with
  // s = |par_j|² + |perp_j|² (all j alike here).
  // When the embedding is not orthogonal pass o.metric = the smallest
  // eigenvalue of G_par + G_perp (2.5 for the layered Penrose lift).
  const s = o.metric ?? (star.par[0].reduce((a, x) => a + x * x, 0) + star.perp[0].reduce((a, x) => a + x * x, 0));
  let wr;
  if (W.sphere !== undefined) wr = W.sphere * scale + Math.hypot(...W.centre);
  else wr = Math.hypot(...W.centre) + scale * 0.5 * W.h.reduce((a, v) => a + Math.hypot(...v), 0);
  const strainGrow = M ? 1 + Math.max(...M.map((r) => Math.hypot(...r))) : 1;
  const off = o.offset || null;
  const offLen = off ? Math.hypot(...off) : 0;
  const rho = o.rho ?? offLen + Math.sqrt((radius * radius + (wr * strainGrow + radius * (strainGrow - 1)) ** 2) / s) + 1e-6;
  const R = Math.floor(rho);
  const rho2 = rho * rho;

  const points = [];
  const n = new Int32Array(N);
  const par = new Float64Array(d), perp = new Float64Array(dp);
  if (off) for (let j = 0; j < N; j++) {
    for (let a = 0; a < d; a++) par[a] += off[j] * star.par[j][a];
    for (let a = 0; a < dp; a++) perp[a] += off[j] * star.perp[j][a];
  }
  const parity = o.parity;
  const r2 = radius * radius;
  const test = new Float64Array(dp);
  const accept = () => {
    let p2 = 0;
    for (let a = 0; a < d; a++) p2 += par[a] * par[a];
    if (p2 > r2) return;
    if (parity !== undefined) {
      let t = 0;
      for (let j = 0; j < N; j++) t += n[j];
      if ((t & 1) !== parity) return;
    }
    for (let a = 0; a < dp; a++) {
      let t = perp[a];
      if (M) for (let b = 0; b < d; b++) t -= M[a][b] * par[b];
      test[a] = t;
    }
    let ok;
    if (W.sphere !== undefined) {
      let q = 0;
      for (let a = 0; a < dp; a++) q += (test[a] - W.centre[a]) ** 2;
      ok = q <= (W.sphere * scale) ** 2;
    } else ok = inside(W, test, scale);
    if (ok) {
      const nn = Array.from(n);
      points.push({ n: nn, site: off ? nn.map((v, j) => v + off[j]) : nn, par: Array.from(par), perp: Array.from(perp) });
    }
  };
  const rec = (j, norm2) => {
    if (j === N) { accept(); return; }
    const pj = star.par[j], qj = star.perp[j];
    for (let v = -R; v <= R; v++) {
      const nn = norm2 + v * v;
      if (nn > rho2) continue;
      n[j] = v;
      for (let a = 0; a < d; a++) par[a] += v * pj[a];
      for (let a = 0; a < dp; a++) perp[a] += v * qj[a];
      rec(j + 1, nn);
      for (let a = 0; a < d; a++) par[a] -= v * pj[a];
      for (let a = 0; a < dp; a++) perp[a] -= v * qj[a];
    }
    n[j] = 0;
  };
  rec(0, 0);

  const idx = new Map(points.map((p, i) => [p.n.join(','), i]));
  const edges = [];
  points.forEach((p, i) => {
    for (let j = 0; j < N; j++) {
      const k = p.n.slice(); k[j] += 1;
      const t = idx.get(k.join(','));
      if (t !== undefined) edges.push([i, t, j]);
    }
  });
  return { points, edges, rho };
}

/** Penrose (N=5) perpendicular star lifted to 3D: (h_j, 1) adds the Σn layer axis. */
export function liftPerpWithLayer(star) {
  return { ...star, perp: star.perp.map((h) => [...h, 1]) };
}
