// ============================================================
// js/math/colormaps.js — colour maps for the photonic intensity
// ------------------------------------------------------------
// Piecewise-linear approximations of the matplotlib maps the Photonic
// scripts used (hot, gist_heat, copper, inferno, OrRd …), sampled into a
// 256-entry RGB lookup table.
// ============================================================

const STOPS = {
  gray: ['#000000', '#ffffff'],
  hot: ['#0b0000', '#ff0000', '#ffff00', '#ffffff'],
  gist_heat: ['#000000', '#800000', '#ff8000', '#ffffff'],
  copper: ['#000000', '#ffc77f'],
  inferno: ['#000004', '#320a5e', '#781c6d', '#bc3754', '#ed6925', '#fbb61a', '#fcffa4'],
  magma: ['#000004', '#2c115f', '#721f81', '#b73779', '#f1605d', '#feb078', '#fcfdbf'],
  viridis: ['#440154', '#3b528b', '#21918c', '#5ec962', '#fde725'],
  OrRd: ['#fff7ec', '#fdd49e', '#fc8d59', '#d7301f', '#7f0000'],
  turbo: ['#30123b', '#4662d7', '#36aaf9', '#1ae4b6', '#72fe5e', '#c7ef34', '#faba39', '#f66b19', '#ca2a04', '#7a0403'],
  ice: ['#04060f', '#1b2a5b', '#3d6fb6', '#8fc6e8', '#f4fbff'],
};

export const COLORMAP_NAMES = Object.keys(STOPS);

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** 256×3 Uint8Array lookup table. */
export function lut(name, reverse = false) {
  const st = (STOPS[name] || STOPS.gray).map(hex);
  const out = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = (reverse ? 255 - i : i) / 255 * (st.length - 1);
    const a = Math.min(Math.floor(t), st.length - 2), f = t - a;
    for (let c = 0; c < 3; c++) out[i * 3 + c] = Math.round(st[a][c] + f * (st[a + 1][c] - st[a][c]));
  }
  return out;
}

/** CSS colour for t in [0,1]. */
export function cssColor(name, t) {
  const l = lut(name);
  const i = Math.max(0, Math.min(255, Math.round(t * 255)));
  return `rgb(${l[i * 3]},${l[i * 3 + 1]},${l[i * 3 + 2]})`;
}
