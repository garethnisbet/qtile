// Mode: 2D photonic quasicrystal — N interfering plane waves (Photonic/*.py).
import { photonicStar, waves, sampleField, minmax } from '../math/photonic.js';
import { isolines } from '../math/surface.js';
import { lut, COLORMAP_NAMES } from '../math/colormaps.js';
import { strainMatrix, strainSchema } from './common.js';

/** Value at fraction q of the sorted values (sampled for speed). */
function quantile(f, q) {
  const n = Math.min(f.length, 40000), step = f.length / n, s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = f[Math.floor(i * step)];
  s.sort();
  return s[Math.min(n - 1, Math.max(0, Math.round(q * (n - 1))))];
}

export default {
  id: 'ph2d',
  label: 'Photonic — 2D interference',
  kind: '2d',
  blurb: 'Intensity of N plane waves, I = |Σ exp(i k_j·r + φ_j)|² — the photonic quasicrystal pattern of the Photonic scripts. The phason shift sets the phases φ_j = 2π s·h_j and the strain tilts the k_j, both through the same E⊥ star as the tilings. Threshold or contour it to make a mask.',
  params: [
    { group: 'Waves' },
    { key: 'N', type: 'range', label: 'Waves N (N-fold)', min: 2, max: 18, step: 1, value: 5 },
    { key: 'L', type: 'range', label: 'Half-width (λ)', min: 1, max: 60, step: 0.5, value: 10 },
    { key: 'res', type: 'select', label: 'Resolution', value: 512, options: [[256, '256²'], [512, '512²'], [768, '768²'], [1024, '1024²'], [1536, '1536²']] },
    { key: 'quantity', type: 'select', label: 'Quantity', value: 'intensity', options: [['intensity', '|ψ|² intensity'], ['amplitude', '|ψ| amplitude'], ['real', 'Re ψ']] },
    { key: 'rot', type: 'range', label: 'Rotate (°)', min: 0, max: 360, step: 0.5, value: 0 },
    { group: 'Phason' },
    { key: 'sx', type: 'range', label: 'Shift x⊥', min: -1, max: 1, step: 0.002, value: 0 },
    { key: 'sy', type: 'range', label: 'Shift y⊥', min: -1, max: 1, step: 0.002, value: 0 },
    { group: 'Phason strain', open: false },
    ...strainSchema(2, 2, 0.1),
    { group: 'Image' },
    { key: 'cmap', type: 'select', label: 'Colour map', value: 'hot', options: COLORMAP_NAMES.map((n) => [n, n]) },
    { key: 'rev', type: 'check', label: 'Reverse colour map', value: false },
    { key: 'clipLo', type: 'range', label: 'Clip low (quantile)', min: 0, max: 0.5, step: 0.005, value: 0 },
    { key: 'clipHi', type: 'range', label: 'Clip high (quantile)', min: 0.5, max: 1, step: 0.001, value: 1 },
    { key: 'gamma', type: 'range', label: 'Gamma', min: 0.2, max: 3, step: 0.01, value: 1 },
    { key: 'binary', type: 'check', label: 'Threshold (binary mask)', value: false },
    { key: 'thr', type: 'range', label: 'Threshold', min: 0, max: 1, step: 0.005, value: 0.3, show: (p) => p.binary },
    { key: 'contour', type: 'check', label: 'Contours (vector)', value: false },
    { key: 'clevel', type: 'range', label: 'Contour level', min: 0.01, max: 0.99, step: 0.005, value: 0.3, show: (p) => p.contour },
    { key: 'cc', type: 'color', label: 'Contour colour', value: '#00e5ff', show: (p) => p.contour },
    { key: 'cw', type: 'range', label: 'Contour width (λ)', min: 0.005, max: 0.3, step: 0.005, value: 0.04, show: (p) => p.contour },
    { key: 'hideImage', type: 'check', label: 'Hide image (contours only)', value: false, show: (p) => p.contour },
    { key: 'bg', type: 'color', label: 'Background', value: '#000000' },
  ],

  build(p) {
    const N = Math.round(p.N), res = Number(p.res), L = p.L;
    const star = photonicStar(N, (p.rot * Math.PI) / 180);
    const ws = waves(star, [p.sx, p.sy], strainMatrix(p, 2, 2));
    const field = sampleField(ws, 2, res, L, p.quantity);
    const [mn, mx] = minmax(field);
    const lo = p.clipLo > 0 ? quantile(field, p.clipLo) : mn;
    const hi = p.clipHi < 1 ? quantile(field, p.clipHi) : mx;
    const span = hi - lo || 1;
    const norm = (v) => {
      let t = Math.min(1, Math.max(0, (v - lo) / span));
      t = t ** p.gamma;
      return p.binary ? (t >= p.thr ? 1 : 0) : t;
    };
    const items = [];
    const canvas = document.createElement('canvas');
    canvas.width = res; canvas.height = res;
    if (!(p.contour && p.hideImage)) {
      const ctx = canvas.getContext('2d');
      const img = ctx.createImageData(res, res);
      const tab = lut(p.cmap, p.rev);
      for (let y = 0; y < res; y++) {
        const src = (res - 1 - y) * res; // image row 0 = top = +L
        for (let x = 0; x < res; x++) {
          const t = Math.round(norm(field[src + x]) * 255) * 3, o = (y * res + x) * 4;
          img.data[o] = tab[t]; img.data[o + 1] = tab[t + 1]; img.data[o + 2] = tab[t + 2]; img.data[o + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
      items.push({ t: 'image', canvas, x: -L, y: -L, w: 2 * L, h: 2 * L, smooth: true });
    }
    let nlines = 0;
    if (p.contour) {
      // Contour the normalised field so the level matches the colour scale.
      const nf = new Float32Array(field.length);
      for (let i = 0; i < field.length; i++) {
        const t = Math.min(1, Math.max(0, (field[i] - lo) / span));
        nf[i] = t ** p.gamma;
      }
      const lines = isolines(nf, res, p.clevel);
      const k = (2 * L) / (res - 1);
      const d = lines.map((ln) => 'M' + ln.map((q) => `${(-L + q[0] * k).toFixed(4)},${(-L + q[1] * k).toFixed(4)}`).join('L')).join('');
      nlines = lines.length;
      if (d) items.push({ t: 'path', d, fill: 'none', stroke: p.cc, sw: p.cw });
    }
    return {
      items, bounds: [-L, -L, L, L], background: p.bg,
      heightmap: { field, res, x0: -L, y0: -L, x1: L, y1: L, norm },
      info: `${N} waves · ${res}² samples · range ${mn.toFixed(2)} – ${mx.toFixed(2)}${p.contour ? ` · ${nlines} contour paths` : ''}`,
    };
  },
};
