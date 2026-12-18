// Mode: 1D quasicrystal cut from the square lattice Z² (Quasi2dProjection.py).
import { TAU } from '../math/stars.js';

const ALPHAS = {
  golden: [TAU, 'golden τ → Fibonacci chain'],
  silver: [1 + Math.SQRT2, 'silver 1+√2 → octonacci'],
  bronze: [(3 + Math.sqrt(13)) / 2, 'bronze (3+√13)/2'],
  sqrt2: [Math.SQRT2, '√2'],
  rational: [3 / 2, '3/2 — periodic approximant'],
};

export default {
  id: 'fib',
  label: 'Cut & project — 1D strip',
  kind: '2d',
  blurb: 'The textbook cut-and-project: a strip of slope 1/α through the square lattice. Points inside the strip project onto E∥ as a chain of long and short tiles. The strip width is the projection of the unit square (the window). Phason strain shears the lattice before projection, as in Quasi2dProjection.py.',
  params: [
    { group: 'Cut' },
    { key: 'alpha', type: 'select', label: 'Slope α', value: 'golden', options: [...Object.entries(ALPHAS).map(([k, v]) => [k, v[1]]), ['custom', 'custom']] },
    { key: 'custom', type: 'range', label: 'α (custom)', min: 0.2, max: 5, step: 0.001, value: 1.7, show: (p) => p.alpha === 'custom' },
    { key: 'M', type: 'range', label: 'Lattice half-size', min: 4, max: 40, step: 1, value: 13 },
    { key: 'wscale', type: 'range', label: 'Window scale', min: 0.2, max: 2, step: 0.01, value: 1 },
    { key: 'shift', type: 'range', label: 'Phason shift', min: -1, max: 1, step: 0.002, value: 0.05 },
    { key: 'U', type: 'range', label: 'Phason strain U', min: -0.5, max: 0.5, step: 0.002, value: 0 },
    { group: 'Display' },
    { key: 'lattice', type: 'check', label: 'Lattice points', value: true },
    { key: 'strip', type: 'check', label: 'Strip (window)', value: true },
    { key: 'cells', type: 'check', label: 'Unit squares of accepted points', value: false },
    { key: 'proj', type: 'check', label: 'Projection lines', value: true },
    { key: 'chain', type: 'check', label: '1D chain', value: true },
    { key: 'labels', type: 'check', label: 'L / S labels', value: true },
    { key: 'cL', type: 'color', label: 'Long tile', value: '#f2b134' },
    { key: 'cS', type: 'color', label: 'Short tile', value: '#2f6db5' },
    { key: 'cP', type: 'color', label: 'Lattice', value: '#6c7086' },
    { key: 'cA', type: 'color', label: 'Accepted', value: '#ff6b6b' },
    { key: 'bg', type: 'color', label: 'Background', value: '#14141c' },
  ],

  build(p) {
    const a = p.alpha === 'custom' ? p.custom : ALPHAS[p.alpha][0];
    // E∥ along (α, 1), E⊥ along (−1, α): the rotation R = [[α,1],[−1,α]]/√(1+α²).
    const L = Math.hypot(a, 1);
    const u = [a / L, 1 / L], v = [-1 / L, a / L];
    const width = Math.abs(u[0]) + Math.abs(u[1]); // |v_x| + |v_y|: the unit square seen along E⊥
    const half = (width / 2) * p.wscale;
    const y0 = p.shift * width;
    const M = p.M;
    const items = [];
    const lat = [], acc = [], cells = [];
    for (let i = -M; i <= M; i++) for (let j = -M; j <= M; j++) {
      // Phason strain PM = [[1, U], [0, 1]] acting on the lattice index.
      const n = [i + p.U * j, j];
      const x = n[0] * u[0] + n[1] * u[1], y = n[0] * v[0] + n[1] * v[1];
      lat.push([x, y]);
      if (Math.abs(y - y0) < half) {
        acc.push([x, y]);
        if (p.cells) {
          const sq = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([di, dj]) => {
            const m = [n[0] + di + p.U * dj, n[1] + dj];
            return [m[0] * u[0] + m[1] * u[1], m[0] * v[0] + m[1] * v[1]];
          });
          cells.push(sq);
        }
      }
    }
    const R = M * 0.98;
    const xs = acc.map((q) => q[0]).filter((x) => Math.abs(x) < R).sort((p1, p2) => p1 - p2);
    const base = -M * 0.8 - 1.5;
    if (p.cells) items.push({ t: 'polys', list: cells, fill: 'rgba(160,170,255,0.08)', stroke: '#556', sw: 0.02, noExtrude: true });
    if (p.strip) {
      items.push({ t: 'poly', pts: [[-R * 1.3, y0 - half], [R * 1.3, y0 - half], [R * 1.3, y0 + half], [-R * 1.3, y0 + half]], fill: 'rgba(120,160,255,0.12)', stroke: '#7aa2f7', sw: 0.04, noExtrude: true });
      items.push({ t: 'lines', segs: [[[-R * 1.3, y0], [R * 1.3, y0]]], stroke: '#7aa2f7', sw: 0.02, dash: [0.2, 0.15], noExtrude: true });
    }
    if (p.proj) items.push({ t: 'lines', segs: acc.filter((q) => Math.abs(q[0]) < R).map((q) => [q, [q[0], base]]), stroke: p.cA, sw: 0.015, alpha: 0.45, noExtrude: true });
    if (p.lattice) items.push({ t: 'circles', pts: lat.filter((q) => Math.abs(q[0]) < R * 1.3 && Math.abs(q[1]) < M * 0.8), r: 0.07, fill: p.cP, noExtrude: true });
    items.push({ t: 'circles', pts: acc.filter((q) => Math.abs(q[0]) < R * 1.3), r: 0.11, fill: p.cA, noExtrude: true });

    let seq = '';
    if (p.chain && xs.length > 1) {
      const gaps = xs.slice(1).map((x, i) => x - xs[i]);
      const lo = Math.min(...gaps), hi = Math.max(...gaps);
      const cut = (lo + hi) / 2;
      const h = 0.35;
      const longs = [], shorts = [];
      gaps.forEach((g, i) => {
        const isL = hi - lo > 1e-6 && g > cut;
        seq += isL ? 'L' : 'S';
        const r = [[xs[i], base - h], [xs[i + 1], base - h], [xs[i + 1], base + h], [xs[i], base + h]];
        (isL ? longs : shorts).push(r);
        if (p.labels) items.push({ t: 'text', p: [(xs[i] + xs[i + 1]) / 2, base - h - 0.55], s: isL ? 'L' : 'S', size: 0.45, fill: '#ccd', anchor: 'center', noExtrude: true });
      });
      items.push({ t: 'polys', list: longs, fill: p.cL, stroke: p.bg, sw: 0.05 });
      items.push({ t: 'polys', list: shorts, fill: p.cS, stroke: p.bg, sw: 0.05 });
      items.push({ t: 'circles', pts: xs.map((x) => [x, base]), r: 0.09, fill: '#fff', noExtrude: true });
    }
    const nL = [...seq].filter((c) => c === 'L').length, nS = seq.length - nL;
    return {
      items,
      bounds: [-R * 1.05, base - 1.6, R * 1.05, M * 0.82],
      background: p.bg,
      info: `α = ${a.toFixed(5)} · ${acc.length} points in the strip · ${seq.length ? `L/S = ${nL}/${nS} = ${(nL / Math.max(1, nS)).toFixed(4)}` : ''}${seq ? ` · ${seq.slice(0, 34)}${seq.length > 34 ? '…' : ''}` : ''}`,
    };
  },
};
