// Mode: icosahedral 3D quasicrystal — the 6D → 3D cut and project of the DMS project.
import { icosahedralStar, icosahedralAxes, project } from '../math/stars.js';
import { multigrid, graphOf, RHOMBOHEDRON_FACES } from '../math/multigrid.js';
import { zonotope, zonohedronFaces } from '../math/zonotope.js';
import { cutProject } from '../math/cutproject.js';
import { gridOffsets, strainMatrix, strainSchema, rgbOf, hexToRgb } from './common.js';
import { COLORMAP_NAMES } from '../math/colormaps.js';
import { fTypeSites, F_CLASSES, F_DEFAULT_SCALES, scaffoldTiling, siteKey, cellLocator, GENERIC_SHIFT } from '../math/ftype.js';
import { DMS_PRESETS, parseDMS, tilingStrain, norm9 } from '../math/dms.js';

const det3 = (a, b, c) => a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Volume of the zonohedron spanned by the vectors h (sum of |det| over triples). */
function zonoVolume(h) {
  let V = 0;
  for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) for (let k = j + 1; k < h.length; k++) V += Math.abs(det3(h[i], h[j], h[k]));
  return V;
}

// Unit-edge rhombohedron volumes: prolate 0.7608, oblate 0.4702. Split
// between them (not at the mean of the cells present, which fails when a
// small cluster has only one shape).
const VOL_SPLIT = 0.6155;
const isF = (p) => p.lattice === 'F';
const atomsOn = (p) => isF(p) || p.draw !== 'cells';
const cellsPossible = (p) => !isF(p) && p.method === 'multigrid';
const atomColourMode = (p) => (p.acol === 'auto' ? (isF(p) ? 'site' : 'coord') : p.acol);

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
    { key: 'lattice', type: 'select', label: '6D lattice', value: 'P', options: [['P', 'P — primitive (3D Penrose tiling)'], ['F', 'F — face-centred (i-AlPdMn type)']] },
    { key: 'method', type: 'select', label: 'Method', value: 'multigrid', options: [['multigrid', 'Multigrid — rhombohedra'], ['window', 'Window — points & edges']], show: (p) => p.lattice !== 'F' },
    { key: 'radius', type: 'range', label: 'Radius (edges)', min: 1.5, max: 12, step: 0.25, value: 4 },
    { type: 'note', text: 'Multigrid radius above 7 builds tens of thousands of cells: expect a pause.', show: (p) => p.method === 'multigrid' && p.radius > 7 },
    { key: 'window', type: 'select', label: 'Window', value: 'tri', options: [['tri', 'rhombic triacontahedron (canonical)'], ['sphere', 'sphere of equal volume']], show: (p) => p.method === 'window' || p.lattice === 'F' },
    { key: 'wscale', type: 'range', label: 'Window scale', min: 0.3, max: 1.6, step: 0.005, value: 1, show: (p) => p.method === 'window' || p.lattice === 'F' },
    { group: 'F-type atomic surfaces', show: (p) => p.lattice === 'F' },
    { type: 'note', text: 'D6 = {n : Σn even}. The P-cell sites split into nodes n0 (Σn even) and n1 (odd), and body centres n+½(1,…,1): bc0 (even) and bc1 (odd). Each class has its own triacontahedral surface, scaled from the canonical P window. The defaults follow the Katz–Gratias τ³ : τ² : τ pattern, with bc0 empty; at an n0 site this builds an n1 icosahedron (r = 1), an n0 icosidodecahedron (1.05) and a bc1 dodecahedron (1.47), as in the pseudo-Mackay cluster. Shells, holes and chemistry of the real models are not included. Random offsets are ignored, so the shift sliders place the cut.', show: (p) => p.lattice === 'F' },
    { key: 'fN0', type: 'range', label: 'n0 surface', min: 0, max: 2.5, step: 0.005, value: F_DEFAULT_SCALES.n0, show: (p) => p.lattice === 'F', title: 'default τ' },
    { key: 'fN1', type: 'range', label: 'n1 surface', min: 0, max: 2.5, step: 0.005, value: F_DEFAULT_SCALES.n1, show: (p) => p.lattice === 'F', title: 'default 1' },
    { key: 'fBC0', type: 'range', label: 'bc0 surface', min: 0, max: 2.5, step: 0.005, value: F_DEFAULT_SCALES.bc0, show: (p) => p.lattice === 'F', title: 'default 0 (empty)' },
    { key: 'fBC1', type: 'range', label: 'bc1 surface', min: 0, max: 2.5, step: 0.005, value: F_DEFAULT_SCALES.bc1, show: (p) => p.lattice === 'F', title: 'default 1/τ' },
    { key: 'cN0', type: 'color', label: 'n0 colour', value: '#e9b949', show: (p) => p.lattice === 'F' },
    { key: 'cN1', type: 'color', label: 'n1 colour', value: '#4f8fdc', show: (p) => p.lattice === 'F' },
    { key: 'cBC0', type: 'color', label: 'bc0 colour', value: '#71c36b', show: (p) => p.lattice === 'F' },
    { key: 'cBC1', type: 'color', label: 'bc1 colour', value: '#d9534f', show: (p) => p.lattice === 'F' },
    { group: 'F-type scaffold tiling', show: (p) => p.lattice === 'F' },
    { type: 'note', text: 'The canonical 3D Penrose tiling inflated by τᵏ (Sᵏ in 6D, where S scales E∥ by τ and E⊥ by −1/τ). Its corners land on F sites: edge 1 on n0/n1, τ on n0/bc0, τ² on n0/bc1, τ³ on n0/n1. Edge 1 matches the atomic spacing, with about 3 atoms per cell. The larger edges are coarser cluster-scale networks, with about 12 (τ), 50 (τ²) or 200 (τ³) atoms per cell. With the default surfaces bc0 is empty, so the τ scaffold has unoccupied corners. Only whole cells inside the radius are drawn, so every corner has its atom. The coarser scaffolds need a larger radius: τ² shows cells from radius 7, τ³ from radius 11. The status bar counts the corners on occupied sites.', show: (p) => p.lattice === 'F' },
    { key: 'scaf', type: 'check', label: 'Show scaffold tiling', value: true, show: (p) => p.lattice === 'F' },
    { key: 'scafK', type: 'select', label: 'Scaffold edge', value: 0, options: [[0, '1 — atomic scale (n0/n1 corners)'], [1, 'τ ≈ 1.618 (n0/bc0 corners)'], [2, 'τ² ≈ 2.618 (n0/bc1 corners)'], [3, 'τ³ ≈ 4.236 (n0/n1 corners)']], show: (p) => p.lattice === 'F' && p.scaf },
    { key: 'scafStyle', type: 'select', label: 'Scaffold as', value: 'edges', options: [['edges', 'edges'], ['cells', 'rhombohedra'], ['both', 'rhombohedra + edges']], show: (p) => p.lattice === 'F' && p.scaf },
    { key: 'scafOp', type: 'range', label: 'Scaffold opacity', min: 0.05, max: 1, step: 0.01, value: 0.3, show: (p) => p.lattice === 'F' && p.scaf && p.scafStyle !== 'edges' },
    { key: 'scafShrink', type: 'range', label: 'Scaffold shrink', min: 0.3, max: 1, step: 0.01, value: 1, show: (p) => p.lattice === 'F' && p.scaf && p.scafStyle !== 'edges' },
    { key: 'scafEc', type: 'color', label: 'Scaffold edges', value: '#ffffff', show: (p) => p.lattice === 'F' && p.scaf && p.scafStyle !== 'cells' },
    { key: 'fAtoms', type: 'select', label: 'Atoms shown', value: 'inside', options: [['inside', 'inside the scaffold cells (corners + decoration)'], ['all', 'all F sites in the radius'], ['corners', 'scaffold corners only'], ['none', 'none (scaffold only)']], show: (p) => p.lattice === 'F' },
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
    { key: 'draw', type: 'select', label: 'Draw', value: 'cells', options: [['cells', 'rhombohedra'], ['atoms', 'atoms at the vertices'], ['both', 'rhombohedra + atoms']], show: (p) => p.lattice !== 'F' },
    { key: 'ar', type: 'range', label: 'Atom radius', min: 0.03, max: 0.5, step: 0.005, value: 0.2, show: (p) => atomsOn(p), title: 'edge = 1; the closest vertex pair (oblate short diagonal) is 0.56 apart' },
    { key: 'acol', type: 'select', label: 'Atom colour', value: 'auto', options: [['auto', 'auto (coordination; site class for F)'], ['coord', 'coordination number'], ['site', 'site class n0/n1/bc0/bc1 (F)'], ['perp', '|E⊥| (colour map)'], ['one', 'single colour']], show: (p) => atomsOn(p) },
    { key: 'acmap', type: 'select', label: 'Atom colour map', value: 'turbo', options: COLORMAP_NAMES.map((n) => [n, n]), show: (p) => atomsOn(p) && ['coord', 'perp'].includes(atomColourMode(p)) },
    { key: 'ac', type: 'color', label: 'Atom colour', value: '#c8ccd8', show: (p) => atomsOn(p) && p.acol === 'one' },
    { type: 'note', text: 'Coordination = number of tiling edges at the vertex (4–12 in the 3D Penrose tiling); vertices on the outer surface are under-counted.', show: (p) => atomsOn(p) && atomColourMode(p) === 'coord' },
    { key: 'cells', type: 'check', label: 'Cells (rhombohedra)', value: true, show: (p) => cellsPossible(p) && p.draw !== 'atoms' },
    { key: 'shrink', type: 'range', label: 'Cell shrink', min: 0.3, max: 1, step: 0.01, value: 0.85, show: (p) => cellsPossible(p) && p.draw !== 'atoms' },
    { key: 'cellOp', type: 'range', label: 'Cell opacity', min: 0.05, max: 1, step: 0.01, value: 1, show: (p) => cellsPossible(p) && p.draw !== 'atoms' },
    { key: 'cP', type: 'color', label: 'Prolate', value: '#f2b134', show: (p) => (cellsPossible(p) && p.draw !== 'atoms') || (isF(p) && p.scaf && p.scafStyle !== 'edges') },
    { key: 'cO', type: 'color', label: 'Oblate', value: '#2f6db5', show: (p) => (cellsPossible(p) && p.draw !== 'atoms') || (isF(p) && p.scaf && p.scafStyle !== 'edges') },
    { key: 'edges', type: 'check', label: 'Edges (bonds)', value: true },
    { key: 'ec', type: 'color', label: 'Edge colour', value: '#d0d4e0' },
    { key: 'verts', type: 'check', label: 'Vertex markers', value: false, show: (p) => !atomsOn(p) },
    { key: 'vr', type: 'range', label: 'Vertex size', min: 0.02, max: 0.3, step: 0.005, value: 0.07, show: (p) => !atomsOn(p) && p.verts },
    { key: 'vcol', type: 'select', label: 'Vertex colour', value: 'perp', options: [['perp', '|E⊥| (colour map)'], ['one', 'single colour']], show: (p) => !atomsOn(p) && p.verts },
    { key: 'vcmap', type: 'select', label: 'Colour map', value: 'viridis', options: COLORMAP_NAMES.map((n) => [n, n]), show: (p) => !atomsOn(p) && p.verts && p.vcol === 'perp' },
    { key: 'vc', type: 'color', label: 'Vertex colour', value: '#ff6b6b', show: (p) => !atomsOn(p) && p.verts && p.vcol === 'one' },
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
    let W = zonotope(star.perp, c);
    let wc = W.centre;
    const winR = Math.max(...zonohedronFaces(W).flat().map((q) => Math.hypot(q[0] - wc[0], q[1] - wc[1], q[2] - wc[2])));
    // Sphere window of the same volume as the triacontahedron (the usual
    // spherical approximation of an atomic surface).
    const sphereR = Math.cbrt((3 * zonoVolume(star.perp)) / (4 * Math.PI));
    const axes = icosahedralAxes();
    const slabAxis = p.slab !== 'none' ? axes[p.slab] : null;
    const inSlab = (q) => !slabAxis || Math.abs(dot(q, slabAxis) - p.slabOff) <= p.slabW / 2;

    let verts = [], edges = [], tiles = [];
    let nPro = 0, nObl = 0;
    let fInfo = '';
    let fCentre = null;
    const fScales = { n0: p.fN0, n1: p.fN1, bc0: p.fBC0, bc1: p.fBC1 };
    if (isF(p)) {
      // Site-centred surfaces; the cut is placed by the shift sliders only
      // (Σ h hᵀ = 2I, so this matches the P mode's shift convention).
      const centre = [2 * p.sx, 2 * p.sy, 2 * p.sz].map((x, a) => x + GENERIC_SHIFT[a]);
      const r = fTypeSites({ star, centre, scales: fScales, shape: p.window, sphereR: sphereR, wscale: p.wscale, radius: p.radius, strain: M });
      verts = r.points.map((q) => ({ k: q.n, pos: q.par, perp: q.perp, cls: q.cls, site: q.site }));
      edges = r.edges;
      W = r.W; wc = W.centre;
      fCentre = centre;
      fInfo = ` · ${F_CLASSES.filter((k) => r.counts[k]).map((k) => `${k} ${r.counts[k]}`).join(' / ')}`;
    } else if (p.method === 'window') {
      const win = p.window === 'sphere' ? { sphere: sphereR, centre: wc } : W;
      const cp = cutProject({ star, window: win, scale: p.wscale, radius: p.radius, strain: M });
      verts = cp.points.map((q) => ({ k: q.n, pos: q.par }));
      edges = cp.edges;
    } else {
      const grids = M ? star.par.map((e, j) => [0, 1, 2].map((b) => e[b] + M[0][b] * star.perp[j][0] + M[1][b] * star.perp[j][1] + M[2][b] * star.perp[j][2])) : null;
      tiles = multigrid({ star, grids, gamma, radius: Math.min(p.radius, 10) }).tiles.filter((t) => inSlab(t.centre));
      const g = graphOf(tiles, star);
      verts = g.verts; edges = g.edges;
    }

    // τ² scaffold (F only): built before the atom filter so atoms can be
    // limited to its corners.
    let scaf = null;
    if (isF(p) && p.scaf && p.view === 'par') {
      scaf = scaffoldTiling({ star, centre: fCentre, radius: p.radius, strain: M, k: p.scafK, exact: true });
      scaf.tiles = scaf.tiles.filter((t) => inSlab(t.centre));
      scaf.corners = new Set(scaf.tiles.flatMap((t) => t.sites.map(siteKey)));
    }
    // F atoms: on a scaffold corner, or inside / on a face of a drawn cell.
    let inScaf = null;
    if (scaf) {
      const locate = cellLocator(scaf.tiles);
      inScaf = verts.map((v) => (scaf.corners.has(siteKey(v.site)) ? 'corner' : locate(v.pos) ? 'cell' : null));
    }
    const fShown = isF(p) && scaf ? p.fAtoms : (isF(p) && p.fAtoms === 'none' ? 'none' : 'all');
    const showAtom = (v, i) => !isF(p) || fShown === 'all'
      || (fShown === 'inside' && !!inScaf[i])
      || (fShown === 'corners' && inScaf[i] === 'corner');
    const keepV = verts.map((v, i) => inSlab(v.pos) && showAtom(v, i));
    const perpOf = (k) => {
      const q = project(star, k);
      if (!(p.perpCorr && M)) return q.perp;
      return q.perp.map((x, a) => x - M[a][0] * q.par[0] - M[a][1] * q.par[1] - M[a][2] * q.par[2]);
    };
    const vPerp = verts.map((v) => {
      if (!v.perp) return perpOf(v.k);
      if (!(p.perpCorr && M)) return v.perp;
      return v.perp.map((x, a) => x - M[a][0] * v.pos[0] - M[a][1] * v.pos[1] - M[a][2] * v.pos[2]);
    });
    const space = p.view === 'perp' ? vPerp : verts.map((v) => v.pos);
    const perpR = winR * 1.1 * (isF(p) ? Math.max(1, ...Object.values(fScales)) * p.wscale : 1);
    const desc = { background: p.bg, axes: p.axes, radius: p.view === 'perp' ? perpR : p.radius };

    const atoms = atomsOn(p);
    if (cellsPossible(p) && p.cells && p.draw !== 'atoms' && p.view === 'par') {
      const vols = tiles.map((t) => Math.abs(det3(...t.S.map((s) => star.par[s]))));
      const vmid = VOL_SPLIT;
      const list = [], col = [], centres = [];
      const cp = hexToRgb(p.cP), co = hexToRgb(p.cO);
      tiles.forEach((t, i) => {
        const pro = vols[i] > vmid;
        if (pro) nPro++; else nObl++;
        const v = t.verts.map((q) => q.map((x, a) => t.centre[a] + (x - t.centre[a]) * p.shrink));
        for (const f of RHOMBOHEDRON_FACES) { list.push(f.map((k) => v[k])); col.push(pro ? cp : co); centres.push(t.centre); }
      });
      desc.quads = { list, col, centres, opacity: p.cellOp };
    } else if (cellsPossible(p)) {
      const vols = tiles.map((t) => Math.abs(det3(...t.S.map((s) => star.par[s]))));
      const vmid = VOL_SPLIT;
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
      const mode = atoms ? atomColourMode(p) : p.vcol, cmap = atoms ? p.acmap : p.vcmap;
      const one = hexToRgb(atoms ? p.ac : p.vc);
      const siteCol = { n0: hexToRgb(p.cN0), n1: hexToRgb(p.cN1), bc0: hexToRgb(p.cBC0), bc1: hexToRgb(p.cBC1) };
      verts.forEach((v, i) => {
        if (!keepV[i]) return;
        pos.push(space[i]);
        if (mode === 'one') col.push(one);
        else if (mode === 'site') col.push(siteCol[v.cls || (v.k.reduce((a, b) => a + b, 0) & 1 ? 'n1' : 'n0')]);
        else if (mode === 'coord') col.push(rgbOf(cmap, Math.max(0, Math.min(1, (coord[i] - 4) / 8))));
        else {
          const q = vPerp[i];
          col.push(rgbOf(cmap, Math.min(1, Math.hypot(q[0] - wc[0], q[1] - wc[1], q[2] - wc[2]) / winR)));
        }
      });
      desc.points = { pos, col, r: atoms ? p.ar : p.vr, exportR: atoms ? p.ar : undefined };
      if (atoms && atomColourMode(p) === 'coord') {
        // Histogram over vertices well inside the cluster (complete stars).
        const h = {};
        verts.forEach((v, i) => { if (keepV[i] && Math.hypot(...v.pos) < p.radius - 1.5) h[coord[i]] = (h[coord[i]] || 0) + 1; });
        const ks = Object.keys(h).map(Number).sort((a, b) => a - b);
        if (ks.length) coordInfo = ` · coordination (interior) ${ks.map((k) => `${k}:${h[k]}`).join(' ')}`;
      }
    }
    if (p.view === 'perp' && p.showWin) {
      const outline = (sc, sphere) => {
        const segs = [];
        if (sphere) {
          const r = sphereR * sc;
          for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 48; i++) {
            const t0 = (i * Math.PI) / 24, t1 = ((i + 1) * Math.PI) / 24;
            const pt = (t) => { const a = [Math.cos(t) * r, Math.sin(t) * r]; return ring === 0 ? [wc[0] + a[0], wc[1] + a[1], wc[2]] : ring === 1 ? [wc[0] + a[0], wc[1], wc[2] + a[1]] : [wc[0], wc[1] + a[0], wc[2] + a[1]]; };
            segs.push([pt(t0), pt(t1)]);
          }
        } else {
          const sp = (q) => q.map((x, a) => wc[a] + (x - wc[a]) * sc);
          for (const f of zonohedronFaces(W)) for (let i = 0; i < 4; i++) segs.push([sp(f[i]), sp(f[(i + 1) % 4])]);
        }
        return segs;
      };
      if (isF(p)) {
        const colOf = { n0: p.cN0, n1: p.cN1, bc0: p.cBC0, bc1: p.cBC1 };
        desc.wire = F_CLASSES.filter((k) => fScales[k] > 0).map((k) => ({ segs: outline(fScales[k] * p.wscale, p.window === 'sphere'), col: colOf[k] }));
      } else {
        const win = p.method === 'window';
        desc.wire = { segs: outline(win ? p.wscale : 1, win && p.window === 'sphere'), col: '#7aa2f7' };
      }
    }
    let scafInfo = '';
    if (scaf) {
      const vols = scaf.tiles.map((t) => Math.abs(det3(...t.S.map((k) => star.par[k]))));
      const vmid = VOL_SPLIT;
      const pro = vols.map((v) => v > vmid);
      if (p.scafStyle !== 'edges') {
        const list = [], col = [], centres = [];
        const cp = hexToRgb(p.cP), co = hexToRgb(p.cO);
        scaf.tiles.forEach((t, i) => {
          const v = t.verts.map((q) => q.map((x, a) => t.centre[a] + (x - t.centre[a]) * p.scafShrink));
          for (const f of RHOMBOHEDRON_FACES) { list.push(f.map((k) => v[k])); col.push(pro[i] ? cp : co); centres.push(t.centre); }
        });
        desc.quads = { list, col, centres, opacity: p.scafOp };
      }
      if (p.scafStyle !== 'cells') {
        const seen = new Set(), segs = [];
        for (const t of scaf.tiles) for (let b = 0; b < 8; b++) for (let a = 0; a < 3; a++) {
          if (b & (1 << a)) continue;
          const k = `${siteKey(t.sites[b])}|${siteKey(t.sites[b | (1 << a)])}`;
          if (seen.has(k)) continue;
          seen.add(k);
          segs.push([t.verts[b], t.verts[b | (1 << a)]]);
        }
        desc.edges = [].concat(desc.edges || [], [{ segs, col: p.scafEc, opacity: 1, strutScale: 1.6 }]);
      }
      // Corners on occupied sites (within the atom radius).
      const occ = new Map(verts.map((v) => [siteKey(v.site), v.cls]));
      const inR = new Map();
      for (const t of scaf.tiles) t.sites.forEach((m, b) => { if (Math.hypot(...t.verts[b]) <= p.radius) inR.set(siteKey(m), occ.get(siteKey(m)) || 'none'); });
      const h = {};
      for (const c of inR.values()) h[c] = (h[c] || 0) + 1;
      const nPr = pro.filter(Boolean).length;
      scafInfo = ` · scaffold (edge ${scaf.edge.toFixed(3)}): ${scaf.tiles.length} cells (prolate ${nPr} / oblate ${scaf.tiles.length - nPr}); corners ${['n0', 'n1', 'bc0', 'bc1', 'none'].filter((k) => h[k]).map((k) => `${k === 'none' ? 'unoccupied' : k} ${h[k]}`).join(' / ')}`;
      // Decoration: atoms inside cells or on their faces, not on corners.
      const dec = {};
      let nDec = 0;
      verts.forEach((v, i) => { if (inScaf[i] === 'cell') { dec[v.cls] = (dec[v.cls] || 0) + 1; nDec++; } });
      scafInfo += `; decoration ${F_CLASSES.filter((k) => dec[k]).map((k) => `${k} ${dec[k]}`).join(' / ') || 'none'} (${(nDec / Math.max(1, scaf.tiles.length)).toFixed(2)} per cell)`;
      const outside = inScaf.filter((x) => !x).length;
      if (outside) scafInfo += `; ${outside} atoms outside the scaffold${fShown === 'inside' ? ' (hidden)' : ''}`;
    }
    const nv = keepV.filter(Boolean).length;
    const strainInfo = M ? ` · |A| = ${Math.hypot(...M.flat()).toFixed(4)}${Md ? ` (DMS ×${p.dmsAmp})` : ''}` : '';
    desc.info = `${tiles.length ? `${tiles.length} cells (prolate ${nPro} / oblate ${nObl} = ${(nPro / Math.max(1, nObl)).toFixed(3)}, τ = 1.618) · ` : ''}${nv} vertices · ${edges.length} edges${fInfo}${scafInfo}${strainInfo}${coordInfo}`;
    return desc;
  },
};
