// ============================================================
// js/math/photonic.js — photonic quasicrystal interference patterns
// ------------------------------------------------------------
// Port of Quasicrystal/Photonic: the field of N interfering plane waves
//     ψ(r) = Σ_j exp(i (k_j·r + φ_j)),   I = |ψ|²
// photonic_Pattern*.py (2D, N-fold) and
// photonic_Photonic_Quasicrystal_3d_isosurf.py (3D, the 12 icosahedron
// vertices). The k_j are the E∥ star of the same lattice embedding the
// tilings use, so the two phason controls mean the same thing here:
//   phason shift s : φ_j = 2π s·h_j          (h_j = E⊥ star)
//   phason strain M: k_j = 2π (e_j + Mᵀ h_j)
// A phonon shift (ordinary translation) would only move the pattern.
// ============================================================

import { icosahedralStar } from './stars.js';

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** Planar N-wave star at angles 2πj/N + its conjugate star (multiplier k). */
export function photonicStar(N, rotation = 0) {
  let k = 2;
  while (k < N && (gcd(k, N) !== 1 || k === N - 1)) k++;
  if (k >= N) k = 1; // N ≤ 4: no conjugate star; phason controls do nothing.
  const par = [], perp = [];
  for (let j = 0; j < N; j++) {
    const t = (2 * Math.PI * j) / N;
    par.push([Math.cos(t + rotation), Math.sin(t + rotation)]);
    perp.push(k === 1 ? [0, 0] : [Math.cos(k * t), Math.sin(k * t)]);
  }
  return { d: 2, N, par, perp, k };
}

/** The 12 icosahedral waves: ± each of the 6 star vectors. */
export function icosahedralWaves(set = 'ico12') {
  const st = icosahedralStar();
  if (set === 'cubic6') {
    const par = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1]];
    return { d: 3, N: 6, par, perp: par.map(() => [0, 0, 0]) };
  }
  if (set === 'ico6') return st;
  const neg = (v) => v.map((x) => -x);
  return { d: 3, N: 12, par: [...st.par, ...st.par.map(neg)], perp: [...st.perp, ...st.perp.map(neg)] };
}

/** Wave vectors and phases from a star, shift s and strain M (dp×d). */
export function waves(star, shift, strain) {
  const { d, N } = star;
  const out = [];
  for (let j = 0; j < N; j++) {
    const k = star.par[j].slice();
    const h = star.perp[j];
    if (strain) for (let a = 0; a < d; a++) for (let b = 0; b < h.length; b++) k[a] += strain[b][a] * h[b];
    let ph = 0;
    if (shift) for (let b = 0; b < h.length; b++) ph += shift[b] * h[b];
    out.push({ k: k.map((x) => 2 * Math.PI * x), phi: 2 * Math.PI * ph });
  }
  return out;
}

/**
 * Sample a field on a regular grid over [-L, L]^d (L in wavelengths).
 * Separable: exp(i k·r) = Π_a exp(i k_a r_a), so no trig per sample.
 * quantity: 'intensity' |ψ|² | 'real' Re ψ | 'amplitude' |ψ|
 * @returns Float32Array of res^d values, x fastest.
 */
export function sampleField(ws, d, res, L, quantity = 'intensity') {
  const coords = Array.from({ length: res }, (_, i) => -L + (2 * L * i) / (res - 1));
  // Per wave, per axis: cos/sin tables.
  const tabs = ws.map((w) => {
    const ax = [];
    for (let a = 0; a < d; a++) {
      const c = new Float64Array(res), s = new Float64Array(res);
      for (let i = 0; i < res; i++) { const t = w.k[a] * coords[i]; c[i] = Math.cos(t); s[i] = Math.sin(t); }
      ax.push([c, s]);
    }
    return { ax, pc: Math.cos(w.phi), ps: Math.sin(w.phi) };
  });
  const total = res ** d;
  const out = new Float32Array(total);
  const re = new Float64Array(total), im = new Float64Array(total);
  for (const t of tabs) {
    const [cx, sx] = t.ax[0], [cy, sy] = t.ax[1];
    if (d === 2) {
      for (let y = 0; y < res; y++) {
        // (pc + i ps)(cy + i sy) once per row
        const ar = t.pc * cy[y] - t.ps * sy[y], ai = t.pc * sy[y] + t.ps * cy[y];
        const row = y * res;
        for (let x = 0; x < res; x++) {
          re[row + x] += ar * cx[x] - ai * sx[x];
          im[row + x] += ar * sx[x] + ai * cx[x];
        }
      }
    } else {
      const [cz, sz] = t.ax[2];
      for (let z = 0; z < res; z++) {
        const br = t.pc * cz[z] - t.ps * sz[z], bi = t.pc * sz[z] + t.ps * cz[z];
        for (let y = 0; y < res; y++) {
          const ar = br * cy[y] - bi * sy[y], ai = br * sy[y] + bi * cy[y];
          const row = (z * res + y) * res;
          for (let x = 0; x < res; x++) {
            re[row + x] += ar * cx[x] - ai * sx[x];
            im[row + x] += ar * sx[x] + ai * cx[x];
          }
        }
      }
    }
  }
  for (let i = 0; i < total; i++) {
    const p = re[i] * re[i] + im[i] * im[i];
    out[i] = quantity === 'real' ? re[i] : quantity === 'amplitude' ? Math.sqrt(p) : p;
  }
  return out;
}

export function minmax(a) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < a.length; i++) { const v = a[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  return [lo, hi];
}
