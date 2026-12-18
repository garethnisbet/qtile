// Mode: 3D photonic quasicrystal isosurface (Photonic_Quasicrystal_3d_isosurf.py).
import { icosahedralWaves, waves, sampleField, minmax } from '../math/photonic.js';
import { isosurface } from '../math/surface.js';
import { strainMatrix, strainSchema } from './common.js';

export default {
  id: 'ph3d',
  label: 'Photonic — 3D isosurface',
  kind: '3d',
  blurb: 'Isosurface of the interference of the 12 icosahedral plane waves, as in Photonic_Quasicrystal_3d_isosurf.py (which wrote an STL for printing). The solid is where the field is above the level; "cap at the box" closes it so the STL prints.',
  params: [
    { group: 'Waves' },
    { key: 'set', type: 'select', label: 'Wave set', value: 'ico12', options: [['ico12', 'icosahedral, 12 (±6)'], ['ico6', 'icosahedral, 6 (one per pair)'], ['cubic6', 'simple cubic, 6 (periodic reference)']] },
    { key: 'L', type: 'range', label: 'Half-width (λ)', min: 0.5, max: 6, step: 0.05, value: 1.5 },
    { key: 'res', type: 'range', label: 'Resolution', min: 24, max: 160, step: 1, value: 72 },
    { key: 'quantity', type: 'select', label: 'Quantity', value: 'intensity', options: [['intensity', '|ψ|² intensity'], ['real', 'Re ψ']] },
    { key: 'level', type: 'range', label: 'Iso level (fraction)', min: 0.01, max: 0.99, step: 0.005, value: 0.1 },
    { key: 'cap', type: 'check', label: 'Cap at the box (closed solid)', value: true },
    { group: 'Phason' },
    { key: 'sx', type: 'range', label: 'Shift x⊥', min: -1, max: 1, step: 0.005, value: 0 },
    { key: 'sy', type: 'range', label: 'Shift y⊥', min: -1, max: 1, step: 0.005, value: 0 },
    { key: 'sz', type: 'range', label: 'Shift z⊥', min: -1, max: 1, step: 0.005, value: 0 },
    { group: 'Phason strain', open: false },
    ...strainSchema(3, 3, 0.1),
    { group: 'Display' },
    { key: 'col', type: 'color', label: 'Colour', value: '#e0a040' },
    { key: 'op', type: 'range', label: 'Opacity', min: 0.1, max: 1, step: 0.01, value: 1 },
    { key: 'flat', type: 'check', label: 'Flat shading', value: false },
    { key: 'wire', type: 'check', label: 'Wireframe', value: false },
    { key: 'box', type: 'check', label: 'Bounding box', value: true },
    { key: 'axes', type: 'check', label: 'Axes', value: false },
    { key: 'bg', type: 'color', label: 'Background', value: '#14141c' },
  ],

  build(p) {
    const st = icosahedralWaves(p.set);
    const ws = waves(st, [p.sx, p.sy, p.sz], strainMatrix(p, 3, 3));
    const res = Math.round(p.res), L = p.L;
    const f = sampleField(ws, 3, res, L, p.quantity);
    const [mn, mx] = minmax(f);
    const iso = mn + p.level * (mx - mn);
    const step = (2 * L) / (res - 1);
    let mesh;
    if (p.cap) {
      // Pad with a layer below the level so the surface closes on the box faces.
      const r2 = res + 2, g = new Float32Array(r2 ** 3).fill(iso - (mx - mn) - 1);
      for (let z = 0; z < res; z++) for (let y = 0; y < res; y++) {
        g.set(f.subarray((z * res + y) * res, (z * res + y + 1) * res), ((z + 1) * r2 + y + 1) * r2 + 1);
      }
      mesh = isosurface(g, r2, iso, -L - step, step);
      // Pull the cap vertices back onto the box faces.
      const P = mesh.positions;
      for (let i = 0; i < P.length; i++) P[i] = Math.max(-L, Math.min(L, P[i]));
    } else mesh = isosurface(f, res, iso, -L, step);
    const desc = {
      background: p.bg, axes: p.axes, radius: L * Math.sqrt(3),
      mesh: { ...mesh, col: p.col, opacity: p.op, flat: p.flat, wireframe: p.wire },
      info: `${ws.length} waves · ${res}³ samples · ${(mesh.indices.length / 3).toLocaleString()} triangles · level ${iso.toFixed(3)} of [${mn.toFixed(2)}, ${mx.toFixed(2)}]`,
    };
    if (p.box) {
      const c = [-L, L], segs = [];
      for (const a of c) for (const b of c) {
        segs.push([[-L, a, b], [L, a, b]], [[a, -L, b], [a, L, b]], [[a, b, -L], [a, b, L]]);
      }
      desc.wire = { segs, col: '#556' };
    }
    return desc;
  },
};
