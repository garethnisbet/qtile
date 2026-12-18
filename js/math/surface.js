// ============================================================
// js/math/surface.js — iso-lines and iso-surfaces of sampled fields
// ------------------------------------------------------------
// isolines:  marching squares, segments joined into polylines (for SVG
//            masks / laser cutting of photonic patterns).
// isosurface: naive surface nets (one vertex per sign-changing cell,
//            one quad per sign-changing grid edge) — smooth, watertight
//            inside the box, and no 256-case tables.
// ============================================================

/**
 * Iso-lines of a res×res field at level `iso`, in grid coordinates (x, y).
 * @returns Array of polylines (arrays of [x, y]); closed ones repeat point 0.
 */
export function isolines(f, res, iso) {
  const segs = [];
  const v = (x, y) => f[y * res + x] - iso;
  const lerp = (a, b) => a / (a - b);
  for (let y = 0; y < res - 1; y++) for (let x = 0; x < res - 1; x++) {
    const a = v(x, y), b = v(x + 1, y), c = v(x + 1, y + 1), d = v(x, y + 1);
    const code = (a > 0) | ((b > 0) << 1) | ((c > 0) << 2) | ((d > 0) << 3);
    if (code === 0 || code === 15) continue;
    // Edge points: 0 bottom (a-b), 1 right (b-c), 2 top (d-c), 3 left (a-d)
    const P = [
      () => [x + lerp(a, b), y], () => [x + 1, y + lerp(b, c)],
      () => [x + lerp(d, c), y + 1], () => [x, y + lerp(a, d)],
    ];
    const pairs = {
      1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 6: [[0, 2]], 7: [[3, 2]],
      8: [[2, 3]], 9: [[2, 0]], 11: [[2, 1]], 12: [[1, 3]], 13: [[1, 0]], 14: [[0, 3]],
    };
    let pp = pairs[code];
    if (code === 5 || code === 10) {
      // Saddle: decide by the centre value.
      const centre = (a + b + c + d) / 4 > 0;
      pp = code === 5 ? (centre ? [[3, 2], [1, 0]] : [[3, 0], [1, 2]])
                      : (centre ? [[0, 3], [2, 1]] : [[0, 1], [2, 3]]);
    }
    for (const [i, j] of pp) segs.push([P[i](), P[j]()]);
  }
  return joinSegments(segs);
}

function joinSegments(segs) {
  const key = (p) => `${Math.round(p[0] * 1e6)},${Math.round(p[1] * 1e6)}`;
  const ends = new Map(); // key → list of [segIndex, whichEnd]
  segs.forEach((s, i) => {
    for (const e of [0, 1]) {
      const k = key(s[e]);
      if (!ends.has(k)) ends.set(k, []);
      ends.get(k).push([i, e]);
    }
  });
  const used = new Uint8Array(segs.length);
  const lines = [];
  const follow = (line, p) => {
    for (;;) {
      const c = ends.get(key(p)) || [];
      const nxt = c.find(([i]) => !used[i]);
      if (!nxt) return;
      const [i, e] = nxt;
      used[i] = 1;
      p = segs[i][1 - e];
      line.push(p);
    }
  };
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const line = [segs[i][0], segs[i][1]];
    follow(line, segs[i][1]);
    const back = [segs[i][0]];
    follow(back, segs[i][0]);
    lines.push(back.slice(1).reverse().concat(line));
  }
  return lines;
}

/**
 * Surface nets over a res³ field (x fastest), level iso.
 * Positions are mapped from grid index i to lo + i·step.
 * @returns {{positions: Float32Array, indices: Uint32Array}}
 */
export function isosurface(f, res, iso, lo = 0, step = 1) {
  const idx = (x, y, z) => (z * res + y) * res + x;
  const n = res - 1;
  const cellVert = new Int32Array(n * n * n).fill(-1);
  const pos = [];
  const cornerOff = [];
  for (let c = 0; c < 8; c++) cornerOff.push([c & 1, (c >> 1) & 1, (c >> 2) & 1]);
  const edgesC = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const val = new Float64Array(8);
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let mask = 0;
    for (let c = 0; c < 8; c++) {
      const o = cornerOff[c];
      val[c] = f[idx(x + o[0], y + o[1], z + o[2])] - iso;
      if (val[c] > 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    for (const [a, b] of edgesC) {
      if ((val[a] > 0) === (val[b] > 0)) continue;
      const t = val[a] / (val[a] - val[b]);
      const oa = cornerOff[a], ob = cornerOff[b];
      sx += oa[0] + t * (ob[0] - oa[0]);
      sy += oa[1] + t * (ob[1] - oa[1]);
      sz += oa[2] + t * (ob[2] - oa[2]);
      cnt++;
    }
    cellVert[(z * n + y) * n + x] = pos.length / 3;
    pos.push(lo + (x + sx / cnt) * step, lo + (y + sy / cnt) * step, lo + (z + sz / cnt) * step);
  }
  const ind = [];
  const cv = (x, y, z) => cellVert[(z * n + y) * n + x];
  // For each grid edge with a sign change, join the 4 cells around it.
  for (let z = 0; z < res; z++) for (let y = 0; y < res; y++) for (let x = 0; x < res; x++) {
    const a = f[idx(x, y, z)] > iso;
    // edge along +x: cells (x, y-1..y, z-1..z)
    if (x < n && y > 0 && z > 0 && y < res - 1 && z < res - 1 && a !== (f[idx(x + 1, y, z)] > iso)) {
      quad(cv(x, y - 1, z - 1), cv(x, y, z - 1), cv(x, y, z), cv(x, y - 1, z), a);
    }
    if (y < n && x > 0 && z > 0 && x < res - 1 && z < res - 1 && a !== (f[idx(x, y + 1, z)] > iso)) {
      quad(cv(x - 1, y, z - 1), cv(x - 1, y, z), cv(x, y, z), cv(x, y, z - 1), a);
    }
    if (z < n && x > 0 && y > 0 && x < res - 1 && y < res - 1 && a !== (f[idx(x, y, z + 1)] > iso)) {
      quad(cv(x - 1, y - 1, z), cv(x, y - 1, z), cv(x, y, z), cv(x - 1, y, z), a);
    }
  }
  function quad(p, q, r, s, flip) {
    if (p < 0 || q < 0 || r < 0 || s < 0) return;
    if (flip) ind.push(p, q, r, p, r, s);
    else ind.push(p, r, q, p, s, r);
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(ind) };
}
