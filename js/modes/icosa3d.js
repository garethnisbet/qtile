// Mode: icosahedral 3D quasicrystal — the 6D → 3D cut and project of the DMS project.
import { icosahedralStar, icosahedralAxes, project } from '../math/stars.js';
import { multigrid, graphOf, RHOMBOHEDRON_FACES } from '../math/multigrid.js';
import { zonotope, zonohedronFaces } from '../math/zonotope.js';
import { cutProject } from '../math/cutproject.js';
import { gridOffsets, strainMatrix, strainSchema, rgbOf, hexToRgb } from './common.js';
import { COLORMAP_NAMES } from '../math/colormaps.js';
import { DMS_PRESETS, parseDMS, tilingStrain, norm9 } from '../math/dms.js';

const det3 = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The DMS matrix selected in the panel (9 values, row-major), or null. */
function dmsMatrix(p) {
  if (p.dms === 'file') return Array.isArray(p.dmsM) ? p.dmsM : null;
  const pre = DMS_PRESETS.find((d) => d.id === p.dms);
  return pre ? pre.M : null;
}

function dmsSourceOf(p) {
  if (p.dms === 'file') return p.dmsName || 'loaded file';
  const pre = DMS_PRESETS.find((d) => d.id === p.dms);
  return pre ? pre.source : '';
}

function matTable(rows, f) {
  return `<table class="mat">${rows.map((r) => `<tr>${r.map((v) => `<td>${f(v)}</td>`).join('')}</tr>`).join('')}</table>`;
}

function dmsNote(p) {
  if (p.dmsErr) return `<span class="err">${p.dmsErr}</span>`;
  const M = dmsMatrix(p);
  if (!M) return p.dms === 'file' ? 'No file loaded yet.' : '';
  const rows = [0, 1, 2].map((a) => M.slice(3 * a, 3 * a + 3));
  const A = tilingStrain(M, p.dmsAmp);
  return `${dmsSourceOf(p)}<br>DMS M (×10⁻³), |M| = ${(norm9(M) * 1e3).toFixed(2)}×10⁻³:` +
    matTable(rows, (v) => (v * 1e3).toFixed(3)) +
    `Tiling strain A = ${p.dmsAmp}·Mᵀ (rows x⊥,y⊥,z⊥ ← x∥,y∥,z∥):` + matTable(A, (v) => v.toFixed(4));
}

function pickFile() {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json,application/json';
    inp.addEventListener('change', () => resolve(inp.files[0] || null));
    inp.addEventListener('cancel', () => resolve(null));
    inp.click();
  });
}

