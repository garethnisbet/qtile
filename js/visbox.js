// ============================================================
// js/visbox.js — visibility clip box for the 3D view
// ------------------------------------------------------------
// Ported from RobotVisualisation/js/visbox.js. A blue oriented box
// (unit cube placed by a world matrix) with its own move / rotate /
// scale gizmo. Everything inside it — or everything outside it — is
// hidden without touching the scene description, so the inside of a
// cluster can be inspected.
//
// The clip is per element: a cell, atom or bond is kept or hidden as a
// whole according to its centre (the vertex shader collapses it). The
// photonic isosurface has no elements and is clipped per fragment.
// Exports apply the same test on the CPU (filterDesc), so SVG, GLB and
// STL show what the view shows.
// ============================================================

import * as THREE from 'three';
import { TransformControls } from 'three/addons/controls/TransformControls.js';

// Shared by every patched material, so moving the box updates all of them.
export const clipUniforms = {
  uVisOn: { value: false },
  uVisInv: { value: new THREE.Matrix4() }, // world → box-local
  uVisMode: { value: 1.0 },                // 1 = show inside, 0 = show outside
};

const DECL = 'uniform bool uVisOn;\nuniform mat4 uVisInv;\nuniform float uVisMode;\n';
const HIDE = (v) => `
  if (uVisOn) {
    vec3 _vl = (uVisInv * vec4(${v}, 1.0)).xyz;
    bool _vin = all(lessThanEqual(abs(_vl), vec3(0.5)));
    if ((uVisMode > 0.5) ? !_vin : _vin) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  }`;

/**
 * Patch a material so the box clips it.
 * kind: 'attr'     whole element, centre in the aVisCentre attribute
 *       'instance' whole instance, centre = instance translation
 *       'fragment' per pixel (surfaces)
 */
export function applyClip(material, kind) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, clipUniforms);
    let vs = DECL + (kind === 'attr' ? 'attribute vec3 aVisCentre;\n' : '') + (kind === 'fragment' ? 'varying vec3 vVisW;\n' : '') + shader.vertexShader;
    let add;
    if (kind === 'attr') add = HIDE('(modelMatrix * vec4(aVisCentre, 1.0)).xyz');
    else if (kind === 'instance') add = HIDE('(modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz');
    else add = '\n  vVisW = (modelMatrix * vec4(transformed, 1.0)).xyz;';
    vs = vs.replace('#include <project_vertex>', `#include <project_vertex>${add}`);
    shader.vertexShader = vs;
    if (kind === 'fragment') {
      shader.fragmentShader = DECL + 'varying vec3 vVisW;\n' + shader.fragmentShader.replace('void main() {', `void main() {
  if (uVisOn) {
    vec3 _vl = (uVisInv * vec4(vVisW, 1.0)).xyz;
    bool _vin = all(lessThanEqual(abs(_vl), vec3(0.5)));
    if ((uVisMode > 0.5) ? !_vin : _vin) discard;
  }`);
    }
  };
  material.customProgramCacheKey = () => `visclip-${kind}`;
  return material;
}

/** CPU version of the test: p → visible? (always true while no box is placed). */
export function clipTest() {
  if (!clipUniforms.uVisOn.value) return null;
  const inv = clipUniforms.uVisInv.value.clone();
  const inside = clipUniforms.uVisMode.value > 0.5;
  const v = new THREE.Vector3();
  return (p) => {
    v.set(p[0], p[1], p[2]).applyMatrix4(inv);
    const isIn = Math.abs(v.x) <= 0.5 && Math.abs(v.y) <= 0.5 && Math.abs(v.z) <= 0.5;
    return inside ? isIn : !isIn;
  };
}

const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const centroid = (q) => [0, 1, 2].map((k) => q.reduce((s, p) => s + p[k], 0) / q.length);

