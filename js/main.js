// ============================================================
// js/main.js — app shell: mode switching, rebuilds, exports, state
// ============================================================

import { buildPanel, defaults } from './ui.js';
import { View2D, sceneToSVG } from './view2d.js';
import { View3D, sceneToSVG3D } from './view3d.js';
import { VisBox, filterDesc } from './visbox.js';
import { download, downloadCanvas, extrude2D, reliefSolid, exportGroup3D, export3D } from './export.js';
import * as THREE from 'three';

import penrose from './modes/penrose.js';
import cp2d from './modes/cutproject2d.js';
import fib from './modes/fibonacci.js';
import ph2d from './modes/photonic2d.js';
import ico3d from './modes/icosa3d.js';
import ph3d from './modes/photonic3d.js';

const MODES = [penrose, cp2d, fib, ph2d, ico3d, ph3d];

const EXPORT_SCHEMA = [
  { group: 'Export' },
  { key: 'pngW', type: 'select', label: 'Image width', value: 3000, options: [[1000, '1000 px'], [2000, '2000 px'], [3000, '3000 px'], [4000, '4000 px'], [6000, '6000 px'], [8000, '8000 px']] },
  { key: 'transparent', type: 'check', label: 'Transparent background', value: false },
  { key: 'crop', type: 'check', label: 'Crop to the current view (2D)', value: false },
  { key: 'fmt', type: 'select', label: '3D format', value: 'glb', options: [['glb', 'GLB (glTF, colours)'], ['stl', 'STL (printing)'], ['obj', 'OBJ'], ['ply', 'PLY (colours)']] },
  { key: 'exH', type: 'range', label: 'Extrude height', min: 0.02, max: 2, step: 0.01, value: 0.2, show: (p) => p._kind === '2d' && !p._relief },
  { key: 'exGap', type: 'range', label: 'Tile gap', min: 0, max: 0.3, step: 0.005, value: 0.04, show: (p) => p._kind === '2d' && !p._relief },
  { key: 'exBase', type: 'range', label: 'Base plate', min: 0, max: 1, step: 0.01, value: 0, show: (p) => p._kind === '2d' },
  { key: 'relH', type: 'range', label: 'Relief height', min: 0.05, max: 10, step: 0.05, value: 1, show: (p) => p._relief },
  { key: 'solid', type: 'check', label: 'Vertices & edges as balls and struts', value: true, show: (p) => p._kind === '3d' },
  { key: 'ball', type: 'range', label: 'Ball radius', min: 0, max: 0.3, step: 0.005, value: 0.07, show: (p) => p._kind === '3d' && p.solid },
  { key: 'strut', type: 'range', label: 'Strut radius', min: 0, max: 0.15, step: 0.0025, value: 0.025, show: (p) => p._kind === '3d' && p.solid },
  { key: 'ortho', type: 'check', label: 'Orthographic camera (3D)', value: false, show: (p) => p._kind === '3d' },
  { key: 'spin', type: 'check', label: 'Auto-rotate (3D)', value: false, show: (p) => p._kind === '3d' },
];

const $ = (id) => document.getElementById(id);
const cv2 = $('view2d'), cv3 = $('view3d');
const view2 = new View2D(cv2, $('inset'));
const view3 = new View3D(cv3);
const visbox = new VisBox(view3);
view3.visbox = visbox;
const state = { mode: null, params: {}, exp: defaults(EXPORT_SCHEMA), scene: null, perMode: {} };

// --------------------------------------------------------------- modes
const sel = $('mode');
for (const m of MODES) {
  const o = document.createElement('option');
  o.value = m.id; o.textContent = m.label;
  sel.appendChild(o);
}
sel.addEventListener('change', () => setMode(sel.value));

