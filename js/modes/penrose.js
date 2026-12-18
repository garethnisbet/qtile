// Mode: Penrose P3 tiling by Robinson-triangle inflation (penrose.py).
import { makeTiling, corners, arcs, PSI } from '../math/penrose.js';
import { bboxOf, seeded } from './common.js';

export default {
  id: 'penrose',
  label: 'Penrose — inflation',
  kind: '2d',
  blurb: 'P3 rhombus tiling grown by repeatedly inflating Robinson triangles (port of penrose.py). The arcs are Conway\'s matching-rule decorations.',
  params: [
    { group: 'Tiling' },
    { key: 'seed', type: 'select', label: 'Start', value: 'sun', options: [['sun', 'Sun (5 small triangles)'], ['star', 'Star (5 large triangles)'], ['bl', 'One large triangle'], ['bs', 'One small triangle']] },
    { key: 'ngen', type: 'range', label: 'Generations', min: 0, max: 10, step: 1, value: 5 },
    { key: 'rhombus', type: 'check', label: 'Rhombuses (off: Robinson triangles)', value: true },
    { key: 'reflectX', type: 'check', label: 'Reflect about the x axis', value: true },
    { key: 'rotate', type: 'range', label: 'Rotate (°)', min: 0, max: 360, step: 1, value: 0 },
    { key: 'flipX', type: 'check', label: 'Flip x', value: false },
    { key: 'flipY', type: 'check', label: 'Flip y', value: false },
    { group: 'Style' },
    { key: 'drawTiles', type: 'check', label: 'Tiles', value: true },
    { key: 'cL', type: 'color', label: 'Thick tile', value: '#f2b134' },
    { key: 'cS', type: 'color', label: 'Thin tile', value: '#2f6db5' },
    { key: 'random', type: 'check', label: 'Random tile colours', value: false },
    { key: 'rseed', type: 'range', label: 'Colour seed', min: 1, max: 100, step: 1, value: 1, show: (p) => p.random },
    { key: 'opacity', type: 'range', label: 'Tile opacity', min: 0, max: 1, step: 0.01, value: 0.95 },
    { key: 'stroke', type: 'color', label: 'Edge colour', value: '#14141c' },
    { key: 'sw', type: 'range', label: 'Edge width', min: 0, max: 0.3, step: 0.005, value: 0.05 },
    { key: 'drawArcs', type: 'check', label: 'Matching arcs', value: false },
    { key: 'cA', type: 'color', label: 'Arc A', value: '#e63946', show: (p) => p.drawArcs },
    { key: 'cC', type: 'color', label: 'Arc C', value: '#1d3557', show: (p) => p.drawArcs },
    { key: 'aw', type: 'range', label: 'Arc width', min: 0.01, max: 0.4, step: 0.005, value: 0.08, show: (p) => p.drawArcs },
    { key: 'dots', type: 'check', label: 'Vertex dots', value: false },
    { key: 'dotR', type: 'range', label: 'Dot size', min: 0.01, max: 0.3, step: 0.005, value: 0.06, show: (p) => p.dots },
    { key: 'dotC', type: 'color', label: 'Dot colour', value: '#ff3030', show: (p) => p.dots },
    { key: 'bg', type: 'color', label: 'Background', value: '#14141c' },
  ],

  build(p) {
    const tiles = makeTiling({
      seed: p.seed, ngen: p.ngen, rhombus: p.rhombus, reflectX: p.reflectX,
      rotate: (p.rotate * Math.PI) / 180, flipX: p.flipX, flipY: p.flipY, scale: 1,
    });
    // Edge length after ngen inflations: widths scale with it (as penrose.py).
    const edge = PSI ** p.ngen;
    const items = [];
    const all = [];
    const randCols = p.random ? seeded(p.rseed, tiles.length * 3) : null;
    const polysL = [], polysS = [];
    const randItems = [];
    tiles.forEach((t, i) => {
      const pts = corners(t, p.rhombus);
      all.push(...pts);
      if (!p.drawTiles) return;
      if (randCols) {
        const c = randCols.slice(3 * i, 3 * i + 3).map((v) => Math.round((v + 0.5) * 255));
        randItems.push({ t: 'poly', pts, fill: `rgb(${c})`, alpha: p.opacity });
      } else (t.kind === 'L' ? polysL : polysS).push(pts);
    });
    const sw = p.sw * edge;
    if (p.drawTiles) {
      if (randCols) items.push(...randItems.map((it) => ({ ...it, stroke: p.stroke, sw })));
      else {
        items.push({ t: 'polys', list: polysL, fill: p.cL, alpha: p.opacity, stroke: p.stroke, sw });
        items.push({ t: 'polys', list: polysS, fill: p.cS, alpha: p.opacity, stroke: p.stroke, sw });
      }
    } else {
      items.push({ t: 'polys', list: tiles.map((t) => corners(t, p.rhombus)), fill: 'none', stroke: p.stroke, sw: Math.max(sw, edge * 0.02) });
    }
    if (p.drawArcs) {
      const dA = [], dC = [];
      for (const t of tiles) { const [a, c] = arcs(t, !p.rhombus); dA.push(a); dC.push(c); }
      items.push({ t: 'path', d: dA.join(' '), fill: 'none', stroke: p.cA, sw: p.aw * edge, noExtrude: true });
      items.push({ t: 'path', d: dC.join(' '), fill: 'none', stroke: p.cC, sw: p.aw * edge, noExtrude: true });
    }
    if (p.dots) {
      const seen = new Map();
      for (const v of all) seen.set(`${v[0].toFixed(6)},${v[1].toFixed(6)}`, v);
      items.push({ t: 'circles', pts: [...seen.values()], r: p.dotR * edge, fill: p.dotC, noExtrude: true });
    }
    const L = tiles.filter((t) => t.kind === 'L').length;
    return {
      items, bounds: bboxOf(all, 0.03), background: p.bg,
      info: `${tiles.length} ${p.rhombus ? 'rhombuses' : 'triangles'} · thick/thin = ${(L / Math.max(1, tiles.length - L)).toFixed(4)} (φ = 1.6180)`,
    };
  },
};
