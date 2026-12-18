// ============================================================
// js/view2d.js — 2D scenes: canvas view (pan/zoom), SVG and PNG
// ------------------------------------------------------------
// A scene is a list of primitives in world coordinates (y up):
//   { t:'poly',     pts, fill, stroke, sw, alpha }
//   { t:'polys',    list:[pts...], fill, stroke, sw, alpha }  (one style)
//   { t:'path',     d, fill, stroke, sw, alpha }              (SVG path data)
//   { t:'lines',    segs:[[a,b]...], stroke, sw, alpha, dash }
//   { t:'polyline', pts, stroke, sw, alpha, closed, dash, fill }
//   { t:'circles',  pts, r, fill, stroke, sw, alpha }  (pts may carry [x,y,colour])
//   { t:'image',    canvas, x, y, w, h, smooth }   (x,y = lower-left corner)
//   { t:'text',     p, s, size, fill, anchor }
// scene = { items, bounds:[x0,y0,x1,y1], background, inset? }
// Widths and sizes are in world units, so a zoomed export keeps proportions.
// ============================================================

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

/** Draw a scene with the world→screen map (x,y) → (ox + x·k, oy − y·k). */
export function drawScene(ctx, scene, k, ox, oy, W, H, transparent = false) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (transparent) ctx.clearRect(0, 0, W, H);
  else { ctx.fillStyle = scene.background || '#111'; ctx.fillRect(0, 0, W, H); }
  ctx.setTransform(k, 0, 0, -k, ox, oy);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const it of scene.items) drawItem(ctx, it, k);
  ctx.restore();
}

function polyPath(p, pts, closed = true) {
  p.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) p.lineTo(pts[i][0], pts[i][1]);
  if (closed) p.closePath();
}

function stroke(ctx, it, path) {
  if (!it.stroke || !(it.sw > 0)) return;
  ctx.strokeStyle = it.stroke;
  ctx.lineWidth = it.sw;
  if (it.dash) ctx.setLineDash(it.dash); else ctx.setLineDash([]);
  path ? ctx.stroke(path) : ctx.stroke();
}

