// Web dashboard: accounts, properties, slides, banners, screens, team.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { SUPABASE_URL, SUPABASE_KEY, APP_NAME } from './config.js';
import { esc, safeTz, zonedParts } from './util.js';
import { renderSlide, SLIDE_TYPES, THEMES } from './render.js';
import { geocode } from './weather.js';
import { openMaker, openTemplateGallery } from './maker.js';
import { openEmojiPicker, setEmojiStyle } from './emoji.js';
import { mountRecur, describeRecur } from './recur.js';
import { HOLIDAYS, holidayConfig, holidayList, currentHoliday, nextOccurrence } from './holidays.js';

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const app = document.getElementById('app');

const S = {
  user: null, profile: null, props: [], roles: {}, pid: null, tab: 'slides',
  slides: [], banners: [], screens: [], cleanups: [], rid: 0,
};

const isAdmin = () => !!(S.profile && S.profile.is_admin);
const prop = () => S.props.find((p) => p.id === S.pid) || null;
const canManage = () => isAdmin() || S.roles[S.pid] === 'manager';
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ---------- tiny helpers -------------------------------------------------
function toast(msg, bad) {
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' err' : '');
  t.textContent = msg;
  document.getElementById('toasts').appendChild(t);
  setTimeout(() => t.remove(), bad ? 6000 : 3000);
}
const fail = (e) => { console.error(e); toast((e && e.message) || String(e), true); };

function runCleanups() { S.cleanups.forEach((f) => { try { f(); } catch { /* ignore */ } }); S.cleanups = []; }

