// TV / display player. Uses plain fetch (no SDK) so it stays light on low-power devices.

import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { renderSlide } from './render.js';
import { zonedParts, scheduleAllows } from './util.js';
import { currentHoliday, holidayConfig } from './holidays.js';
import { emo } from './emoji.js';

const LS_TOKEN = 'signage.token';
const LS_CACHE = 'signage.cache';
const POLL_MS = 20000;

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function rpc(fn, args) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error(fn + ' ' + r.status);
  return r.json();
}

// ---------- state --------------------------------------------------------
let token = null;
let content = null;     // { screen, property, slides, banners }
let layerOn = 0;
let currentId = null;
let currentSig = '';
let started = false;
let holidayDef = null;       // active holiday (or null)
let holidayEffects = false;  // show falling effects behind slides

// ---------- pairing ------------------------------------------------------
function showPairing(msg) {
  $('pair').hidden = false;
  $('pair-msg').textContent = msg || '';
  const input = $('pair-code');
  setTimeout(() => input.focus(), 50);
}

async function claim(code) {
  $('pair-msg').style.color = '#fff';
  $('pair-msg').textContent = 'Connecting…';
  try {
    const t = await rpc('claim_screen', { p_code: code });
    if (!t) {
      $('pair-msg').style.color = '#fca5a5';
      $('pair-msg').textContent = 'That code was not recognised or was already used.';
      return;
    }
    localStorage.setItem(LS_TOKEN, t);
    token = t;
    $('pair').hidden = true;
    begin();
  } catch (e) {
    $('pair-msg').style.color = '#fca5a5';
    $('pair-msg').textContent = 'Could not reach the server (' + (e && e.message ? e.message : 'error') + '). Check the internet connection.';
  }
}

$('pair-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = $('pair-code').value.trim();
  if (v) claim(v);
});

// ---------- content polling ---------------------------------------------
function setOffline(off) { $('offline').hidden = !off; }

async function fetchContent() {
  try {
    const data = await rpc('player_content', { p_token: token });
    if (data === null) {                         // screen deleted or re-paired
      localStorage.removeItem(LS_TOKEN);
      localStorage.removeItem(LS_CACHE);
      location.reload();
      return false;
    }
    content = data;
    try { localStorage.setItem(LS_CACHE, JSON.stringify(data)); } catch { /* storage full */ }
    setOffline(false);
    return true;
  } catch {
    if (!content) {
      try { content = JSON.parse(localStorage.getItem(LS_CACHE) || 'null'); } catch { content = null; }
    }
    setOffline(true);
    return !!content;
  }
}

async function pollLoop() {
  for (;;) {
    await sleep(POLL_MS);
    await fetchContent();
    refreshBanners();
  }
}

// ---------- playlist -----------------------------------------------------
const ctx = () => ({ property: content.property, holiday: holidayEffects ? holidayDef : null });

function buildPlaylist() {
  const p = content.property;
  const parts = zonedParts(new Date(), p.timezone);
  let list = (content.slides || []).filter((s) => scheduleAllows(s, parts));

  const cfg = holidayConfig(p.settings);
  const h = cfg.enabled ? currentHoliday(parts, cfg) : null;
  holidayDef = h;
  holidayEffects = !!h && cfg.effects;
  if (h && cfg.greeting_slide) {
    list = [{ id: 'holiday-' + h.key, type: 'holiday', title: h.name, duration: cfg.greeting_seconds, content: h }, ...list];
  }
  if (!list.length) list = [{ id: 'idle', type: 'clock', title: 'Clock', duration: 30, content: {} }];
  return list;
}

async function show(slide) {
  const el = await renderSlide(slide, ctx());
  const nextIdx = layerOn ^ 1;
  const next = $('layer' + nextIdx);
  const prev = $('layer' + layerOn);
  const old = prev.firstChild;
  next.innerHTML = '';
  next.appendChild(el);
  next.classList.add('on');
  prev.classList.remove('on');
  layerOn = nextIdx;
  setTimeout(() => {
    if (old && old._cleanup) old._cleanup();
    if (prev.firstChild === old) prev.innerHTML = '';
  }, 1000);
}

