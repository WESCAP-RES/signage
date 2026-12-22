// Design engine: draws the elements of a "design" slide (text, shapes, images, live widgets, QR codes).
// Shared by the player, the thumbnails and the slide maker. Coordinates are in canvas pixels (e.g. 1920x1080).

import { esc, formatTime, formatDate, weekdayShort, safeTz, zonedParts } from './util.js';
import { getWeather, describe } from './weather.js';
import { emo } from './emoji.js';

export const CANVAS = {
  landscape: { w: 1920, h: 1080, label: 'Landscape (16:9)' },
  portrait:  { w: 1080, h: 1920, label: 'Portrait (9:16)' },
  square:    { w: 1080, h: 1080, label: 'Square (1:1)' },
};

export const FONTS = ['Inter', 'Poppins', 'Montserrat', 'Oswald', 'Bebas Neue', 'Anton', 'Playfair Display', 'Lora', 'Merriweather', 'Roboto Slab', 'Pacifico', 'Caveat'];

let fontsLoaded = false;
export function loadFonts() {
  if (fontsLoaded || typeof document === 'undefined') return;
  fontsLoaded = true;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&family=Poppins:wght@400;600;700;800&family=Montserrat:wght@400;600;700;800'
    + '&family=Oswald:wght@400;600;700&family=Bebas+Neue&family=Anton&family=Playfair+Display:wght@400;700;800&family=Lora:wght@400;700'
    + '&family=Merriweather:wght@400;700&family=Roboto+Slab:wght@400;700;800&family=Pacifico&family=Caveat:wght@400;700&display=swap';
  document.head.appendChild(l);
}

export const uid = () => Math.random().toString(36).slice(2, 9);

