// ============================================================
// js/view3d.js — 3D scenes: Three.js view, SVG projection, PNG
// ------------------------------------------------------------
// A 3D scene description (built by a mode, independent of Three.js):
//   points: { pos:[[x,y,z]], col:[[r,g,b]], r }          spheres
//   edges:  { segs:[[a,b]], col:'#hex', opacity }         line segments (or an array of such sets)
//   quads:  { list:[[p0,p1,p2,p3]], col:[[r,g,b]], opacity, centres? }  flat faces
//           (centres: one point per face, e.g. its cell centre, for the visibility box)
//   mesh:   { positions, indices, col:'#hex', opacity, flat }  triangle mesh
//   wire:   { segs, col }                                  overlay lines (window, box)
//   background, axes: bool
// Colours in [0,1] RGB triples unless written as '#hex'.
// ============================================================

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { applyClip } from './visbox.js';

export class View3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(devicePixelRatio);
    this.scene = new THREE.Scene();
    this.persp = new THREE.PerspectiveCamera(35, 1, 0.01, 1000);
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -1000, 1000);
    this.camera = this.persp;
    this.persp.position.set(9, 6, 12);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.addEventListener('change', () => this.requestRender());
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x223344, 1.1));
    const dl = new THREE.DirectionalLight(0xffffff, 1.6);
    dl.position.set(5, 8, 6);
    this.camera.add(dl); // light follows the camera
    this.light = dl;
    this.scene.add(this.persp, this.ortho);
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.desc = null;
    this.overlays = [];   // helpers left out of PNG renders (visibility box, gizmo)
    this.visbox = null;
    this.autoRotate = false;
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  _loop() {
    requestAnimationFrame(this._loop);
    if (!this.active) return;
    this.controls.autoRotate = this.autoRotate;
    const moved = this.controls.update();
    if (moved || this.autoRotate || this._dirty) {
      this._dirty = false;
      this.renderer.render(this.scene, this.camera);
    }
  }

  requestRender() { this._dirty = true; }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    this.renderer.setSize(w, h, false);
    this.persp.aspect = w / h;
    this.persp.updateProjectionMatrix();
    this._fitOrtho();
    this.requestRender();
  }

  _fitOrtho() {
    const r = this.canvas.getBoundingClientRect();
    const aspect = r.width / Math.max(1, r.height);
    const d = this.persp.position.distanceTo(this.controls.target) * Math.tan((this.persp.fov * Math.PI) / 360);
    this.ortho.left = -d * aspect; this.ortho.right = d * aspect;
    this.ortho.top = d; this.ortho.bottom = -d;
    this.ortho.updateProjectionMatrix();
  }

  setOrthographic(on) {
    const next = on ? this.ortho : this.persp;
    if (next === this.camera) return;
    if (on) {
      this._fitOrtho();
      this.ortho.position.copy(this.persp.position);
      this.ortho.zoom = 1;
    } else this.persp.position.copy(this.ortho.position);
    next.quaternion.copy(this.camera.quaternion);
    this.camera.remove(this.light);
    next.add(this.light);
    this.camera = next;
    this.controls.object = next;
    this.visbox?.setCamera(next);
    this.controls.update();
    this.requestRender();
  }

  /** Point the camera at a scene of radius r. */
  fit(r) {
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    if (dir.lengthSq() < 0.5) dir.set(0.6, 0.4, 0.8).normalize();
    this.controls.target.set(0, 0, 0);
    const dist = r / Math.sin((this.persp.fov * Math.PI) / 360) * 1.25;
    this.persp.position.copy(dir.multiplyScalar(dist));
    this.ortho.position.copy(this.persp.position);
    this.ortho.zoom = 1;
    this._fitOrtho();
    this.controls.update();
    this.requestRender();
  }

  clear() {
    for (const o of [...this.group.children]) {
      this.group.remove(o);
      o.traverse((c) => {
        if (c.geometry) c.geometry.dispose();
        if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach((m) => m.dispose());
      });
    }
  }

  setScene(desc, refit) {
    this.desc = desc;
    this.clear();
    this.scene.background = new THREE.Color(desc.background || '#111');
    for (const o of buildObjects(desc, { clip: true })) this.group.add(o);
    if (refit) this.fit(desc.radius || 5);
    this.requestRender();
  }

  /** PNG canvas, widthPx wide, of the current view. */
  toPNG(widthPx, transparent) {
    const r = this.canvas.getBoundingClientRect();
    const pr = this.renderer.getPixelRatio();
    const scale = widthPx / r.width;
    const bg = this.scene.background;
    const shown = this.overlays.map((o) => o.visible);
    this.overlays.forEach((o) => { o.visible = false; });
    if (transparent) { this.scene.background = null; this.renderer.setClearColor(0x000000, 0); }
    this.renderer.setPixelRatio(scale);
    this.renderer.setSize(r.width, r.height, false);
    this.renderer.render(this.scene, this.camera);
    const out = document.createElement('canvas');
    out.width = this.canvas.width; out.height = this.canvas.height;
    out.getContext('2d').drawImage(this.canvas, 0, 0);
    this.overlays.forEach((o, i) => { o.visible = shown[i]; });
    this.scene.background = bg;
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(r.width, r.height, false);
    this.requestRender();
    return out;
  }
}

