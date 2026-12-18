// ============================================================
// js/math/ftype.js — F-type (face-centred) icosahedral quasicrystal
// ------------------------------------------------------------
// i-AlPdMn and i-AlCuFe are F-type: their 6D lattice is face-centred
// hypercubic, i.e. D6 = { n ∈ Z⁶ : Σn even } in units of the primitive
// (P) lattice used by the tiling mode. Relative to D6 the special
// positions of the P cell fall into four classes:
//
//   n0   nodes          n,            Σn even   (the F lattice itself)
//   n1   nodes          n,            Σn odd    (e.g. (1,0,0,0,0,0))
//   bc0  body centres   n + ½(1,…,1), Σn even
//   bc1  body centres   n + ½(1,…,1), Σn odd    (e.g. ½(1,1,1,1,1,−1))
//
// Each class carries its own atomic surface (window) in E⊥, centred on
// the site. A site is kept when π⊥(site) − A·π∥(site) lies in its
// surface. Here every surface is a rhombic triacontahedron (or a sphere)
// scaled from the canonical P window. The defaults follow the
// Katz–Gratias pattern, with edges in the ratio τ³ : τ² : τ for
// n0 : n1 : bc1 and nothing at bc0. That is a simplification: the
// published models carve and shell these surfaces and assign chemistry
// (Al / Pd / Mn) to the pieces. Those details are not included here.
//
// The reciprocal lattice of D6 is Z⁶ ∪ (Z⁶ + ½(1,…,1)). The half-integer
// part gives the F-type superstructure reflections. In the doubled
// indexing these are the all-odd indices; the main reflections are the
// all-even ones.
// ============================================================

import { cutProject } from './cutproject.js';
import { zonotope } from './zonotope.js';
import { multigrid, tileLifts } from './multigrid.js';

export const TAU = (1 + Math.sqrt(5)) / 2;
export const F_CLASSES = ['n0', 'n1', 'bc0', 'bc1'];
export const F_DEFAULT_SCALES = { n0: TAU, n1: 1, bc0: 0, bc1: 1 / TAU };

// A cut through a symmetric point (e.g. all shifts zero) puts many sites
// exactly on a surface boundary. That is the singular case of the cut, and
// both members of a phason-flip pair get accepted. This tiny generic offset
// is added to the window centre so the cut is always regular.
export const GENERIC_SHIFT = [2.7e-6, -1.9e-6, 1.3e-6];

/** The canonical triacontahedron of the star, centred on `centre` (E⊥). */
export function centredWindow(star, centre) {
  const half = [0, 1, 2].map((a) => 0.5 * star.perp.reduce((s, h) => s + h[a], 0));
  return zonotope(star.perp, centre.map((x, a) => x - half[a]));
}

/**
 * Sites of the F-type model inside |π∥| ≤ radius.
 * @param o { star, centre, scales:{n0,n1,bc0,bc1}, shape:'tri'|'sphere',
 *            sphereR (radius at scale 1), wscale, radius, strain }
 * @returns { points:[{n, site, par, perp, cls}], edges:[[i,j,axis]], counts, W }
 */
export function fTypeSites(o) {
  const { star, scales, radius, strain } = o;
  const W = centredWindow(star, o.centre);
  const half = new Array(star.N).fill(0.5);
  const points = [];
  const counts = {};
  F_CLASSES.forEach((cls, ci) => {
    const s = (scales[cls] || 0) * (o.wscale ?? 1);
    counts[cls] = 0;
    if (s <= 0) return;
    const window = o.shape === 'sphere' ? { sphere: o.sphereR, centre: W.centre } : W;
    const cp = cutProject({
      star, window, scale: s, radius, strain,
      offset: ci >= 2 ? half : undefined,
      parity: ci % 2,
    });
    for (const q of cp.points) points.push({ ...q, cls });
    counts[cls] = cp.points.length;
  });
  // Edges join sites one unit vector apart (n0–n1 and bc0–bc1 pairs).
  const key = siteKey;
  const idx = new Map(points.map((p, i) => [key(p.site), i]));
  const edges = [];
  points.forEach((p, i) => {
    for (let j = 0; j < star.N; j++) {
      const k = p.site.slice(); k[j] += 1;
      const t = idx.get(key(k));
      if (t !== undefined) edges.push([i, t, j]);
    }
  });
  return { points, edges, counts, W };
}

// ------------------------------------------------------------ scaffold tilings
// The 6D inflation S scales E∥ by τ and E⊥ by −1/τ. Applying Sᵏ to a
// canonical P tiling gives a 3D Penrose tiling with edge τᵏ. Its corners
// are the sites m = SᵏK with π⊥(m) − c inside T/τᵏ, and they fall in these
// F classes:
//   k = 0  edge 1     n0, n1   (the P tiling itself)
//   k = 1  edge τ     n0, bc0
//   k = 2  edge τ²    n0, bc1
//   k = 3  edge τ³    n0, n1
// With the default surfaces (n0 τ, n1 1, bc1 1/τ, bc0 empty), every corner
// is an occupied site for k = 0, 2 and 3. For k = 1 the corners on bc0 are
// not, because bc0 is empty.

/** The 6×6 inflation matrix S in the star's basis (entries ±½). */
export function inflationMatrix(star) {
  const dot = (a, b) => a.reduce((t, x, k) => t + x * b[k], 0);
  return star.par.map((_, i) => star.par.map((__, j) =>
    Math.round(((TAU * dot(star.par[i], star.par[j]) - dot(star.perp[i], star.perp[j]) / TAU) / 2) * 2) / 2));
}