async function loadDMSFile(p) {
  const f = await pickFile();
  if (!f) return;
  try {
    const r = parseDMS(JSON.parse(await f.text()), f.name);
    Object.assign(p, { dms: 'file', dmsM: r.M, dmsName: r.source, dmsErr: '' });
  } catch (e) {
    p.dmsErr = `${f.name}: ${e.message}`;
  }
}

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
    { group: 'Phason strain — DMS fits', open: false },
    { type: 'note', text: 'Linear phason strain fitted by the DMS project (i-AlPdMn). DMS shifts reciprocal vectors Q∥ → Q∥ + M·Q⊥; in real space that is x accepted when x⊥ − A·x∥ ∈ W with A = Mᵀ (multigrid normals e∥ + M·e⊥). Real strains are ~10⁻³, so amplify them to see the effect over a few edges.' },
    { key: 'dms', type: 'select', label: 'DMS strain', value: 'none', options: [['none', 'none'], ...DMS_PRESETS.map((d) => [d.id, d.label]), ['file', 'loaded file']] },
    { type: 'button', label: 'Load DMS JSON (slider_state / tripfit)…', title: 'slider_state_*.json, fit configs or tripfit configs with an icosahedral phason matrix', action: loadDMSFile },
    { key: 'dmsAmp', type: 'range', label: 'Amplification', min: 1, max: 500, step: 1, value: 50, show: (p) => p.dms !== 'none', title: '1 = the measured strain' },
    { type: 'note', text: dmsNote, show: (p) => p.dms !== 'none' || !!p.dmsErr },
    { key: 'dmsM', type: 'hidden', value: null },
    { key: 'dmsName', type: 'hidden', value: '' },
    { key: 'dmsErr', type: 'hidden', value: '' },
    { group: 'Phason strain — manual', open: false },
    { type: 'note', text: 'Real-space A, added to any DMS strain: x⊥ − A·x∥ is tested against the window; multigrid normals become e∥ + Aᵀe⊥.' },
    ...strainSchema(3, 3, 0.1),
    { group: 'Slab cut', open: false },
    { key: 'slab', type: 'select', label: 'Slab normal', value: 'none', options: [['none', 'none'], ['five', '5-fold axis'], ['three', '3-fold axis'], ['two', '2-fold axis']] },
    { key: 'slabOff', type: 'range', label: 'Slab offset', min: -8, max: 8, step: 0.01, value: 0, show: (p) => p.slab !== 'none' },
    { key: 'slabW', type: 'range', label: 'Slab thickness', min: 0.1, max: 6, step: 0.01, value: 1.2, show: (p) => p.slab !== 'none' },
    { group: 'Display' },
    { key: 'view', type: 'select', label: 'Space', value: 'par', options: [['par', 'E∥ — physical'], ['perp', 'E⊥ — perpendicular']] },
    { key: 'draw', type: 'select', label: 'Draw', value: 'cells', options: [['cells', 'rhombohedra'], ['atoms', 'atoms at the vertices'], ['both', 'rhombohedra + atoms']] },
    { key: 'ar', type: 'range', label: 'Atom radius', min: 0.03, max: 0.5, step: 0.005, value: 0.2, show: (p) => p.draw !== 'cells', title: 'edge = 1; the closest vertex pair (oblate short diagonal) is 0.56 apart' },
    { key: 'acol', type: 'select', label: 'Atom colour', value: 'coord', options: [['coord', 'coordination number'], ['perp', '|E⊥| (colour map)'], ['one', 'single colour']], show: (p) => p.draw !== 'cells' },
    { key: 'acmap', type: 'select', label: 'Atom colour map', value: 'turbo', options: COLORMAP_NAMES.map((n) => [n, n]), show: (p) => p.draw !== 'cells' && p.acol !== 'one' },
    { key: 'ac', type: 'color', label: 'Atom colour', value: '#c8ccd8', show: (p) => p.draw !== 'cells' && p.acol === 'one' },
    { type: 'note', text: 'Coordination = number of tiling edges at the vertex (4–12 in the 3D Penrose tiling); vertices on the outer surface are under-counted.', show: (p) => p.draw !== 'cells' && p.acol === 'coord' },
    { key: 'cells', type: 'check', label: 'Cells (rhombohedra)', value: true, show: (p) => p.method === 'multigrid' && p.draw !== 'atoms' },
    { key: 'shrink', type: 'range', label: 'Cell shrink', min: 0.3, max: 1, step: 0.01, value: 0.85, show: (p) => p.method === 'multigrid' && p.draw !== 'atoms' },
    { key: 'cellOp', type: 'range', label: 'Cell opacity', min: 0.05, max: 1, step: 0.01, value: 1, show: (p) => p.method === 'multigrid' && p.draw !== 'atoms' },
    { key: 'cP', type: 'color', label: 'Prolate', value: '#f2b134', show: (p) => p.method === 'multigrid' && p.draw !== 'atoms' },
    { key: 'cO', type: 'color', label: 'Oblate', value: '#2f6db5', show: (p) => p.method === 'multigrid' && p.draw !== 'atoms' },
    { key: 'edges', type: 'check', label: 'Edges (bonds)', value: true },
    { key: 'ec', type: 'color', label: 'Edge colour', value: '#d0d4e0' },
    { key: 'verts', type: 'check', label: 'Vertex markers', value: false, show: (p) => p.draw === 'cells' },
    { key: 'vr', type: 'range', label: 'Vertex size', min: 0.02, max: 0.3, step: 0.005, value: 0.07, show: (p) => p.draw === 'cells' && p.verts },
    { key: 'vcol', type: 'select', label: 'Vertex colour', value: 'perp', options: [['perp', '|E⊥| (colour map)'], ['one', 'single colour']], show: (p) => p.draw === 'cells' && p.verts },
    { key: 'vcmap', type: 'select', label: 'Colour map', value: 'viridis', options: COLORMAP_NAMES.map((n) => [n, n]), show: (p) => p.draw === 'cells' && p.verts && p.vcol === 'perp' },
    { key: 'vc', type: 'color', label: 'Vertex colour', value: '#ff6b6b', show: (p) => p.draw === 'cells' && p.verts && p.vcol === 'one' },
    { key: 'perpCorr', type: 'check', label: 'E⊥ minus strain (x⊥ − A·x∥)', value: false, show: (p) => p.view === 'perp' },
    { key: 'showWin', type: 'check', label: 'Window outline (E⊥)', value: true, show: (p) => p.view === 'perp' },
    { key: 'axes', type: 'check', label: 'Axes', value: false },
    { key: 'bg', type: 'color', label: 'Background', value: '#14141c' },
  ],

  build(p) {
    const star = icosahedralStar();
    const gamma = gridOffsets(star, p);
    let M = strainMatrix(p, 3, 3);
    const Md = dmsMatrix(p);
    if (Md) {
      const A = tilingStrain(Md, p.dmsAmp);
      M = M ? M.map((r, a) => r.map((v, b) => v + A[a][b])) : A;
    }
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
    const perpOf = (k) => {
      const q = project(star, k);
      if (!(p.perpCorr && M)) return q.perp;
      return q.perp.map((x, a) => x - M[a][0] * q.par[0] - M[a][1] * q.par[1] - M[a][2] * q.par[2]);
    };
    const vPerp = verts.map((v) => perpOf(v.k));
    const space = p.view === 'perp' ? vPerp : verts.map((v) => v.pos);
    const desc = { background: p.bg, axes: p.axes, radius: p.view === 'perp' ? winR * 1.1 : p.radius };

    const atoms = p.draw !== 'cells';
    if (p.method === 'multigrid' && p.cells && p.draw !== 'atoms' && p.view === 'par') {
      const vols = tiles.map((t) => Math.abs(det3(...t.S.map((s) => star.par[s]))));
      const vmid = (Math.max(...vols) + Math.min(...vols)) / 2;
      const list = [], col = [], centres = [];
      const cp = hexToRgb(p.cP), co = hexToRgb(p.cO);
      tiles.forEach((t, i) => {
        const pro = vols[i] > vmid;
        if (pro) nPro++; else nObl++;
        const v = t.verts.map((q) => q.map((x, a) => t.centre[a] + (x - t.centre[a]) * p.shrink));
        for (const f of RHOMBOHEDRON_FACES) { list.push(f.map((k) => v[k])); col.push(pro ? cp : co); centres.push(t.centre); }
      });
      desc.quads = { list, col, centres, opacity: p.cellOp };
    } else if (p.method === 'multigrid') {
      const vols = tiles.map((t) => Math.abs(det3(...t.S.map((s) => star.par[s]))));
      const vmid = (Math.max(...vols) + Math.min(...vols)) / 2;
      vols.forEach((v) => { if (v > vmid) nPro++; else nObl++; });
    }
    if (p.edges) {
      desc.edges = { segs: edges.filter(([i, j]) => keepV[i] && keepV[j]).map(([i, j]) => [space[i], space[j]]), col: p.ec, opacity: p.cells && p.draw !== 'atoms' && p.method === 'multigrid' && p.view === 'par' ? 0.6 : 0.9 };
    }
    // Coordination: tiling edges meeting at each vertex.
    const coord = new Int32Array(verts.length);
    for (const [i, j] of edges) { coord[i]++; coord[j]++; }
    let coordInfo = '';
    if (atoms || p.verts) {
      const pos = [], col = [];
      const mode = atoms ? p.acol : p.vcol, cmap = atoms ? p.acmap : p.vcmap;
      const one = hexToRgb(atoms ? p.ac : p.vc);
      verts.forEach((v, i) => {
        if (!keepV[i]) return;
        pos.push(space[i]);
        if (mode === 'one') col.push(one);
        else if (mode === 'coord') col.push(rgbOf(cmap, Math.max(0, Math.min(1, (coord[i] - 4) / 8))));
        else {
          const q = vPerp[i];
          col.push(rgbOf(cmap, Math.min(1, Math.hypot(q[0] - wc[0], q[1] - wc[1], q[2] - wc[2]) / winR)));
        }
      });
      desc.points = { pos, col, r: atoms ? p.ar : p.vr, exportR: atoms ? p.ar : undefined };
      if (atoms && p.acol === 'coord') {
        // Histogram over vertices well inside the cluster (complete stars).
        const h = {};
        verts.forEach((v, i) => { if (keepV[i] && Math.hypot(...v.pos) < p.radius - 1.5) h[coord[i]] = (h[coord[i]] || 0) + 1; });
        const ks = Object.keys(h).map(Number).sort((a, b) => a - b);
        if (ks.length) coordInfo = ` · coordination (interior) ${ks.map((k) => `${k}:${h[k]}`).join(' ')}`;
      }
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
    const strainInfo = M ? ` · |A| = ${Math.hypot(...M.flat()).toFixed(4)}${Md ? ` (DMS ×${p.dmsAmp})` : ''}` : '';
    desc.info = `${tiles.length ? `${tiles.length} cells (prolate ${nPro} / oblate ${nObl} = ${(nPro / Math.max(1, nObl)).toFixed(3)}, τ = 1.618) · ` : ''}${nv} vertices · ${edges.length} edges${strainInfo}${coordInfo}`;
    return desc;
  },
};
