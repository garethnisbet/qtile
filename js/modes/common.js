// Shared bits for the modes: palettes, seeded offsets, schema snippets.
import { COLORMAP_NAMES, cssColor, lut } from '../math/colormaps.js';

export const CLASSIC = ['#f2b134', '#2f6db5', '#d1495b', '#66a182', '#8e6c8a', '#edae49', '#00798c', '#a7c957'];

export const PALETTES = [['classic', 'classic'], ...COLORMAP_NAMES.map((n) => [n, n])];

/** n colours from a palette name ('classic' is categorical). */
export function paletteColors(name, n) {
  if (name === 'classic') return Array.from({ length: n }, (_, i) => CLASSIC[i % CLASSIC.length]);
  return Array.from({ length: n }, (_, i) => cssColor(name, n === 1 ? 0.6 : 0.15 + (0.75 * i) / (n - 1)));
}

/** RGB triple in [0,1] from a colormap at t. */
export function rgbOf(name, t) {
  const l = lut(name);
  const i = Math.max(0, Math.min(255, Math.round(t * 255)));
  return [l[3 * i] / 255, l[3 * i + 1] / 255, l[3 * i + 2] / 255];
}

export const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

/** Deterministic pseudo-random numbers in [-0.5, 0.5) (mulberry32). */
export function seeded(seed, n) {
  let a = (seed * 2654435761) >>> 0;
  const out = [];
  for (let i = 0; i < n; i++) {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    out.push(((t ^ (t >>> 14)) >>> 0) / 4294967296 - 0.5);
  }
  return out;
}

/** Grid offsets γ_j = jitter_j (zero-sum) − s·h_j + layer/N. */
export function gridOffsets(star, p) {
  const N = star.N;
  const r = seeded(p.seed, N);
  const mean = r.reduce((a, b) => a + b, 0) / N;
  const dp = star.perp[0].length;
  const s = [p.sx || 0, p.sy || 0, p.sz || 0].slice(0, dp);
  return r.map((v, j) => {
    let g = (v - mean) * p.jitter + (p.layer || 0) / N;
    for (let a = 0; a < dp; a++) g -= s[a] * star.perp[j][a];
    return g;
  });
}

/** Strain matrix from params e00..e22 (rows = perp dims, cols = par dims). */
export function strainMatrix(p, dp, d) {
  const M = [];
  let any = false;
  for (let a = 0; a < dp; a++) {
    const row = [];
    for (let b = 0; b < d; b++) { const v = p[`e${a}${b}`] || 0; row.push(v); if (v) any = true; }
    M.push(row);
  }
  return any ? M : null;
}

export function strainSchema(dp, d, range = 0.2, show) {
  const out = [];
  const ax = 'xyz';
  for (let a = 0; a < dp; a++) for (let b = 0; b < d; b++) {
    out.push({ key: `e${a}${b}`, type: 'range', label: `M ${ax[a]}⊥ ← ${ax[b]}∥`, min: -range, max: range, step: 0.001, value: 0, show });
  }
  return out;
}

export function bboxOf(points, pad = 0.05) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of points) {
    if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
    if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
  }
  if (!Number.isFinite(x0)) return [-1, -1, 1, 1];
  const w = x1 - x0 || 1, h = y1 - y0 || 1;
  return [x0 - w * pad, y0 - h * pad, x1 + w * pad, y1 + h * pad];
}