function drawItem(ctx, it, k) {
  ctx.globalAlpha = it.alpha ?? 1;
  switch (it.t) {
    case 'poly': case 'polys': {
      const list = it.t === 'poly' ? [it.pts] : it.list;
      ctx.beginPath();
      for (const pts of list) if (pts.length) polyPath(ctx, pts);
      if (it.fill && it.fill !== 'none') { ctx.fillStyle = it.fill; ctx.fill(); }
      if (it.strokeAlpha !== undefined) ctx.globalAlpha = it.strokeAlpha;
      stroke(ctx, it);
      break;
    }
    case 'path': {
      const p = new Path2D(it.d);
      if (it.fill && it.fill !== 'none') { ctx.fillStyle = it.fill; ctx.fill(p); }
      stroke(ctx, it, p);
      break;
    }
    case 'polyline': {
      ctx.beginPath();
      polyPath(ctx, it.pts, !!it.closed);
      if (it.fill && it.fill !== 'none') { ctx.fillStyle = it.fill; ctx.fill(); }
      stroke(ctx, it);
      break;
    }
    case 'lines': {
      ctx.beginPath();
      for (const [a, b] of it.segs) { ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      stroke(ctx, it);
      break;
    }
    case 'circles': {
      // Group by colour so one fill call covers each colour.
      const groups = new Map();
      for (const p of it.pts) {
        const c = p[2] || it.fill;
        if (!groups.has(c)) groups.set(c, []);
        groups.get(c).push(p);
      }
      for (const [c, pts] of groups) {
        ctx.beginPath();
        for (const p of pts) { ctx.moveTo(p[0] + it.r, p[1]); ctx.arc(p[0], p[1], it.r, 0, 2 * Math.PI); }
        if (c && c !== 'none') { ctx.fillStyle = c; ctx.fill(); }
        stroke(ctx, it);
      }
      break;
    }
    case 'image': {
      ctx.save();
      ctx.imageSmoothingEnabled = it.smooth !== false;
      // The image's row 0 is its top: flip back for the y-up world.
      ctx.translate(it.x, it.y + it.h);
      ctx.scale(1, -1);
      ctx.drawImage(it.canvas, 0, 0, it.w, it.h);
      ctx.restore();
      break;
    }
    case 'text': {
      ctx.save();
      ctx.translate(it.p[0], it.p[1]);
      ctx.scale(1, -1);
      ctx.fillStyle = it.fill || '#ccc';
      ctx.font = `${it.size}px ui-monospace, monospace`;
      ctx.textAlign = it.anchor || 'left';
      ctx.fillText(it.s, 0, 0);
      ctx.restore();
      break;
    }
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- SVG
const f = (x) => (Math.abs(x) < 1e-12 ? '0' : +x.toFixed(5));
const ptsAttr = (pts) => pts.map((p) => `${f(p[0])},${f(p[1])}`).join(' ');
const styl = (it, fillDefault = 'none') => {
  const a = [];
  a.push(`fill="${esc(it.fill && it.fill !== 'none' ? it.fill : fillDefault)}"`);
  if (it.stroke && it.sw > 0) a.push(`stroke="${esc(it.stroke)}" stroke-width="${f(it.sw)}"`);
  if (it.dash) a.push(`stroke-dasharray="${it.dash.map(f).join(' ')}"`);
  if ((it.alpha ?? 1) < 1) a.push(`opacity="${f(it.alpha)}"`);
  return a.join(' ');
};

/**
 * Serialise a scene to an SVG document.
 * opts: { bounds, widthPx, transparent }
 */
export function sceneToSVG(scene, opts = {}) {
  const [x0, y0, x1, y1] = opts.bounds || scene.bounds;
  const w = x1 - x0, h = y1 - y0;
  const wpx = opts.widthPx || 1000;
  const hpx = Math.round((wpx * h) / w);
  const out = [];
  out.push('<?xml version="1.0" encoding="utf-8"?>');
  // y flips via the viewBox on a group: world y-up → SVG y-down.
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="${wpx}" height="${hpx}" viewBox="${f(x0)} ${f(-y1)} ${f(w)} ${f(h)}">`);
  if (!opts.transparent) out.push(`<rect x="${f(x0)}" y="${f(-y1)}" width="${f(w)}" height="${f(h)}" fill="${esc(scene.background || '#111')}"/>`);
  out.push('<g transform="scale(1,-1)" stroke-linejoin="round" stroke-linecap="round">');
  for (const it of scene.items) {
    switch (it.t) {
      case 'poly':
        out.push(`<polygon points="${ptsAttr(it.pts)}" ${styl(it)}/>`);
        break;
      case 'polys': {
        const d = it.list.filter((p) => p.length).map((p) => `M${ptsAttr(p).replace(/ /g, 'L')}Z`).join('');
        out.push(`<path d="${d}" ${styl(it)}/>`);
        break;
      }
      case 'path':
        out.push(`<path d="${esc(it.d)}" ${styl(it)}/>`);
        break;
      case 'polyline':
        out.push(`<${it.closed ? 'polygon' : 'polyline'} points="${ptsAttr(it.pts)}" ${styl(it)}/>`);
        break;
      case 'lines': {
        const d = it.segs.map(([a, b]) => `M${f(a[0])},${f(a[1])}L${f(b[0])},${f(b[1])}`).join('');
        out.push(`<path d="${d}" ${styl(it)}/>`);
        break;
      }
      case 'circles': {
        out.push(`<g ${styl(it, it.fill)}>`);
        for (const p of it.pts) {
          const c = p[2] ? ` fill="${esc(p[2])}"` : '';
          out.push(`<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${f(it.r)}"${c}/>`);
        }
        out.push('</g>');
        break;
      }
      case 'image': {
        const url = it.canvas.toDataURL('image/png');
        // Undo the group's flip for the image so row 0 lands at the top.
        out.push(`<image x="${f(it.x)}" y="${f(-(it.y + it.h))}" width="${f(it.w)}" height="${f(it.h)}" transform="scale(1,-1)" preserveAspectRatio="none" ${it.smooth === false ? 'style="image-rendering:pixelated" ' : ''}xlink:href="${url}"/>`);
        break;
      }
      case 'text':
        out.push(`<text x="${f(it.p[0])}" y="${f(-it.p[1])}" transform="scale(1,-1)" font-family="monospace" font-size="${f(it.size)}" fill="${esc(it.fill || '#ccc')}" text-anchor="${it.anchor === 'center' ? 'middle' : it.anchor === 'right' ? 'end' : 'start'}">${esc(it.s)}</text>`);
        break;
    }
  }
  out.push('</g></svg>');
  return out.join('\n');
}

