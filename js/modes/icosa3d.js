// Mode: icosahedral 3D quasicrystal — the 6D → 3D cut and project of the DMS project.
import { icosahedralStar, icosahedralAxes, project } from '../math/stars.js';
import { multigrid, graphOf, RHOMBOHEDRON_FACES } from '../math/multigrid.js';
import { zonotope, zonohedronFaces } from '../math/zonotope.js';
import { cutProject } from '../math/cutproject.js';
import { gridOffsets, strainMatrix, strainSchema, rgbOf, hexToRgb } from './common.js';
import { COLORMAP_NAMES } from '../math/colormaps.js';

const det3 = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export default {
  id: 'ico3d',
  label: 'Icosahedral — 6D → 3D',
  kind: '3d',
  blurb: 'Z⁶ cut by a 3D hyperplane with the projection matrix of the DMS project (ts_quasi m6d·mmm). The multigrid gives the Ammann–Kramer–Neri tiling of prolate and oblate rhombohedra (the 3D Penrose tiling); the window method keeps the 6D points whose E⊥ projection falls in the rhombic triacontahedron (or a sphere).',
  params: [
    { group: 'Cut' },
    { key: 'method', type: 'select', label: 'Method', value: 'multigrid', options: [['multigrid', 'Multigrid — rhombohedra'], ['window', 'Window — points & edges']] },
    { key: 'radius', type: 'range', label: 'Radius (edges)', min: 1.5, max: 12, step: 0.25, value: 4 },
    { type: 'note', text: 'Multigrid radius above 7 builds tens of thousands of cells: expect a pause.', show: (p) => p.method === 'multigrid' && p.radius > 7 },
    { key: 'window', type: 'select', label: 'Window', value: 'tri', options: [['tri', 'rhombic triacontahedron (canonical)'], ['sphere', 'sphere']], show: (p) => p.method === 'window' },
    { key: 'wscale', type: 'range', label: 'Window scale', min: 0.3, max: 1.6, step: 0.005, value: 1, show: (p) => p.method === 'window' },
    { group: 'Phason' },
    { key: 'sx', type: 'range', label: 'Shift x⊥', min: -1, max: 1, step: 0.005, value: 0 },
    { key: 'sy', type: 'range', label: 'Shift y⊥', min: -1, max: 1, step: 0.005, value: 0 },
    { key: 'sz', type: 'range', label: 'Shift z⊥', min: -1, max: 1, step: 0.005, value: 0 },
    { key: 'jitter', type: 'range', label: 'Random offsets', min: 0, max: 1, step: 0.01, value: 0.3 },
    { key: 'seed', type: 'range', label: 'Offset seed', min: 1, max: 200, step: 1, value: 3 },
    { group: 'Phason strain (DMS convention)', open: false },
    { type: 'note', text: 'Q⊥ − M·Q∥ is tested against the window; in the multigrid the plane normals become e∥ + Mᵀe⊥.' },
    ...strainSchema(3, 3, 0.1),
    { group: 'Slab cut', open: false },
    { key: 'slab', type: 'select', label: 'Slab normal', value: 'none', options: [['none', 'none'], ['five', '5-fold axis'], ['three', '3-fold axis'], ['two', '2-fold axis']] },
    { key: 'slabOff', type: 'range', label: 'Slab offset', min: -8, max: 8, step: 0.01, value: 0, show: (p) => p.slab !== 'none' },
    { key: 'slabW', type: 'range', label: 'Slab thickness', min: 0.1, max: 6, step: 0.01, value: 1.2, show: (p) => p.slab !== 'none' },
    { group: 'Display' },
    { key: 'view', type: 'select', label: 'Space', value: 'par', options: [['par', 'E∥ — physical'], ['perp', 'E⊥ — perpendicular']] },
    { key: 'cells', type: 'check', label: 'Cells (rhombohedra)', value: true, show: (p) => p.method === 'multigrid' },
    { key: 'shrink', type: 'range', label: 'Cell shrink', min: 0.3, max: 1, step: 0.01, value: 0.85, show: (p) => p.method === 'multigrid' },
    { key: 'cellOp', type: 'range', label: 'Cell opacity', min: 0.05, max: 1, step: 0.01, value: 1, show: (p) => p.method === 'multigrid' },
    { key: 'cP', type: 'color', label: 'Prolate', value: '#f2b134', show: (p) => p.method === 'multigrid' },
    { key: 'cO', type: 'color', label: 'Oblate', value: '#2f6db5', show: (p) => p.method === 'multigrid' },
    { key: 'edges', type: 'check', label: 'Edges', value: true },
    { key: 'ec', type: 'color', label: 'Edge colour', value: '#d0d4e0' },
    { key: 'verts', type: 'check', label: 'Vertices', value: false },
    { key: 'vr', type: 'range', label: 'Vertex size', min: 0.02, max: 0.3, step: 0.005, value: 0.07 },
    { key: 'vcol', type: 'select', label: 'Vertex colour', value: 'perp', options: [['perp', '|E⊥| (colour map)'], ['one', 'single colour']] },
    { key: 'vcmap', type: 'select', label: 'Colour map', value: 'viridis', options: COLORMAP_NAMES.map((n) => [n, n]), show: (p) => p.vcol === 'perp' },
    { key: 'vc', type: 'color', label: 'Vertex colour', value: '#ff6b6b', show: (p) => p.vcol === 'one' },
    { key: 'showWin', type: 'check', label: 'Window outline (E⊥)', value: true, show: (p) => p.view === 'perp' },
    { key: 'axes', type: 'check', label: 'Axes', value: false },
    { key: 'bg', type: 'color', label: 'Background', value: '#14141c' },
  ],

  build(p) {
    const star = icosahedralStar();
    const gamma = gridOffsets(star, p);
    const M = strainMatrix(p, 3, 3);
    const c = [0, 0, 0];
    star.perp.forEach((h, j) => { for (let a = 0; a < 3; a++) c[a] -= gamma[j] * h[a]; });
    const W = zonotope(star.perp, c);
    const wc = W.centre;
    const winR = Math.max(...zonohedronFaces(W).flat().map((q) => Math.hypot(q[0] - wc[0], q[1] - wc[1], q[2] - wc[2])));
    const axes = icosahedralAxes();
    const slabAxis = p.slab !== 'none' ? axes[p.slab] : null;
    const inSlab = (q) => !slabAxis || Math.abs(dot(q, slabAxis) - p.slabOff) <= p.slabW / 2;

    let verts = [], edges = [], tiles = [];
    let nPro = 0, nObl = 0;
    if (p.method === 'window') {
      const win = p.window === 'sphere' ? { sphere: winR * 0.62, centre: wc } : W;
      const cp = cutProject({ star, window: win, scale: p.wscale, radius: p.radius, strain: M });
      verts = cp.points.map((q) => ({ k: q.n, pos: q.par }));
      edges = cp.edges;
    } else {
      const grids = M ? star.par.map((e, j) => [0, 1, 2].map((b) => e[b] + M[0][b] * star.perp[j][0] + M[1][b] * star.perp[j][1] + M[2][b] * star.perp[j][2])) : null;
      tiles = multigrid({ star, grids, gamma, radius: Math.min(p.radius, 10) }).tiles.filter((t) => inSlab(t.centre));
      const g = graphOf(tiles, star);
      verts = g.verts; edges = g.edges;
    }

    const keepV = verts.map((v) => inSlab(v.pos));
    const perpOf = (k) => project(star, k).perp;
    const vPerp = verts.map((v) => perpOf(v.k));
    const space = p.view === 'perp' ? vPerp : verts.map((v) => v.pos);
    const desc = { background: p.bg, axes: p.axes, radius: p.view === 'perp' ? winR * 1.1 : p.radius };

    if (p.method === 'multigrid' && p.cells && p.view === 'par') {
      const vols = tiles.map((t) => Math.abs(det3(...t.S.map((s) => star.par[s]))));
      const vmid = (Math.max(...vols) + Math.min(...vols)) / 2;
      const list = [], col = [];
      const cp = hexToRgb(p.cP), co = hexToRgb(p.cO);
      tiles.forEach((t, i) => {
        const pro = vols[i] > vmid;
        if (pro) nPro++; else nObl++;
        const v = t.verts.map((q) => q.map((x, a) => t.centre[a] + (x - t.centre[a]) * p.shrink));
        for (const f of RHOMBOHEDRON_FACES) { list.push(f.map((k) => v[k])); col.push(pro ? cp : co); }
      });
      desc.quads = { list, col, opacity: p.cellOp };
    } else if (p.method === 'multigrid') {
      const vols = tiles.map((t) => Math.abs(det3(...t.S.map((s) => star.par[s]))));
      const vmid = (Math.max(...vols) + Math.min(...vols)) / 2;
      vols.forEach((v) => { if (v > vmid) nPro++; else nObl++; });
    }
    if (p.edges) {
      desc.edges = { segs: edges.filter(([i, j]) => keepV[i] && keepV[j]).map(([i, j]) => [space[i], space[j]]), col: p.ec, opacity: p.cells && p.method === 'multigrid' && p.view === 'par' ? 0.6 : 0.9 };
    }
    if (p.verts) {
      const pos = [], col = [];
      const one = hexToRgb(p.vc);
      verts.forEach((v, i) => {
        if (!keepV[i]) return;
        pos.push(space[i]);
        if (p.vcol === 'one') col.push(one);
        else {
          const q = vPerp[i];
          col.push(rgbOf(p.vcmap, Math.min(1, Math.hypot(q[0] - wc[0], q[1] - wc[1], q[2] - wc[2]) / winR)));
        }
      });
      desc.points = { pos, col, r: p.vr };
    }
    if (p.view === 'perp' && p.showWin) {
      const segs = [];
      const sc = p.method === 'window' ? p.wscale : 1;
      const sp = (q) => q.map((x, a) => wc[a] + (x - wc[a]) * sc);
      if (p.method === 'window' && p.window === 'sphere') {
        const r = winR * 0.62 * sc;
        for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 48; i++) {
          const t0 = (i * Math.PI) / 24, t1 = ((i + 1) * Math.PI) / 24;
          const pt = (t) => { const a = [Math.cos(t) * r, Math.sin(t) * r]; return ring === 0 ? [wc[0] + a[0], wc[1] + a[1], wc[2]] : ring === 1 ? [wc[0] + a[0], wc[1], wc[2] + a[1]] : [wc[0], wc[1] + a[0], wc[2] + a[1]]; };
          segs.push([pt(t0), pt(t1)]);
        }
      } else for (const f of zonohedronFaces(W)) for (let i = 0; i < 4; i++) segs.push([sp(f[i]), sp(f[(i + 1) % 4])]);
      desc.wire = { segs, col: '#7aa2f7' };
    }
    const nv = keepV.filter(Boolean).length;
    desc.info = `${tiles.length ? `${tiles.length} cells (prolate ${nPro} / oblate ${nObl} = ${(nPro / Math.max(1, nObl)).toFixed(3)}, τ = 1.618) · ` : ''}${nv} vertices · ${edges.length} edges`;
    return desc;
  },
};