function setMode(id, params) {
  const m = MODES.find((x) => x.id === id) || MODES[0];
  if (state.mode) state.perMode[state.mode.id] = state.params;
  if (state.mode && state.mode.id !== m.id) { visbox.clear(); visbox.lastPose = null; }
  state.mode = m;
  $('visbox').hidden = m.kind !== '3d';
  sel.value = m.id;
  state.params = { ...defaults(m.params), ...(state.perMode[m.id] || {}), ...(params || {}) };
  $('blurb').textContent = m.blurb || '';
  buildPanel($('params'), m.params, state.params, () => schedule());
  state.exp._kind = m.kind;
  state.exp._relief = m.id === 'ph2d';
  expPanel.refresh();
  view2.active = m.kind === '2d';
  view3.active = m.kind === '3d';
  cv2.style.display = m.kind === '2d' ? 'block' : 'none';
  cv3.style.display = m.kind === '3d' ? 'block' : 'none';
  $('inset').style.display = 'none';
  $('hint').textContent = m.kind === '2d'
    ? 'drag: pan · wheel: zoom · double-click: fit'
    : 'drag: rotate · right-drag: pan · wheel: zoom';
  view2.fitted = false;
  onResize();
  rebuild(true);
}

// --------------------------------------------------------------- rebuild
let pending = false;
function schedule() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => { pending = false; rebuild(false); });
}

let lastRefitKey = '';
function rebuild(refit) {
  const m = state.mode;
  const t0 = performance.now();
  let scene;
  try {
    scene = m.build(state.params);
  } catch (e) {
    console.error(e);
    $('status').textContent = `error: ${e.message}`;
    return;
  }
  const ms = performance.now() - t0;
  state.scene = scene;
  // Refit when the scale-setting parameters change, not on every slider.
  const p = state.params;
  const key = [m.id, p.radius, p.ngen, p.seed, p.L, p.M, p.view, p.N, p.set, p.method].join('|');
  if (key !== lastRefitKey) refit = true;
  lastRefitKey = key;
  if (m.kind === '2d') view2.setScene(scene, refit);
  else view3.setScene(scene, refit);
  $('status').textContent = `${scene.info || ''} · ${ms.toFixed(0)} ms`;
  saveHash();
}

// --------------------------------------------------------------- export
const expPanel = buildPanel($('export'), EXPORT_SCHEMA, state.exp, (p, key) => {
  if (key === 'ortho') view3.setOrthographic(p.ortho);
  if (key === 'spin') view3.autoRotate = p.spin;
  localStorage.setItem('qtile.export', JSON.stringify(p));
});
try {
  const saved = JSON.parse(localStorage.getItem('qtile.export') || 'null');
  if (saved) { delete saved._kind; delete saved._relief; delete saved.ortho; delete saved.spin; expPanel.set(saved); }
} catch { /* ignore */ }

const fname = () => {
  const m = state.mode, p = state.params;
  const bits = [m.id];
  if (p.N !== undefined) bits.push(`N${p.N}`);
  if (p.ngen !== undefined) bits.push(`g${p.ngen}`);
  return `qtile_${bits.join('_')}`;
};

$('btnPNG').addEventListener('click', () => {
  const e = state.exp;
  if (state.mode.kind === '2d') {
    const b = e.crop ? view2.viewBounds() : state.scene.bounds;
    downloadCanvas(`${fname()}.png`, view2.toPNG(b, e.pngW, e.transparent));
  } else downloadCanvas(`${fname()}.png`, view3.toPNG(e.pngW, e.transparent));
});

$('btnSVG').addEventListener('click', () => {
  const e = state.exp;
  let svg;
  if (state.mode.kind === '2d') {
    svg = sceneToSVG(state.scene, { bounds: e.crop ? view2.viewBounds() : state.scene.bounds, widthPx: 1200, transparent: e.transparent });
  } else svg = sceneToSVG3D(view3, { widthPx: 1600, transparent: e.transparent, desc: filterDesc(state.scene) });
  download(`${fname()}.svg`, svg, 'image/svg+xml');
});