/** Lighten (pct>0) or darken (pct<0) a #rrggbb colour. */
export function shade(hex, pct) {
  const m = /^#?([0-9a-f]{6})/i.exec(hex || '');
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const t = Math.abs(pct) / 100, f = pct < 0 ? 0 : 255;
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (f - v) * t));
  return '#' + ch.map((v) => v.toString(16).padStart(2, '0')).join('');
}
export const hex6 = (c) => { const m = /^#([0-9a-f]{6})/i.exec(c || ''); return m ? '#' + m[1].toLowerCase() : '#000000'; };

// Make an address safe inside url("..."), without re-encoding what is already encoded (%20, data: URLs).
const cssUrl = (u) => String(u).replace(/["\\\n\r]/g, (c) => encodeURIComponent(c));

export function bgStyle(bg) {
  bg = bg || {};
  if (bg.type === 'gradient') return `linear-gradient(${bg.angle ?? 135}deg, ${bg.c1 || '#2563eb'}, ${bg.c2 || '#0b1220'})`;
  if (bg.type === 'image' && bg.image) {
    const d = bg.dim ?? 0.35;
    return `linear-gradient(rgba(0,0,0,${d}),rgba(0,0,0,${d})), url("${cssUrl(bg.image)}") center/cover no-repeat`;
  }
  return bg.color || '#0f172a';
}

/** Fill {tokens} in text: {property} {city} {address} {date} {time} {weekday} {month} {year} {days_until:YYYY-MM-DD} */
export function fillTokens(text, ctx) {
  const p = (ctx && ctx.property) || {};
  const now = new Date();
  const tz = p.timezone;
  const opt = (o) => now.toLocaleDateString('en-US', { timeZone: safeTz(tz), ...o });
  const vals = {
    property: p.name, city: p.city, address: p.address, date: formatDate(now, tz), time: formatTime(now, tz),
    weekday: opt({ weekday: 'long' }), month: opt({ month: 'long' }), year: opt({ year: 'numeric' }),
  };
  return String(text == null ? '' : text).replace(/\{(\w+)(?::([^}]*))?\}/g, (m, k, arg) => {
    if (k === 'days_until' && arg) {
      const t = /^(\d{4})-(\d{2})-(\d{2})$/.exec(arg.trim());
      if (!t) return m;
      const z = zonedParts(now, tz);
      return String(Math.max(0, Math.round((Date.UTC(+t[1], +t[2] - 1, +t[3]) - Date.UTC(z.y, z.m - 1, z.d)) / 864e5)));
    }
    return vals[k] != null ? vals[k] : m;
  });
}

export function applyBox(n, e) {
  const s = n.style;
  s.left = e.x + 'px'; s.top = e.y + 'px'; s.width = e.w + 'px'; s.height = e.h + 'px';
  s.transform = e.rot ? `rotate(${e.rot}deg)` : '';
  s.opacity = e.opacity == null ? 1 : e.opacity;
}

const fam = (f) => `'${f || 'Inter'}',Inter,system-ui,sans-serif`;

function textNode(n, e, ctx, timers) {
  const s = n.style;
  s.display = 'flex'; s.flexDirection = 'column';
  s.justifyContent = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[e.valign || 'top'];
  s.padding = (e.pad || 0) + 'px';
  if (e.fill) s.background = e.fill;
  if (e.radius) s.borderRadius = e.radius + 'px';
  const t = document.createElement('div');
  t.className = 'dt';
  const st = t.style;
  st.fontFamily = fam(e.font); st.fontSize = (e.size || 48) + 'px'; st.fontWeight = e.weight || 600;
  st.color = e.color || '#fff'; st.textAlign = e.align || 'left'; st.lineHeight = e.lh || 1.15;
  st.letterSpacing = (e.ls || 0) + 'px';
  if (e.italic) st.fontStyle = 'italic';
  if (e.upper) st.textTransform = 'uppercase';
  if (e.shadow) st.textShadow = '0 4px 24px rgba(0,0,0,.45)';
  const set = () => { t.innerHTML = emo(fillTokens(e.text, ctx)); };
  set();
  if (/\{(date|time)\}/.test(e.text || '')) timers.push(setInterval(set, 1000));
  n.appendChild(t);
}

function shapeNode(n, e) {
  const s = n.style;
  s.background = e.fill2 ? `linear-gradient(${e.angle ?? 180}deg, ${e.fill || '#fff'}, ${e.fill2})` : (e.fill || '#fff');
  if (e.sw && e.stroke) s.border = `${e.sw}px solid ${e.stroke}`;
  s.borderRadius = e.shape === 'ellipse' ? '50%' : (e.radius || 0) + 'px';
  if (e.shadow) s.boxShadow = '0 24px 60px rgba(0,0,0,.35)';
}

function imageNode(n, e, opts) {
  const s = n.style;
  s.borderRadius = (e.radius || 0) + 'px';
  if (e.url) {
    s.backgroundImage = `url("${cssUrl(e.url)}")`;
    s.backgroundSize = e.fit === 'contain' ? 'contain' : 'cover';
    s.backgroundPosition = 'center'; s.backgroundRepeat = 'no-repeat';
  } else if (opts.editor) {
    s.background = 'rgba(148,163,184,.28)'; s.border = '3px dashed rgba(255,255,255,.55)';
    s.display = 'flex'; s.alignItems = 'center'; s.justifyContent = 'center';
    n.innerHTML = '<span style="font-size:' + Math.min(e.w, e.h) * 0.25 + 'px;opacity:.8">' + emo('📷') + '</span>';
  }
}

function widgetBase(n, e) {
  const s = n.style;
  s.fontFamily = fam(e.font); s.fontSize = (e.size || 80) + 'px'; s.fontWeight = e.weight || 700; s.color = e.color || '#fff';
  s.display = 'flex'; s.alignItems = 'center';
  s.justifyContent = { left: 'flex-start', center: 'center', right: 'flex-end' }[e.align || 'left'];
  s.lineHeight = 1.1; s.whiteSpace = 'nowrap';
}

async function weatherWidget(n, e, ctx) {
  const p = (ctx && ctx.property) || {};
  const wx = await getWeather(p.latitude, p.longitude, (p.settings && p.settings.units) || 'imperial');
  const size = e.size || 80;
  if (!wx) { n.style.fontSize = Math.max(22, size * 0.35) + 'px'; n.style.whiteSpace = 'normal'; n.textContent = 'Set this property\'s location in Settings to show weather'; return; }
  if (e.kind === 'weather') {
    const c = describe(wx.current.code, wx.current.isDay);
    n.style.gap = size * 0.25 + 'px';
    n.innerHTML = `<span style="font-size:${size * 1.25}px;line-height:1">${emo(c.icon)}</span><span style="font-weight:800">${wx.current.temp}°</span><span style="font-size:${size * 0.4}px;font-weight:600;opacity:.85">${esc(c.label)}</span>`;
  } else {
    n.style.justifyContent = 'space-between'; n.style.gap = size * 0.3 + 'px';
    n.innerHTML = wx.days.map((d, i) => {
      const info = describe(d.code, 1);
      const lab = i === 0 ? 'Today' : weekdayShort(new Date(d.date + 'T12:00:00Z'), 'UTC');
      return `<div style="flex:1;text-align:center;display:flex;flex-direction:column;align-items:center;gap:${size * 0.1}px">
        <div style="font-size:${size * 0.45}px;opacity:.85;font-weight:600">${esc(lab)}</div><div style="font-size:${size * 1.1}px;line-height:1.1">${emo(info.icon)}</div>
        <div style="font-size:${size * 0.6}px;font-weight:800">${d.hi}° <span style="opacity:.6;font-weight:500">${d.lo}°</span></div></div>`;
    }).join('');
  }
}

function widgetNode(n, e, ctx, timers) {
  widgetBase(n, e);
  const tz = ctx && ctx.property && ctx.property.timezone;
  if (e.kind === 'clock') { const f = () => { n.textContent = formatTime(new Date(), tz); }; f(); timers.push(setInterval(f, 1000)); }
  else if (e.kind === 'date') { const f = () => { n.textContent = formatDate(new Date(), tz); }; f(); timers.push(setInterval(f, 30000)); }
  else if (e.kind === 'property') n.textContent = (ctx && ctx.property && ctx.property.name) || 'Property name';
  else weatherWidget(n, e, ctx);
}

async function qrNode(n, e) {
  n.style.overflow = 'hidden';
  n.style.borderRadius = (e.radius || 0) + 'px';
  try {
    const mod = await import('https://esm.sh/qrcode-generator@1.4.4');
    const qrcode = mod.default || mod;
    const q = qrcode(0, 'M');
    q.addData(e.url || 'https://example.com');
    q.make();
    const c = q.getModuleCount();
    let path = '';
    for (let r = 0; r < c; r++) for (let k = 0; k < c; k++) if (q.isDark(r, k)) path += `M${k},${r}h1v1h-1z`;
    n.innerHTML = `<svg viewBox="-2 -2 ${c + 4} ${c + 4}" width="100%" height="100%" shape-rendering="crispEdges" style="display:block;background:${esc(e.bg || '#fff')}"><path d="${path}" fill="${esc(e.fg || '#000')}"/></svg>`;
  } catch { n.textContent = 'QR'; }
}

/** Build the DOM node for one element. `timers` collects intervals so callers can clean up. */
export function elementNode(e, ctx, timers, opts = {}) {
  loadFonts();
  const n = document.createElement('div');
  n.className = 'de';
  n.dataset.id = e.id;
  applyBox(n, e);
  if (e.type === 'text') textNode(n, e, ctx, timers);
  else if (e.type === 'shape') shapeNode(n, e);
  else if (e.type === 'image') imageNode(n, e, opts);
  else if (e.type === 'widget') widgetNode(n, e, ctx, timers);
  else if (e.type === 'qr') qrNode(n, e);
  return n;
}

// ---------- default elements (used by the maker's "Add" panel and templates) ----------

export const defaults = {
  text: (o = {}) => ({ id: uid(), type: 'text', x: 200, y: 200, w: 800, h: 160, rot: 0, opacity: 1, text: 'Your text here', font: 'Inter', size: 72, weight: 700, color: '#ffffff', align: 'left', valign: 'top', lh: 1.15, ls: 0, italic: false, upper: false, shadow: false, fill: null, pad: 0, radius: 0, ...o }),
  shape: (o = {}) => ({ id: uid(), type: 'shape', shape: 'rect', x: 300, y: 300, w: 500, h: 300, rot: 0, opacity: 1, fill: '#ffffff', fill2: null, angle: 180, stroke: null, sw: 0, radius: 24, shadow: false, ...o }),
  image: (o = {}) => ({ id: uid(), type: 'image', x: 300, y: 200, w: 640, h: 440, rot: 0, opacity: 1, url: '', fit: 'cover', radius: 24, ...o }),
  widget: (o = {}) => ({ id: uid(), type: 'widget', kind: 'clock', x: 200, y: 200, w: 700, h: 140, rot: 0, opacity: 1, font: 'Inter', size: 96, weight: 800, color: '#ffffff', align: 'left', ...o }),
  qr: (o = {}) => ({ id: uid(), type: 'qr', x: 300, y: 300, w: 320, h: 320, rot: 0, opacity: 1, url: 'https://', fg: '#000000', bg: '#ffffff', radius: 16, ...o }),
};

export const ELEMENT_LABEL = (e) => e.type === 'text' ? ((e.text || 'Text').split('\n')[0].slice(0, 22) || 'Text')
  : e.type === 'shape' ? (e.shape === 'ellipse' ? 'Circle' : 'Shape')
  : e.type === 'image' ? 'Image'
  : e.type === 'qr' ? 'QR code'
  : ({ clock: 'Clock', date: 'Date', weather: 'Weather', forecast: 'Forecast', property: 'Property name' }[e.kind] || 'Widget');