const toColor = (c) => (typeof c === 'string' ? new THREE.Color(c) : new THREE.Color(c[0], c[1], c[2]));

/** Three.js objects for a scene description (also used for 3D export). */
export function buildObjects(desc, { forExport = false, clip = false } = {}) {
  const objs = [];
  if (desc.quads && desc.quads.list.length) {
    const q = desc.quads;
    const n = q.list.length;
    const pos = new Float32Array(n * 18), col = new Float32Array(n * 18);
    q.list.forEach((p, i) => {
      const tri = [p[0], p[1], p[2], p[0], p[2], p[3]];
      const c = q.col[i];
      tri.forEach((v, t) => {
        pos.set(v, i * 18 + t * 3);
        col.set(c, i * 18 + t * 3);
      });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (clip) {
      const cen = new Float32Array(n * 18);
      q.list.forEach((p, i) => {
        const c = q.centres ? q.centres[i] : [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k] + p[3][k]) / 4);
        for (let t = 0; t < 6; t++) cen.set(c, i * 18 + t * 3);
      });
      g.setAttribute('aVisCentre', new THREE.BufferAttribute(cen, 3));
    }
    g.computeVertexNormals();
    const op = q.opacity ?? 1;
    const m = new THREE.MeshStandardMaterial({
      vertexColors: true, side: THREE.DoubleSide, flatShading: true, roughness: 0.55, metalness: 0.05,
      transparent: op < 1, opacity: op, depthWrite: op >= 1,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
    if (clip) applyClip(m, 'attr');
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'cells';
    objs.push(mesh);
  }
  if (desc.mesh) {
    const s = desc.mesh;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(s.positions, 3));
    g.setIndex(new THREE.BufferAttribute(s.indices, 1));
    g.computeVertexNormals();
    const op = s.opacity ?? 1;
    const m = new THREE.MeshStandardMaterial({
      color: toColor(s.col), side: THREE.DoubleSide, flatShading: !!s.flat, roughness: 0.4, metalness: 0.15,
      transparent: op < 1, opacity: op, depthWrite: op >= 1, wireframe: !!s.wireframe,
    });
    if (clip) applyClip(m, 'fragment');
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'surface';
    objs.push(mesh);
  }
  if (desc.points && desc.points.pos.length) {
    const p = desc.points;
    const geo = new THREE.IcosahedronGeometry(p.r, forExport ? 1 : 2);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.1 });
    if (clip) applyClip(mat, 'instance');
    const inst = new THREE.InstancedMesh(geo, mat, p.pos.length);
    const m4 = new THREE.Matrix4();
    p.pos.forEach((v, i) => {
      m4.makeTranslation(v[0], v[1], v[2]);
      inst.setMatrixAt(i, m4);
      inst.setColorAt(i, toColor(p.col[i]));
    });
    inst.name = 'vertices';
    objs.push(inst);
  }
  const lineSets = [...[].concat(desc.edges || []).map((e) => ['edges', e]), ...[].concat(desc.wire || []).map((w) => ['wire', w])];
  for (const [key, e] of lineSets) {
    if (!e || !e.segs.length) continue;
    const pos = new Float32Array(e.segs.length * 6);
    e.segs.forEach(([a, b], i) => { pos.set(a, i * 6); pos.set(b, i * 6 + 3); });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const op = e.opacity ?? 1;
    const lm = new THREE.LineBasicMaterial({ color: toColor(e.col), transparent: op < 1, opacity: op });
    if (clip && key === 'edges') {
      const cen = new Float32Array(e.segs.length * 6);
      e.segs.forEach(([a, b], i) => {
        const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
        cen.set(c, i * 6); cen.set(c, i * 6 + 3);
      });
      g.setAttribute('aVisCentre', new THREE.BufferAttribute(cen, 3));
      applyClip(lm, 'attr');
    }
    const ls = new THREE.LineSegments(g, lm);
    ls.name = key;
    objs.push(ls);
  }
  if (desc.axes && !forExport) {
    const ax = new THREE.AxesHelper((desc.radius || 5) * 1.15);
    ax.name = 'axes';
    objs.push(ax);
  }
  return objs;
}