const matVec = (M, v) => M.map((r) => r.reduce((t, x, j) => t + x * v[j], 0));
const matMul = (A, B) => A.map((r) => B[0].map((_, j) => r.reduce((t, x, k) => t + x * B[k][j], 0)));

/**
 * Tiles of the τᵏ-inflated canonical tiling whose corners sit on F sites.
 * @param o { star, centre (F window centre in E⊥), radius, strain (A, real space), k (0–3), exact }
 *   Only cells with every corner inside the radius are returned.
 * @returns { tiles:[{ S, centre, verts, sites }], Sk, edge }
 *   verts are E∥ positions (edge τᵏ) and sites the 6D points SᵏK.
 */
export function scaffoldTiling(o) {
  const { star, centre, radius } = o;
  const k = o.k ?? 2;
  const f = TAU ** k;
  const S = inflationMatrix(star);
  let Sk = star.par.map((_, i) => star.par.map((__, j) => (i === j ? 1 : 0)));
  for (let i = 0; i < k; i++) Sk = matMul(Sk, S);
  // Preimage tiling: canonical window centred at (−τ)ᵏ·c. With Σ h hᵀ = 2I,
  // the multigrid offsets γ_j = −(v·h_j)/2 put −Σγ h at v = (−τ)ᵏc − ½Σh.
  // A tiny offset keeps the multigrid regular when c is a symmetric point.
  const sgn = k % 2 ? -1 : 1;
  const half = [0, 1, 2].map((a) => 0.5 * star.perp.reduce((t, h) => t + h[a], 0));
  const v = centre.map((x, a) => sgn * f * x - half[a]);
  // o.exact: the caller's centre is already generic (see GENERIC_SHIFT),
  // so atoms and tiles resolve boundary sites the same way.
  const tiny = o.exact ? [0, 0, 0, 0, 0, 0] : [3.1e-7, -1.7e-7, 2.3e-7, -0.9e-7, 1.3e-7, -2.9e-7];
  const gamma = star.perp.map((h, j) => -(v[0] * h[0] + v[1] * h[1] + v[2] * h[2]) / 2 + tiny[j]);
  // E∥ grows by τᵏ and E⊥ by (−1/τ)ᵏ, so the preimage strain is (−1)ᵏ τ²ᵏ A.
  const A = o.strain ? o.strain.map((r) => r.map((x) => x * sgn * f * f)) : null;
  const grids = A ? star.par.map((e, j) => [0, 1, 2].map((b) => e[b] + A[0][b] * star.perp[j][0] + A[1][b] * star.perp[j][1] + A[2][b] * star.perp[j][2])) : null;
  const pre = multigrid({ star, grids, gamma, radius: radius / f + 1.5 }).tiles;
  const tiles = [];
  for (const t of pre) {
    const c = t.centre.map((x) => x * f);
    const verts = t.verts.map((q) => q.map((x) => x * f));
    // Whole cells only: every corner inside the radius, where the atoms are.
    if (verts.some((q) => Math.hypot(...q) > radius + 1e-9)) continue;
    tiles.push({
      S: t.S,
      centre: c,
      verts,
      sites: tileLifts(t).map((K) => matVec(Sk, K)),
    });
  }
  return { tiles, Sk, edge: f };
}

/** The τ² scaffold (corners on n0 and bc1). */
export const scaffoldTau2 = (o) => scaffoldTiling({ ...o, k: 2 });

/**
 * Point-in-tiling test for scaffold cells: (x) => true when x lies in a
 * cell, faces and corners included. A spatial hash keeps it fast for
 * thousands of cells.
 */
export function cellLocator(tiles, eps = 1e-7) {
  const det = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
  const g = tiles.length ? Math.hypot(...tiles[0].verts[1].map((x, a) => x - tiles[0].verts[0][a])) : 1;
  const cellKey = (i, j, k) => `${i},${j},${k}`;
  const hash = new Map();
  const cells = tiles.map((t, ti) => {
    const o = t.verts[0];
    const [u, v, w] = [1, 2, 4].map((b) => t.verts[b].map((x, a) => x - o[a]));
    const D = det(u, v, w);
    const lo = [0, 1, 2].map((a) => Math.floor(Math.min(...t.verts.map((q) => q[a])) / g));
    const hi = [0, 1, 2].map((a) => Math.floor(Math.max(...t.verts.map((q) => q[a])) / g));
    for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) {
      const key = cellKey(i, j, k);
      if (!hash.has(key)) hash.set(key, []);
      hash.get(key).push(ti);
    }
    return { o, u, v, w, D };
  });
  const inCell = (c, x) => {
    const q = x.map((y, a) => y - c.o[a]);
    const s = det(q, c.v, c.w) / c.D, t = det(c.u, q, c.w) / c.D, r = det(c.u, c.v, q) / c.D;
    return s >= -eps && s <= 1 + eps && t >= -eps && t <= 1 + eps && r >= -eps && r <= 1 + eps;
  };
  return (x) => {
    const list = hash.get(cellKey(Math.floor(x[0] / g), Math.floor(x[1] / g), Math.floor(x[2] / g)));
    return !!list && list.some((ti) => inCell(cells[ti], x));
  };
}

/** Key for a 6D site with integer or half-integer coordinates. */
export const siteKey = (site) => site.map((x) => Math.round(2 * x)).join(',');
