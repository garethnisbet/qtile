// ============================================================
// js/math/penrose.js — P3 Penrose tiling by Robinson-triangle inflation
// ------------------------------------------------------------
// A direct port of Penrose-Tiling/penrose.py (scipython.com), which
// came with the Quasicrystal/Penrose-Tiling project. Vertices are complex
// numbers, stored as [re, im].
//
//   BtileL: "large" Robinson triangle (sides 1:1:phi), the half of a thick
//           rhombus. Inflates into 3 triangles.
//   BtileS: "small" Robinson triangle (sides 1:1:psi), the half of a thin
//           rhombus. Inflates into 2.
// A and C are the vertices at the equal base angles; B is at the apex.
// ============================================================

export const PSI = (Math.sqrt(5) - 1) / 2;  // 1/phi
export const PSI2 = 1 - PSI;                // psi^2
export const PHI = 1 / PSI;
const TOL = 1e-5;

const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const scl = (a, s) => [a[0] * s, a[1] * s];
const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const abs = (a) => Math.hypot(a[0], a[1]);
const lin = (s, a, t, b) => [s * a[0] + t * b[0], s * a[1] + t * b[1]];
export const cis = (t) => [Math.cos(t), Math.sin(t)];

/** A Robinson triangle; kind 'L' or 'S'. */
export function tri(kind, A, B, C) { return { kind, A, B, C }; }

/** One inflation step of one triangle (penrose.py BtileL/BtileS.inflate). */
export function inflateTri(t) {
  const { A, B, C } = t;
  if (t.kind === 'L') {
    const D = lin(PSI2, A, PSI, C);
    const E = lin(PSI2, A, PSI, B);
    return [tri('L', D, E, A), tri('S', E, D, B), tri('L', C, D, B)];
  }
  const D = lin(PSI, A, PSI2, B);
  return [tri('S', D, C, A), tri('L', C, D, B)];
}

/** Centre of the rhombus the triangle makes with its mirror image. */
export const centre = (t) => scl(add(t.A, t.C), 0.5);
export const centroid = (t) => [(t.A[0] + t.B[0] + t.C[0]) / 3, (t.A[1] + t.B[1] + t.C[1]) / 3];

/** The 4 rhombus corners (or the 3 triangle corners). */
export function corners(t, rhombus = true) {
  if (!rhombus) return [t.A, t.B, t.C];
  const D = add(sub(t.A, t.B), t.C);
  return [t.A, t.B, t.C, D];
}

/** Drop triangles that give the same rhombus (same centre) — remove_dupes. */
// In triangle mode the key is the centroid instead: the two halves of a
// rhombus share a rhombus centre, and only true duplicates may go.
export function removeDupes(tris, key = centre) {
  // penrose.py sorts and compares neighbours; a hash on rounded keys also
  // catches pairs that the sort does not put side by side.
  const seen = new Set();
  const out = [];
  for (const t of tris) {
    const c = key(t);
    const k = `${Math.round(c[0] / TOL / 10)},${Math.round(c[1] / TOL / 10)}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out;
}

/**
 * SVG path data of the arc about U between sides UV and UW (get_arc_d).
 * half_arc: the arc stops on the triangle base (rhombus drawn as triangles).
 */
function arcD(U, V, W, halfArc) {
  let start = scl(add(U, V), 0.5);
  let end = scl(add(U, W), 0.5);
  const r = abs(sub(V, U)) / 2;
  if (halfArc) {
    const UN = sub(add(V, W), scl(U, 2));
    end = add(U, scl(UN, r / abs(UN)));
  }
  const US = sub(start, U), UE = sub(end, U);
  if (US[0] * UE[1] - US[1] * UE[0] > 0) [start, end] = [end, start];
  return `M ${start[0]} ${start[1]} A ${r} ${r} 0 0 0 ${end[0]} ${end[1]}`;
}

/** The two matching-rule arcs, about A and C. */
export function arcs(t, halfArc = false) {
  const D = add(sub(t.A, t.B), t.C);
  return [arcD(t.A, t.B, D, halfArc), arcD(t.C, t.B, D, halfArc)];
}

/** The starting configurations of the original examples. */
export function seed(name, scale = 1) {
  const s = scale;
  switch (name) {
    case 'sun': { // example4: five BtileS about the origin
      const rot = cis(Math.PI / 5);
      const A1 = [s, 0], B = [0, 0];
      // example4.py: C1 = C2 = A1·rot, A2 = A3 = C1·rot, C3 = C4 = A3·rot, A4 = A5 = C4·rot
      const C1 = mul(A1, rot), C2 = C1;
      const A2 = mul(C1, rot), A3 = A2;
      const C3 = mul(A3, rot), C4 = C3;
      const A4 = mul(C4, rot), A5 = A4;
      const C5 = scl(A1, -1);
      // Five triangles fill the upper half; the reflection fills the rest.
      return [tri('S', A1, B, C1), tri('S', A2, B, C2), tri('S', A3, B, C3),
              tri('S', A4, B, C4), tri('S', A5, B, C5)];
    }
    case 'star': { // example3: five BtileL — a star with five-fold symmetry
      const rot = cis(2 * Math.PI / 5);
      const B1 = [s, 0], p = mul(B1, rot), q = mul(p, rot);
      const C5 = [-s * PHI, 0];
      const inv = cis(-2 * Math.PI / 5);
      const r = mul(C5, inv), ss = mul(r, inv);
      const O = [0, 0];
      const Bs = [B1, p, p, q, q], Cs = [ss, ss, r, r, C5];
      return Bs.map((b, i) => tri('L', O, b, Cs[i]));
    }
    case 'bl': { // example1: one BtileL
      const rot = cis(2 * Math.PI / 5);
      return [tri('L', [-s / 2, 0], scl(rot, s / 2), [s / 2 / PSI, 0])];
    }
    case 'bs': {
      const rot = cis(Math.PI / 5);
      return [tri('S', [s, 0], [0, 0], mul([s, 0], rot))];
    }
    default: throw new Error(`unknown seed ${name}`);
  }
}

/**
 * Build the tiling (PenroseP3.make_tiling).
 * opts: { seed, ngen, rhombus, reflectX, rotate, flipX, flipY, scale }
 */
export function makeTiling(opts) {
  const o = { seed: 'sun', ngen: 5, rhombus: true, reflectX: true, rotate: 0,
              flipX: false, flipY: false, scale: 1, ...opts };
  let els = seed(o.seed, o.scale);
  for (let g = 0; g < o.ngen; g++) els = els.flatMap(inflateTri);
  if (o.rhombus) els = removeDupes(els);
  if (o.reflectX) {
    const conj = (p) => [p[0], -p[1]];
    els = els.concat(els.map((t) => tri(t.kind, conj(t.A), conj(t.B), conj(t.C))));
    // The mirror images that land on the axis duplicate their originals.
    els = removeDupes(els, o.rhombus ? centre : centroid);
  }
  const xf = [];
  if (o.rotate) { const r = cis(o.rotate); xf.push((p) => mul(p, r)); }
  if (o.flipY) xf.push((p) => [-p[0], p[1]]);
  if (o.flipX) xf.push((p) => [p[0], -p[1]]);
  if (xf.length) {
    const f = (p) => xf.reduce((q, fn) => fn(q), p);
    els = els.map((t) => tri(t.kind, f(t.A), f(t.B), f(t.C)));
  }
  return els;
}