$('btn3D').addEventListener('click', async () => {
  const e = state.exp;
  const btn = $('btn3D');
  btn.disabled = true;
  const old = $('status').textContent;
  $('status').textContent = 'building 3D export…';
  await new Promise((r) => setTimeout(r, 20));
  try {
    let grp;
    if (state.mode.kind === '2d') {
      grp = new THREE.Group();
      if (state.scene.heightmap) grp.add(reliefSolid(state.scene.heightmap, { height: e.relH, base: Math.max(0.01, e.exBase) }));
      else grp.add(extrude2D(state.scene, { height: e.exH, gap: e.exGap, base: e.exBase }));
    } else {
      grp = exportGroup3D(filterDesc(state.scene), { solidify: e.solid || e.fmt === 'stl', ball: e.ball, strut: e.strut });
    }
    await export3D(grp, e.fmt, fname());
    $('status').textContent = old;
  } catch (err) {
    console.error(err);
    $('status').textContent = `3D export failed: ${err.message}`;
  }
  btn.disabled = false;
});

$('btnSave').addEventListener('click', () => {
  download(`${fname()}.json`, JSON.stringify({ app: 'qtile', mode: state.mode.id, params: state.params }, null, 2), 'application/json');
});
$('btnLoad').addEventListener('click', () => $('fileLoad').click());
$('fileLoad').addEventListener('change', async (ev) => {
  const f = ev.target.files[0];
  if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    state.perMode[j.mode] = j.params;
    setMode(j.mode, j.params);
  } catch (err) { $('status').textContent = `could not load: ${err.message}`; }
  ev.target.value = '';
});
$('btnReset').addEventListener('click', () => {
  state.perMode[state.mode.id] = {};
  const id = state.mode.id;
  state.mode = null;
  setMode(id, defaults(MODES.find((m) => m.id === id).params));
});
$('btnFit').addEventListener('click', () => {
  if (state.mode.kind === '2d') view2.fit(); else view3.fit(state.scene.radius || 5);
});

// --------------------------------------------------------------- URL state
let hashTimer = 0;
function saveHash() {
  clearTimeout(hashTimer);
  hashTimer = setTimeout(() => {
    const d = defaults(state.mode.params);
    const diff = {};
    for (const [k, v] of Object.entries(state.params)) if (v !== d[k]) diff[k] = v;
    const q = Object.keys(diff).length ? `&p=${encodeURIComponent(JSON.stringify(diff))}` : '';
    history.replaceState(null, '', `#mode=${state.mode.id}${q}`);
  }, 300);
}
function loadHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  let p = null;
  try { p = h.get('p') ? JSON.parse(h.get('p')) : null; } catch { p = null; }
  return { mode: h.get('mode') || 'penrose', params: p };
}

// --------------------------------------------------------------- layout
function onResize() {
  if (state.mode && state.mode.kind === '2d') view2.resize(); else view3.resize();
}
window.addEventListener('resize', onResize);
$('collapse').addEventListener('click', () => {
  document.body.classList.toggle('panel-hidden');
  setTimeout(onResize, 50);
});

const init = loadHash();
setMode(init.mode, init.params);
window.qtile = { state, view2, view3, rebuild, setMode };

// ---------------------------------------------------------- visibility box
function visboxUI() {
  $('vbSide').textContent = `Showing: ${visbox.outside ? 'outside' : 'inside'}`;
  for (const [id, m] of [['vbMove', 'translate'], ['vbRotate', 'rotate'], ['vbScale', 'scale']]) {
    $(id).classList.toggle('active', visbox.active && visbox.mode === m);
    $(id).disabled = !visbox.active;
  }
  $('vbSide').disabled = $('vbClear').disabled = !visbox.active;
  $('vbPlace').textContent = visbox.active ? 'Re-fit visibility box' : 'Place visibility box';
}
visbox.onChange = visboxUI;
$('vbPlace').addEventListener('click', () => visbox.place((state.scene && state.scene.radius) || 5));
$('vbMove').addEventListener('click', () => visbox.setMode('translate'));
$('vbRotate').addEventListener('click', () => visbox.setMode('rotate'));
$('vbScale').addEventListener('click', () => visbox.setMode('scale'));
$('vbSide').addEventListener('click', () => visbox.toggleSide());
$('vbClear').addEventListener('click', () => visbox.clear());
addEventListener('keydown', (ev) => {
  if (!visbox.active || !view3.active || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) return;
  const m = { t: 'translate', r: 'rotate', s: 'scale' }[ev.key.toLowerCase()];
  if (m) { visbox.setMode(m); ev.preventDefault(); }
});
visboxUI();
