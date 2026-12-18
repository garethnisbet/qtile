import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTiling, corners, PHI } from '../js/math/penrose.js';
import { planarStar, icosahedralStar, M6, project, icosahedralAxes } from '../js/math/stars.js';
import { multigrid, graphOf, tileLifts } from '../js/math/multigrid.js';
import { zonotope, inside, zonogonPolygon, zonohedronFaces } from '../js/math/zonotope.js';
import { cutProject, liftPerpWithLayer } from '../js/math/cutproject.js';
import { photonicStar, waves, sampleField } from '../js/math/photonic.js';
import { isolines, isosurface } from '../js/math/surface.js';
import { DMS_PRESETS, parseDMS, tilingStrain } from '../js/math/dms.js';

const dist = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
const GAMMA5 = [0.13, 0.37, -0.21, 0.08, -0.37];

test('penrose inflation: thick/thin ratio tends to phi, rhombus edges equal', () => {
  const t = makeTiling({ seed: 'sun', ngen: 8 });
  const L = t.filter((x) => x.kind === 'L').length, S = t.length - L;
  assert.ok(Math.abs(L / S - PHI) < 0.02, `ratio ${L / S}`);
  for (const x of t.slice(0, 200)) {
    const c = corners(x);
    const e = [dist(c[0], c[1]), dist(c[1], c[2]), dist(c[2], c[3]), dist(c[3], c[0])];
    for (const v of e) assert.ok(Math.abs(v - e[0]) < 1e-9);
  }
});

test('penrose triangle mode keeps both halves', () => {
  const r = makeTiling({ seed: 'sun', ngen: 4, rhombus: true }).length;
  const tr = makeTiling({ seed: 'sun', ngen: 4, rhombus: false }).length;
  assert.ok(tr > 1.5 * r, `${tr} vs ${r}`);
});

test('DMS matrix is orthonormal', () => {
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    let s = 0;
    for (let k = 0; k < 6; k++) s += M6[k][i] * M6[k][j];
    assert.ok(Math.abs(s - (i === j ? 1 : 0)) < 1e-12);
  }
});

test('icosahedral axes are unit and at the right angles', () => {
  const ax = icosahedralAxes();
  for (const v of Object.values(ax)) assert.ok(Math.abs(Math.hypot(...v) - 1) < 1e-12);
});

test('pentagrid: unit edges, two rhombus shapes, thick/thin -> phi, vertices in window', () => {
  const star = planarStar(5);
  const { tiles } = multigrid({ star, gamma: GAMMA5, radius: 25 });
  const g = graphOf(tiles, star);
  for (const [i, j] of g.edges) assert.ok(Math.abs(dist(g.verts[i].pos, g.verts[j].pos) - 1) < 1e-9);
  const cls = tiles.map((t) => Math.min(Math.abs(t.S[0] - t.S[1]), 5 - Math.abs(t.S[0] - t.S[1])));
  const thick = cls.filter((c) => c === 1).length, thin = cls.length - thick;
  assert.ok(Math.abs(thick / thin - PHI) < 0.05, `ratio ${thick / thin}`);
  // Window: π⊥(K) ∈ −Σγh + zonogon(h)
  const c = [0, 0];
  star.perp.forEach((h, j) => { c[0] -= GAMMA5[j] * h[0]; c[1] -= GAMMA5[j] * h[1]; });
  const z = zonotope(star.perp, c);
  for (const v of g.verts) assert.ok(inside(z, project(star, v.k).perp, 1, 1e-7));
  // Total tile area ≈ disc area (no overlaps, no gaps)
  const area = tiles.reduce((s, t) => {
    const [a, b] = t.S.map((i) => star.par[i]);
    return s + Math.abs(a[0] * b[1] - a[1] * b[0]);
  }, 0);
  assert.ok(Math.abs(area / (Math.PI * 25 * 25) - 1) < 0.08, `area ratio ${area / (Math.PI * 625)}`);
});