async function playLoop() {
  for (;;) {
    let list;
    try { list = buildPlaylist(); } catch (e) { console.error(e); await sleep(5000); continue; }

    const at = list.findIndex((s) => s.id === currentId);
    const slide = list[(at + 1) % list.length];
    const sig = JSON.stringify(list);
    const unchangedSingle = list.length === 1 && slide.id === currentId && sig === currentSig;

    if (!unchangedSingle) {
      try { await show(slide); } catch (e) { console.error(e); }
    }
    currentId = slide.id;
    currentSig = sig;
    await sleep(Math.max(3, slide.duration || 10) * 1000);
  }
}

// ---------- banners / emergency -----------------------------------------
const ICONS = { info: 'ℹ️', success: '✅', warning: '⚠️', urgent: '🚨' };
const barState = { top: { list: [], i: 0, timer: null, sig: '' }, bottom: { list: [], i: 0, timer: null, sig: '' } };

function paintBar(pos) {
  const st = barState[pos];
  const bar = $('bar-' + pos);
  if (!st.list.length) { bar.hidden = true; return; }
  const b = st.list[st.i % st.list.length];
  bar.hidden = false;
  bar.className = `bar ${pos} ${b.style}`;
  bar.innerHTML = `<div class="ico">${emo(ICONS[b.style] || '')}</div><div class="txt"><span></span></div>`;
  const txt = bar.querySelector('.txt');
  txt.firstChild.innerHTML = emo(b.text);
  requestAnimationFrame(() => {
    const over = txt.firstChild.offsetWidth - txt.clientWidth;
    if (over > 0) {
      txt.classList.add('scroll');
      txt.style.setProperty('--dur', Math.max(12, txt.firstChild.offsetWidth / (window.innerWidth / 12)) + 's');
    }
  });
}

function layoutStage() {
  $('stage').style.top = $('bar-top').hidden ? '0' : $('bar-top').offsetHeight + 'px';
  $('stage').style.bottom = $('bar-bottom').hidden ? '0' : $('bar-bottom').offsetHeight + 'px';
}

function refreshBanners() {
  if (!content) return;
  const all = content.banners || [];

  const em = all.find((b) => b.emergency);
  const emEl = $('emergency');
  if (em) {
    emEl.hidden = false;
    emEl.innerHTML = '<div class="e-ico">' + emo('🚨') + '</div><div class="e-title">Important notice</div><div class="e-text"></div>';
    emEl.querySelector('.e-text').innerHTML = emo(em.text);
  } else {
    emEl.hidden = true;
  }

  for (const pos of ['top', 'bottom']) {
    const st = barState[pos];
    const list = all.filter((b) => !b.emergency && b.position === pos);
    const sig = JSON.stringify(list.map((b) => b.id + b.text + b.style));
    if (sig !== st.sig) {
      st.sig = sig; st.list = list; st.i = 0;
      clearInterval(st.timer);
      paintBar(pos);
      if (list.length > 1) st.timer = setInterval(() => { st.i++; paintBar(pos); layoutStage(); }, 9000);
    }
  }
  layoutStage();
}

// ---------- start --------------------------------------------------------
async function begin() {
  if (started) return;
  const ok = await fetchContent();
  if (!ok) { showPairing('Could not load content. Retrying…'); setTimeout(() => { if (!started) begin(); }, 5000); return; }
  started = true;
  $('pair').hidden = true;
  refreshBanners();
  playLoop();
  pollLoop();
  window.addEventListener('resize', layoutStage);
  setTimeout(() => location.reload(), 24 * 3600 * 1000); // daily refresh to pick up app updates
  if (navigator.wakeLock) {
    const lock = () => navigator.wakeLock.request('screen').catch(() => {});
    lock();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) lock(); });
  }
}

(function init() {
  const q = new URLSearchParams(location.search);
  if (q.get('reset')) { localStorage.removeItem(LS_TOKEN); localStorage.removeItem(LS_CACHE); }
  if (q.get('token')) localStorage.setItem(LS_TOKEN, q.get('token'));
  token = localStorage.getItem(LS_TOKEN);
  if (token) { begin(); return; }
  showPairing();
  if (q.get('code')) { $('pair-code').value = q.get('code'); claim(q.get('code')); }
})();