function openModal(title, bodyHtml, { wide = false, footer = '' } = {}) {
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<div class="modal ${wide ? 'wide' : ''}" role="dialog">
    <header><h3>${esc(title)}</h3><button class="x" data-close>&times;</button></header>
    <div class="mb">${bodyHtml}</div>${footer ? `<footer>${footer}</footer>` : ''}</div>`;
  const close = () => { ov._onclose && ov._onclose(); ov.remove(); };
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) ov._down = true; });
  ov.addEventListener('click', (e) => { if (e.target === ov && ov._down) close(); ov._down = false; if (e.target.closest('[data-close]')) close(); });
  document.body.appendChild(ov);
  return { el: ov, close };
}

const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
const toLocalInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso); const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};
const fromLocalInput = (v) => (v ? new Date(v).toISOString() : null);
const hhmm = (t) => (t ? String(t).slice(0, 5) : '');

function scheduleSummary(s) {
  const bits = [];
  if (s.starts_at || s.ends_at) bits.push(`${fmtDate(s.starts_at) || 'Now'} → ${fmtDate(s.ends_at) || 'No end'}`);
  if (s.recur_type) bits.push(describeRecur(s));
  if (s.days && s.days.length && s.days.length < 7) bits.push(s.days.map((d) => DAY_NAMES[d]).join(' '));
  if (s.start_time || s.end_time) bits.push(`${hhmm(s.start_time) || '00:00'}–${hhmm(s.end_time) || '24:00'}`);
  return bits.length ? bits.join(' · ') : 'Always';
}

function previewProperty() {
  return prop() || S.props[0] || { name: 'Your Property', city: 'Your City', brand: { primary: '#2563eb', accent: '#f59e0b' }, timezone: 'America/New_York', settings: { units: 'imperial' } };
}

async function mountSlide(box, slide) {
  try {
    const el = await renderSlide(slide, { property: previewProperty() });
    box.appendChild(el);
    S.cleanups.push(el._cleanup);
    return el;
  } catch (e) { console.error(e); return null; }
}

// ---------- auth ---------------------------------------------------------
// An invite link looks like /admin/?invite=person@company.com
const INVITE_EMAIL = (() => { try { return (new URLSearchParams(location.search).get('invite') || '').trim().toLowerCase(); } catch { return ''; } })();
const inviteLink = (email) => `${location.origin}${location.pathname}?invite=${encodeURIComponent(email)}`;

function renderAuth(mode = 'in', message = '', error = '') {
  if (INVITE_EMAIL && mode === 'in' && !message && !error && !renderAuth.shown) { renderAuth.shown = true; mode = 'up'; }
  app.innerHTML = `
  <div class="auth"><div class="box">
    <h1>📺 ${esc(APP_NAME)}</h1>
    <p class="sub">${mode === 'up' ? 'Create your account' : mode === 'reset' ? 'Reset your password' : 'Sign in to manage your displays'}</p>
    ${INVITE_EMAIL && mode !== 'reset' ? `<div class="info">👋 You've been invited! ${mode === 'up' ? 'Create your account with this email and you will get access automatically after you confirm it.' : 'Sign in with this email to get your access.'}</div>` : ''}
    ${error ? `<div class="err">${esc(error)}</div>` : ''}${message ? `<div class="info">${esc(message)}</div>` : ''}
    <form id="authform">
      ${mode === 'up' ? '<label class="f"><span class="l">Full name</span><input name="name" required autocomplete="name"></label>' : ''}
      <label class="f"><span class="l">Email</span><input name="email" type="email" required autocomplete="email" value="${esc(INVITE_EMAIL)}" ${INVITE_EMAIL && mode === 'up' ? 'readonly' : ''}></label>
      ${mode !== 'reset' ? '<label class="f"><span class="l">Password</span><input name="password" type="password" required minlength="8" autocomplete="' + (mode === 'up' ? 'new-password' : 'current-password') + '"></label>' : ''}
      <button class="btn primary" style="width:100%" type="submit">${mode === 'up' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'}</button>
    </form>
    <div class="sw">
      ${mode === 'in' ? 'New here? <a data-m="up">Create an account</a> · <a data-m="reset">Forgot password?</a>' : '<a data-m="in">Back to sign in</a>'}
    </div>
  </div></div>`;
  app.querySelectorAll('[data-m]').forEach((a) => (a.onclick = () => renderAuth(a.dataset.m)));
  document.getElementById('authform').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const email = String(f.get('email')).trim();
    const btn = e.target.querySelector('button'); btn.disabled = true;
    try {
      if (mode === 'in') {
        const { error } = await sb.auth.signInWithPassword({ email, password: f.get('password') });
        if (error) throw error;
      } else if (mode === 'up') {
        const { data, error } = await sb.auth.signUp({
          email, password: f.get('password'),
          options: { data: { full_name: f.get('name') }, emailRedirectTo: location.origin + location.pathname },
        });
        if (error) throw error;
        if (!data.session) return renderAuth('in', 'Account created. Check your email to confirm it, then sign in.');
      } else {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
        if (error) throw error;
        return renderAuth('in', 'If that email has an account, a reset link is on its way.');
      }
    } catch (err) { renderAuth(mode, '', err.message); }
  };
}

function promptNewPassword() {
  const m = openModal('Choose a new password',
    '<label class="f"><span class="l">New password</span><input id="np" type="password" minlength="8"></label>',
    { footer: '<button class="btn primary" id="npgo">Save password</button>' });
  m.el.querySelector('#npgo').onclick = async () => {
    const { error } = await sb.auth.updateUser({ password: m.el.querySelector('#np').value });
    if (error) return fail(error);
    toast('Password updated'); m.close();
  };
}

// ---------- loading ------------------------------------------------------
async function loadAll() {
  const { data: prof, error } = await sb.from('profiles').select('*').eq('id', S.user.id).maybeSingle();
  if (error || !prof) {
    const msg = error ? error.message : 'Your account has no profile yet.';
    app.innerHTML = `<div class="auth"><div class="box"><h1>Almost there</h1>
      <p class="sub">The dashboard couldn't load your account.</p>
      <div class="err">${esc(msg)}</div>
      <p class="muted small">If you are the site owner, make sure <b>supabase/schema.sql</b> has been run in the Supabase SQL Editor, then try again.</p>
      <div class="row"><button class="btn primary" id="retry">Try again</button><button class="btn" id="so">Sign out</button></div></div></div>`;
    document.getElementById('retry').onclick = () => loadAll();
    document.getElementById('so').onclick = () => sb.auth.signOut();
    return;
  }
  S.profile = prof;
  // Turn any pending invitations for this (confirmed) email into access
  let claimed = 0;
  try {
    const { data: n } = await sb.rpc('claim_invitations');
    claimed = n || 0;
    if (claimed) { const { data: again } = await sb.from('profiles').select('*').eq('id', S.user.id).maybeSingle(); if (again) S.profile = again; }
  } catch { /* invitations not set up yet */ }
  await loadProps();
  render();
  if (claimed) toast('Welcome! Your access has been set up from your invitation.');
}

async function loadProps() {
  const { data, error } = await sb.from('properties').select('*').order('name');
  if (error) fail(error);
  S.props = data || [];
  const { data: m } = await sb.from('property_members').select('property_id,role').eq('user_id', S.user.id);
  S.roles = Object.fromEntries((m || []).map((x) => [x.property_id, x.role]));
  const saved = localStorage.getItem('signage.pid');
  if (!S.pid) S.pid = saved;
  const valid = S.pid === 'global' ? isAdmin() : S.props.some((p) => p.id === S.pid);
  if (!valid) S.pid = S.props[0] ? S.props[0].id : (isAdmin() ? 'global' : null);
}

// ---------- shell --------------------------------------------------------
function render() {
  if (!S.user) return renderAuth();
  runCleanups();
  setEmojiStyle(prop() && prop().settings && prop().settings.emoji_style);
  const admin = isAdmin();
  const tabs = [];
  if (S.pid) {
    tabs.push(['slides', 'Slides'], ['banners', 'Banners']);
    if (S.pid !== 'global') {
      tabs.push(['screens', 'Screens']);
      if (canManage()) tabs.push(['holidays', 'Holidays'], ['settings', 'Settings'], ['team', 'Team']);
    }
  }
  if (admin) tabs.push(['review', 'Review'], ['users', 'All users']);
  if (!tabs.some((t) => t[0] === S.tab)) S.tab = tabs[0] ? tabs[0][0] : 'slides';

  const opts = S.props.map((p) => `<option value="${p.id}" ${p.id === S.pid ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  app.innerHTML = `
  <header class="top">
    <span class="logo">📺 ${esc(APP_NAME)}</span>
    <select id="propsel" title="Property">
      ${opts}
      ${admin ? `<option value="global" ${S.pid === 'global' ? 'selected' : ''}>🌐 All properties (global)</option><option value="__new">＋ New property…</option>` : ''}
      ${!S.props.length && !admin ? '<option>No properties</option>' : ''}
    </select>
    <span class="sp"></span>
    <span class="who">${esc(S.profile.full_name || S.profile.email)}${admin ? ' · <b>Admin</b>' : ''}</span>
    <button class="btn sm" id="signout">Sign out</button>
  </header>
  <nav class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === S.tab ? 'on' : ''}">${l}${k === 'review' && S.reviewCount ? ` <span class="count">${S.reviewCount}</span>` : ''}</button>`).join('')}</nav>
  <main id="main"></main>`;

  document.getElementById('signout').onclick = () => sb.auth.signOut();
  document.getElementById('propsel').onchange = (e) => {
    if (e.target.value === '__new') { e.target.value = S.pid || ''; return newProperty(); }
    S.pid = e.target.value; localStorage.setItem('signage.pid', S.pid); render();
  };
  app.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { S.tab = b.dataset.tab; render(); }));
  loadTab();
  refreshReviewCount();
}

async function loadTab() {
  runCleanups();
  const main = document.getElementById('main');
  if (!S.pid && S.tab !== 'users' && S.tab !== 'review') {
    main.innerHTML = `<div class="empty"><div class="big">🏢</div><b>No properties yet</b><p>${isAdmin()
      ? 'Create your first property to get started.' : 'An administrator needs to add you to a property before you can post content.'}</p>
      ${isAdmin() ? '<button class="btn primary" id="firstprop">Create a property</button>' : ''}</div>`;
    const b = document.getElementById('firstprop'); if (b) b.onclick = newProperty;
    return;
  }
  main.innerHTML = '<div class="loading">Loading…</div>';
  main.onclick = null; main.onsubmit = null; main.onchange = null;
  const fn = { slides: tabSlides, banners: tabBanners, screens: tabScreens, holidays: tabHolidays, settings: tabSettings, team: tabTeam, users: tabUsers, review: tabReview }[S.tab];
  try { await fn(main); } catch (e) { fail(e); }
}

function delegate(main, handlers) {
  main.onclick = async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || !handlers[b.dataset.act]) return;
    try { await handlers[b.dataset.act](b.dataset.id, b, e); } catch (err) { fail(err); }
  };
}

async function newProperty() {
  const m = openModal('New property',
    '<label class="f"><span class="l">Property name</span><input id="npn" placeholder="e.g. Maple Court Apartments"></label>',
    { footer: '<button class="btn primary" id="npgo">Create</button>' });
  const go = async () => {
    const name = m.el.querySelector('#npn').value.trim();
    if (!name) return;
    const { data, error } = await sb.from('properties').insert({ name }).select().single();
    if (error) return fail(error);
    m.close();
    S.props.push(data); S.props.sort((a, b) => a.name.localeCompare(b.name));
    S.pid = data.id; S.tab = 'settings'; localStorage.setItem('signage.pid', S.pid);
    toast('Property created — set its location and branding.'); render();
  };
  m.el.querySelector('#npgo').onclick = go;
  m.el.querySelector('#npn').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  m.el.querySelector('#npn').focus();
}

// ---------- approval -------------------------------------------------------
// Posts by non-admins start as 'pending'; the `moderate` Edge Function approves, denies, or sends them to an admin.
const STATUS = { pending: ['In review…', 'warn'], review: ['Awaiting approval', 'warn'], denied: ['Not approved', 'bad'] };
const statusChip = (r) => (r.status && r.status !== 'approved' && STATUS[r.status]
  ? `<button class="badge ${STATUS[r.status][1]} chip" data-act="why" data-id="${r.id}" title="Click for details">${STATUS[r.status][0]} ›</button>` : '');

async function saveRow(table, row, existing) {
  const q = existing ? sb.from(table).update(row).eq('id', existing.id) : sb.from(table).insert(row);
  const { data, error } = await q.select('id').single();
  return { error, id: data && data.id };
}

// supabase-js hides the body of a failed function call. Dig out the real message.
async function callModerate(body, retried) {
  const { data, error } = await sb.functions.invoke('moderate', { body });
  if (!error) return { data, error: null };
  // A 401 usually means the sign-in token had gone stale: refresh it and try once more.
  if (!retried && error.context && error.context.status === 401) {
    try { await sb.auth.refreshSession(); return await callModerate(body, true); } catch { /* fall through to the message below */ }
  }
  let msg = error.message || 'unavailable';
  try { const j = await error.context.json(); msg = (j && (j.error || j.message)) || msg + ' (HTTP ' + error.context.status + ')'; }
  catch { try { msg += ' (HTTP ' + error.context.status + ')'; } catch { /* keep message */ } }
  return { data: null, error: new Error(msg) };
}

async function submitForReview(table, id) {
  if (isAdmin() || !id) return;          // administrators' posts go live straight away
  try {
    const { data, error } = await callModerate({ table, id });
    if (error || !data || data.error) throw new Error((data && data.error) || (error && error.message) || 'unavailable');
    if (data.already) { /* nothing changed that needs review */ }
    else toast(data.status === 'approved' ? '✅ Approved and live on your screens'
      : data.status === 'denied' ? '⛔ Your post was not approved. Click its badge for details'
      : '🟡 Your post is awaiting administrator approval', data.status === 'denied');
  } catch (e) { console.warn('review function:', e); toast('Saved. An administrator will review it before it goes live.'); }
  if (S.tab === 'slides' || S.tab === 'banners') loadTab();
}

function showReview(row) {
  const rv = row.review || {};
  const reasons = (rv.reasons || []).map((r) => `<li><span class="dot ${r.severity}"></span><span><b>${esc(r.check)}:</b> ${esc(r.text)}${r.quote ? ` <span class="q">${esc(String(r.quote).slice(0, 50))}</span>` : ''}</span></li>`).join('');
  const head = {
    pending: ['Your post is being reviewed', 'This usually takes a few moments.'],
    review: ['Your post is awaiting approval', 'An administrator will review it. It will appear on the screens once it is approved.'],
    denied: ['Your post was not approved', 'It does not meet our community content guidelines. Please review the details below.'],
    approved: ['Your post is live', ''],
  }[row.status] || ['', ''];
  const m = openModal('Post review', `
    <p style="margin:0 0 4px"><b>${esc(head[0])}</b></p>
    ${head[1] ? `<p class="muted" style="margin:0 0 8px">${esc(head[1])}</p>` : ''}
    ${row.review_note ? `<div class="info"><b>Note from the administrator:</b> ${esc(row.review_note)}</div>` : ''}
    ${row.status === 'denied' && reasons ? `<p class="small" style="margin:10px 0 0"><b>What to change:</b></p><ul class="reasons">${reasons}</ul>` : ''}
    ${row.status === 'denied' ? '<p class="muted small">To resubmit, edit the post and save. It will be reviewed again automatically.</p>' : ''}`,
  { footer: '<button class="btn primary" data-close>OK</button>' });
  return m;
}

let reviewCountBusy = false;
async function refreshReviewCount() {
  if (!isAdmin() || reviewCountBusy) return;
  reviewCountBusy = true;
  try {
    const q = (t) => sb.from(t).select('id', { count: 'exact', head: true }).in('status', ['pending', 'review']);
    const [a, b] = await Promise.all([q('slides'), q('banners')]);
    const n = (a.count || 0) + (b.count || 0);
    S.reviewCount = n;
    const btn = document.querySelector('[data-tab="review"]');
    if (btn) btn.innerHTML = 'Review' + (n ? ` <span class="count">${n}</span>` : '');
  } catch { /* approval columns not set up yet */ } finally { reviewCountBusy = false; }
}

const agoText = (iso) => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };

async function tabReview(main) {
  const rid = ++S.rid;
  const pend = (t) => sb.from(t).select('*').in('status', ['pending', 'review']).order('created_at', { ascending: false });
  const done = (t) => sb.from(t).select('*').in('status', ['approved', 'denied']).not('reviewed_at', 'is', null).order('reviewed_at', { ascending: false }).limit(12);
  const [sl, bn, st, ds, db] = await Promise.all([pend('slides'), pend('banners'), sb.from('app_settings').select('value').eq('key', 'moderation').maybeSingle(), done('slides'), done('banners')]);
  if (rid !== S.rid) return;
  for (const r of [sl, bn]) if (r.error) throw r.error;
  const saved = (st.data && st.data.value) || {};
  const cfg = { enabled: true, autoApprove: true, autoDeny: true, threshold: 0.9, allowedDomains: [], aiRequired: false, ...saved };
  const items = [...sl.data.map((x) => ({ ...x, _t: 'slides' })), ...bn.data.map((x) => ({ ...x, _t: 'banners' }))].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const recent = [...(ds.data || []).map((x) => ({ ...x, _t: 'slides' })), ...(db.data || []).map((x) => ({ ...x, _t: 'banners' }))]
    .sort((a, b) => new Date(b.reviewed_at) - new Date(a.reviewed_at)).slice(0, 15);
  const ids = [...new Set(items.map((x) => x.created_by).filter(Boolean))];
  const { data: people } = ids.length ? await sb.from('profiles').select('id,full_name,email').in('id', ids) : { data: [] };
  const who = (id) => { const p = (people || []).find((x) => x.id === id); return p ? (p.full_name || p.email) : 'Unknown'; };
  const where = (r) => (r.property_id ? (S.props.find((p) => p.id === r.property_id) || { name: 'a property' }).name : 'All properties');
  const reasonList = (r) => ((r.review && r.review.reasons) || []).map((x) => `<li><span class="dot ${x.severity}"></span><span><b>${esc(x.check)}:</b> ${esc(x.text)}${x.quote ? ` <span class="q">${esc(String(x.quote).slice(0, 50))}</span>` : ''}</span></li>`).join('');

  main.innerHTML = `
    <div class="bar-row"><div><h2>Review</h2><p class="muted">Posts from property managers and editors are checked automatically. Only the ones the system is <b>unsure</b> about wait here. Clear approvals go live and clear problems are denied without bothering you.</p></div></div>
    <div class="card pad" style="margin-bottom:18px"><details><summary style="cursor:pointer;font-weight:700">⚙ Review rules</summary>
      <div id="fnstatus" class="info" style="margin:12px 0">Checking the review function…</div>
      <form id="rvset"><div class="cols2">
        <div><label class="check"><input type="checkbox" name="enabled" ${cfg.enabled ? 'checked' : ''}> Review posts from managers and editors <span class="muted">(off = they go live immediately)</span></label>
          <label class="check"><input type="checkbox" name="autoApprove" ${cfg.autoApprove ? 'checked' : ''}> Auto-approve posts that are clearly fine</label>
          <label class="check"><input type="checkbox" name="autoDeny" ${cfg.autoDeny ? 'checked' : ''}> Auto-deny posts that are clearly not OK</label>
          <label class="check"><input type="checkbox" name="aiRequired" ${cfg.aiRequired ? 'checked' : ''}> Only auto-approve when the AI reviewer has read the post</label>
          <label class="check"><input type="checkbox" name="notifyAdmins" ${cfg.notifyAdmins !== false ? 'checked' : ''}> Email all administrators when a post is waiting for approval</label></div>
        <div><label class="f"><span class="l">Confidence needed to auto-approve: <b id="thv">${Math.round(cfg.threshold * 100)}%</b></span><input type="range" name="threshold" min="50" max="99" value="${Math.round(cfg.threshold * 100)}" style="width:100%"></label>
          <label class="f"><span class="l">Trusted link domains (comma separated)</span><input name="domains" value="${esc((cfg.allowedDomains || []).join(', '))}" placeholder="yourcompany.com, yourproperty.com"></label></div></div>
        <button class="btn primary" type="submit">Save rules</button></form></details></div>
    <h3 style="margin:0 0 8px">Needs your decision (${items.length})</h3>
    ${items.length ? `<div class="rvgrid">${items.map((r) => `<div class="card pad rvitem" data-card="${r.id}">
        ${r._t === 'slides' ? `<div class="thumb" data-pv="${r.id}"></div>` : `<div class="banner-item" style="margin:0 0 10px"><div class="swatch sw-${r.emergency ? 'urgent' : r.style}"></div><div class="t"><b>${r.emergency ? '🚨 ' : ''}${esc(r.text)}</b><span class="muted small">${r.emergency ? 'Emergency alert (full screen)' : 'Banner'}</span></div></div>`}
        <b>${esc(r._t === 'slides' ? r.title : 'Banner')}</b>
        <div class="muted small">${esc(who(r.created_by))} · ${esc(where(r))} · ${agoText(r.created_at)}</div>
        <div class="small" style="margin-top:6px"><b>Why it's here:</b> ${esc(r.status === 'pending' ? 'The automatic review did not finish, so it needs a person (or press Re-run).' : (r.review && r.review.why) || 'Needs a decision')}</div>
        ${reasonList(r) ? `<ul class="reasons">${reasonList(r)}</ul>` : ''}
        <div class="row" style="margin-top:10px"><input data-note placeholder="Note to the author (optional)" style="flex:1;min-width:150px">
          <button class="btn ok" data-act="approve" data-t="${r._t}" data-id="${r.id}">Approve & post</button>
          <button class="btn danger" data-act="deny" data-t="${r._t}" data-id="${r.id}">Deny</button>
          <button class="btn sm" data-act="rerun" data-t="${r._t}" data-id="${r.id}" title="Run the automatic review again">Re-run</button></div></div>`).join('')}</div>`
    : '<div class="empty"><div class="big">🎉</div><b>Nothing waiting</b><p>New posts from managers show up here only when the system is unsure about them.</p></div>'}
    <h3 style="margin:24px 0 8px">Recent decisions</h3>
    ${recent.length ? `<table><thead><tr><th>Post</th><th>Decision</th><th>By</th><th>Reason</th><th>When</th><th></th></tr></thead><tbody>${recent.map((r) => `<tr>
      <td><b>${esc(r._t === 'slides' ? r.title : r.text.slice(0, 60))}</b><div class="muted small">${esc(where(r))}</div></td>
      <td><span class="badge ${r.status === 'approved' ? 'ok' : 'bad'}">${r.status === 'approved' ? 'Approved' : 'Denied'}</span></td>
      <td class="small">${r.reviewed_by ? 'Administrator' : 'Auto-review'}</td><td class="small">${esc(r.review_note || (r.review && r.review.why) || '')}</td>
      <td class="small">${agoText(r.reviewed_at)}</td><td style="text-align:right"><button class="btn sm" data-act="reopen" data-t="${r._t}" data-id="${r.id}">Send back to queue</button></td></tr>`).join('')}</tbody></table>`
    : '<p class="muted">No decisions yet.</p>'}`;

  for (const r of items) if (r._t === 'slides') mountSlide(main.querySelector(`[data-pv="${r.id}"]`), r);

  // Catch-up: posts whose automatic review never ran get checked now (once per post per page load).
  S.tried = S.tried || new Set();
  const stuck = items.filter((r) => r.status === 'pending' && !S.tried.has(r.id));
  if (stuck.length) (async () => {
    let any = false;
    for (const r of stuck) { S.tried.add(r.id); const { data } = await callModerate({ table: r._t, id: r.id, force: true }); if (data && data.status) any = true; }
    if (any && S.tab === 'review' && rid === S.rid) { await refreshReviewCount(); loadTab(); }
  })();

  const decide = async (t, id, status, btn) => {
    const note = btn.closest('[data-card]').querySelector('[data-note]').value.trim() || null;
    const { error } = await sb.from(t).update({ status, review_note: note }).eq('id', id); if (error) throw error;
    toast(status === 'approved' ? 'Approved. It is live on the screens' : 'Denied. The author can see why'); await refreshReviewCount(); loadTab();
  };
  delegate(main, {
    approve: (id, b) => decide(b.dataset.t, id, 'approved', b),
    deny: (id, b) => decide(b.dataset.t, id, 'denied', b),
    rerun: async (id, b) => {
      b.disabled = true; toast('Re-running the review…');
      const { data, error } = await callModerate({ table: b.dataset.t, id, force: true });
      if (error || !data || data.error) { b.disabled = false; throw new Error((data && data.error) || (error && error.message) || 'The review function is not available'); }
      toast('Review finished: ' + data.status); await refreshReviewCount(); loadTab();
    },
    reopen: async (id, b) => { const { error } = await sb.from(b.dataset.t).update({ status: 'review', review_note: null }).eq('id', id); if (error) throw error; toast('Sent back to the queue'); await refreshReviewCount(); loadTab(); },
  });

  const form = document.getElementById('rvset');
  form.threshold.oninput = () => (document.getElementById('thv').textContent = form.threshold.value + '%');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const value = { enabled: form.enabled.checked, autoApprove: form.autoApprove.checked, autoDeny: form.autoDeny.checked, aiRequired: form.aiRequired.checked, notifyAdmins: form.notifyAdmins.checked,
      threshold: form.threshold.value / 100, allowedDomains: form.domains.value.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean) };
    const { error } = await sb.from('app_settings').upsert({ key: 'moderation', value, updated_at: new Date().toISOString() });
    if (error) return fail(error); toast('Review rules saved');
  };
  callModerate({ ping: true }).then(({ data, error }) => {
    const el = document.getElementById('fnstatus'); if (!el) return;
    if (error || !data || !data.ready) { el.className = 'err'; el.innerHTML = '❌ The review function is not working: <b>' + esc(error ? error.message : 'no answer') + '</b>. Until it is, every manager post waits here for you. See <b>README → Post approval</b>.'; }
    else if (!data.ai && !data.scanner) { el.className = 'info'; el.innerHTML = '✅ Review function connected, running with <b>built-in rules only</b>: clear text-only posts are checked automatically; photos, videos and anything doubtful wait here for you. Add an <b>OPENAI_API_KEY</b> secret (free scanner) or <b>ANTHROPIC_API_KEY</b> in Supabase to scan photos automatically.'; }
    else {
      const who = [data.scanner ? 'free image &amp; text scanner' : '', data.ai ? 'AI reviewer (' + esc(data.model) + ')' : ''].filter(Boolean).join(' + ');
      el.className = 'info'; el.innerHTML = `✅ Review function connected. Active: ${who}.${data.scanner && !data.ai ? ' It scans photos and wording for explicit, violent or hateful content, but cannot read text inside pictures. Videos and doubtful posts still wait here.' : ''}`;
      if (!('aiRequired' in saved)) form.aiRequired.checked = true;
    }
    if (data && data.ready) el.innerHTML += '<br>' + (data.email ? '✉ Email alerts to administrators are set up.' : '✉ Email alerts are not set up yet. Add a <b>RESEND_API_KEY</b> secret in Supabase (see README).');
  });
}

// ---------- slides -------------------------------------------------------
async function tabSlides(main) {
  const rid = ++S.rid;
  let q = sb.from('slides').select('*').order('sort_order').order('created_at');
  q = S.pid === 'global' ? q.is('property_id', null) : q.eq('property_id', S.pid);
  const { data, error } = await q;
  if (rid !== S.rid) return;
  if (error) throw error;
  S.slides = data;
  const global = S.pid === 'global';

  main.innerHTML = `
    <div class="bar-row">
      <div><h2>${global ? 'Global slides' : 'Slides'}</h2>
        <p class="muted">${global ? 'These play on <b>every</b> property.' : 'Slides rotate in this order on every screen at this property. Global slides from administrators are added automatically.'}</p></div>
      <button class="btn primary" data-act="new">＋ New slide</button>
    </div>
    ${data.length ? '<div class="grid" id="cards"></div>' : `<div class="empty"><div class="big">🖼️</div><b>No slides yet</b><p>Create an announcement, weather, or image slide to get started.</p></div>`}`;

  const grid = document.getElementById('cards');
  if (grid) {
    data.forEach((s, i) => {
      const t = SLIDE_TYPES[s.type] || { label: s.type, icon: '▫️' };
      const card = document.createElement('div');
      card.className = 'card' + (s.active ? '' : ' off');
      card.innerHTML = `
        <div class="thumb"></div>
        <div class="body"><div class="title">${esc(s.title)}</div>
          <div class="meta"><span>${t.icon} ${esc(t.label)}</span><span>⏱ ${s.duration}s</span><span>📅 ${esc(scheduleSummary(s))}</span>
          ${s.active ? '' : '<span class="badge warn">Paused</span>'}${statusChip(s)}</div></div>
        <div class="acts">
          <button class="btn sm" data-act="up" data-id="${s.id}" ${i === 0 ? 'disabled' : ''} title="Move earlier">↑</button>
          <button class="btn sm" data-act="down" data-id="${s.id}" ${i === data.length - 1 ? 'disabled' : ''} title="Move later">↓</button>
          <button class="btn sm" data-act="edit" data-id="${s.id}">Edit</button>
          <button class="btn sm" data-act="toggle" data-id="${s.id}">${s.active ? 'Pause' : 'Resume'}</button>
          <button class="btn sm" data-act="dup" data-id="${s.id}">Copy</button>
          <button class="btn sm danger" data-act="del" data-id="${s.id}">Delete</button>
        </div>`;
      grid.appendChild(card);
      mountSlide(card.querySelector('.thumb'), s);
    });
  }

  const byId = (id) => S.slides.find((x) => x.id === id);
  const move = async (id, dir) => {
    const arr = [...S.slides]; const i = arr.findIndex((x) => x.id === id); const j = i + dir;
    if (j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    const res = await Promise.all(arr.map((s, k) => (s.sort_order === k * 10 ? null : sb.from('slides').update({ sort_order: k * 10 }).eq('id', s.id))));
    const bad = res.find((r) => r && r.error); if (bad) throw bad.error;
    loadTab();
  };
  delegate(main, {
    new: () => slideTypePicker(),
    edit: (id) => (byId(id).type === 'design' ? designer(byId(id)) : slideEditor(byId(id))),
    why: (id) => showReview(byId(id)),
    up: (id) => move(id, -1),
    down: (id) => move(id, 1),
    toggle: async (id) => { const s = byId(id); const { error } = await sb.from('slides').update({ active: !s.active }).eq('id', id); if (error) throw error; loadTab(); },
    dup: async (id) => {
      const s = byId(id); const max = Math.max(0, ...S.slides.map((x) => x.sort_order));
      const { id: _i, created_at, updated_at, created_by, status, review, review_note, reviewed_by, reviewed_at, ...rest } = s;
      const { error, id: newId } = await saveRow('slides', { ...rest, title: s.title + ' (copy)', sort_order: max + 10 }, null);
      if (error) throw error; toast('Slide copied'); loadTab(); submitForReview('slides', newId);
    },
    del: async (id) => {
      if (!confirm('Delete this slide? This cannot be undone.')) return;
      const { error } = await sb.from('slides').delete().eq('id', id); if (error) throw error; toast('Slide deleted'); loadTab();
    },
  });
}

function slideTypePicker() {
  const m = openModal('Choose a slide type', `<div class="types">${Object.entries(SLIDE_TYPES).map(([k, t]) =>
    `<button data-type="${k}"><span class="ic">${t.icon}</span><b>${esc(t.label)}</b><small>${esc(t.hint)}</small></button>`).join('')}</div>`);
  m.el.querySelectorAll('[data-type]').forEach((b) => (b.onclick = () => {
    m.close();
    if (b.dataset.type === 'design') designer(null); else slideEditor(null, b.dataset.type);
  }));
}

/** Open the slide maker (new design via template gallery, or edit an existing one). */
function designer(existing) {
  const p = previewProperty();
  const cfg = holidayConfig(p.settings);
  const hol = cfg.enabled && cfg.effects ? currentHoliday(zonedParts(new Date(), p.timezone), cfg) : null;
  const launch = (design) => openMaker({
    design, property: p, holiday: hol, upload: uploadMedia, toast,
    meta: existing ? { title: existing.title, duration: existing.duration, active: existing.active, starts_at: existing.starts_at, ends_at: existing.ends_at, days: existing.days || [], start_time: existing.start_time, end_time: existing.end_time, recur_type: existing.recur_type || null, recur_from: existing.recur_from || null, recur_to: existing.recur_to || null } : { title: '', duration: 10, ...(design && design.recur ? { title: design.recur.title || '', recur_type: design.recur.type, recur_from: design.recur.from, recur_to: design.recur.to } : {}) },
    onSave: async (meta, content) => {
      delete content.recur;
      const max = Math.max(0, ...S.slides.map((x) => x.sort_order));
      const row = {
        property_id: S.pid === 'global' ? null : S.pid, type: 'design', content, title: meta.title, duration: meta.duration || 10, active: meta.active,
        starts_at: meta.starts_at || null, ends_at: meta.ends_at || null, days: meta.days.length && meta.days.length < 7 ? meta.days : null,
        start_time: meta.start_time || null, end_time: meta.end_time || null,
        recur_type: meta.recur_type || null, recur_from: meta.recur_type ? meta.recur_from : null, recur_to: meta.recur_type ? meta.recur_to : null,
      };
      const { error, id } = await saveRow('slides', existing ? row : { ...row, sort_order: max + 10 }, existing);
      if (error) throw error;
      toast(isAdmin() ? 'Slide saved' : 'Slide saved. Submitting for review…'); loadTab(); submitForReview('slides', id);
    },
  });
  if (existing) launch(existing.content); else openTemplateGallery({ property: p, onPick: launch });
}

const optList = (obj, sel) => Object.entries(obj).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(v)}</option>`).join('');