// ---------------------------------------------------------------- view
/** Interactive canvas view with wheel zoom and drag pan. */
export class View2D {
  constructor(canvas, insetCanvas) {
    this.canvas = canvas;
    this.inset = insetCanvas;
    this.ctx = canvas.getContext('2d');
    this.scene = null;
    this.cx = 0; this.cy = 0; this.zoom = 1;
    this.fitted = false;
    this._bind();
  }

  _bind() {
    const c = this.canvas;
    let drag = null;
    c.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      drag = { x: e.clientX, y: e.clientY, cx: this.cx, cy: this.cy };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const s = this.zoom * devicePixelRatio;
      this.cx = drag.cx - ((e.clientX - drag.x) * devicePixelRatio) / s;
      this.cy = drag.cy + ((e.clientY - drag.y) * devicePixelRatio) / s;
      this.draw();
    });
    c.addEventListener('pointerup', () => { drag = null; });
    c.addEventListener('wheel', (e) => {
      if (!this.active) return;
      e.preventDefault();
      const r = c.getBoundingClientRect();
      const W = c.width, H = c.height, s = this.zoom;
      const px = (e.clientX - r.left) * devicePixelRatio, py = (e.clientY - r.top) * devicePixelRatio;
      // World point under the cursor stays put.
      const wx = this.cx + (px - W / 2) / s, wy = this.cy - (py - H / 2) / s;
      this.zoom *= Math.exp(-e.deltaY * 0.0015);
      this.cx = wx - (px - W / 2) / this.zoom;
      this.cy = wy + (py - H / 2) / this.zoom;
      this.draw();
    }, { passive: false });
    c.addEventListener('dblclick', () => { if (this.active) this.fit(); });
  }

  resize() {
    const c = this.canvas, r = c.getBoundingClientRect();
    c.width = Math.max(1, Math.round(r.width * devicePixelRatio));
    c.height = Math.max(1, Math.round(r.height * devicePixelRatio));
    this.draw();
  }

  setScene(scene, refit = false) {
    this.scene = scene;
    if (refit || !this.fitted) this.fit(); else this.draw();
  }

  fit() {
    if (!this.scene) return;
    const [x0, y0, x1, y1] = this.scene.bounds;
    const W = this.canvas.width, H = this.canvas.height;
    this.cx = (x0 + x1) / 2; this.cy = (y0 + y1) / 2;
    this.zoom = 0.94 * Math.min(W / (x1 - x0), H / (y1 - y0));
    this.fitted = true;
    this.draw();
  }

  /** The world rectangle currently on screen. */
  viewBounds() {
    const W = this.canvas.width, H = this.canvas.height, s = this.zoom;
    return [this.cx - W / 2 / s, this.cy - H / 2 / s, this.cx + W / 2 / s, this.cy + H / 2 / s];
  }

  draw() {
    if (!this.scene || !this.active) return;
    const W = this.canvas.width, H = this.canvas.height, s = this.zoom;
    drawScene(this.ctx, this.scene, s, W / 2 - this.cx * s, H / 2 + this.cy * s, W, H);
    this.drawInset();
  }

  drawInset() {
    const ins = this.scene && this.scene.inset;
    const c = this.inset;
    if (!ins) { c.style.display = 'none'; return; }
    c.style.display = 'block';
    const r = c.getBoundingClientRect();
    c.width = Math.round(r.width * devicePixelRatio);
    c.height = Math.round(r.height * devicePixelRatio);
    const [x0, y0, x1, y1] = ins.bounds;
    const k = 0.92 * Math.min(c.width / (x1 - x0), c.height / (y1 - y0));
    drawScene(c.getContext('2d'), ins, k, c.width / 2 - ((x0 + x1) / 2) * k, c.height / 2 + ((y0 + y1) / 2) * k, c.width, c.height);
  }

  /** Render to a PNG data URL, widthPx wide, over `bounds`. */
  toPNG(bounds, widthPx, transparent) {
    const [x0, y0, x1, y1] = bounds;
    const k = widthPx / (x1 - x0);
    const c = document.createElement('canvas');
    c.width = Math.round(widthPx);
    c.height = Math.round((y1 - y0) * k);
    drawScene(c.getContext('2d'), this.scene, k, -x0 * k, y1 * k, c.width, c.height, transparent);
    return c;
  }
}
