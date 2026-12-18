// ============================================================
// js/export.js — files out: SVG, PNG, GLB / STL / OBJ / PLY, JSON
// ------------------------------------------------------------
// 3D export of a 2D scene extrudes its filled polygons into tiles of a
// chosen height (with a gap, for printing or laser-cut inlays); a
// photonic intensity map becomes a closed relief solid. 3D scenes
// export their faces, surfaces, and optionally ball-and-stick solids for
// the vertices and edges (STL has no points or lines).
// ============================================================

import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { PLYExporter } from 'three/addons/exporters/PLYExporter.js';
import { buildObjects } from './view3d.js';

export function download(name, data, mime) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function downloadCanvas(name, canvas) {
  canvas.toBlob((b) => download(name, b), 'image/png');
}

// ------------------------------------------------- 2D scene → solids
const colorOf = (c) => new THREE.Color(c && c !== 'none' ? c : '#888888');

/** Merge prisms for every filled polygon / circle of a 2D scene. */
export function extrude2D(scene, { height = 0.2, gap = 0.04, base = 0 } = {}) {
  const pos = [], col = [];
  const addPrism = (pts, c, z0, z1) => {
    // Shrink about the centroid by the gap (in world units).
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const rad = Math.max(...pts.map((p) => Math.hypot(p[0] - cx, p[1] - cy))) || 1;
    const k = Math.max(0.05, 1 - gap / 2 / rad);
    let P = pts.map((p) => [cx + (p[0] - cx) * k, cy + (p[1] - cy) * k]);
    // Counter-clockwise for outward-facing side walls.
    let area = 0;
    for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; area += a[0] * b[1] - b[0] * a[1]; }
    if (area < 0) P = P.reverse();
    const tris = THREE.ShapeUtils.triangulateShape(P.map((p) => new THREE.Vector2(p[0], p[1])), []);
    const push = (x, y, z) => { pos.push(x, y, z); col.push(c.r, c.g, c.b); };
    for (const [a, b, cc] of tris) {
      push(P[a][0], P[a][1], z1); push(P[b][0], P[b][1], z1); push(P[cc][0], P[cc][1], z1);
      push(P[a][0], P[a][1], z0); push(P[cc][0], P[cc][1], z0); push(P[b][0], P[b][1], z0);
    }
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length];
      push(a[0], a[1], z0); push(b[0], b[1], z0); push(b[0], b[1], z1);
      push(a[0], a[1], z0); push(b[0], b[1], z1); push(a[0], a[1], z1);
    }
  };
  for (const it of scene.items) {
    if (it.noExtrude) continue;
    const c = colorOf(it.fill);
    if ((it.t === 'poly' || it.t === 'polys') && it.fill && it.fill !== 'none') {
      for (const pts of it.t === 'poly' ? [it.pts] : it.list) if (pts.length >= 3) addPrism(pts, c, base, base + height);
    } else if (it.t === 'circles' && it.fill && it.fill !== 'none') {
      for (const p of it.pts) {
        const ring = Array.from({ length: 20 }, (_, i) => [p[0] + it.r * Math.cos((i * Math.PI) / 10), p[1] + it.r * Math.sin((i * Math.PI) / 10)]);
        addPrism(ring, colorOf(p[2] || it.fill), base, base + height * 1.25);
      }
    }
  }
  if (base > 0) {
    const [x0, y0, x1, y1] = scene.bounds;
    addPrism([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], colorOf('#555555'), 0, base);
  }
  return meshFrom(pos, col);
}

function meshFrom(pos, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: !!col, color: col ? 0xffffff : 0xbbbbbb }));
}

/**
 * Closed relief solid from a res×res field over [x0,x1]×[y0,y1]:
 * top surface at base + h·t(v) (t normalised 0..1), flat bottom at 0.
 */
export function reliefSolid(hm, { height = 1, base = 0.2, maxRes = 300 } = {}) {
  const { field, res, x0, y0, x1, y1, norm } = hm;
  const step = Math.max(1, Math.ceil(res / maxRes));
  const n = Math.floor((res - 1) / step) + 1;
  const X = (i) => x0 + ((x1 - x0) * i * step) / (res - 1);
  const Y = (j) => y0 + ((y1 - y0) * j * step) / (res - 1);
  const Z = (i, j) => base + height * norm(field[j * step * res + i * step]);
  const pos = [];
  const tri = (a, b, c) => pos.push(...a, ...b, ...c);
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = [X(i), Y(j), Z(i, j)], b = [X(i + 1), Y(j), Z(i + 1, j)];
    const c = [X(i + 1), Y(j + 1), Z(i + 1, j + 1)], d = [X(i), Y(j + 1), Z(i, j + 1)];
    tri(a, b, c); tri(a, c, d);
  }
  // Walls: walk the border anticlockwise; each wall faces outwards.
  const border = [];
  for (let i = 0; i < n - 1; i++) border.push([i, 0]);
  for (let j = 0; j < n - 1; j++) border.push([n - 1, j]);
  for (let i = n - 1; i > 0; i--) border.push([i, n - 1]);
  for (let j = n - 1; j > 0; j--) border.push([0, j]);
  for (let k = 0; k < border.length; k++) {
    const [i0, j0] = border[k], [i1, j1] = border[(k + 1) % border.length];
    const a = [X(i0), Y(j0), 0], b = [X(i1), Y(j1), 0];
    const c = [X(i1), Y(j1), Z(i1, j1)], d = [X(i0), Y(j0), Z(i0, j0)];
    tri(a, b, c); tri(a, c, d);
  }
  const xa = X(0), xb = X(n - 1), ya = Y(0), yb = Y(n - 1);
  tri([xa, ya, 0], [xb, yb, 0], [xb, ya, 0]);
  tri([xa, ya, 0], [xa, yb, 0], [xb, yb, 0]);
  return meshFrom(pos, null);
}

