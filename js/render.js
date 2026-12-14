// Slide renderer shared by the TV player and the admin preview.
// Every slide is sized in "--u" units (1 unit = 1% of the smaller screen side),
// so the same slide fits landscape, portrait, ultrawide, or a tiny preview box.

import { esc, formatTime, formatDate, weekdayShort } from './util.js';
import { getWeather, describe } from './weather.js';

export const THEMES = {
  brand: 'Brand colors', midnight: 'Midnight', sunset: 'Sunset',
  forest: 'Forest', light: 'Light', mono: 'Mono',
};

export const SLIDE_TYPES = {
  announcement: { label: 'Announcement', icon: '📣', hint: 'Headline and message with a modern background' },
  image:        { label: 'Image',        icon: '🖼️', hint: 'Full-screen photo or flyer' },
  video:        { label: 'Video',        icon: '🎬', hint: 'Looping video (MP4)' },
  weather:      { label: 'Weather',      icon: '⛅', hint: 'Live local weather and 5-day forecast' },
  clock:        { label: 'Clock & date', icon: '🕒', hint: 'Large clock with the date' },
};

function fit(el) {
  const update = () => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    el.style.setProperty('--u', Math.min(w, h) / 100 + 'px');
    el.classList.toggle('portrait', h > w * 1.05);
  };
  if (typeof ResizeObserver !== 'undefined') {
    el._ro = new ResizeObserver(update);
    el._ro.observe(el);
  } else {
    window.addEventListener('resize', update);
    el._timers.push(setTimeout(update, 50));
  }
}

function root(cls, ctx) {
  const el = document.createElement('div');
  el.className = 'slide ' + cls;
  const b = (ctx.property && ctx.property.brand) || {};
  if (b.primary) el.style.setProperty('--p', b.primary);
  if (b.accent) el.style.setProperty('--a', b.accent);
  el._timers = [];
  el._cleanup = () => { el._timers.forEach((t) => { clearInterval(t); clearTimeout(t); }); if (el._ro) el._ro.disconnect(); };
  fit(el);
  return el;
}

function brandMark(ctx) {
  const p = ctx.property || {};
  const logo = p.brand && p.brand.logo;
  if (logo) return `<div class="brandmark"><img src="${esc(logo)}" alt=""></div>`;
  return p.name ? `<div class="brandmark"><span>${esc(p.name)}</span></div>` : '';
}

const tzOf = (ctx) => (ctx.property && ctx.property.timezone) || undefined;

// ---------- builders ----------------------------------------------------

function announcement(slide, ctx) {
  const c = slide.content || {};
  const layout = c.layout || 'center';
  const theme = c.theme || 'brand';
  const el = root(`s-announce theme-${theme} layout-${layout}`, ctx);
  const hasImg = !!c.image;
  const photo = hasImg
    ? (layout === 'split'
        ? `<div class="a-photo" style="background-image:url('${esc(c.image)}')"></div>`
        : `<div class="a-bgphoto" style="background-image:url('${esc(c.image)}')"></div>`)
    : '';
  el.innerHTML = `
    <div class="deco d1"></div><div class="deco d2"></div>
    ${layout !== 'split' ? photo : ''}
    <div class="a-inner">
      <div class="a-text">
        ${c.kicker ? `<div class="a-kicker">${esc(c.kicker)}</div>` : ''}
        <h1>${esc(c.heading || slide.title || '')}</h1>
        ${c.body ? `<p>${esc(c.body)}</p>` : ''}
      </div>
      ${layout === 'split' ? (photo || '<div class="a-photo a-photo-empty"></div>') : ''}
    </div>
    ${brandMark(ctx)}`;
  return el;
}

function image(slide, ctx) {
  const c = slide.content || {};
  const el = root('s-image', ctx);
  const url = esc(c.url || '');
  const fitMode = c.fit === 'contain' ? 'contain' : 'cover';
  el.innerHTML = `
    <div class="i-blur" style="background-image:url('${url}')"></div>
    <img class="i-img" style="object-fit:${fitMode}" src="${url}" alt="">
    ${c.caption ? `<div class="i-caption">${esc(c.caption)}</div>` : ''}`;
  return el;
}

function video(slide, ctx) {
  const c = slide.content || {};
  const el = root('s-video', ctx);
  el.innerHTML = `<video class="v-el" src="${esc(c.url || '')}" autoplay muted loop playsinline></video>`;
  const v = el.querySelector('video');
  v.muted = true;
  el._timers.push(setTimeout(() => { const p = v.play(); if (p && p.catch) p.catch(() => {}); }, 100));
  return el;
}