/** The scene description with hidden elements removed (for export). */
export function filterDesc(desc, test = clipTest()) {
  if (!test) return desc;
  const out = { ...desc };
  if (desc.quads) {
    const q = desc.quads, list = [], col = [], centres = [];
    q.list.forEach((f, i) => {
      const c = q.centres ? q.centres[i] : centroid(f);
      if (test(c)) { list.push(f); col.push(q.col[i]); centres.push(c); }
    });
    out.quads = { ...q, list, col, centres };
  }
  if (desc.points) {
    const p = desc.points, pos = [], col = [];
    p.pos.forEach((x, i) => { if (test(x)) { pos.push(x); col.push(p.col[i]); } });
    out.points = { ...p, pos, col };
  }
  if (desc.edges) {
    const one = (e) => ({ ...e, segs: e.segs.filter(([a, b]) => test(mid(a, b))) });
    out.edges = Array.isArray(desc.edges) ? desc.edges.map(one) : one(desc.edges);
  }
  if (desc.mesh) {
    const { positions: P, indices: I } = desc.mesh;
    const keep = [];
    for (let t = 0; t < I.length; t += 3) {
      const x = (P[3 * I[t]] + P[3 * I[t + 1]] + P[3 * I[t + 2]]) / 3;
      const y = (P[3 * I[t] + 1] + P[3 * I[t + 1] + 1] + P[3 * I[t + 2] + 1]) / 3;
      const z = (P[3 * I[t] + 2] + P[3 * I[t + 1] + 2] + P[3 * I[t + 2] + 2]) / 3;
      if (test([x, y, z])) keep.push(I[t], I[t + 1], I[t + 2]);
    }
    out.mesh = { ...desc.mesh, indices: new Uint32Array(keep) };
  }
  return out;
}

/** The box itself, its gizmo and the panel buttons. */
export class VisBox {
  constructor(view) {
    this.view = view;
    this.box = null;
    this.gizmo = null;
    this.outside = false;
    this.lastPose = null;
    this.onChange = null;
  }

  get active() { return !!this.box; }

  _ensureGizmo() {
    if (this.gizmo) return this.gizmo;
    const v = this.view;
    const g = new TransformControls(v.camera, v.renderer.domElement);
    g.setSize(0.7);
    g.addEventListener('dragging-changed', (e) => { v.controls.enabled = !e.value; });
    g.addEventListener('change', () => { this._push(); v.requestRender(); });
    v.scene.add(g);
    v.overlays.push(g);
    this.gizmo = g;
    return g;
  }

  setCamera(cam) { if (this.gizmo) this.gizmo.camera = cam; }

  _push() {
    if (!this.box) return;
    this.box.updateWorldMatrix(true, false);
    clipUniforms.uVisOn.value = true;
    clipUniforms.uVisMode.value = this.outside ? 0 : 1;
    clipUniforms.uVisInv.value.copy(this.box.matrixWorld).invert();
    this.view.requestRender();
  }

  /** Place (or re-fit) the box: half the scene's size, centred on the orbit target. */
  place(radius) {
    const refit = !!this.box;
    this.clear();
    const restore = !refit && this.lastPose;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const box = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x33aaff, transparent: true, opacity: 0.08, depthWrite: false }));
    box.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: 0x33aaff })));
    box.renderOrder = 10;
    if (restore) {
      box.position.copy(this.lastPose.position);
      box.quaternion.copy(this.lastPose.quaternion);
      box.scale.copy(this.lastPose.scale);
    } else {
      box.position.copy(this.view.controls.target);
      const s = Math.max(radius || 5, 0.1);
      box.scale.set(s, s, s);
    }
    this.view.scene.add(box);
    this.view.overlays.push(box);
    this.box = box;
    this._ensureGizmo().attach(box);
    this.setMode('translate');
    this._push();
    this.onChange?.();
  }

  clear() {
    if (this.gizmo && this.gizmo.object) this.gizmo.detach();
    if (this.box) {
      this.lastPose = { position: this.box.position.clone(), quaternion: this.box.quaternion.clone(), scale: this.box.scale.clone() };
      this.view.scene.remove(this.box);
      this.view.overlays = this.view.overlays.filter((o) => o !== this.box);
      this.box.traverse((o) => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
      this.box = null;
    }
    clipUniforms.uVisOn.value = false;
    this.view.requestRender();
    this.onChange?.();
  }

  setMode(mode) {
    if (!this.gizmo) return;
    this.gizmo.setMode(mode);
    this.mode = mode;
    this.view.requestRender();
    this.onChange?.();
  }

  toggleSide() {
    this.outside = !this.outside;
    this._push();
    this.onChange?.();
  }

  /** Hide the box and gizmo (e.g. while the panel shows a 2D mode). */
  setVisible(on) {
    if (this.box) this.box.visible = on;
    if (this.gizmo) this.gizmo.visible = on && !!this.box;
    this.view.requestRender();
  }
}