// ------------------------------------------------- 3D scene → solids
/** Spheres at the vertices and cylinders along the edges, merged. */
export function ballAndStick(desc, { ball = 0.08, strut = 0.03, segments = 10 } = {}) {
  const pos = [], col = [];
  const tmp = new THREE.Vector3();
  const addGeo = (geo, m4, c) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      tmp.fromBufferAttribute(P, i).applyMatrix4(m4);
      pos.push(tmp.x, tmp.y, tmp.z);
      col.push(c.r, c.g, c.b);
    }
  };
  const R = desc.points ? (desc.points.exportR ?? ball) : 0;
  if (desc.points && R > 0) {
    const s = new THREE.IcosahedronGeometry(R, desc.points.exportR ? 2 : 1);
    const m4 = new THREE.Matrix4();
    desc.points.pos.forEach((p, i) => {
      const c = desc.points.col[i];
      addGeo(s, m4.makeTranslation(p[0], p[1], p[2]), typeof c === 'string' ? new THREE.Color(c) : new THREE.Color(...c));
    });
  }
  for (const set of [].concat(desc.edges || [])) {
    if (strut <= 0) break;
    const w = strut * (set.strutScale ?? 1);
    const cyl = new THREE.CylinderGeometry(w, w, 1, segments, 1, false);
    const c = new THREE.Color(set.col);
    const up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), m4 = new THREE.Matrix4();
    for (const [a, b] of set.segs) {
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
      const d = B.clone().sub(A), L = d.length();
      if (L < 1e-9) continue;
      q.setFromUnitVectors(up, d.normalize());
      m4.compose(A.clone().add(B).multiplyScalar(0.5), q, new THREE.Vector3(1, L, 1));
      addGeo(cyl, m4, c);
    }
  }
  return pos.length ? meshFrom(pos, col) : null;
}

/** A THREE.Group ready for the exporters. */
export function exportGroup3D(desc, { solidify = true, ball, strut } = {}) {
  const grp = new THREE.Group();
  const objs = buildObjects({ ...desc, points: solidify ? null : desc.points, edges: solidify ? null : desc.edges, wire: null, axes: false }, { forExport: true });
  for (const o of objs) grp.add(o);
  if (solidify) {
    const bs = ballAndStick(desc, { ball, strut });
    if (bs) grp.add(bs);
  }
  return grp;
}

/** Instanced meshes are expanded so every exporter sees plain geometry. */
function flatten(group) {
  const out = new THREE.Group();
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (o.isInstancedMesh) {
      const m4 = new THREE.Matrix4(), c = new THREE.Color();
      const pos = [], col = [], tmp = new THREE.Vector3();
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4);
        if (o.instanceColor) o.getColorAt(i, c); else c.set(0xffffff);
        const P = g.attributes.position;
        for (let k = 0; k < P.count; k++) {
          tmp.fromBufferAttribute(P, k).applyMatrix4(m4);
          pos.push(tmp.x, tmp.y, tmp.z); col.push(c.r, c.g, c.b);
        }
      }
      out.add(meshFrom(pos, col));
    } else if (o.isMesh || o.isLineSegments || o.isPoints) out.add(o.clone());
  });
  return out;
}

export async function export3D(group, format, name) {
  const g = flatten(group);
  if (format === 'stl') {
    const meshes = new THREE.Group();
    g.children.filter((o) => o.isMesh).forEach((o) => meshes.add(o));
    const data = new STLExporter().parse(meshes, { binary: true });
    download(`${name}.stl`, new Blob([data], { type: 'model/stl' }));
  } else if (format === 'obj') {
    download(`${name}.obj`, new OBJExporter().parse(g), 'text/plain');
  } else if (format === 'ply') {
    const meshes = new THREE.Group();
    // PLY holds one mesh: merge them.
    const pos = [], col = [];
    g.children.filter((o) => o.isMesh).forEach((o) => {
      const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
      const P = geo.attributes.position, C = geo.attributes.color;
      const mc = o.material.color || new THREE.Color(1, 1, 1);
      for (let i = 0; i < P.count; i++) {
        pos.push(P.getX(i), P.getY(i), P.getZ(i));
        if (C) col.push(C.getX(i), C.getY(i), C.getZ(i)); else col.push(mc.r, mc.g, mc.b);
      }
    });
    meshes.add(meshFrom(pos, col));
    new PLYExporter().parse(meshes, (data) => download(`${name}.ply`, new Blob([data])), { binary: true });
  } else {
    const data = await new GLTFExporter().parseAsync(g, { binary: true });
    download(`${name}.glb`, new Blob([data], { type: 'model/gltf-binary' }));
  }
}
