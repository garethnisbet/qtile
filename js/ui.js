// ============================================================
// js/ui.js — control panel built from a mode's parameter schema
// ------------------------------------------------------------
// Schema entries:
//   { group: 'Title', open?: bool }                       section header
//   { key, type: 'range', label, min, max, step, value }  slider + number box
//   { key, type: 'check', label, value }
//   { key, type: 'select', label, options: [[v, text]...], value }
//   { key, type: 'color', label, value }
//   { type: 'note', text }                                 small help line (text may be (params) => html)
//   { type: 'button', label, action: async (params) => {} } runs action, then redraws
//   { key, type: 'hidden', value }                         stored param with no control
//   show: (params) => bool   hide the control unless true
// ============================================================

export function defaults(schema) {
  const p = {};
  for (const s of schema) if (s.key) p[s.key] = s.value;
  return p;
}

const fmt = (v, step) => {
  const dec = Math.max(0, Math.min(6, -Math.floor(Math.log10(step || 1))));
  return Number(v).toFixed(dec);
};

/**
 * Render the schema into `root`. onChange(params, key) fires on every edit.
 * Returns { params, set(params), refresh() }.
 */
export function buildPanel(root, schema, params, onChange) {
  root.innerHTML = '';
  const rows = [];
  let body = root;
  for (const s of schema) {
    if (s.group) {
      const det = document.createElement('details');
      det.className = 'group';
      det.open = s.open !== false;
      const sum = document.createElement('summary');
      sum.textContent = s.group;
      det.appendChild(sum);
      root.appendChild(det);
      body = document.createElement('div');
      body.className = 'group-body';
      det.appendChild(body);
      rows.push({ s, el: det });
      continue;
    }
    if (s.type === 'hidden') continue;
    const row = document.createElement('div');
    row.className = `row row-${s.type}`;
    if (s.type === 'note') {
      row.innerHTML = `<div class="note"></div>`;
      const note = row.firstChild;
      note.innerHTML = typeof s.text === 'function' ? s.text(params) : s.text;
      body.appendChild(row);
      rows.push({ s, el: row, note });
      continue;
    }
    if (s.type === 'button') {
      const btn = document.createElement('button');
      btn.textContent = s.label;
      if (s.title) btn.title = s.title;
      btn.addEventListener('click', async () => {
        try { await s.action(params); } catch (e) { console.warn(e); }
        set({});
        onChange(params, s.key || 'button');
      });
      row.appendChild(btn);
      body.appendChild(row);
      rows.push({ s, el: row });
      continue;
    }
    const lab = document.createElement('label');
    lab.textContent = s.label;
    if (s.title) lab.title = s.title;
    let input, num;
    if (s.type === 'range') {
      input = document.createElement('input');
      Object.assign(input, { type: 'range', min: s.min, max: s.max, step: s.step });
      input.value = params[s.key];
      num = document.createElement('input');
      Object.assign(num, { type: 'number', min: s.min, max: s.max, step: s.step });
      num.value = fmt(params[s.key], s.step);
      input.addEventListener('input', () => {
        params[s.key] = parseFloat(input.value);
        num.value = fmt(params[s.key], s.step);
        changed(s.key);
      });
      num.addEventListener('change', () => {
        const v = parseFloat(num.value);
        if (Number.isFinite(v)) { params[s.key] = v; input.value = v; changed(s.key); }
      });
      // Double-click a slider: back to its default.
      input.addEventListener('dblclick', () => {
        params[s.key] = s.value; input.value = s.value; num.value = fmt(s.value, s.step); changed(s.key);
      });
      row.append(lab, input, num);
    } else if (s.type === 'check') {
      input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = !!params[s.key];
      input.addEventListener('change', () => { params[s.key] = input.checked; changed(s.key); });
      lab.prepend(input);
      row.append(lab);
    } else if (s.type === 'select') {
      input = document.createElement('select');
      for (const [v, t] of s.options) {
        const o = document.createElement('option');
        o.value = v; o.textContent = t;
        input.appendChild(o);
      }
      input.value = params[s.key];
      input.addEventListener('change', () => {
        const opt = s.options.find(([v]) => String(v) === input.value);
        params[s.key] = opt ? opt[0] : input.value;
        changed(s.key);
      });
      row.append(lab, input);
    } else if (s.type === 'color') {
      input = document.createElement('input');
      input.type = 'color';
      input.value = params[s.key];
      input.addEventListener('input', () => { params[s.key] = input.value; changed(s.key); });
      row.append(lab, input);
    }
    body.appendChild(row);
    rows.push({ s, el: row, input, num });
  }

  function changed(key) {
    refresh();
    onChange(params, key);
  }

  function refresh() {
    // Show/hide conditional rows; a hidden group hides its body too.
    for (const r of rows) {
      if (r.s.show) r.el.style.display = r.s.show(params) ? '' : 'none';
      if (r.note && typeof r.s.text === 'function') r.note.innerHTML = r.s.text(params);
    }
  }

  function set(p) {
    Object.assign(params, p);
    for (const r of rows) {
      const { s, input, num } = r;
      if (!s.key || !input) continue;
      if (s.type === 'check') input.checked = !!params[s.key];
      else input.value = params[s.key];
      if (num) num.value = fmt(params[s.key], s.step);
    }
    refresh();
  }

  refresh();
  return { params, set, refresh };
}