async function prepImage(file) {
  if (!/^image\/(jpe?g|png|webp)$/.test(file.type) || typeof createImageBitmap === 'undefined') return file;
  const bmp = await createImageBitmap(file);
  const sc = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
  if (sc === 1 && file.size < 1.5e6) return file;
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const png = file.type === 'image/png';
  const blob = await new Promise((r) => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.86));
  return new File([blob], file.name.replace(/\.\w+$/, png ? '.png' : '.jpg'), { type: blob.type });
}

async function uploadMedia(file) {
  const f = await prepImage(file);
  const folder = S.pid === 'global' ? 'global' : S.pid;
  const path = `${folder}/${Date.now()}-${f.name.replace(/[^\w.-]+/g, '_')}`;
  const { error } = await sb.storage.from('media').upload(path, f, { cacheControl: '31536000' });
  if (error) throw error;
  return sb.storage.from('media').getPublicUrl(path).data.publicUrl;
}

function slideEditor(existing, newType) {
  const type = existing ? existing.type : newType;
  const def = SLIDE_TYPES[type] || { label: type };
  const d = existing ? JSON.parse(JSON.stringify(existing)) : {
    type, title: '', duration: type === 'video' ? 20 : 10, active: true, days: null,
    starts_at: null, ends_at: null, start_time: null, end_time: null,
    content: type === 'announcement' ? { theme: 'brand', layout: 'center', heading: '', body: '', kicker: '' }
      : type === 'image' ? { fit: 'cover' } : type === 'weather' ? { theme: 'brand' } : type === 'clock' ? { theme: 'midnight' } : {},
  };
  d.days = d.days || [];

  const text = (k, label, ph = '', hint = '') => `<label class="f"><span class="l">${label}</span><input data-c="${k}" value="${esc(d.content[k] || '')}" placeholder="${esc(ph)}">${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
  const media = (k, label, accept) => `<div class="f"><span class="l" style="font-weight:600;font-size:13px;display:block;margin-bottom:5px">${label}</span>
    <div class="drop" data-drop="${k}">${d.content[k] && accept.startsWith('image') ? `<img src="${esc(d.content[k])}" alt="">` : ''}
      <input type="file" accept="${accept}" data-file="${k}"><div class="small muted" data-status style="margin-top:6px">${d.content[k] ? 'Uploaded. Choose another file to replace.' : 'Choose a file to upload'}</div></div>
    <input data-c="${k}" value="${esc(d.content[k] || '')}" placeholder="…or paste a link" style="margin-top:8px"></div>`;

  let fields = '';
  if (type === 'announcement') {
    fields = `${text('kicker', 'Small label (optional)', 'NOTICE')}${text('heading', 'Headline', 'Pool closed for maintenance')}
      <label class="f"><span class="l">Message</span><textarea data-c="body" placeholder="Details residents should know…">${esc(d.content.body || '')}</textarea></label>
      <div class="cols2"><label class="f"><span class="l">Layout</span><select data-c="layout">${optList({ center: 'Centered', left: 'Left aligned', split: 'Text + photo' }, d.content.layout)}</select></label>
      <label class="f"><span class="l">Style</span><select data-c="theme">${optList(THEMES, d.content.theme)}</select></label></div>
      ${media('image', 'Photo (optional)', 'image/*')}`;
  } else if (type === 'image') {
    fields = `${media('url', 'Image', 'image/*')}
      <div class="cols2"><label class="f"><span class="l">Fit</span><select data-c="fit">${optList({ cover: 'Fill screen (crop)', contain: 'Show whole image' }, d.content.fit)}</select></label>
      ${text('caption', 'Caption (optional)')}</div>`;
  } else if (type === 'video') {
    fields = `${media('url', 'Video (MP4, up to 50 MB)', 'video/mp4,video/webm')}`;
  } else if (type === 'weather' || type === 'clock') {
    fields = `<label class="f"><span class="l">Style</span><select data-c="theme">${optList(THEMES, d.content.theme)}</select></label>
      ${type === 'weather' ? '<p class="muted small">Uses the location set in this property\'s Settings tab.</p>' : ''}`;
  }

  const m = openModal(existing ? `Edit ${def.label.toLowerCase()} slide` : `New ${def.label.toLowerCase()} slide`, `
    <div class="editor">
      <div>
        <label class="f"><span class="l">Name (for your reference)</span><input data-f="title" value="${esc(d.title)}" placeholder="${esc(def.label)}"></label>
        ${fields}
        <div class="cols2">
          <label class="f"><span class="l">Seconds on screen</span><input data-f="duration" type="number" min="3" max="600" value="${d.duration}"></label>
          <label class="f"><span class="l">Status</span><label class="check" style="margin-top:8px"><input type="checkbox" data-f="active" ${d.active ? 'checked' : ''}> Active</label></label>
        </div>
        <details class="adv" ${(d.starts_at || d.ends_at || d.days.length || d.start_time || d.end_time || d.recur_type) ? 'open' : ''}><summary>📅 Schedule (optional)</summary>
          <div id="recurbox"></div>
          <div class="cols2"><label class="f"><span class="l">Show from</span><input type="datetime-local" data-f="starts_at" value="${toLocalInput(d.starts_at)}"></label>
          <label class="f"><span class="l">Show until</span><input type="datetime-local" data-f="ends_at" value="${toLocalInput(d.ends_at)}"></label></div>
          <div class="f"><span class="l" style="font-weight:600;font-size:13px;display:block;margin-bottom:6px">Days of week <span class="muted">(none selected = every day)</span></span>
            <div class="days">${DAYS.map((l, i) => `<label title="${DAY_NAMES[i]}"><input type="checkbox" data-day="${i}" ${d.days.includes(i) ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
          <div class="cols2"><label class="f"><span class="l">Daily from</span><input type="time" data-f="start_time" value="${hhmm(d.start_time)}"></label>
          <label class="f"><span class="l">Daily until</span><input type="time" data-f="end_time" value="${hhmm(d.end_time)}"></label></div>
          <p class="muted small" style="margin:0">Times use the property's time zone.</p>
        </details>
      </div>
      <div class="pv"><div class="tools"><button class="btn sm" data-orient="land">▭ Landscape</button><button class="btn sm" data-orient="port">▯ Portrait</button></div>
        <div class="box" id="pvbox"></div><p class="muted small" style="text-align:center">Live preview — sizes automatically to any screen</p></div>
    </div>`, { wide: true, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="save">Save slide</button>' });

  const el = m.el;
  const box = el.querySelector('#pvbox');
  let pvEl = null, timer = null;
  const preview = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      if (pvEl && pvEl._cleanup) pvEl._cleanup();
      box.innerHTML = '';
      const slide = { ...d, title: d.title || def.label };
      const r = await renderSlide(slide, { property: previewProperty() });
      box.appendChild(r); pvEl = r;
    }, 120);
  };
  m._cleanup = () => { if (pvEl && pvEl._cleanup) pvEl._cleanup(); };
  el._onclose = m._cleanup;
  mountRecur(el.querySelector('#recurbox'), d);
  preview();

  el.querySelectorAll('[data-orient]').forEach((b) => (b.onclick = () => { box.classList.toggle('portrait', b.dataset.orient === 'port'); preview(); }));
  const sync = (e) => {
    const t = e.target;
    if (t.dataset.c !== undefined) { d.content[t.dataset.c] = t.value; el.querySelectorAll(`[data-c="${t.dataset.c}"]`).forEach((o) => { if (o !== t) o.value = t.value; }); }
    else if (t.dataset.f !== undefined) {
      const k = t.dataset.f;
      d[k] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? +t.value : (k === 'starts_at' || k === 'ends_at') ? fromLocalInput(t.value) : (t.value || (k.endsWith('time') ? null : ''));
    } else if (t.dataset.day !== undefined) {
      d.days = [...el.querySelectorAll('[data-day]')].filter((x) => x.checked).map((x) => +x.dataset.day);
    }
    preview();
  };
  el.addEventListener('input', sync); el.addEventListener('change', (e) => { if (!e.target.dataset.file) sync(e); });

  el.querySelectorAll('[data-file]').forEach((inp) => (inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    const status = inp.parentElement.querySelector('[data-status]');
    status.textContent = 'Uploading…';
    try {
      const url = await uploadMedia(f);
      d.content[inp.dataset.file] = url;
      el.querySelectorAll(`[data-c="${inp.dataset.file}"]`).forEach((o) => (o.value = url));
      status.textContent = 'Uploaded ✓'; preview();
    } catch (e) { status.textContent = 'Upload failed'; fail(e); }
  }));

  el.querySelector('#save').onclick = async (e) => {
    const c = d.content;
    if (type === 'announcement' && !(c.heading || '').trim()) return toast('Please add a headline.', true);
    if ((type === 'image' || type === 'video') && !c.url) return toast('Please upload a file or paste a link.', true);
    if (d.duration < 3) return toast('Minimum is 3 seconds.', true);
    e.target.disabled = true;
    const max = Math.max(0, ...S.slides.map((x) => x.sort_order));
    const row = {
      property_id: S.pid === 'global' ? null : S.pid, type, content: c,
      title: (d.title || c.heading || def.label).trim(), duration: d.duration || 10, active: d.active,
      starts_at: d.starts_at || null, ends_at: d.ends_at || null,
      days: d.days.length && d.days.length < 7 ? d.days : null,
      start_time: d.start_time || null, end_time: d.end_time || null,
      recur_type: d.recur_type || null, recur_from: d.recur_type ? d.recur_from : null, recur_to: d.recur_type ? d.recur_to : null,
    };
    const { error, id } = await saveRow('slides', existing ? row : { ...row, sort_order: max + 10 }, existing);
    if (error) { e.target.disabled = false; return fail(error); }
    toast(isAdmin() ? 'Slide saved' : 'Slide saved. Submitting for review…'); m.close(); loadTab(); submitForReview('slides', id);
  };
}