function clock(slide, ctx) {
  const c = slide.content || {};
  const el = root(`s-clock theme-${c.theme || 'midnight'}`, ctx);
  const tz = tzOf(ctx);
  el.innerHTML = `
    <div class="deco d1"></div><div class="deco d2"></div>
    <div class="c-wrap">
      <div class="c-time"></div>
      <div class="c-date"></div>
      ${ctx.property && ctx.property.name ? `<div class="c-prop">${esc(ctx.property.name)}</div>` : ''}
    </div>`;
  const t = el.querySelector('.c-time'), d = el.querySelector('.c-date');
  const tick = () => { const n = new Date(); t.textContent = formatTime(n, tz); d.textContent = formatDate(n, tz); };
  tick();
  el._timers.push(setInterval(tick, 1000));
  return el;
}

async function weather(slide, ctx) {
  const c = slide.content || {};
  const p = ctx.property || {};
  const el = root(`s-weather theme-${c.theme || 'brand'}`, ctx);
  const units = (p.settings && p.settings.units) || 'imperial';
  const wx = await getWeather(p.latitude, p.longitude, units);
  if (!wx) {
    el.innerHTML = `<div class="deco d1"></div><div class="a-inner"><div class="a-text">
      <h1>Weather unavailable</h1><p>Set this property's location in Settings to show live weather.</p></div></div>`;
    return el;
  }
  const deg = units === 'metric' ? '°C' : '°F';
  const spd = units === 'metric' ? 'km/h' : 'mph';
  const cur = describe(wx.current.code, wx.current.isDay);
  const tz = tzOf(ctx);
  const days = wx.days.map((d, i) => {
    const info = describe(d.code, 1);
    const label = i === 0 ? 'Today' : weekdayShort(new Date(d.date + 'T12:00:00Z'), 'UTC');
    return `<div class="w-day"><b>${esc(label)}</b><i>${info.icon}</i><span>${d.hi}° <em>${d.lo}°</em></span></div>`;
  }).join('');
  el.innerHTML = `
    <div class="deco d1"></div><div class="deco d2"></div>
    <div class="w-wrap">
      <div class="w-main">
        <div class="w-loc">📍 ${esc(p.city || p.name || 'Local weather')}</div>
        <div class="w-now"><div class="w-icon">${cur.icon}</div><div class="w-temp">${wx.current.temp}<small>${deg}</small></div></div>
        <div class="w-cond">${esc(cur.label)}</div>
        <div class="w-meta">
          <span>Feels like ${wx.current.feels}°</span><span>Humidity ${wx.current.humidity}%</span><span>Wind ${wx.current.wind} ${spd}</span>
        </div>
      </div>
      <div class="w-days">${days}</div>
    </div>`;
  void tz;
  return el;
}

/** Automatic greeting slide for the active holiday. */
function holiday(slide, ctx) {
  const c = slide.content || {};
  const el = root('s-holiday', ctx);
  const [c1, c2] = c.colors || ['#1e3a8a', '#7c3aed'];
  el.style.background = `linear-gradient(135deg, ${c1}, ${c2})`;
  el.innerHTML = `
    <div class="deco d1"></div><div class="deco d2"></div>
    <div class="h-wrap"><div class="h-emoji">${esc(c.emoji || '🎉')}</div>
    <h1>${esc(c.greeting || 'Happy Holidays')}</h1>
    ${ctx.property && ctx.property.name ? `<p>from everyone at ${esc(ctx.property.name)}</p>` : ''}</div>`;
  return el;
}

const BUILDERS = { announcement, image, video, clock, weather, holiday };

export async function renderSlide(slide, ctx) {
  const fn = BUILDERS[slide.type];
  if (!fn) {
    const el = root('s-announce theme-mono', ctx);
    el.innerHTML = `<div class="a-inner"><div class="a-text"><h1>${esc(slide.title || 'Slide')}</h1></div></div>`;
    return el;
  }
  return fn(slide, ctx);
}

/** Falling emoji decoration for a holiday theme. */
export function holidayParticles(holidayDef) {
  const wrap = document.createElement('div');
  wrap.className = 'particles';
  const list = (holidayDef && holidayDef.particles) || [];
  if (!list.length) return wrap;
  for (let i = 0; i < 14; i++) {
    const s = document.createElement('span');
    s.textContent = list[i % list.length];
    s.style.left = Math.round((i / 14) * 100 + Math.random() * 5) + '%';
    s.style.animationDuration = 12 + Math.random() * 14 + 's';
    s.style.animationDelay = -Math.random() * 20 + 's';
    s.style.fontSize = 2 + Math.random() * 3 + 'vmin';
    wrap.appendChild(s);
  }
  return wrap;
}