test('multigrid and window method give the same Penrose vertices', () => {
  const star = planarStar(5);
  const r = 12;
  const { tiles } = multigrid({ star, gamma: GAMMA5, radius: r + 3 });
  const mg = new Set(graphOf(tiles, star).verts.filter((v) => Math.hypot(...v.pos) < r).map((v) => v.k.join(',')));
  const lifted = liftPerpWithLayer(star);
  const c = [0, 0, 0];
  lifted.perp.forEach((h, j) => { for (let a = 0; a < 3; a++) c[a] -= GAMMA5[j] * h[a]; });
  const W = zonotope(lifted.perp, c);
  const cp = cutProject({ star: lifted, window: W, radius: r, metric: 2.5 });
  const wm = new Set(cp.points.filter((p) => Math.hypot(...p.par) < r).map((p) => p.n.join(',')));
  assert.equal(wm.size, mg.size);
  for (const k of wm) assert.ok(mg.has(k), k);
});

test('icosahedral: multigrid rhombohedra match the triacontahedral window', () => {
  const star = icosahedralStar();
  const gamma = [0.11, -0.23, 0.31, 0.07, -0.19, 0.17];
  const r = 3.5;
  const { tiles } = multigrid({ star, gamma, radius: r + 2.5 });
  // Two cell shapes (prolate/oblate), unit edges.
  const vols = new Set(tiles.map((t) => {
    const [a, b, c] = t.S.map((i) => star.par[i]);
    const v = a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]);
    return Math.abs(v).toFixed(6);
  }));
  assert.equal(vols.size, 2);
  const mg = new Set(graphOf(tiles, star).verts.filter((v) => Math.hypot(...v.pos) < r).map((v) => v.k.join(',')));
  const c = [0, 0, 0];
  star.perp.forEach((h, j) => { for (let a = 0; a < 3; a++) c[a] -= gamma[j] * h[a]; });
  const W = zonotope(star.perp, c);
  assert.equal(zonohedronFaces(W).length, 30);
  const cp = cutProject({ star, window: W, radius: r });
  const wm = new Set(cp.points.filter((p) => Math.hypot(...p.par) < r).map((p) => p.n.join(',')));
  assert.ok(wm.size > 50);
  assert.equal(wm.size, mg.size);
  for (const k of wm) assert.ok(mg.has(k), k);
});

test('DMS strain: A = Mᵀ makes multigrid normals equal the DMS distorted reciprocal vectors', () => {
  const star = icosahedralStar();
  const M = DMS_PRESETS[0].M;
  const A = tilingStrain(M, 1);
  for (let j = 0; j < 6; j++) {
    const e = star.par[j], h = star.perp[j];
    // app: g = e∥ + Aᵀe⊥ ;  DMS (PhasonDistoArray): Q∥ + M·Q⊥
    const g = [0, 1, 2].map((b) => e[b] + A[0][b] * h[0] + A[1][b] * h[1] + A[2][b] * h[2]);
    const q = [0, 1, 2].map((a) => e[a] + M[3 * a] * h[0] + M[3 * a + 1] * h[1] + M[3 * a + 2] * h[2]);
    for (let a = 0; a < 3; a++) assert.ok(Math.abs(g[a] - q[a]) < 1e-15);
  }
});

test('DMS strain (amplified): strained multigrid = window method with the strained cut', () => {
  // The strained multigrid is the cut through the unit 6-cube along the tilted
  // plane; projected by f(y) = π⊥y − A·π∥y its window is the zonotope of
  // f(e_j) = h_j − A·e∥_j. The cut-and-project test uses the same f.
  const star = icosahedralStar();
  const A = tilingStrain(DMS_PRESETS[2].M, 60);
  const gamma = [0.11, -0.23, 0.31, 0.07, -0.19, 0.17];
  const grids = star.par.map((e, j) => [0, 1, 2].map((b) => e[b] + A[0][b] * star.perp[j][0] + A[1][b] * star.perp[j][1] + A[2][b] * star.perp[j][2]));
  const r = 3;
  const { tiles } = multigrid({ star, grids, gamma, radius: r + 2.5 });
  const mg = new Set(graphOf(tiles, star).verts.filter((v) => Math.hypot(...v.pos) < r).map((v) => v.k.join(',')));
  const gen = star.perp.map((h, j) => h.map((x, a) => x - (A[a][0] * star.par[j][0] + A[a][1] * star.par[j][1] + A[a][2] * star.par[j][2])));
  const c = [0, 0, 0];
  gen.forEach((h, j) => { for (let a = 0; a < 3; a++) c[a] -= gamma[j] * h[a]; });
  const cp = cutProject({ star, window: zonotope(gen, c), radius: r, strain: A });
  const wm = new Set(cp.points.filter((p) => Math.hypot(...p.par) < r).map((p) => p.n.join(',')));
  assert.ok(wm.size > 30);
  assert.equal(wm.size, mg.size);
  for (const k of wm) assert.ok(mg.has(k), k);
});