// ---------- banners ------------------------------------------------------
const BANNER_STYLES = { info: 'Info (blue)', success: 'Good news (green)', warning: 'Warning (amber)', urgent: 'Urgent (red)' };

async function tabBanners(main) {
  const rid = ++S.rid;
  let q = sb.from('banners').select('*').order('created_at', { ascending: false });
  q = S.pid === 'global' ? q.is('property_id', null) : q.eq('property_id', S.pid);
  const { data, error } = await q;
  if (rid !== S.rid) return;
  if (error) throw error;
  S.banners = data;
  main.innerHTML = `
    <div class="bar-row"><div><h2>Banners</h2><p class="muted">Persistent notices shown above or below the slides. An <b>emergency alert</b> takes over the whole screen.</p></div>
      <div class="row"><button class="btn sos" data-act="sos">🚨 Emergency alert</button><button class="btn primary" data-act="new">＋ New banner</button></div></div>
    ${data.length ? data.map((b) => `
      <div class="banner-item" style="${b.active ? '' : 'opacity:.55'}"><div class="swatch sw-${b.emergency ? 'urgent' : b.style}"></div>
        <div class="t"><b>${b.emergency ? '🚨 ' : ''}${esc(b.text)}</b>
          <span class="muted small">${b.emergency ? 'Full-screen emergency' : esc(b.position === 'top' ? 'Top bar' : 'Bottom bar')} · ${esc(scheduleSummary(b))}${b.active ? '' : ' · Paused'} ${statusChip(b)}</span></div>
        <button class="btn sm" data-act="edit" data-id="${b.id}">Edit</button>
        <button class="btn sm" data-act="toggle" data-id="${b.id}">${b.active ? 'Turn off' : 'Turn on'}</button>
        <button class="btn sm danger" data-act="del" data-id="${b.id}">Delete</button></div>`).join('')
    : '<div class="empty"><div class="big">📌</div><b>No banners</b><p>Add a persistent banner for things like office hours or reminders.</p></div>'}`;
  const byId = (id) => S.banners.find((x) => x.id === id);
  delegate(main, {
    new: () => bannerEditor(null), sos: () => bannerEditor(null, true), edit: (id) => bannerEditor(byId(id)), why: (id) => showReview(byId(id)),
    toggle: async (id) => { const { error } = await sb.from('banners').update({ active: !byId(id).active }).eq('id', id); if (error) throw error; loadTab(); },
    del: async (id) => { if (!confirm('Delete this banner?')) return; const { error } = await sb.from('banners').delete().eq('id', id); if (error) throw error; loadTab(); },
  });
}

