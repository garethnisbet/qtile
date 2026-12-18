// Mode: 2D cut-and-project tilings from Z^N (de Bruijn multigrid or strict window).
import { planarStar, project } from '../math/stars.js';
import { multigrid, graphOf, rhombusPolygon } from '../math/multigrid.js';
import { zonotope, zonogonPolygon } from '../math/zonotope.js';
import { cutProject, liftPerpWithLayer } from '../math/cutproject.js';
import { gridOffsets, strainMatrix, strainSchema, paletteColors, PALETTES, bboxOf } from './common.js';
import { cssColor } from '../math/colormaps.js';

const NAMES = { 3: '3 — periodic (lozenges)', 4: '4 — Ammann–Beenker (8-fold)', 5: '5 — Penrose (10-fold)', 6: '6 — Stampfli-like (12-fold)', 7: '7 — 14-fold', 8: '8 — 16-fold', 9: '9 — 18-fold', 10: '10 — 20-fold', 11: '11 — 22-fold', 12: '12 — 24-fold' };
const windowOK = (p) => p.N === 4 || p.N === 5;

export default {
  id: 'cp2d',
  label: 'Cut & project — 2D',
  kind: '2d',
  blurb: 'A plane cut through the hypercubic lattice Z^N. Tiles come from de Bruijn\'s multigrid (dual to the cut); the window method instead keeps the lattice points whose E⊥ projection lands in the acceptance window. Phason shift moves the window; phason strain tilts the cut.',
  params: [
    { group: 'Lattice' },
    { key: 'N', type: 'select', label: 'Grids N (Z^N)', value: 5, options: Object.entries(NAMES).map(([k, v]) => [Number(k), v]) },
    { key: 'method', type: 'select', label: 'Method', value: 'multigrid', options: [['multigrid', 'Multigrid — tiles'], ['window', 'Window — points & edges (N = 4, 5)']] },
    { type: 'note', text: 'The window method needs a perpendicular space this app can test exactly: N = 4 or 5.', show: (p) => p.method === 'window' && !windowOK(p) },
    { key: 'radius', type: 'range', label: 'Radius (edges)', min: 3, max: 60, step: 0.5, value: 14 },
    { group: 'Phason' },
    { key: 'sx', type: 'range', label: 'Shift x⊥', min: -1.5, max: 1.5, step: 0.005, value: 0 },
    { key: 'sy', type: 'range', label: 'Shift y⊥', min: -1.5, max: 1.5, step: 0.005, value: 0 },
    { key: 'layer', type: 'range', label: 'Σγ (0 = Penrose)', min: -1, max: 1, step: 0.01, value: 0, title: 'Sum of the grid offsets. Non-zero gives a generalised Penrose tiling when N = 5.' },
    { key: 'jitter', type: 'range', label: 'Random offsets', min: 0, max: 1, step: 0.01, value: 0.35, title: 'Zero-sum random grid offsets keep the grid generic (no three lines through one point).' },
    { key: 'seed', type: 'range', label: 'Offset seed', min: 1, max: 200, step: 1, value: 7 },
    { group: 'Phason strain (tilt of the cut)', open: false },
    ...strainSchema(2, 2, 0.25),
    { group: 'Display' },
    { key: 'view', type: 'select', label: 'Main view', value: 'par', options: [['par', 'E∥ — physical space'], ['perp', 'E⊥ — perpendicular space']] },
    { key: 'inset', type: 'check', label: 'E⊥ inset', value: true },
    { key: 'tiles', type: 'check', label: 'Tiles', value: true },
    { key: 'colour', type: 'select', label: 'Colour by', value: 'type', options: [['type', 'rhombus shape'], ['orient', 'orientation'], ['perp', '|E⊥| of centre'], ['one', 'single colour']] },
    { key: 'palette', type: 'select', label: 'Palette', value: 'classic', options: PALETTES },
    { key: 'one', type: 'color', label: 'Tile colour', value: '#8fb3e0', show: (p) => p.colour === 'one' },
    { key: 'opacity', type: 'range', label: 'Tile opacity', min: 0, max: 1, step: 0.01, value: 0.95 },
    { key: 'edges', type: 'check', label: 'Edges', value: true },
    { key: 'ec', type: 'color', label: 'Edge colour', value: '#14141c' },
    { key: 'ew', type: 'range', label: 'Edge width', min: 0.005, max: 0.3, step: 0.005, value: 0.05 },
    { key: 'verts', type: 'check', label: 'Vertices', value: false },
    { key: 'vr', type: 'range', label: 'Vertex size', min: 0.02, max: 0.3, step: 0.005, value: 0.07, show: (p) => p.verts },
    { key: 'vc', type: 'color', label: 'Vertex colour', value: '#ffffff', show: (p) => p.verts },
    { key: 'grid', type: 'check', label: 'Dual grid (de Bruijn)', value: false },
    { key: 'gc', type: 'color', label: 'Grid colour', value: '#ff5050', show: (p) => p.grid },
    { key: 'bg', type: 'color', label: 'Background', value: '#14141c' },
  ],

  build(p) {
    const N = Number(p.N);
    const star = planarStar(N);
    const gamma = gridOffsets(star, p);
    const M = strainMatrix(p, 2, 2);
    const grids = M ? star.par.map((e, j) => [0, 1].map((b) => e[b] + M[0][b] * star.perp[j][0] + M[1][b] * star.perp[j][1])) : null;
    // Window: π⊥(K) ∈ −Σγ_j h_j + π⊥([0,1]^N)
    const c = [0, 0];
    star.perp.forEach((h, j) => { c[0] -= gamma[j] * h[0]; c[1] -= gamma[j] * h[1]; });
    const W2 = zonotope(star.perp, c);
    const winPoly = zonogonPolygon(W2);

    let verts = [], edges = [], tiles = [];
    const useWindow = p.method === 'window' && windowOK({ N });
    if (useWindow) {
      let st = star, W = W2, metric;
      if (N === 5) {
        st = liftPerpWithLayer(star);
        const c3 = [0, 0, 0];
        st.perp.forEach((h, j) => { for (let a = 0; a < 3; a++) c3[a] -= gamma[j] * h[a]; });
        W = zonotope(st.perp, c3);
        metric = 2.5;
      }
      const strain = M ? (N === 5 ? [...M, [0, 0]] : M) : null;
      const cp = cutProject({ star: st, window: W, radius: p.radius, strain, metric });
      verts = cp.points.map((q) => ({ k: q.n, pos: q.par }));
      edges = cp.edges;
    } else {
      tiles = multigrid({ star, grids, gamma, radius: p.radius }).tiles;
      const g = graphOf(tiles, star);
      verts = g.verts; edges = g.edges;
    }

    const items = [];
    const ntypes = Math.floor(N / 2);
    const type = (S) => { const d = Math.abs(S[0] - S[1]); return Math.min(d, N - d) - 1; };
    const pc = paletteColors(p.palette, p.colour === 'orient' ? N * (N - 1) / 2 : ntypes);
    const perpOf = (k) => project(star, k).perp;
    const wc = W2.centre;
    const wr = Math.max(...winPoly.map((q) => Math.hypot(q[0] - wc[0], q[1] - wc[1])));

    if (p.tiles && tiles.length) {
      if (p.colour === 'perp') {
        for (const t of tiles) {
          // centre of the tile lifted: K + ½ on the crossing axes
          const k = Array.from(t.K, (v, m) => v + (t.S.includes(m) ? 0.5 : 0));
          const q = perpOf(k);
          const r = Math.hypot(q[0] - wc[0], q[1] - wc[1]) / wr;
          items.push({ t: 'poly', pts: rhombusPolygon(t), fill: cssColor(p.palette === 'classic' ? 'viridis' : p.palette, Math.min(1, r)), alpha: p.opacity });
        }
      } else {
        const groups = new Map();
        const pairIndex = (S) => S[0] * N - (S[0] * (S[0] + 1)) / 2 + (S[1] - S[0] - 1);
        for (const t of tiles) {
          const key = p.colour === 'one' ? 0 : p.colour === 'orient' ? pairIndex(t.S) : type(t.S);
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(rhombusPolygon(t));
        }
        for (const [key, list] of groups) items.push({ t: 'polys', list, fill: p.colour === 'one' ? p.one : pc[key % pc.length], alpha: p.opacity });
      }
    }
    if (p.edges) items.push({ t: 'lines', segs: edges.map(([i, j]) => [verts[i].pos, verts[j].pos]), stroke: p.ec, sw: p.ew, noExtrude: true });
    if (p.verts) items.push({ t: 'circles', pts: verts.map((v) => v.pos), r: p.vr, fill: p.vc });
    if (p.grid) {
      // Grid lines x·g_j = n + γ_j, drawn at the tiling's scale (N/2)·x.
      const segs = [];
      const sc = N / 2, R = p.radius;
      const gs = grids || star.par;
      gs.forEach((g, j) => {
        const L = Math.hypot(...g), u = [g[0] / L, g[1] / L], t = [-u[1], u[0]];
        const nmax = Math.ceil((R / sc) * L) + 1;
        for (let n = -nmax; n <= nmax; n++) {
          const d = ((n + gamma[j]) / L) * sc;
          if (Math.abs(d) > R) continue;
          const h = Math.sqrt(R * R - d * d);
          segs.push([[u[0] * d - t[0] * h, u[1] * d - t[1] * h], [u[0] * d + t[0] * h, u[1] * d + t[1] * h]]);
        }
      });
      items.push({ t: 'lines', segs, stroke: p.gc, sw: p.ew * 0.8, alpha: 0.85, noExtrude: true });
    }

    // Perpendicular space: π⊥ of every vertex, inside the window zonogon.
    const layers = N === 5 ? paletteColors('classic', 5) : null;
    const perpPts = verts.map((v) => {
      const q = perpOf(v.k);
      if (layers) q.push(layers[(((v.k.reduce((a, b) => a + b, 0)) % 5) + 5) % 5]);
      return q;
    });
    const perpScene = {
      items: [
        { t: 'polyline', pts: winPoly, closed: true, stroke: '#9aa', sw: wr * 0.012, fill: 'rgba(120,140,200,0.10)' },
        { t: 'circles', pts: perpPts, r: wr * 0.012, fill: '#ffd166' },
        { t: 'text', p: [wc[0] - wr, wc[1] + wr * 1.02], s: N === 5 ? 'E⊥ (colour = Σn mod 5)' : 'E⊥', size: wr * 0.09, fill: '#bbc' },
      ],
      bounds: bboxOf(winPoly, 0.12), background: p.bg,
    };

    const info = `${tiles.length ? `${tiles.length} tiles · ` : ''}${verts.length} vertices · ${edges.length} edges${p.method === 'window' && !useWindow ? ' · window method needs N = 4 or 5: showing multigrid' : ''}${M && useWindow ? '' : ''}`;
    if (p.view === 'perp') return { ...perpScene, info };
    const R = p.radius;
    return {
      items, bounds: [-R * 1.03, -R * 1.03, R * 1.03, R * 1.03], background: p.bg,
      inset: p.inset ? perpScene : null, info,
    };
  },
};
