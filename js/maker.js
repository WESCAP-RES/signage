// Slide maker: template gallery + drag-and-drop canvas editor.

import { elementNode, applyBox, defaults as D, CANVAS, FONTS, uid, hex6, ELEMENT_LABEL, bgStyle, loadFonts } from './design.js';
import { TEMPLATES, BLANKS, blankDesign, templateDesign } from './templates.js';
import { renderSlide } from './render.js';
import { esc } from './util.js';
import { openEmojiPicker } from './emoji.js';
import { mountRecur } from './recur.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
const STUB = { name: 'Your Property', city: 'Your City', brand: { primary: '#2563eb', accent: '#f59e0b' }, timezone: 'America/New_York', settings: { units: 'imperial' } };
const DAY_NAMES = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

// ====================================================================
// Template gallery
// ====================================================================
export function openTemplateGallery({ property, onPick }) {
  const brand = (property && property.brand) || STUB.brand;
  const prop = property || STUB;
  const cats = ['All', ...new Set(TEMPLATES.map((t) => t.category))];
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.style.zIndex = 90;
  ov.innerHTML = `<div class="modal wide">
    <header><h3>🎨 Choose a starting point</h3><button class="x" data-close>&times;</button></header>
    <div class="mb">
      <div class="row" style="margin-bottom:14px">${BLANKS.map((b) => `<button class="btn" data-blank="${b.canvas}">＋ ${esc(b.name)}</button>`).join('')}</div>
      <div class="chips">${cats.map((c, i) => `<button class="chip ${i ? '' : 'on'}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
      <div class="tpl-grid" id="tg"></div></div></div>`;
  document.body.appendChild(ov);
  const timers = [];
  const close = () => { timers.forEach((f) => f()); ov.remove(); };
  ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-close]')) close(); });

  const grid = ov.querySelector('#tg');
  const draw = (cat) => {
    timers.forEach((f) => f()); timers.length = 0; grid.innerHTML = '';
    TEMPLATES.filter((t) => cat === 'All' || t.category === cat).forEach((t) => {
      const card = document.createElement('button');
      card.className = 'tpl';
      card.innerHTML = `<div class="tpl-th ${t.canvas === 'portrait' ? 'port' : ''}"></div><b>${esc(t.name)}</b><small>${esc(t.category)}</small>`;
      grid.appendChild(card);
      const design = templateDesign(t.id, brand);
      renderSlide({ type: 'design', content: design }, { property: prop, holiday: null }).then((el) => {
        card.querySelector('.tpl-th').appendChild(el); timers.push(el._cleanup);
      });
      card.onclick = () => { close(); onPick(templateDesign(t.id, brand)); };
    });
  };
  draw('All');
  ov.querySelectorAll('[data-cat]').forEach((b) => (b.onclick = () => {
    ov.querySelectorAll('[data-cat]').forEach((x) => x.classList.toggle('on', x === b));
    draw(b.dataset.cat);
  }));
  ov.querySelectorAll('[data-blank]').forEach((b) => (b.onclick = () => { close(); onPick(blankDesign(brand, b.dataset.blank)); }));
}

// ====================================================================
// Editor
// ====================================================================
export function openMaker({ design, meta: metaIn, property, holiday, upload, onSave, toast }) {
  loadFonts();
  const prop = property || STUB;
  const brand = prop.brand || STUB.brand;
  const ctx = { property: prop, holiday: holiday || null };
  const meta = { title: '', duration: 10, active: true, starts_at: null, ends_at: null, days: [], start_time: null, end_time: null, ...(metaIn || {}) };
  meta.days = meta.days || [];

  let d = clone(design);
  d.bg = d.bg || { type: 'solid', color: '#0f172a' };
  d.effects = d.effects || { holiday: true };
  d.elements = d.elements || [];
  let sel = null, zoom = 1, scale = 0.5, dirty = false;
  const H = [JSON.stringify(d)];
  let hi = 0;
  let stageTimers = [];
  let guides = { x: [], y: [] };

  const root = document.createElement('div');
  root.className = 'mk';
  root.innerHTML = `
    <div class="mk-top">
      <button class="btn sm" data-a="close">✕ Close</button>
      <input class="mk-title" data-meta="title" placeholder="Name this slide" value="${esc(meta.title)}">
      <span class="sp"></span>
      <button class="btn sm" data-a="undo" title="Undo (Ctrl+Z)">↶</button><button class="btn sm" data-a="redo" title="Redo (Ctrl+Y)">↷</button>
      <span class="zoom"><button class="btn sm" data-a="zout">−</button><button class="btn sm" data-a="zfit">Fit</button><button class="btn sm" data-a="zin">＋</button></span>
      <label class="dur">⏱ <input type="number" data-meta="duration" min="3" max="600" value="${meta.duration}"> sec</label>
      <button class="btn sm" data-a="sched">📅 Schedule</button>
      <button class="btn sm" data-a="preview">▶ Preview</button>
      <button class="btn primary" data-a="save">Save slide</button>
    </div>
    <div class="mk-body">
      <aside class="mk-left">
        <button class="btn" style="width:100%" data-a="tpl">🎨 Templates</button>
        <h4>Text</h4>
        <div class="addgrid">
          <button data-add="heading"><b style="font-size:20px">Aa</b>Heading</button><button data-add="sub"><b>Aa</b>Subheading</button>
          <button data-add="body"><b style="font-weight:400">Aa</b>Body</button><button data-add="badge"><b>▭</b>Badge</button></div>
        <h4>Shapes &amp; media</h4>
        <div class="addgrid">
          <button data-add="rect"><b>■</b>Box</button><button data-add="circle"><b>●</b>Circle</button>
          <button data-add="line"><b>━</b>Line</button><button data-add="image"><b>🖼️</b>Image</button>
          <button data-add="qr"><b>▦</b>QR code</button></div>
        <h4>Live widgets</h4>
        <div class="addgrid">
          <button data-add="clock"><b>🕒</b>Clock</button><button data-add="date"><b>📅</b>Date</button>
          <button data-add="weather"><b>⛅</b>Weather</button><button data-add="forecast"><b>🌦️</b>5-day</button>
          <button data-add="property"><b>🏢</b>Property</button></div>
        <h4>Layers</h4><div id="layers" class="layers"></div>
        <input type="file" id="mk-file" accept="image/*" hidden>
      </aside>
      <section class="mk-center" id="area"><div class="mk-wrap" id="wrap"><div class="mk-stage" id="stage"></div><div class="mk-over" id="over"></div></div></section>
      <aside class="mk-right" id="props"></aside>
    </div>`;
  document.body.appendChild(root);
  document.body.style.overflow = 'hidden';

  const $ = (s) => root.querySelector(s);
  const area = $('#area'), wrap = $('#wrap'), stage = $('#stage'), over = $('#over'), props = $('#props'), layers = $('#layers');
  const cur = () => d.elements.find((e) => e.id === sel) || null;
  const idx = (id) => d.elements.findIndex((e) => e.id === id);

  // ---------- history ----------
  const commit = () => {
    const j = JSON.stringify(d);
    if (j === H[hi]) return;
    H.length = hi + 1; H.push(j); hi++; if (H.length > 100) { H.shift(); hi--; }
    dirty = true;
  };
  const restore = (i) => {
    hi = i; d = JSON.parse(H[hi]); dirty = true;
    if (sel && !cur()) sel = null;
    refreshAll();
  };

  // ---------- layout / drawing ----------
  function layout() {
    const fit = Math.min((area.clientWidth - 60) / d.w, (area.clientHeight - 60) / d.h);
    scale = Math.max(0.05, fit * zoom);
    wrap.style.width = d.w * scale + 'px'; wrap.style.height = d.h * scale + 'px';
    for (const n of [stage, over]) { n.style.width = d.w + 'px'; n.style.height = d.h + 'px'; n.style.transform = `scale(${scale})`; }
  }

  function renderStage() {
    stageTimers.forEach((t) => clearInterval(t)); stageTimers = [];
    stage.innerHTML = '';
    stage.style.background = bgStyle(d.bg);
    for (const e of d.elements) stage.appendChild(elementNode(e, ctx, stageTimers, { editor: true }));
  }

  const HANDLES = { nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0] };
  function renderOverlay() {
    over.innerHTML = '';
    const e = cur();
    const hs = 16 / scale;
    guides.x.forEach((x) => { const g = document.createElement('div'); g.className = 'guide v'; g.style.cssText = `left:${x}px;top:0;width:${2 / scale}px;height:100%`; over.appendChild(g); });
    guides.y.forEach((y) => { const g = document.createElement('div'); g.className = 'guide h'; g.style.cssText = `top:${y}px;left:0;height:${2 / scale}px;width:100%`; over.appendChild(g); });
    if (!e) return;
    const box = document.createElement('div');
    box.className = 'selbox';
    box.style.cssText = `left:${e.x}px;top:${e.y}px;width:${e.w}px;height:${e.h}px;transform:rotate(${e.rot || 0}deg);outline-width:${2 / scale}px`;
    for (const [k] of Object.entries(HANDLES)) {
      const h = document.createElement('i');
      h.className = 'hd ' + k; h.dataset.h = k;
      const [hx, hy] = HANDLES[k];
      h.style.cssText = `width:${hs}px;height:${hs}px;left:${(hx + 1) * 50}%;top:${(hy + 1) * 50}%;margin:${-hs / 2}px 0 0 ${-hs / 2}px;border-width:${2 / scale}px`;
      box.appendChild(h);
    }
    const r = document.createElement('i');
    r.className = 'hd rot'; r.dataset.h = 'rot';
    r.style.cssText = `width:${hs * 1.1}px;height:${hs * 1.1}px;left:50%;top:${-46 / scale}px;margin-left:${-hs * 0.55}px;border-width:${2 / scale}px`;
    box.appendChild(r);
    over.appendChild(box);
  }

  function renderLayers() {
    layers.innerHTML = d.elements.length ? [...d.elements].reverse().map((e) => `
      <div class="ly ${e.id === sel ? 'on' : ''}" data-id="${e.id}"><span class="ln">${esc(ELEMENT_LABEL(e))}</span>
        <button data-ly="up" title="Bring forward">▲</button><button data-ly="down" title="Send backward">▼</button><button data-ly="del" title="Delete">✕</button></div>`).join('')
      : '<p class="muted small">Nothing yet — add text, shapes or images above, or pick a template.</p>';
  }

  // ---------- properties panel ----------
  const pf = (label, inner) => `<label class="pf"><span>${label}</span>${inner}</label>`;
  const num = (k, l, v, s = '', extra = '') => pf(l, `<input type="number" data-k="${k}" data-t="num" ${s ? `data-s="${s}"` : ''} value="${Math.round(v * 100) / 100}" ${extra}>`);
  const txt = (k, l, v) => pf(l, `<input type="text" data-k="${k}" data-t="str" value="${esc(v || '')}">`);
  const col = (k, l, v, s = '') => pf(l, `<input type="color" data-k="${k}" data-t="str" ${s ? `data-s="${s}"` : ''} value="${hex6(v)}">`);
  const chk = (k, l, v, s = '') => `<label class="pf chk"><input type="checkbox" data-k="${k}" data-t="bool" ${s ? `data-s="${s}"` : ''} ${v ? 'checked' : ''}><span>${l}</span></label>`;
  const opts = (k, l, v, list, s = '') => pf(l, `<select data-k="${k}" data-t="str" ${s ? `data-s="${s}"` : ''}>${list.map(([val, lab]) => `<option value="${val}" ${String(val) === String(v) ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`);
  const fontOpts = FONTS.map((f) => [f, f]);
  const weightOpts = [[400, 'Regular'], [600, 'Semi-bold'], [700, 'Bold'], [800, 'Extra bold']];

  function renderProps() {
    const e = cur();
    if (!e) {
      const b = d.bg;
      const swatches = [[brand.primary, '#0b1220'], [brand.primary, brand.accent], ['#0f172a', '#312e81'], ['#f97316', '#db2777'], ['#065f46', '#1e3a8a'], ['#111827', '#374151'], ['#0ea5e9', '#6366f1'], ['#be123c', '#7c2d12']];
      props.innerHTML = `<h4>Slide background</h4>
        ${opts('type', 'Type', b.type, [['solid', 'Solid color'], ['gradient', 'Gradient'], ['image', 'Photo']], 'bg')}
        ${b.type === 'solid' ? col('color', 'Color', b.color || '#0f172a', 'bg') : ''}
        ${b.type === 'gradient' ? `<div class="sw">${swatches.map((s, i) => `<button data-sw="${i}" style="background:linear-gradient(135deg,${s[0]},${s[1]})"></button>`).join('')}</div>
          ${col('c1', 'Color 1', b.c1, 'bg')}${col('c2', 'Color 2', b.c2, 'bg')}${num('angle', 'Angle (°)', b.angle ?? 135, 'bg')}` : ''}
        ${b.type === 'image' ? `<button class="btn sm" data-a="bgimg" style="width:100%">⬆ ${b.image ? 'Replace' : 'Upload'} photo</button>
          ${pf('Darken photo', `<input type="range" min="0" max="85" data-k="dim" data-t="pct100" data-s="bg" value="${Math.round((b.dim ?? 0.35) * 100)}">`)}` : ''}
        <h4>Canvas</h4>
        ${pf('Shape', `<select data-a="canvas">${Object.entries(CANVAS).map(([k, v]) => `<option value="${k}" ${d.canvas === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>`)}
        <p class="muted small">Slides scale to fit any screen. Elements keep their position when you change the shape.</p>
        <h4>Seasonal effects</h4>
        ${chk('holiday', 'Show falling holiday effects behind this slide', d.effects.holiday !== false, 'fx')}
        <p class="muted small">Only appears during an active holiday. Customize holidays in the Holidays tab.</p>
        <p class="muted small" style="margin-top:18px">💡 Tip: type <code>{property}</code>, <code>{city}</code>, <code>{date}</code> or <code>{time}</code> in any text and it fills in automatically.</p>`;
      return;
    }
    let h = `<div class="row" style="margin-bottom:8px"><b style="flex:1">${esc(ELEMENT_LABEL(e))}</b>
      <button class="btn sm" data-a="dup" title="Duplicate (Ctrl+D)">⧉</button><button class="btn sm danger" data-a="del" title="Delete">🗑</button></div>`;
    if (e.type === 'text') {
      h += `<label class="pf col"><span>Text</span><textarea id="p-text" data-k="text" data-t="str" rows="4">${esc(e.text || '')}</textarea></label>
        <button class="btn sm" data-a="emoji" style="margin:-4px 0 10px">😀 Insert emoji</button>
        ${opts('font', 'Font', e.font, fontOpts)}
        <div class="two">${num('size', 'Size', e.size)}${opts('weight', 'Weight', e.weight, weightOpts)}</div>
        <div class="two">${col('color', 'Color', e.color)}${opts('align', 'Align', e.align, [['left', 'Left'], ['center', 'Center'], ['right', 'Right']])}</div>
        <div class="two">${opts('valign', 'Vertical', e.valign || 'top', [['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']])}${num('lh', 'Line height', e.lh || 1.15, '', 'step="0.05"')}</div>
        ${num('ls', 'Letter spacing', e.ls || 0)}
        <div class="checks">${chk('italic', 'Italic', e.italic)}${chk('upper', 'UPPERCASE', e.upper)}${chk('shadow', 'Shadow', e.shadow)}</div>
        <label class="pf chk"><input type="checkbox" data-opt="fill" ${e.fill ? 'checked' : ''}><span>Background box</span></label>
        ${e.fill ? `<div class="two">${col('fill', 'Fill', e.fill)}${num('pad', 'Padding', e.pad || 0)}</div>${num('radius', 'Corner radius', e.radius || 0)}` : ''}`;
    } else if (e.type === 'shape') {
      h += `${opts('shape', 'Shape', e.shape, [['rect', 'Rectangle'], ['ellipse', 'Circle / oval']])}
        ${col('fill', 'Fill', e.fill)}
        <label class="pf chk"><input type="checkbox" data-opt="fill2" ${e.fill2 ? 'checked' : ''}><span>Gradient</span></label>
        ${e.fill2 ? `<div class="two">${col('fill2', 'To color', e.fill2)}${num('angle', 'Angle (°)', e.angle ?? 180)}</div>` : ''}
        ${e.shape === 'rect' ? num('radius', 'Corner radius', e.radius || 0) : ''}
        <div class="two">${col('stroke', 'Outline', e.stroke || '#ffffff')}${num('sw', 'Width', e.sw || 0)}</div>
        <div class="checks">${chk('shadow', 'Shadow', e.shadow)}</div>`;
    } else if (e.type === 'image') {
      h += `<button class="btn sm" data-a="replimg" style="width:100%">⬆ ${e.url ? 'Replace' : 'Upload'} image</button>
        ${opts('fit', 'Fit', e.fit, [['cover', 'Fill (crop)'], ['contain', 'Show whole image']])}${num('radius', 'Corner radius (use large for circle)', e.radius || 0)}`;
    } else if (e.type === 'widget') {
      h += `${opts('kind', 'Widget', e.kind, [['clock', 'Clock'], ['date', 'Date'], ['weather', 'Current weather'], ['forecast', '5-day forecast'], ['property', 'Property name']])}
        ${opts('font', 'Font', e.font, fontOpts)}
        <div class="two">${num('size', 'Size', e.size)}${opts('weight', 'Weight', e.weight, weightOpts)}</div>
        <div class="two">${col('color', 'Color', e.color)}${opts('align', 'Align', e.align, [['left', 'Left'], ['center', 'Center'], ['right', 'Right']])}</div>
        ${e.kind === 'weather' || e.kind === 'forecast' ? '<p class="muted small">Uses the property\'s location from Settings.</p>' : ''}`;
    } else if (e.type === 'qr') {
      h += `${txt('url', 'Link or text', e.url)}<div class="two">${col('fg', 'Code color', e.fg)}${col('bg', 'Background', e.bg)}</div>${num('radius', 'Corner radius', e.radius || 0)}
        <p class="muted small">Great for the resident portal, work orders, or Wi-Fi (<code>WIFI:T:WPA;S:name;P:pass;;</code>).</p>`;
    }
    h += `<h4>Position &amp; size</h4>
      <div class="two">${num('x', 'X', e.x)}${num('y', 'Y', e.y)}</div><div class="two">${num('w', 'Width', e.w)}${num('h', 'Height', e.h)}</div>
      <div class="two">${num('rot', 'Rotate (°)', e.rot || 0)}${pf('Opacity', `<input type="range" min="0" max="100" data-k="opacity" data-t="pct100" value="${Math.round((e.opacity ?? 1) * 100)}">`)}</div>
      <div class="row" style="margin-top:8px"><button class="btn sm" data-a="front">⤒ Front</button><button class="btn sm" data-a="back">⤓ Back</button>
        <button class="btn sm" data-a="ctrh" title="Center horizontally">↔ Center</button><button class="btn sm" data-a="ctrv" title="Center vertically">↕ Center</button></div>`;
    props.innerHTML = h;
  }

  function refreshCanvas() { layout(); renderStage(); renderOverlay(); }
  function refreshAll() { refreshCanvas(); renderLayers(); renderProps(); }

  // ---------- add / modify ----------
  const centered = (w, h) => ({ x: Math.round(d.w / 2 - w / 2), y: Math.round(d.h / 2 - h / 2) });
  function addEl(e) { d.elements.push(e); sel = e.id; commit(); refreshAll(); }
  const dark = '#111827';

  async function addImageFile(file, replaceId) {
    try {
      toast && toast('Uploading…');
      const url = await upload(file);
      if (replaceId) { const e = d.elements.find((x) => x.id === replaceId); if (e) e.url = url; commit(); refreshAll(); return; }
      const dim = await new Promise((res) => { const im = new Image(); im.onload = () => res([im.naturalWidth, im.naturalHeight]); im.onerror = () => res([4, 3]); im.src = url; });
      const r = Math.min(900 / dim[0], 700 / dim[1], 1);
      const w = Math.round(dim[0] * r), h = Math.round(dim[1] * r);
      addEl(D.image({ url, w, h, ...centered(w, h) }));
    } catch (err) { toast && toast((err && err.message) || 'Upload failed', true); }
  }

  const ADD = {
    heading: () => D.text({ ...centered(1200, 200), w: 1200, h: 200, text: 'Heading', size: 120, weight: 800 }),
    sub: () => D.text({ ...centered(1000, 110), w: 1000, h: 110, text: 'Subheading', size: 60, weight: 600 }),
    body: () => D.text({ ...centered(900, 220), w: 900, h: 220, text: 'Add your message here. Keep it short and easy to read.', size: 40, weight: 400, lh: 1.4 }),
    badge: () => D.text({ ...centered(300, 72), w: 300, h: 72, text: 'NEW', size: 34, weight: 800, upper: true, ls: 5, color: dark, fill: brand.accent, align: 'center', valign: 'middle', radius: 40 }),
    rect: () => D.shape({ ...centered(560, 320), w: 560, h: 320, fill: brand.accent }),
    circle: () => D.shape({ ...centered(360, 360), w: 360, h: 360, shape: 'ellipse', fill: brand.primary }),
    line: () => D.shape({ ...centered(700, 10), w: 700, h: 10, radius: 5, fill: brand.accent }),
    qr: () => D.qr({ ...centered(320, 320) }),
    clock: () => D.widget({ ...centered(700, 150), kind: 'clock', w: 700, h: 150, size: 120 }),
    date: () => D.widget({ ...centered(900, 90), kind: 'date', w: 900, h: 90, size: 56, weight: 500 }),
    weather: () => D.widget({ ...centered(800, 200), kind: 'weather', w: 800, h: 200, size: 110 }),
    forecast: () => D.widget({ ...centered(1000, 340), kind: 'forecast', w: 1000, h: 340, size: 64 }),
    property: () => D.widget({ ...centered(900, 100), kind: 'property', w: 900, h: 100, size: 64 }),
  };

  function reorder(id, to) {
    const i = idx(id); if (i < 0) return;
    const [e] = d.elements.splice(i, 1);
    d.elements.splice(Math.max(0, Math.min(d.elements.length, to(i))), 0, e);
    commit(); refreshAll();
  }

  // ---------- pointer interaction ----------
  const pt = (ev) => { const r = wrap.getBoundingClientRect(); return [(ev.clientX - r.left) / scale, (ev.clientY - r.top) / scale]; };

  function snapMove(e, nx, ny) {
    const thr = 9 / scale;
    const xs = [0, d.w / 2, d.w], ys = [0, d.h / 2, d.h];
    for (const o of d.elements) if (o.id !== e.id) { xs.push(o.x, o.x + o.w / 2, o.x + o.w); ys.push(o.y, o.y + o.h / 2, o.y + o.h); }
    guides = { x: [], y: [] };
    const fit = (pos, size, lines, out) => {
      let best = null;
      for (const off of [0, size / 2, size]) for (const l of lines) { const dd = l - (pos + off); if (Math.abs(dd) < thr && (best === null || Math.abs(dd) < Math.abs(best.d))) best = { d: dd, l }; }
      if (best) { out.push(best.l); return pos + best.d; }
      return pos;
    };
    return [fit(nx, e.w, xs, guides.x), fit(ny, e.h, ys, guides.y)];
  }

  function startDrag(ev, mode, handle) {
    const e = cur(); if (!e) return;
    const e0 = { ...e };
    const [sx, sy] = pt(ev);
    const node = () => stage.querySelector(`[data-id="${e.id}"]`);
    let moved = false;
    const move = (m) => {
      const [mx, my] = pt(m);
      const dx = mx - sx, dy = my - sy;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 3 / scale) return;
      moved = true;
      if (mode === 'move') {
        let nx = e0.x + dx, ny = e0.y + dy;
        if (!m.altKey) [nx, ny] = snapMove(e, nx, ny); else guides = { x: [], y: [] };
        e.x = Math.round(nx); e.y = Math.round(ny);
      } else if (mode === 'rot') {
        const cx = e0.x + e0.w / 2, cy = e0.y + e0.h / 2;
        let a = Math.atan2(my - cy, mx - cx) * 180 / Math.PI + 90;
        a = ((a + 180) % 360 + 360) % 360 - 180;
        if (m.shiftKey) a = Math.round(a / 15) * 15; else if (Math.abs(a) < 3) a = 0;
        e.rot = Math.round(a);
      } else {
        const [hx, hy] = HANDLES[handle];
        const rad = (e0.rot || 0) * Math.PI / 180, cos = Math.cos(rad), sin = Math.sin(rad);
        const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos;
        let nw = Math.max(24, e0.w + hx * lx), nh = Math.max(24, e0.h + hy * ly);
        const lock = (m.shiftKey || e.type === 'image' || e.type === 'qr') && hx && hy;
        if (lock) { const r = e0.w / e0.h; if (Math.abs(nw / e0.w) > Math.abs(nh / e0.h)) nh = nw / r; else nw = nh * r; }
        if (e.type === 'qr') { nw = nh = Math.max(nw, nh); }
        const dw = nw - e0.w, dh = nh - e0.h;
        const sxl = hx * dw / 2, syl = hy * dh / 2;
        const cx = e0.x + e0.w / 2 + sxl * cos - syl * sin, cy = e0.y + e0.h / 2 + sxl * sin + syl * cos;
        e.w = Math.round(nw); e.h = Math.round(nh); e.x = Math.round(cx - nw / 2); e.y = Math.round(cy - nh / 2);
      }
      const n = node(); if (n) applyBox(n, e);
      renderOverlay();
    };
    const up = () => {
      document.removeEventListener('mousemove', move); document.removeEventListener('mouseup', up);
      guides = { x: [], y: [] };
      if (moved) { commit(); refreshAll(); } else renderOverlay();
    };
    document.addEventListener('mousemove', move); document.addEventListener('mouseup', up);
  }

  wrap.addEventListener('mousedown', (ev) => {
    const h = ev.target.closest('.hd');
    if (h) { ev.preventDefault(); startDrag(ev, h.dataset.h === 'rot' ? 'rot' : 'resize', h.dataset.h); return; }
    const n = ev.target.closest('.de');
    if (n && stage.contains(n)) {
      ev.preventDefault();
      if (sel !== n.dataset.id) { sel = n.dataset.id; renderOverlay(); renderLayers(); renderProps(); }
      startDrag(ev, 'move');
    } else if (!ev.target.closest('.selbox')) {
      sel = null; renderOverlay(); renderLayers(); renderProps();
    }
  });
  area.addEventListener('mousedown', (ev) => { if (ev.target === area) { sel = null; renderOverlay(); renderLayers(); renderProps(); } });
  wrap.addEventListener('dblclick', (ev) => {
    const n = ev.target.closest('.de'); const e = cur();
    if (n && e && e.type === 'text') { const t = $('#p-text'); if (t) { t.focus(); t.select(); } }
  });

  // ---------- keyboard ----------
  function onKey(ev) {
    if (!document.body.contains(root)) return;
    const inField = ev.target.closest && ev.target.closest('input,textarea,select');
    const mod = ev.ctrlKey || ev.metaKey;
    if (mod && ev.key.toLowerCase() === 'z' && !inField) { ev.preventDefault(); if (ev.shiftKey) { if (hi < H.length - 1) restore(hi + 1); } else if (hi > 0) restore(hi - 1); return; }
    if (mod && ev.key.toLowerCase() === 'y' && !inField) { ev.preventDefault(); if (hi < H.length - 1) restore(hi + 1); return; }
    if (inField) return;
    const e = cur(); if (!e) return;
    if (mod && ev.key.toLowerCase() === 'd') { ev.preventDefault(); act('dup'); return; }
    if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); act('del'); return; }
    const step = ev.shiftKey ? 20 : 2;
    const mv = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[ev.key];
    if (mv) { ev.preventDefault(); e.x += mv[0]; e.y += mv[1]; commit(); refreshCanvas(); renderProps(); }
    if (ev.key === 'Escape') { sel = null; refreshAll(); }
  }
  document.addEventListener('keydown', onKey);

  // ---------- actions ----------
  const act = (a) => {
    const e = cur();
    if (a === 'dup' && e) { const c = clone(e); c.id = uid(); c.x += 40; c.y += 40; addEl(c); }
    else if (a === 'del' && e) { d.elements.splice(idx(e.id), 1); sel = null; commit(); refreshAll(); }
    else if (a === 'front' && e) reorder(e.id, () => d.elements.length);
    else if (a === 'back' && e) reorder(e.id, () => 0);
    else if (a === 'ctrh' && e) { e.x = Math.round(d.w / 2 - e.w / 2); commit(); refreshAll(); }
    else if (a === 'ctrv' && e) { e.y = Math.round(d.h / 2 - e.h / 2); commit(); refreshAll(); }
  };

  const pickFile = (cb) => {
    const f = $('#mk-file'); f.value = '';
    f.onchange = () => { if (f.files[0]) cb(f.files[0]); };
    f.click();
  };

  function closeMaker(force) {
    if (!force && dirty && !confirm('Close without saving your changes?')) return;
    stageTimers.forEach((t) => clearInterval(t));
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onResize);
    document.body.style.overflow = '';
    root.remove();
  }

  function openSchedule() {
    const ov = document.createElement('div');
    ov.className = 'overlay'; ov.style.zIndex = 95;
    const loc = (iso) => { if (!iso) return ''; const x = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`; };
    ov.innerHTML = `<div class="modal"><header><h3>📅 Schedule</h3><button class="x" data-close>&times;</button></header><div class="mb">
      <label class="check" style="margin-bottom:14px"><input type="checkbox" id="s-active" ${meta.active ? 'checked' : ''}> Active</label>
      <div id="s-recur"></div>
      <div class="cols2"><label class="f"><span class="l">Show from</span><input type="datetime-local" id="s-from" value="${loc(meta.starts_at)}"></label>
      <label class="f"><span class="l">Show until</span><input type="datetime-local" id="s-to" value="${loc(meta.ends_at)}"></label></div>
      <div class="f"><span class="l" style="font-weight:600;font-size:13px;display:block;margin-bottom:6px">Days of week <span class="muted">(none = every day)</span></span>
        <div class="days">${DAY_NAMES.map((l, i) => `<label><input type="checkbox" data-d="${i}" ${meta.days.includes(i) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
      <div class="cols2"><label class="f"><span class="l">Daily from</span><input type="time" id="s-t1" value="${(meta.start_time || '').slice(0, 5)}"></label>
      <label class="f"><span class="l">Daily until</span><input type="time" id="s-t2" value="${(meta.end_time || '').slice(0, 5)}"></label></div></div>
      <footer><button class="btn primary" id="s-ok">Done</button></footer></div>`;
    document.body.appendChild(ov);
    const rec = { recur_type: meta.recur_type || null, recur_from: meta.recur_from || null, recur_to: meta.recur_to || null };
    mountRecur(ov.querySelector('#s-recur'), rec);
    const close = () => ov.remove();
    ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-close]')) close(); });
    ov.querySelector('#s-ok').onclick = () => {
      meta.recur_type = rec.recur_type; meta.recur_from = rec.recur_from; meta.recur_to = rec.recur_to;
      meta.active = ov.querySelector('#s-active').checked;
      meta.starts_at = ov.querySelector('#s-from').value ? new Date(ov.querySelector('#s-from').value).toISOString() : null;
      meta.ends_at = ov.querySelector('#s-to').value ? new Date(ov.querySelector('#s-to').value).toISOString() : null;
      meta.days = [...ov.querySelectorAll('[data-d]')].filter((x) => x.checked).map((x) => +x.dataset.d);
      meta.start_time = ov.querySelector('#s-t1').value || null; meta.end_time = ov.querySelector('#s-t2').value || null;
      dirty = true; close();
    };
  }

  async function openPreview() {
    const ov = document.createElement('div');
    ov.className = 'mk-prev';
    ov.innerHTML = '<button class="btn" data-close>✕ Close preview (Esc)</button><div class="pbox"></div>';
    document.body.appendChild(ov);
    const box = ov.querySelector('.pbox');
    box.style.aspectRatio = `${d.w} / ${d.h}`;
    box.style.setProperty('--r', d.w / d.h);
    const el = await renderSlide({ type: 'design', content: d, title: meta.title }, { property: prop, holiday: ctx.holiday });
    box.appendChild(el);
    const close = () => { el._cleanup && el._cleanup(); ov.remove(); document.removeEventListener('keydown', esc2); };
    const esc2 = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc2);
    ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-close]')) close(); });
  }

  // top bar + left panel
  root.addEventListener('click', async (ev) => {
    const a = ev.target.closest('[data-a]');
    if (a && root.contains(a) && !a.matches('select')) {
      const k = a.dataset.a;
      if (k === 'close') closeMaker();
      else if (k === 'undo') { if (hi > 0) restore(hi - 1); }
      else if (k === 'redo') { if (hi < H.length - 1) restore(hi + 1); }
      else if (k === 'zin') { zoom = Math.min(3, zoom * 1.25); refreshCanvas(); }
      else if (k === 'zout') { zoom = Math.max(0.25, zoom / 1.25); refreshCanvas(); }
      else if (k === 'zfit') { zoom = 1; refreshCanvas(); }
      else if (k === 'sched') openSchedule();
      else if (k === 'preview') openPreview();
      else if (k === 'tpl') openTemplateGallery({ property: prop, onPick: (nd) => { if (d.elements.length && !confirm('Replace the current design with this template?')) return; d = nd; d.effects = d.effects || { holiday: true }; sel = null; commit(); refreshAll(); } });
      else if (k === 'emoji') {
        openEmojiPicker((em) => {
          const t = $('#p-text'); if (!t) return;
          const a = t.selectionStart ?? t.value.length, b2 = t.selectionEnd ?? a;
          t.value = t.value.slice(0, a) + em + t.value.slice(b2);
          t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true }));
          t.focus(); t.setSelectionRange(a + em.length, a + em.length);
        });
      }
      else if (k === 'bgimg') pickFile(async (f) => { try { d.bg.image = await upload(f); commit(); refreshAll(); } catch (e) { toast && toast(e.message, true); } });
      else if (k === 'replimg') { const id = sel; pickFile((f) => addImageFile(f, id)); }
      else if (k === 'save') {
        const title = meta.title.trim() || 'Untitled slide';
        if (meta.duration < 3) return toast && toast('Minimum is 3 seconds.', true);
        a.disabled = true;
        try { await onSave({ ...meta, title }, clone(d)); closeMaker(true); } catch (e) { a.disabled = false; toast && toast((e && e.message) || 'Could not save', true); }
      } else act(k);
      return;
    }
    const add = ev.target.closest('[data-add]');
    if (add) { const k = add.dataset.add; if (k === 'image') pickFile((f) => addImageFile(f)); else addEl(ADD[k]()); return; }
    const sw = ev.target.closest('[data-sw]');
    if (sw) { const s = sw.style.background; const m = sw.dataset.sw; void s; const list = [[brand.primary, '#0b1220'], [brand.primary, brand.accent], ['#0f172a', '#312e81'], ['#f97316', '#db2777'], ['#065f46', '#1e3a8a'], ['#111827', '#374151'], ['#0ea5e9', '#6366f1'], ['#be123c', '#7c2d12']][m]; d.bg.c1 = list[0]; d.bg.c2 = list[1]; commit(); refreshAll(); return; }
    const ly = ev.target.closest('.ly');
    if (ly) {
      const id = ly.dataset.id; const b = ev.target.closest('[data-ly]');
      if (b) {
        if (b.dataset.ly === 'up') reorder(id, (i) => i + 1);
        else if (b.dataset.ly === 'down') reorder(id, (i) => i - 1);
        else { d.elements.splice(idx(id), 1); if (sel === id) sel = null; commit(); refreshAll(); }
      } else { sel = id; renderOverlay(); renderLayers(); renderProps(); }
    }
  });

  // meta fields in the top bar
  root.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.dataset.meta) { meta[t.dataset.meta] = t.dataset.meta === 'duration' ? +t.value : t.value; dirty = true; }
  });

  // property inputs
  props.addEventListener('input', (ev) => {
    const t = ev.target; const k = t.dataset.k; if (!k) return;
    const scope = t.dataset.s;
    const target = scope === 'bg' ? d.bg : scope === 'fx' ? d.effects : cur();
    if (!target) return;
    const type = t.dataset.t;
    target[k] = type === 'num' ? (parseFloat(t.value) || 0) : type === 'bool' ? t.checked : type === 'pct100' ? (+t.value) / 100 : t.value;
    refreshCanvas();
    if (k === 'text' || k === 'kind') renderLayers();
  });
  props.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.dataset.a === 'canvas') { const c = CANVAS[t.value]; d.canvas = t.value; d.w = c.w; d.h = c.h; commit(); refreshAll(); return; }
    if (t.dataset.opt) { const e = cur(); const k = t.dataset.opt; e[k] = t.checked ? (k === 'fill' ? brand.accent : brand.primary) : null; commit(); refreshAll(); return; }
    if (!t.dataset.k) return;
    commit();
    if (['type', 'shape', 'kind'].includes(t.dataset.k)) { if (t.dataset.k === 'type' && t.dataset.s === 'bg') { const b = d.bg; if (b.type === 'gradient' && !b.c1) { b.c1 = brand.primary; b.c2 = '#0b1220'; } if (b.type === 'solid' && !b.color) b.color = '#0f172a'; } refreshAll(); }
  });

  const onResize = () => { layout(); renderOverlay(); };
  window.addEventListener('resize', onResize);

  refreshAll();
  setTimeout(() => { layout(); renderOverlay(); }, 50);
}