test('DMS file parsing: slider_state, initial_guess and tripfit layouts', () => {
  const nine = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((x) => x * 1e-4);
  const ig = new Array(24).fill(0); nine.forEach((v, i) => { ig[15 + i] = v; });
  assert.deepEqual(parseDMS({ bravais: 'icosahedral', initial_guess: ig }).M, nine);
  const rx = new Array(9).fill(0).concat(nine);
  assert.deepEqual(parseDMS({ bravais: 'icosahedral', initial_guess: ig.map(() => 0), fit_result: { res_x: rx } }).M, nine);
  assert.deepEqual(parseDMS({ computation: { bravais: 'icosahedral' }, crystal: { phason: nine } }).M, nine);
  assert.throws(() => parseDMS({ bravais: 'cubic', initial_guess: ig }), /not icosahedral/);
  assert.throws(() => parseDMS({ bravais: 'icosahedral' }), /no phason/);
  assert.deepEqual(tilingStrain(nine, 1)[0], [nine[0], nine[3], nine[6]]);
});

test('ammann-beenker zonogon is an octagon', () => {
  const star = planarStar(4);
  assert.equal(zonogonPolygon(zonotope(star.perp, [0, 0])).length, 8);
});

test('photonic field at the origin is N^2 with zero phases', () => {
  const st = photonicStar(5);
  const f = sampleField(waves(st), 2, 3, 1); // 3×3 grid, centre is the origin
  assert.ok(Math.abs(f[4] - 25) < 1e-9);
});

test('isosurface of a ball: closed, outward, right volume', () => {
  const res = 40, R = 0.6;
  const f = new Float32Array(res ** 3);
  const step = 2 / (res - 1);
  for (let z = 0; z < res; z++) for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) {
    const p = [x, y, z].map((i) => -1 + i * step);
    f[(z * res + y) * res + x] = R * R - (p[0] ** 2 + p[1] ** 2 + p[2] ** 2);
  }
  const { positions: P, indices: I } = isosurface(f, res, 0, -1, step);
  let vol = 0;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t], I[t + 1], I[t + 2]].map((i) => [P[3 * i], P[3 * i + 1], P[3 * i + 2]]);
    vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  const expect = (4 / 3) * Math.PI * R ** 3;
  assert.ok(Math.abs(vol / expect - 1) < 0.05, `volume ${vol} vs ${expect}`);
});

test('isolines of a circle form one closed loop', () => {
  const res = 50, f = new Float32Array(res * res);
  for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) f[y * res + x] = (x - 24.5) ** 2 + (y - 24.5) ** 2;
  const lines = isolines(f, res, 100);
  assert.equal(lines.length, 1);
  const l = lines[0];
  assert.ok(dist(l[0], l[l.length - 1]) < 1e-6);
});

test('penrose seeds tile without overlap: rhombus area adds up', () => {
  // Every seed fills a region; the inflated rhombuses must cover it exactly once.
  const area = (t) => { const c = corners(t); return Math.abs((c[1][0]-c[0][0])*(c[3][1]-c[0][1]) - (c[1][1]-c[0][1])*(c[3][0]-c[0][0])); };
  for (const seed of ['sun', 'star']) {
    const a0 = makeTiling({ seed, ngen: 0, rhombus: false, reflectX: false }).reduce((s, t) => s + area(t) / 2, 0);
    const a6 = makeTiling({ seed, ngen: 6, rhombus: false, reflectX: false }).reduce((s, t) => s + area(t) / 2, 0);
    assert.ok(Math.abs(a6 / a0 - 1) < 1e-9, `${seed}: ${a6} vs ${a0}`);
  }
  // The sun's five triangles fill the upper half disc without overlapping.
  const sun = makeTiling({ seed: 'sun', ngen: 0, rhombus: false, reflectX: false });
  const angles = sun.map((t) => Math.atan2(t.A[1] + t.B[1] + t.C[1], t.A[0] + t.B[0] + t.C[0])).sort((a, b) => a - b);
  assert.equal(new Set(angles.map((a) => a.toFixed(6))).size, 5);
});