function bannerEditor(b, sos = false) {
  const d = b ? { ...b } : { text: '', style: sos ? 'urgent' : 'info', position: 'bottom', emergency: sos, active: true, starts_at: null, ends_at: null };
  const m = openModal(b ? 'Edit banner' : sos ? '🚨 Emergency alert' : 'New banner', `
    ${sos ? '<div class="err">This takes over <b>every screen</b> in this property immediately (within ~20 seconds) until you turn it off.</div>' : ''}
    <label class="f"><span class="l">Message</span><textarea id="bt" placeholder="Office closed Monday for the holiday">${esc(d.text)}</textarea></label>
    <div class="cols2"><label class="f"><span class="l">Style</span><select id="bs">${optList(BANNER_STYLES, d.style)}</select></label>
      <label class="f"><span class="l">Position</span><select id="bp">${optList({ bottom: 'Bottom bar', top: 'Top bar' }, d.position)}</select></label></div>
    <label class="check" style="margin-bottom:14px"><input type="checkbox" id="be" ${d.emergency ? 'checked' : ''}> Emergency — full-screen takeover</label>
    <div class="cols2"><label class="f"><span class="l">Show from (optional)</span><input type="datetime-local" id="b1" value="${toLocalInput(d.starts_at)}"></label>
      <label class="f"><span class="l">Show until (optional)</span><input type="datetime-local" id="b2" value="${toLocalInput(d.ends_at)}"></label></div>
    <div id="recurbox"></div>
    <label class="check"><input type="checkbox" id="ba" ${d.active ? 'checked' : ''}> Active</label>`,
  { footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="save">Save</button>' });
  const $ = (s) => m.el.querySelector(s);
  mountRecur($('#recurbox'), d);
  $('#save').onclick = async (e) => {
    const text = $('#bt').value.trim(); if (!text) return toast('Please enter a message.', true);
    const row = { property_id: S.pid === 'global' ? null : S.pid, text, style: $('#bs').value, position: $('#bp').value, emergency: $('#be').checked,
      active: $('#ba').checked, starts_at: fromLocalInput($('#b1').value), ends_at: fromLocalInput($('#b2').value),
      recur_type: d.recur_type || null, recur_from: d.recur_type ? d.recur_from : null, recur_to: d.recur_type ? d.recur_to : null };
    e.target.disabled = true;
    const { error, id } = await saveRow('banners', row, b);
    if (error) { e.target.disabled = false; return fail(error); }
    toast(isAdmin() ? 'Banner saved' : 'Banner saved. Submitting for review…'); m.close(); loadTab(); submitForReview('banners', id);
  };
}

// ---------- screens ------------------------------------------------------
async function tabScreens(main) {
  const rid = ++S.rid;
  const { data, error } = await sb.from('screens').select('*').eq('property_id', S.pid).order('created_at');
  if (rid !== S.rid) return;
  if (error) throw error;
  S.screens = data;
  const manage = canManage();
  const playerBase = new URL('../player/', location.href).href;
  const status = (s) => {
    if (!s.claimed_at) return `<span class="badge warn">Waiting to pair</span>`;
    const age = s.last_seen ? (Date.now() - new Date(s.last_seen)) / 1000 : Infinity;
    if (age < 90) return '<span class="badge ok">● Online</span>';
    return `<span class="badge bad">Offline</span> <span class="muted small">${s.last_seen ? 'last seen ' + new Date(s.last_seen).toLocaleString() : 'never connected'}</span>`;
  };
  main.innerHTML = `
    <div class="bar-row"><div><h2>Screens</h2><p class="muted">Open <b>${esc(playerBase)}</b> in the TV's web browser and enter the pairing code shown here.</p></div>
      ${manage ? '<div class="row">' + (data.length ? '<button class="btn" data-act="refreshall" title="Make every display at this property reload the latest app and content">↻ Refresh all screens</button>' : '') + '<button class="btn primary" data-act="add">＋ Add screen</button></div>' : ''}</div>
    ${data.length ? `<div class="grid">${data.map((s) => `
      <div class="card pad"><div class="row" style="justify-content:space-between"><div class="title" style="font-size:16px;font-weight:700">📺 ${esc(s.name)}</div>${status(s)}</div>
        ${!s.claimed_at && s.pairing_code ? `<p class="muted small" style="margin:14px 0 6px">Pairing code</p><div class="code">${esc(s.pairing_code)}</div>` : ''}
        ${manage ? `<div class="row" style="margin-top:14px">
          ${s.claimed_at ? '' : `<button class="btn sm" data-act="link" data-id="${s.id}">Copy pairing link</button>`}
          ${s.claimed_at ? `<button class="btn sm" data-act="refresh" data-id="${s.id}">↻ Refresh</button>` : ''}
          <button class="btn sm" data-act="repair" data-id="${s.id}">Re-pair</button>
          <button class="btn sm" data-act="rename" data-id="${s.id}">Rename</button>
          <button class="btn sm danger" data-act="del" data-id="${s.id}">Remove</button></div>` : ''}</div>`).join('')}</div>`
    : '<div class="empty"><div class="big">📺</div><b>No screens yet</b><p>Add a screen to get a pairing code for a TV or display.</p></div>'}`;
  const byId = (id) => S.screens.find((x) => x.id === id);
  delegate(main, {
    refresh: async (id) => {
      const { error } = await sb.from('screens').update({ refresh_at: new Date().toISOString() }).eq('id', id); if (error) throw error;
      toast('Refresh sent — the display reloads within about 20 seconds');
    },
    refreshall: async () => {
      const { error } = await sb.from('screens').update({ refresh_at: new Date().toISOString() }).eq('property_id', S.pid); if (error) throw error;
      toast('Refresh sent to all screens — they reload within about 20 seconds');
    },
    add: async () => {
      const name = prompt('Screen name (e.g. "Lobby TV")'); if (!name) return;
      const { error } = await sb.from('screens').insert({ property_id: S.pid, name: name.trim() }); if (error) throw error; loadTab();
    },
    rename: async (id) => {
      const name = prompt('New name', byId(id).name); if (!name) return;
      const { error } = await sb.from('screens').update({ name: name.trim() }).eq('id', id); if (error) throw error; loadTab();
    },
    link: async (id) => { await navigator.clipboard.writeText(`${playerBase}?code=${byId(id).pairing_code}`); toast('Link copied — open it on the display'); },
    repair: async (id) => {
      if (!confirm('Disconnect this screen and generate a new pairing code?')) return;
      const { error } = await sb.rpc('repair_screen', { p_screen: id }); if (error) throw error; loadTab();
    },
    del: async (id) => {
      if (!confirm('Remove this screen? The display will return to the pairing screen.')) return;
      const { error } = await sb.from('screens').delete().eq('id', id); if (error) throw error; loadTab();
    },
  });
}

// ---------- settings -----------------------------------------------------
const DEFAULT_SUB = 'from everyone at {property}';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function graphemes(s) {
  const str = String(s || '').trim();
  if (!str) return [];
  if (Intl.Segmenter) return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(str), (x) => x.segment).filter((g) => g.trim());
  return str.split(/\s+/);
}

async function saveHolidaySettings(patch, property = prop()) {
  const cur = holidayConfig(property.settings);
  const next = { enabled: cur.enabled, effects: cur.effects, greeting_slide: cur.greeting_slide, greeting_seconds: cur.greeting_seconds, overrides: cur.overrides, custom: cur.custom, ...patch };
  const { data, error } = await sb.from('properties').update({ settings: { ...property.settings, holidays: next } }).eq('id', property.id).select().single();
  if (error) throw error;
  Object.assign(property, data);
}

async function tabHolidays(main) {
  const p = prop();
  const draw = () => {
    const cfg = holidayConfig(p.settings);
    const parts = zonedParts(new Date(), p.timezone);
    const active = cfg.enabled ? currentHoliday(parts, cfg) : null;
    const list = holidayList(cfg);
    const fmt = (dt) => (dt ? dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '');
    main.innerHTML = `
      <div class="bar-row"><div><h2>Holidays</h2><p class="muted">Choose which holidays show a greeting at <b>${esc(p.name)}</b>, change the wording, colors and falling effects, or add your own events.</p></div>
        <div class="row">${isAdmin() ? '<button class="btn" data-act="applyall">Copy to all properties</button>' : ''}<button class="btn primary" data-act="addcustom">＋ Custom holiday / event</button></div></div>
      <div class="card pad" style="margin-bottom:18px"><div class="row" style="gap:22px">
        <label class="check"><input type="checkbox" data-opt="enabled" ${cfg.enabled ? 'checked' : ''}> Enable holiday features</label>
        <label class="check"><input type="checkbox" data-opt="effects" ${cfg.effects ? 'checked' : ''}> Falling effects behind slides</label>
        <label class="check"><input type="checkbox" data-opt="greeting_slide" ${cfg.greeting_slide ? 'checked' : ''}> Greeting slide</label>
        <label class="check">for <input type="number" data-secs min="3" max="60" value="${cfg.greeting_seconds}" style="width:70px"> seconds</label></div></div>
      ${active ? `<div class="info">${esc(active.emoji)} Right now: <b>${esc(active.name)}</b> is active on this property's screens.</div>` : ''}
      <table><thead><tr><th style="width:60px">Show</th><th>Holiday</th><th>Next date</th><th>Greeting</th><th></th></tr></thead><tbody>
      ${list.map((h) => `<tr style="${h.enabled ? '' : 'opacity:.5'}">
        <td><input type="checkbox" data-tog="${h.key}" ${h.enabled ? 'checked' : ''}></td>
        <td><b>${esc(h.emoji)} ${esc(h.name)}</b>${active && active.key === h.key ? ' <span class="badge ok">Active now</span>' : ''}${h.builtin ? '' : ' <span class="badge blue">Custom</span>'}${h.edited ? ' <span class="badge">Edited</span>' : ''}</td>
        <td>${fmt(nextOccurrence(h, parts))}<div class="muted small">${h.before ? h.before + ' day' + (h.before > 1 ? 's' : '') + ' before' : 'On the day'}${h.after ? ' + ' + h.after + ' after' : ''}</div></td>
        <td>${esc(h.greeting || '')}</td>
        <td style="text-align:right;white-space:nowrap"><button class="btn sm" data-act="edit" data-id="${h.key}">Edit</button>
          ${h.builtin ? (h.edited ? `<button class="btn sm" data-act="reset" data-id="${h.key}">Reset</button>` : '') : `<button class="btn sm danger" data-act="del" data-id="${h.key}">Delete</button>`}</td></tr>`).join('')}
      </tbody></table>
      <p class="muted small" style="margin-top:12px">Want a fully custom holiday slide? Create one in the slide maker and give it a schedule (Show from / until) — it will play only on those dates.</p>`;
  };
  draw();

  const find = (key) => holidayList(holidayConfig(p.settings)).find((x) => x.key === key);
  const guard = (fn) => async (...a) => { try { await fn(...a); draw(); } catch (e) { fail(e); draw(); } };
  main.onchange = guard(async (e) => {
    const t = e.target;
    if (t.dataset.opt) await saveHolidaySettings({ [t.dataset.opt]: t.checked });
    else if (t.dataset.secs !== undefined) await saveHolidaySettings({ greeting_seconds: Math.max(3, +t.value || 8) });
    else if (t.dataset.tog) {
      const cfg = holidayConfig(p.settings); const key = t.dataset.tog;
      if (cfg.custom.some((c) => c.key === key)) await saveHolidaySettings({ custom: cfg.custom.map((c) => (c.key === key ? { ...c, enabled: t.checked } : c)) });
      else await saveHolidaySettings({ overrides: { ...cfg.overrides, [key]: { ...(cfg.overrides[key] || {}), enabled: t.checked } } });
    } else return;
    toast('Saved');
  });
  delegate(main, {
    addcustom: () => holidayEditor(p, null, draw),
    edit: (key) => holidayEditor(p, find(key), draw),
    reset: guard(async (key) => {
      const cfg = holidayConfig(p.settings);
      await saveHolidaySettings({ overrides: { ...cfg.overrides, [key]: { enabled: (cfg.overrides[key] || {}).enabled !== false } } }); toast('Reset to default');
    }),
    del: guard(async (key) => {
      if (!confirm('Delete this custom holiday?')) return;
      const cfg = holidayConfig(p.settings); await saveHolidaySettings({ custom: cfg.custom.filter((c) => c.key !== key) });
    }),
    applyall: async () => {
      if (!confirm(`Copy these holiday settings to all ${S.props.length} properties? This replaces their current holiday settings.`)) return;
      const cfg = holidayConfig(p.settings);
      for (const other of S.props) if (other.id !== p.id) await saveHolidaySettings(cfg, other);
      toast('Copied to all properties');
    },
  });
}

function holidayEditor(p, h, done) {
  const custom = !h || !h.builtin;
  const base = h && h.builtin ? HOLIDAYS.find((x) => x.key === h.key) : null;
  const now = new Date();
  const d = h ? { ...h } : { key: 'c_' + Date.now().toString(36), name: '', month: now.getMonth() + 1, day: now.getDate(), before: 0, after: 0, greeting: '', subtitle: DEFAULT_SUB, emoji: '🎉', colors: ['#1e3a8a', '#7c3aed'], particles: ['🎉', '✨'], density: 'normal', enabled: true };
  const sub = d.subtitle === undefined ? DEFAULT_SUB : d.subtitle;
  const m = openModal(h ? `Edit ${d.name}` : 'New custom holiday / event', `
    <div class="editor"><div>
      ${custom ? `<label class="f"><span class="l">Name</span><input id="hn" value="${esc(d.name)}" placeholder="Resident Appreciation Day"></label>
        <div class="cols2"><label class="f"><span class="l">Month</span><select id="hm">${MONTHS.map((x, i) => `<option value="${i + 1}" ${d.month === i + 1 ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label class="f"><span class="l">Day</span><input id="hd" type="number" min="1" max="31" value="${d.day || 1}"></label></div>` : ''}
      <label class="f"><span class="l">Greeting message</span><input id="hg" value="${esc(d.greeting)}" placeholder="Happy Holidays!"></label>
      <label class="f"><span class="l">Smaller line underneath</span><input id="hs" value="${esc(sub)}"><span class="hint">Use {property} for the property name. Leave empty to hide.</span></label>
      <div class="cols3"><label class="f"><span class="l">Big emoji</span><input id="he" value="${esc(d.emoji)}"><button type="button" class="btn sm" data-pick="he" style="margin-top:6px">Pick…</button></label>
        <label class="f"><span class="l">Color 1</span><input id="hc1" type="color" value="${esc((d.colors || [])[0] || '#1e3a8a')}"></label>
        <label class="f"><span class="l">Color 2</span><input id="hc2" type="color" value="${esc((d.colors || [])[1] || '#7c3aed')}"></label></div>
      <div class="cols2"><label class="f"><span class="l">Falling effects</span><input id="hp" value="${esc((d.particles || []).join(' '))}" placeholder="❄️ ✨"><span class="hint">Emojis, separated by spaces. Empty = none. <a href="#" data-pick="hp" style="color:var(--brand);font-weight:600">Add from picker</a></span></label>
        <label class="f"><span class="l">Amount</span><select id="hden">${[['few', 'A few'], ['normal', 'Normal'], ['lots', 'Lots']].map(([v, l]) => `<option value="${v}" ${(d.density || 'normal') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <div class="cols2"><label class="f"><span class="l">Starts (days before)</span><input id="hb" type="number" min="0" max="60" value="${d.before || 0}"></label>
        <label class="f"><span class="l">Ends (days after)</span><input id="ha" type="number" min="0" max="30" value="${d.after || 0}"></label></div>
    </div><div class="pv"><div class="box" id="hpv"></div><p class="muted small" style="text-align:center">Preview of the greeting slide</p></div></div>`,
  { wide: true, footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="save">Save</button>' });
  const $ = (s) => m.el.querySelector(s);
  const vals = () => ({
    name: custom ? $('#hn').value.trim() : d.name, greeting: $('#hg').value, subtitle: $('#hs').value, emoji: $('#he').value || '🎉',
    colors: [$('#hc1').value, $('#hc2').value], particles: graphemes($('#hp').value), density: $('#hden').value,
    before: Math.max(0, +$('#hb').value || 0), after: Math.max(0, +$('#ha').value || 0),
  });
  let pv = null, timer = null;
  const preview = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const def = { ...d, ...vals() };
      if (pv && pv._cleanup) pv._cleanup();
      $('#hpv').innerHTML = '';
      pv = await renderSlide({ type: 'holiday', content: def }, { property: p, holiday: def });
      $('#hpv').appendChild(pv);
    }, 120);
  };
  m.el._onclose = () => { if (pv && pv._cleanup) pv._cleanup(); };
  m.el.addEventListener('input', preview); preview();
  m.el.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-pick]'); if (!b) return;
    ev.preventDefault();
    const f = $('#' + b.dataset.pick);
    openEmojiPicker((em) => { f.value = b.dataset.pick === 'hp' ? (f.value.trim() + ' ' + em).trim() : em; preview(); });
  });

  $('#save').onclick = async (e) => {
    const v = vals();
    if (custom && !v.name) return toast('Please name this holiday.', true);
    if (!v.greeting.trim()) return toast('Please enter a greeting.', true);
    e.target.disabled = true;
    try {
      const cfg = holidayConfig(p.settings);
      if (custom) {
        const item = { key: d.key, month: +$('#hm').value, day: Math.min(31, Math.max(1, +$('#hd').value || 1)), enabled: d.enabled !== false, ...v };
        const exists = cfg.custom.some((c) => c.key === d.key);
        await saveHolidaySettings({ custom: exists ? cfg.custom.map((c) => (c.key === d.key ? item : c)) : [...cfg.custom, item] });
      } else {
        const o = { enabled: (cfg.overrides[d.key] || {}).enabled !== false };
        for (const k of ['greeting', 'subtitle', 'emoji', 'colors', 'particles', 'density', 'before', 'after']) {
          const def = k === 'subtitle' ? DEFAULT_SUB : (k === 'density' ? (base[k] || 'normal') : base[k]);
          if (JSON.stringify(v[k]) !== JSON.stringify(def)) o[k] = v[k];
        }
        await saveHolidaySettings({ overrides: { ...cfg.overrides, [d.key]: o } });
      }
      toast('Holiday saved'); m.close(); done();
    } catch (err) { e.target.disabled = false; fail(err); }
  };
}

async function tabSettings(main) {
  const p = prop();
  const tzs = (Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles']);
  const b = p.brand || {}; const st = p.settings || {};
  main.innerHTML = `
    <div class="bar-row"><div><h2>Property settings</h2><p class="muted">Location drives weather and local time. Branding colors are used on slides.</p></div></div>
    <form id="sf" class="card pad" style="max-width:760px">
      <label class="f"><span class="l">Property name</span><input name="name" required value="${esc(p.name)}"></label>
      <label class="f"><span class="l">Street address</span><input name="address" value="${esc(p.address || '')}"></label>
      <h3 style="margin-top:22px">📍 Location</h3>
      <div class="row" style="margin-bottom:10px"><input id="cityq" placeholder="Search a city (e.g. Austin)" value="${esc(p.city || '')}" style="flex:1"><button class="btn" type="button" data-act="lookup">Look up</button></div>
      <div id="cityres"></div>
      <div class="cols3"><label class="f"><span class="l">City label</span><input name="city" value="${esc(p.city || '')}"></label>
        <label class="f"><span class="l">Latitude</span><input name="latitude" type="number" step="any" value="${p.latitude ?? ''}"></label>
        <label class="f"><span class="l">Longitude</span><input name="longitude" type="number" step="any" value="${p.longitude ?? ''}"></label></div>
      <label class="f"><span class="l">Time zone</span><input name="timezone" list="tzlist" value="${esc(p.timezone)}"><datalist id="tzlist">${tzs.map((z) => `<option value="${z}">`).join('')}</datalist></label>
      <h3 style="margin-top:22px">🎨 Branding &amp; display</h3>
      <div class="cols3"><label class="f"><span class="l">Primary color</span><input type="color" name="primary" value="${esc(b.primary || '#2563eb')}"></label>
        <label class="f"><span class="l">Accent color</span><input type="color" name="accent" value="${esc(b.accent || '#f59e0b')}"></label>
        <label class="f"><span class="l">Units</span><select name="units">${optList({ imperial: '°F / mph', metric: '°C / km/h' }, st.units || 'imperial')}</select></label></div>
      <label class="f" style="max-width:360px"><span class="l">Emoji style</span><select name="emoji_style">${optList({ '3d': '3D (Windows 11 style)', flat: 'Flat (simple)' }, st.emoji_style || '3d')}</select></label>
      <div class="f"><span class="l" style="font-weight:600;font-size:13px;display:block;margin-bottom:5px">Logo</span>
        <div class="drop">${b.logo ? `<img src="${esc(b.logo)}" id="logoimg" alt="">` : '<img id="logoimg" alt="" hidden>'}<input type="file" accept="image/*" id="logofile"><div class="small muted" id="logost">${b.logo ? 'Choose another file to replace' : 'Upload a logo (PNG with transparent background works best)'}</div></div>
        ${b.logo ? '<button class="btn sm" type="button" data-act="rmlogo" style="margin-top:8px">Remove logo</button>' : ''}</div>
      <p class="muted small" style="margin:6px 0 18px">Holiday greetings and seasonal effects are managed in the <b>Holidays</b> tab.</p>
      <div class="row"><button class="btn primary" type="submit">Save settings</button>
        ${isAdmin() ? '<button class="btn danger" type="button" data-act="delprop" style="margin-left:auto">Delete property</button>' : ''}</div>
    </form>`;

  let logo = b.logo || null;
  const form = document.getElementById('sf');
  document.getElementById('logofile').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const stEl = document.getElementById('logost'); stEl.textContent = 'Uploading…';
    try { logo = await uploadMedia(f); const im = document.getElementById('logoimg'); im.src = logo; im.hidden = false; stEl.textContent = 'Uploaded ✓ — remember to Save'; }
    catch (err) { stEl.textContent = 'Upload failed'; fail(err); }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const tz = String(f.get('timezone')).trim();
    if (!safeTz(tz)) return toast('That time zone is not recognised (example: America/Chicago).', true);
    const num = (v) => (v === '' || v == null ? null : +v);
    const row = {
      name: String(f.get('name')).trim(), address: f.get('address') || null, city: f.get('city') || null,
      latitude: num(f.get('latitude')), longitude: num(f.get('longitude')), timezone: tz,
      brand: { primary: f.get('primary'), accent: f.get('accent'), logo },
      settings: { ...st, units: f.get('units'), emoji_style: f.get('emoji_style') },
    };
    const { data, error } = await sb.from('properties').update(row).eq('id', p.id).select().single();
    if (error) return fail(error);
    Object.assign(p, data); toast('Settings saved'); render();
  };
  delegate(main, {
    lookup: async () => {
      const q = document.getElementById('cityq').value.split(',')[0].trim(); if (!q) return;
      const res = document.getElementById('cityres'); res.innerHTML = '<p class="muted small">Searching…</p>';
      const hits = await geocode(q);
      if (!hits.length) { res.innerHTML = '<p class="muted small">No matches. Enter coordinates manually below.</p>'; return; }
      res.innerHTML = `<select id="cityopt" style="margin-bottom:12px"><option value="">Choose the right match…</option>${hits.map((h, i) => `<option value="${i}">${esc(h.label)}</option>`).join('')}</select>`;
      document.getElementById('cityopt').onchange = (e) => {
        const h = hits[e.target.value]; if (!h) return;
        form.city.value = h.label.split(',').slice(0, 2).join(',').trim(); form.latitude.value = h.latitude; form.longitude.value = h.longitude; form.timezone.value = h.timezone;
      };
    },
    rmlogo: () => { logo = null; document.getElementById('logoimg').hidden = true; toast('Logo removed — Save to apply'); },
    delprop: async () => {
      if (prompt(`This permanently deletes "${p.name}", its slides, banners and screens.\nType the property name to confirm:`) !== p.name) return;
      const { error } = await sb.from('properties').delete().eq('id', p.id); if (error) throw error;
      S.pid = null; toast('Property deleted'); await loadProps(); render();
    },
  });
}

// ---------- team ---------------------------------------------------------
function showInviteLink(email) {
  const link = inviteLink(email);
  const subject = `You're invited to manage digital signage`;
  const body = `You've been invited to ${APP_NAME}.\n\nOpen this link, create your account with this email address, and confirm it. Your access is set up automatically:\n${link}`;
  const m = openModal('Invitation ready', `
    <p>Send <b>${esc(email)}</b> this link. When they create their account with that email and confirm it, they get access to the properties you chose — no further steps for you.</p>
    <label class="f"><span class="l">Invite link</span><input id="ilink" readonly value="${esc(link)}"></label>
    <p class="muted small">The invitation stays valid for 30 days. Nothing is emailed automatically.</p>`,
  { footer: `<a class="btn" href="mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}">✉ Open in email</a><button class="btn primary" id="icopy">Copy link</button>` });
  const inp = m.el.querySelector('#ilink');
  inp.onfocus = () => inp.select();
  m.el.querySelector('#icopy').onclick = async () => {
    try { await navigator.clipboard.writeText(link); toast('Link copied'); } catch { inp.select(); toast('Press Ctrl+C to copy'); }
  };
}

async function tabTeam(main) {
  const rid = ++S.rid;
  const { data, error } = await sb.rpc('list_members', { p_property: S.pid });
  if (rid !== S.rid) return;
  if (error) throw error;
  const admin = isAdmin();
  const mine = S.props.filter((p) => admin || S.roles[p.id] === 'manager');   // properties I may invite people to
  const { data: pending, error: pErr } = await sb.rpc('list_invitations', { p_property: S.pid });
  if (rid !== S.rid) return;
  const propNames = (ids) => (ids || []).map((id) => (S.props.find((p) => p.id === id) || { name: 'a property' }).name).join(', ') || 'All properties';
  main.innerHTML = `
    <div class="bar-row"><div><h2>Team</h2><p class="muted"><b>Managers</b> can change settings, screens and content. <b>Editors</b> can only post slides and banners. Administrators see every property.</p></div></div>
    <form id="addm" class="card pad" style="margin-bottom:18px">
      <h3 style="margin:0 0 4px">Invite someone</h3>
      <p class="muted small" style="margin:0 0 12px">Enter their email and choose their properties. If they already have an account they get access right away; otherwise send them the invite link and access is set up automatically when they sign up.</p>
      <div class="row" style="margin-bottom:10px"><input name="email" type="email" required placeholder="manager@company.com" style="flex:1;min-width:220px">
        <select name="role" style="width:auto"><option value="manager">Property manager</option><option value="editor">Editor (posts content only)</option></select></div>
      <div class="f"><span class="l" style="font-weight:600;font-size:13px;display:block;margin-bottom:6px">Properties they can access</span>
        <div class="row" style="gap:6px 16px">${mine.map((p) => `<label class="check"><input type="checkbox" name="prop" value="${p.id}" ${p.id === S.pid ? 'checked' : ''}> ${esc(p.name)}</label>`).join('') || '<span class="muted small">No properties available.</span>'}</div></div>
      ${admin ? '<label class="check" style="margin:10px 0 0"><input type="checkbox" name="admin"> Make them an <b>administrator</b> (access to every property and all users)</label>' : ''}
      <div style="margin-top:12px"><button class="btn primary" type="submit">Send invitation</button></div>
    </form>
    ${pErr ? '<div class="err" style="margin-bottom:16px">Invitations are not set up yet. Run the latest <b>supabase/schema.sql</b> in the Supabase SQL Editor.</div>' : ''}
    ${pending && pending.length ? `<h3 style="margin:0 0 8px">Pending invitations</h3><table style="margin-bottom:22px"><thead><tr><th>Email</th><th>Role</th><th>Properties</th><th>Expires</th><th></th></tr></thead><tbody>
      ${pending.map((i) => `<tr><td>${esc(i.email)}</td><td><span class="badge blue">${i.make_admin ? 'Administrator' : esc(i.role)}</span></td><td class="small">${esc(propNames(i.property_ids))}</td><td class="small">${new Date(i.expires_at).toLocaleDateString()}</td>
        <td style="text-align:right;white-space:nowrap"><button class="btn sm" data-act="invlink" data-email="${esc(i.email)}">Invite link</button> <button class="btn sm danger" data-act="invrev" data-id="${i.id}">Cancel</button></td></tr>`).join('')}</tbody></table>` : ''}
    <h3 style="margin:0 0 8px">Current team</h3>
    ${data.length ? `<table><thead><tr><th>Name</th><th>Email</th><th>Role</th>${admin ? '<th></th>' : ''}</tr></thead><tbody>
      ${data.map((m) => `<tr><td>${esc(m.full_name || '—')}</td><td>${esc(m.email)}</td>
        <td>${admin ? `<select data-role="${m.user_id}" style="width:auto"><option value="manager" ${m.role === 'manager' ? 'selected' : ''}>Manager</option><option value="editor" ${m.role === 'editor' ? 'selected' : ''}>Editor</option></select>` : `<span class="badge blue">${esc(m.role)}</span>`}</td>
        ${admin ? `<td style="text-align:right"><button class="btn sm danger" data-act="rm" data-id="${m.user_id}">Remove</button></td>` : ''}</tr>`).join('')}</tbody></table>`
    : '<div class="empty"><div class="big">👥</div><b>No team members yet</b><p>Administrators always have access. Add property managers here.</p></div>'}`;
  const f = document.getElementById('addm');
  if (f) f.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(f);
    const email = String(fd.get('email')).trim().toLowerCase();
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    const { data: res, error } = await sb.rpc('create_invitation', { p_email: email, p_role: fd.get('role'), p_properties: fd.getAll('prop'), p_admin: !!fd.get('admin') });
    btn.disabled = false;
    if (error) return fail(error);
    if (res === 'added') { toast('They already have an account — access granted.'); loadTab(); }
    else { showInviteLink(email); loadTab(); }
  };
  main.onchange = async (e) => {
    const id = e.target.dataset.role; if (!id) return;
    const { error } = await sb.from('property_members').update({ role: e.target.value }).eq('property_id', S.pid).eq('user_id', id);
    if (error) fail(error); else toast('Role updated');
  };
  delegate(main, {
    invlink: (id, btn) => showInviteLink(btn.dataset.email),
    invrev: async (id) => {
      if (!confirm('Cancel this invitation?')) return;
      const { error } = await sb.rpc('revoke_invitation', { p_id: id }); if (error) throw error; loadTab();
    },
    rm: async (id) => {
      if (!confirm('Remove this person from the property?')) return;
      const { error } = await sb.from('property_members').delete().eq('property_id', S.pid).eq('user_id', id); if (error) throw error; loadTab();
    },
  });
}

// ---------- users (admin) -----------------------------------------------
async function tabUsers(main) {
  const rid = ++S.rid;
  const { data, error } = await sb.from('profiles').select('*').order('created_at');
  if (rid !== S.rid) return;
  if (error) throw error;
  const { data: inv } = await sb.rpc('list_invitations', { p_property: null });
  if (rid !== S.rid) return;
  const pname = (ids) => (ids || []).map((id) => (S.props.find((p) => p.id === id) || { name: 'a property' }).name).join(', ') || 'All properties';
  main.innerHTML = `
    <div class="bar-row"><div><h2>All users</h2><p class="muted">Everyone who has created an account. Make someone an administrator to give them access to every property. Invite people from a property's <b>Team</b> tab.</p></div></div>
    ${inv && inv.length ? `<h3 style="margin:0 0 8px">Pending invitations (${inv.length})</h3><table style="margin-bottom:22px"><thead><tr><th>Email</th><th>Role</th><th>Properties</th><th>Expires</th></tr></thead><tbody>
      ${inv.map((i) => `<tr><td>${esc(i.email)}</td><td><span class="badge blue">${i.make_admin ? 'Administrator' : esc(i.role)}</span></td><td class="small">${esc(pname(i.property_ids))}</td><td class="small">${new Date(i.expires_at).toLocaleDateString()}</td></tr>`).join('')}</tbody></table><h3 style="margin:0 0 8px">Accounts</h3>` : ''}
    <table><thead><tr><th>Name</th><th>Email</th><th>Joined</th><th>Access</th><th></th></tr></thead><tbody>
    ${data.map((u) => `<tr><td>${esc(u.full_name || '—')}</td><td>${esc(u.email)}</td><td>${new Date(u.created_at).toLocaleDateString()}</td>
      <td>${u.is_admin ? '<span class="badge ok">Administrator</span>' : '<span class="badge">Standard</span>'}</td>
      <td style="text-align:right">${u.id === S.user.id ? '<span class="muted small">You</span>' : `<button class="btn sm" data-act="admin" data-id="${u.id}" data-val="${u.is_admin ? 'false' : 'true'}">${u.is_admin ? 'Remove admin' : 'Make admin'}</button>`}</td></tr>`).join('')}
    </tbody></table>`;
  delegate(main, {
    admin: async (id, btn) => {
      const val = btn.dataset.val === 'true';
      if (!confirm(val ? 'Give this person full administrator access?' : 'Remove administrator access?')) return;
      const { error } = await sb.rpc('set_admin', { p_user: id, p_value: val }); if (error) throw error; loadTab();
    },
  });
}

// ---------- boot ---------------------------------------------------------
(async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (session) { S.user = session.user; await loadAll(); } else renderAuth();
  sb.auth.onAuthStateChange((ev, sess) => {
    setTimeout(() => {
      if (ev === 'SIGNED_OUT') { S.user = null; S.profile = null; S.pid = null; renderAuth(); }
      else if (ev === 'PASSWORD_RECOVERY') { S.user = sess.user; loadAll().then(promptNewPassword); }
      else if (ev === 'SIGNED_IN' && sess && (!S.user || S.user.id !== sess.user.id)) { S.user = sess.user; loadAll(); }
    }, 0);
  });
})();