// ---------------------------------------------------------------- SVG
const hexOf = (c) => '#' + toColor(c).getHexString();
const shade = (c, k) => {
  const col = toColor(c);
  return `rgb(${Math.round(Math.min(1, col.r * k) * 255)},${Math.round(Math.min(1, col.g * k) * 255)},${Math.round(Math.min(1, col.b * k) * 255)})`;
};

/**
 * Project the scene description through the camera into a depth-sorted SVG.
 * Faces are flat-shaded by their normal against the view direction.
 */
export function sceneToSVG3D(view, opts = {}) {
  const desc = opts.desc || view.desc;
  const cam = view.camera;
  const r = view.canvas.getBoundingClientRect();
  const W = opts.widthPx || Math.round(r.width), H = Math.round((W * r.height) / r.width);
  const v = new THREE.Vector3();
  const proj = (p) => {
    v.set(p[0], p[1], p[2]).project(cam);
    return [(v.x + 1) * W / 2, (1 - v.y) * H / 2, v.z];
  };
  const camPos = cam.position;
  const camDir = new THREE.Vector3();
  cam.getWorldDirection(camDir);
  const lightDir = camDir.clone().negate().add(new THREE.Vector3(0.3, 0.5, 0)).normalize();
  const prims = [];
  const f = (x) => +x.toFixed(2);
  const pushPoly = (pts3, col, opacity, strokeCol) => {
    const P = pts3.map(proj);
    if (P.some((p) => p[2] < -1 || p[2] > 1)) return;
    const a = new THREE.Vector3(...pts3[1]).sub(new THREE.Vector3(...pts3[0]));
    const b = new THREE.Vector3(...pts3[2]).sub(new THREE.Vector3(...pts3[0]));
    const n = a.cross(b).normalize();
    const lam = 0.35 + 0.75 * Math.abs(n.dot(lightDir));
    const z = P.reduce((s, p) => s + p[2], 0) / P.length;
    prims.push({ z, s: `<polygon points="${P.map((p) => `${f(p[0])},${f(p[1])}`).join(' ')}" fill="${shade(col, lam)}"${opacity < 1 ? ` fill-opacity="${opacity}"` : ''}${strokeCol ? ` stroke="${strokeCol}" stroke-width="0.4"` : ''}/>` });
  };
  if (desc.quads) desc.quads.list.forEach((q, i) => pushPoly(q, desc.quads.col[i], desc.quads.opacity ?? 1, opts.faceStroke));
  if (desc.mesh) {
    const { positions: P, indices: I } = desc.mesh;
    const lim = opts.maxTriangles || 200000;
    const step = Math.max(1, Math.ceil(I.length / 3 / lim));
    for (let t = 0; t < I.length; t += 3 * step) {
      const tri = [0, 1, 2].map((k) => [P[3 * I[t + k]], P[3 * I[t + k] + 1], P[3 * I[t + k] + 2]]);
      pushPoly(tri, desc.mesh.col, desc.mesh.opacity ?? 1);
    }
  }
  for (const e of [...[].concat(desc.edges || []), ...[].concat(desc.wire || [])]) {
    if (!e) continue;
    const col = hexOf(e.col);
    for (const [a, b] of e.segs) {
      const A = proj(a), B = proj(b);
      if (A[2] > 1 || B[2] > 1) continue;
      // Lines sit slightly in front of the faces they bound.
      prims.push({ z: Math.min(A[2], B[2]) - 1e-5, s: `<line x1="${f(A[0])}" y1="${f(A[1])}" x2="${f(B[0])}" y2="${f(B[1])}" stroke="${col}" stroke-width="${opts.lineWidth || 1}"${(e.opacity ?? 1) < 1 ? ` stroke-opacity="${e.opacity}"` : ''}/>` });
    }
  }
  if (desc.points) {
    const p = desc.points;
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
    p.pos.forEach((q, i) => {
      const c = proj(q);
      if (c[2] > 1) return;
      const edge = proj([q[0] + right.x * p.r, q[1] + right.y * p.r, q[2] + right.z * p.r]);
      const rad = Math.hypot(edge[0] - c[0], edge[1] - c[1]);
      prims.push({ z: c[2] - 2e-5, s: `<circle cx="${f(c[0])}" cy="${f(c[1])}" r="${f(rad)}" fill="${hexOf(p.col[i])}"/>` });
    });
  }
  void camPos;
  prims.sort((a, b) => b.z - a.z);
  const bg = opts.transparent ? '' : `<rect width="${W}" height="${H}" fill="${desc.background || '#111'}"/>`;
  return `<?xml version="1.0" encoding="utf-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" stroke-linecap="round">\n${bg}\n${prims.map((p) => p.s).join('\n')}\n</svg>`;
}
