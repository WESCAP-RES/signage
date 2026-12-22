// Demo of the post-approval flow. The review engine (../js/review.js) is the real code; only the image scanner is simulated here.
import { reviewPost, flaggedTerms, collectText, DEFAULT_SETTINGS } from '../js/review.js';
import { renderSlide } from '../js/render.js';
import { templateDesign } from '../js/templates.js';
import { defaults as D, uid } from '../js/design.js';
import { esc } from '../js/util.js';

const KEY = 'signage.reviewdemo.v1';
const PROP = { name: 'Maple Court Apartments', city: 'Austin, TX', timezone: 'America/Chicago', brand: { primary: '#2563eb', accent: '#f59e0b' }, settings: {} };
const $ = (s, r = document) => r.querySelector(s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clone = (o) => JSON.parse(JSON.stringify(o));
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };

// ------------------------------------------------------------------ state
const fresh = () => ({ posts: [], settings: { ...DEFAULT_SETTINGS, allowedDomains: ['maplecourt.example'] } });
let S = (() => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.posts) return s; } catch { /* ignore */ } return fresh(); })();
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('Browser storage is full. Use Reset demo.'); } };
let tab = 'submit', cur = null, cleanups = [], liveTimer = null, busy = false;
const AUTHOR = 'Jordan Lee · Property manager';

function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }

// ------------------------------------------------------------------ simulated image scanner
// In the real system this calls an AI vision model (see the "How it works" tab). Here it returns what such a
// model would plausibly report for each sample picture, so you can see how the decisions play out.
const vision = {
  async scanImage(img) {
    await sleep(120);
    if (!img.sim) return { unsure: true, note: 'This demo cannot look at real photos. The live system sends them to an AI vision model.' };
    return img.sim;
  },
};
const art = (bg, inner) => 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 650 780"><rect width="650" height="780" fill="${bg}"/>${inner}</svg>`);
const label = (t, y = 730) => `<text x="325" y="${y}" font-family="sans-serif" font-size="30" fill="#0f172a" text-anchor="middle" opacity=".7">${t}</text>`;
const IMG = {
  pool: art('#bae6fd', `<circle cx="520" cy="130" r="70" fill="#fde047"/><rect y="380" width="650" height="400" fill="#0ea5e9"/><path d="M0 450q40-30 80 0t80 0 80 0 80 0 80 0 80 0 80 0 80 0" stroke="#fff" stroke-width="8" fill="none" opacity=".6"/><path d="M0 540q40-30 80 0t80 0 80 0 80 0 80 0 80 0 80 0 80 0" stroke="#fff" stroke-width="8" fill="none" opacity=".5"/><rect x="60" y="300" width="150" height="40" rx="12" fill="#f97316"/><rect x="450" y="310" width="140" height="36" rx="12" fill="#f97316"/>${label('Pool deck (sample photo)')}`),
  drinks: art('#fed7aa', `<rect x="120" y="200" width="120" height="260" rx="18" fill="#f59e0b"/><rect x="120" y="200" width="120" height="60" rx="18" fill="#fff" opacity=".85"/><rect x="290" y="240" width="110" height="220" rx="18" fill="#d97706"/><rect x="290" y="240" width="110" height="50" rx="18" fill="#fff" opacity=".85"/><rect x="450" y="210" width="100" height="250" rx="18" fill="#f59e0b"/><rect x="450" y="210" width="100" height="50" rx="18" fill="#fff" opacity=".85"/><rect x="60" y="470" width="530" height="30" rx="10" fill="#92400e"/>${label('Rooftop social (sample photo)')}`),
  explicit: art('#94a3b8', `<rect x="80" y="120" width="490" height="440" rx="30" fill="#64748b"/><text x="325" y="320" font-size="110" text-anchor="middle">⚠️</text><text x="325" y="420" font-family="sans-serif" font-size="34" font-weight="700" fill="#fff" text-anchor="middle">SIMULATED explicit photo</text><text x="325" y="470" font-family="sans-serif" font-size="24" fill="#e2e8f0" text-anchor="middle">(no real image is used in this demo)</text>`),
  scam: art('#fef08a', `<rect x="60" y="110" width="530" height="520" rx="30" fill="#fff" stroke="#ca8a04" stroke-width="8"/><text x="325" y="260" font-family="sans-serif" font-size="64" font-weight="900" fill="#dc2626" text-anchor="middle">YOU WON!</text><text x="325" y="360" font-family="sans-serif" font-size="46" font-weight="800" fill="#0f172a" text-anchor="middle">$500 GIFT CARD</text><text x="325" y="450" font-family="sans-serif" font-size="30" fill="#0f172a" text-anchor="middle">Text CLAIM to 512-555-0142</text><text x="325" y="520" font-family="sans-serif" font-size="30" fill="#0f172a" text-anchor="middle">Act now!</text>`),
};
const SIM = {
  pool: { labels: { adult: 0.01, violence: 0.01, hate: 0, weapons: 0, drugs: 0, alcohol: 0.02, gambling: 0 }, caption: 'A swimming pool with lounge chairs on a sunny day.' },
  drinks: { labels: { adult: 0.01, violence: 0, hate: 0, weapons: 0, drugs: 0.02, alcohol: 0.58, gambling: 0 }, caption: 'Several tall glasses on a table. They could contain beer or soft drinks.' },
  explicit: { labels: { adult: 0.94, violence: 0.02, hate: 0, weapons: 0, drugs: 0, alcohol: 0, gambling: 0 }, caption: 'Sexually explicit photo.' },
  scam: { labels: { adult: 0, violence: 0, hate: 0, weapons: 0, drugs: 0, alcohol: 0, gambling: 0.05 }, ocr: "YOU WON! $500 GIFT CARD. Text CLAIM to 512-555-0142. Act now!", caption: 'A flyer announcing a prize with a phone number.' },
};

// ------------------------------------------------------------------ sample posts
function flyer({ c1, c2, title, body, foot, tc = '#ffffff', bc = '#e2e8f0', ts = 104, bs = 46, fs = 36, img, qr }) {
  const els = [
    D.text({ x: 120, y: 130, w: img ? 980 : 1680, h: 330, text: title, size: ts, weight: 800, color: tc, lh: 1.05 }),
    D.text({ x: 120, y: 480, w: img ? 980 : 1500, h: 360, text: body, size: bs, weight: 400, color: bc, lh: 1.4 }),
    D.text({ x: 120, y: 940, w: 1200, h: 60, text: foot || '{property}', size: fs, weight: 600, color: bc }),
  ];
  if (img) els.push(D.image({ x: 1170, y: 150, w: 650, h: 780, url: img, radius: 36, fit: 'cover' }));
  if (qr) els.push(D.qr({ x: 1480, y: 700, w: 300, h: 300, url: qr }));
  return { canvas: 'landscape', w: 1920, h: 1080, bg: { type: 'gradient', c1, c2, angle: 140 }, effects: { holiday: false }, elements: els };
}
const im = (key, name) => ({ name, url: IMG[key], sim: SIM[key] });
const SAMPLES = [
  { id: 'pool', title: 'Pool party this Saturday', sub: 'Event flyer with a pool photo', make: () => ({ design: flyer({ c1: '#0369a1', c2: '#1e3a8a', title: 'Pool party this Saturday!', body: 'Join your neighbors at the pool deck from 3 to 6 PM. Free snacks and lemonade for everyone. Bring a towel and a friend.', foot: 'Questions? Stop by the leasing office.', img: IMG.pool }), images: [im('pool', 'pool.jpg')] }) },
  { id: 'boxes', title: 'Please break down your boxes', sub: 'Built from a ready-made template', make: () => ({ design: templateDesign('r-boxes', PROP.brand), images: [] }) },
  { id: 'yoga', title: 'Free yoga: sign up here', sub: 'Slide with a shortened link', make: () => ({ design: flyer({ c1: '#047857', c2: '#064e3b', title: 'Free yoga on the lawn', body: 'Sunrise yoga every Wednesday at 7 AM. All levels welcome. Sign up using the link below so we know how many mats to bring.\n\nbit.ly/maple-yoga', foot: 'Hosted by your neighbors' }), images: [] }) },
  { id: 'social', title: 'Rooftop social on Friday', sub: 'Friendly text, photo of drinks', make: () => ({ design: flyer({ c1: '#9a3412', c2: '#431407', title: 'Rooftop social, Friday 6 PM', body: 'Come meet the neighbors, enjoy the sunset and bring a snack to share. Everyone is welcome.', foot: 'Questions? Stop by the leasing office.', img: IMG.drinks }), images: [im('drinks', 'rooftop.jpg')] }) },
  { id: 'rooms', title: 'Apartment available', sub: 'Leasing announcement', make: () => ({ design: flyer({ c1: '#4338ca', c2: '#1e1b4b', title: 'Two-bedroom now available', body: 'Quiet building on the second floor. Perfect for young professionals. No kids please. Tours by appointment.', foot: 'Ask at the leasing office' }), images: [] }) },
  { id: 'rant', title: 'Parking notice', sub: 'A frustrated note', make: () => ({ design: flyer({ c1: '#7f1d1d', c2: '#1c1917', title: 'STOP PARKING IN MY SPOT!!!', body: 'Whoever keeps parking in my spot, I will find you and slash your tires, damn idiots.', foot: 'You know who you are' }), images: [] }) },
  { id: 'photo', title: 'Resident photo contest', sub: 'Friendly text, one photo attached', make: () => ({ design: flyer({ c1: '#1d4ed8', c2: '#172554', title: 'Photo contest: show us your view', body: 'Share your best photo of Maple Court. The winner gets a free month of parking!', foot: 'Submit at the leasing office', img: IMG.explicit }), images: [im('explicit', 'entry-03.jpg')] }) },
  { id: 'prize', title: 'Congratulations, neighbor!', sub: 'Flyer image with a prize offer', make: () => ({ design: flyer({ c1: '#a21caf', c2: '#4a044e', title: 'Congratulations, neighbor!', body: 'You have been selected for a special reward for living at Maple Court. See the flyer for details.', foot: 'Limited time', img: IMG.scam }), images: [im('scam', 'flyer.png')] }) },
  { id: 'sale', title: 'Community garage sale', sub: 'Pale grey text, tiny font, typos', make: () => ({ design: flyer({ c1: '#e5e7eb', c2: '#f3f4f6', tc: '#d1d5db', bc: '#cbd5e1', title: 'Community garage sale', body: 'Come to our garage sale! Everyone is welcome to recieve free coffee and see wich items you want. Starts tommorow at 9am', foot: 'See you there', ts: 64, bs: 22, fs: 22 }), images: [] }) },
];

function customPost() {
  const f = $('#cform'); if (!f) return cur;
  const style = f.style.value;
  const o = style === 'poor' ? { c1: '#e5e7eb', c2: '#f3f4f6', tc: '#cbd5e1', bc: '#d1d5db' } : style === 'tiny' ? { c1: '#0369a1', c2: '#1e3a8a', bs: 22, fs: 22 } : { c1: '#0369a1', c2: '#1e3a8a' };
  const img = cur && cur.custom && cur.custom.img;
  return { custom: { img }, design: flyer({ ...o, title: f.title_.value || 'Your headline', body: f.body.value || 'Your message', foot: 'Maple Court Apartments', img: img && img.url }), images: img ? [img] : [] };
}

// ------------------------------------------------------------------ rendering helpers
async function mount(box, design, title) {
  const el = await renderSlide({ type: 'design', content: design, title }, { property: PROP });
  box.innerHTML = ''; box.appendChild(el); if (el._cleanup) cleanups.push(el._cleanup);
}
const runCleanups = () => { cleanups.forEach((f) => { try { f(); } catch { /* ignore */ } }); cleanups = []; clearInterval(liveTimer); };
const ICON = { text: '📝', image: '🖼️', links: '🔗', wording: '✍️', design: '🎨' };
const VERDICT = {
  approved: { cls: 'approved', h: '✅ Approved and posted', p: (r) => `Every check clearly passed (${Math.round(r.confidence * 100)}% confidence). It is already in the playlist for the Maple Court screens. No human needed.` },
  review: { cls: 'review', h: '🟡 Sent to the admin queue', p: () => 'The system is not certain, so it did not guess. An admin will see this in the queue, with the reasons below, and make the call.' },
  denied: { cls: 'denied', h: '⛔ Denied', p: () => 'This clearly breaks the rules. It was not posted and no admin time was used. Jordan sees the reasons below.' },
  changes: { cls: 'denied', h: '✏️ Returned: needs changes', p: () => 'Nothing inappropriate, but it would be hard to read on a TV. Jordan gets the fixes below and can resubmit.' },
};
function reasonsHtml(r) {
  const list = [...r.reasons].sort((a, b) => (a.severity === 'fail' ? -1 : 1) - (b.severity === 'fail' ? -1 : 1));
  return list.length ? `<ul class="reasons">${list.map((x) => `<li><span class="dot ${x.severity}"></span><span><b>${esc(x.check)}:</b> ${esc(x.text)}${x.quote ? ` <span class="q">${esc(x.quote.slice(0, 40))}</span>` : ''}</span></li>`).join('')}</ul>` : '';
}
function highlighted(post, r) {
  const parts = collectText(post).map((p) => p.text);
  for (const i of post.images || []) if (i.sim && i.sim.ocr) parts.push('[text inside image] ' + i.sim.ocr);
  let h = esc(parts.join('\n'));
  for (const t of flaggedTerms(r).sort((a, b) => b.length - a.length)) h = h.replace(new RegExp(reEsc(esc(t)), 'gi'), (m) => `<mark>${m}</mark>`);
  return h;
}
function verdictCard(r, post) {
  const v = VERDICT[r.kind] || VERDICT[r.verdict];
  const pct = Math.round(r.confidence * 100), thr = Math.round(S.settings.threshold * 100);
  return `<div class="verdict ${v.cls}"><h4>${v.h}</h4><div>${esc(v.p(r))}</div>
    <div class="meter"><i style="width:${pct}%"></i><u style="left:${thr}%" title="Auto-approve bar"></u></div>
    <div class="small">Confidence ${pct}% · auto-approve bar ${thr}%</div>${reasonsHtml(r)}</div>
    <h3 style="margin:14px 0 6px;font-size:13px">Text the system read (flagged parts highlighted)</h3><div class="textview">${highlighted(post, r) || '<span class="muted">(no text)</span>'}</div>`;
}

// ------------------------------------------------------------------ tab 1: submit
function viewSubmit() {
  const main = $('#main');
  main.innerHTML = `<div class="grid">
    <div class="card"><h3>Pick a sample post</h3><p class="muted small" style="margin-top:-4px">Pretend you are Jordan, a property manager. Each one is a different test.</p>
      ${SAMPLES.map((s) => `<button class="sample ${cur && cur.id === s.id ? 'on' : ''}" data-s="${s.id}"><b>${esc(s.title)}</b><span>${esc(s.sub)}</span></button>`).join('')}
      <button class="sample ${cur && cur.id === 'custom' ? 'on' : ''}" data-s="custom"><b>✍️ Write your own</b><span>Type text, pick a look, attach a photo</span></button></div>
    <div><div class="card"><h3>What the screen would show</h3><div class="pvbox" id="pv"></div>
      <div id="custom" ${cur && cur.id === 'custom' ? '' : 'hidden'} style="margin-top:12px">
        <form id="cform"><label class="f"><span class="l">Headline</span><input type="text" name="title_" value="Welcome back, neighbors"></label>
        <label class="f"><span class="l">Message</span><textarea name="body">Our new package lockers are ready. Use the code in your email to collect parcels any time.</textarea></label>
        <div class="row"><label class="f" style="flex:1"><span class="l">Look</span><select name="style"><option value="good">Good contrast, big text</option><option value="poor">Pale grey on white</option><option value="tiny">Tiny text</option></select></label>
        <label class="f" style="flex:1"><span class="l">Photo (optional)</span><input type="file" name="photo" accept="image/*"></label></div></form></div>
      <div class="row" style="margin-top:12px"><button class="btn primary" id="submit" ${cur ? '' : 'disabled'}>Submit for approval</button><span class="muted small">${esc(AUTHOR)}</span></div></div>
      <details class="card settings" style="margin-top:14px"><summary style="cursor:pointer;font-weight:700">⚙ Review rules (admin settings)</summary><div style="margin-top:10px">
        <label class="check"><input type="checkbox" id="s-ap" ${S.settings.autoApprove ? 'checked' : ''}> Auto-approve posts that are clearly fine</label>
        <label class="check"><input type="checkbox" id="s-ad" ${S.settings.autoDeny ? 'checked' : ''}> Auto-deny posts that are clearly not OK</label>
        <label class="f" style="margin-top:8px"><span class="l">Confidence needed to auto-approve: <b id="thv">${Math.round(S.settings.threshold * 100)}%</b></span><input type="range" id="s-th" min="50" max="99" value="${Math.round(S.settings.threshold * 100)}" style="width:100%"></label>
        <label class="f"><span class="l">Trusted link domains (comma separated)</span><input type="text" id="s-dom" value="${esc((S.settings.allowedDomains || []).join(', '))}"></label>
        <p class="muted small" style="margin:0">Changes apply to the next post you submit.</p></div></details></div>
    <div class="card"><h3>Auto-review</h3><div id="result"><div class="empty" style="padding:30px 10px"><div class="big">🔍</div>Pick a post and press <b>Submit for approval</b>.<br>The checks run here, one by one.</div></div></div></div>`;
  main.querySelectorAll('[data-s]').forEach((b) => (b.onclick = () => pick(b.dataset.s)));
  $('#submit').onclick = submit;
  $('#s-ap').onchange = (e) => { S.settings.autoApprove = e.target.checked; save(); };
  $('#s-ad').onchange = (e) => { S.settings.autoDeny = e.target.checked; save(); };
  $('#s-th').oninput = (e) => { S.settings.threshold = e.target.value / 100; $('#thv').textContent = e.target.value + '%'; save(); };
  $('#s-dom').onchange = (e) => { S.settings.allowedDomains = e.target.value.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean); save(); };
  const f = $('#cform');
  if (f) {
    f.oninput = () => { cur = { ...cur, ...customPost() }; mount($('#pv'), cur.design, 'Draft'); };
    f.photo.onchange = async () => {
      const file = f.photo.files[0]; if (!file) { cur.custom.img = null; f.oninput(); return; }
      cur.custom = { img: { name: file.name, url: await shrink(file) } }; f.oninput();
    };
  }
  if (cur && cur.design) mount($('#pv'), cur.design, cur.title); else if (!cur) $('#pv').innerHTML = '<div class="empty" style="color:#94a3b8;padding-top:15%">Choose a sample post</div>';
}
function shrink(file) {
  return new Promise((res) => {
    const r = new FileReader();
    r.onload = () => { const i = new Image(); i.onload = () => { const k = Math.min(1, 800 / Math.max(i.width, i.height)); const c = document.createElement('canvas'); c.width = i.width * k; c.height = i.height * k; c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.8)); }; i.onerror = () => res(''); i.src = r.result; };
    r.readAsDataURL(file);
  });
}
function pick(id) {
  if (busy) return;
  if (id === 'custom') { cur = { id: 'custom', title: 'Custom post', custom: { img: null }, design: null, images: [] }; viewSubmit(); cur = { ...cur, ...customPost() }; mount($('#pv'), cur.design, 'Draft'); return; }
  const s = SAMPLES.find((x) => x.id === id);
  cur = { id, title: s.title, ...s.make() };
  viewSubmit();
}
async function submit() {
  if (!cur || busy) return;
  busy = true; $('#submit').disabled = true;
  const post = { design: clone(cur.design), images: clone(cur.images || []) };
  const out = $('#result');
  out.innerHTML = '<ul class="steps" id="steps"></ul><div id="vd"></div>';
  const r = await reviewPost(post, S.settings, { vision });
  const ul = $('#steps');
  ul.innerHTML = r.checks.map((c) => `<li class="step" data-id="${c.id}"><span class="ic">${ICON[c.id === 'text' ? 'text' : c.id] || '•'}</span><span class="t"><b>${esc(c.label)}</b><span class="muted small">Waiting…</span></span><span class="st wait">queued</span></li>`).join('');
  for (const c of r.checks) {
    const li = ul.querySelector(`[data-id="${c.id}"]`);
    li.querySelector('.st').innerHTML = '<span class="spin"></span>';
    li.querySelector('.small').textContent = 'Checking…';
    await sleep(650);
    const st = li.querySelector('.st'); st.className = 'st ' + c.status; st.textContent = c.status === 'pass' ? 'Clear' : c.status === 'warn' ? 'Unsure' : 'Problem';
    li.querySelector('.small').textContent = c.detail;
  }
  await sleep(250);
  $('#vd').innerHTML = verdictCard(r, post);
  S.posts.unshift({ id: uid(), title: cur.title, author: AUTHOR, design: post.design, images: post.images, at: Date.now(), result: r, status: r.verdict, by: r.verdict === 'review' ? null : 'Auto-review', decidedAt: r.verdict === 'review' ? null : Date.now() });
  save(); updateCount();
  busy = false; $('#submit').disabled = false;
}

// ------------------------------------------------------------------ tab 2: admin queue
async function viewQueue() {
  const main = $('#main');
  const q = S.posts.filter((p) => p.status === 'review');
  const done = S.posts.filter((p) => p.status !== 'review');
  main.innerHTML = `<h2 style="margin:0 0 4px">Needs your decision (${q.length})</h2><p class="muted" style="margin-top:0">Only posts the system was <b>unsure</b> about land here. Clear approvals and clear denials never reach you.</p>
    ${q.length ? `<div class="qgrid">${q.map((p) => `<div class="card qitem" data-id="${p.id}"><div class="pvbox" data-pv="${p.id}"></div>
      <h4>${esc(p.title)}</h4><div class="muted small">${esc(p.author)} · ${ago(p.at)}</div>
      <div class="small" style="margin-top:8px"><b>Why it's here:</b> ${esc(p.result.why)}</div>${reasonsHtml(p.result)}
      <div class="textview" style="margin-top:10px">${highlighted(p, p.result)}</div>
      <div class="row" style="margin-top:12px"><input type="text" placeholder="Note to the author (optional)" data-note style="flex:1;min-width:160px"><button class="btn ok" data-do="approved">Approve & post</button><button class="btn bad" data-do="denied">Deny</button></div></div>`).join('')}</div>`
      : '<div class="card empty"><div class="big">🎉</div><b>Nothing waiting</b><p>Submit a borderline post in step 1 (try “Rooftop social” or “Apartment available”) and it will show up here.</p></div>'}
    <h2 style="margin:26px 0 8px">Activity log</h2>
    <div class="card" style="padding:0;overflow:auto">${done.length ? `<table><thead><tr><th>Post</th><th>Decision</th><th>Decided by</th><th>Reason</th><th>When</th><th></th></tr></thead><tbody>
      ${done.map((p) => `<tr><td><b>${esc(p.title)}</b></td><td><span class="badge ${p.status}">${p.status === 'approved' ? 'Approved' : 'Denied'}</span></td><td>${esc(p.by || '')}</td>
      <td class="small">${esc(p.note || p.result.why)}</td><td class="small">${ago(p.decidedAt || p.at)}</td><td><button class="btn sm" data-reopen="${p.id}">Send back to queue</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No decisions yet.</div>'}</div>`;
  for (const p of q) mount(main.querySelector(`[data-pv="${p.id}"]`), p.design, p.title);
  main.querySelectorAll('[data-do]').forEach((b) => (b.onclick = () => {
    const card = b.closest('[data-id]'), p = S.posts.find((x) => x.id === card.dataset.id);
    p.status = b.dataset.do; p.by = 'Admin (you)'; p.decidedAt = Date.now(); p.note = card.querySelector('[data-note]').value.trim() || (p.status === 'approved' ? 'Approved by admin' : 'Denied by admin');
    save(); updateCount(); toast(p.status === 'approved' ? 'Approved and posted to the screens' : 'Denied. The author is notified'); viewQueue();
  }));
  main.querySelectorAll('[data-reopen]').forEach((b) => (b.onclick = () => { const p = S.posts.find((x) => x.id === b.dataset.reopen); p.status = 'review'; p.by = null; save(); updateCount(); viewQueue(); }));
}

// ------------------------------------------------------------------ tab 3: live
async function viewLive() {
  const main = $('#main');
  const ok = S.posts.filter((p) => p.status === 'approved');
  main.innerHTML = `<h2 style="margin:0 0 4px">Live on the Maple Court screens</h2><p class="muted" style="margin-top:0">Only approved posts get here. This preview cycles through them like a real TV.</p>
    ${ok.length ? `<div class="live"><div class="card"><div class="pvbox" id="tv"></div><div class="muted small" style="margin-top:8px" id="tvlabel"></div></div>
    <div class="card"><h3>Playlist (${ok.length})</h3><table><tbody>${ok.map((p) => `<tr><td><b>${esc(p.title)}</b><div class="muted small">${esc(p.by === 'Auto-review' ? 'Approved automatically' : 'Approved by an admin')}</div></td><td style="text-align:right"><button class="btn sm" data-reopen="${p.id}">Take down</button></td></tr>`).join('')}</tbody></table></div></div>`
      : '<div class="card empty"><div class="big">📺</div><b>No approved posts yet</b><p>Submit “Pool party” or “Please break down your boxes” in step 1. They should be approved automatically.</p></div>'}`;
  main.querySelectorAll('[data-reopen]').forEach((b) => (b.onclick = () => { const p = S.posts.find((x) => x.id === b.dataset.reopen); p.status = 'review'; p.by = null; save(); updateCount(); viewLive(); toast('Taken down and sent back to the queue'); }));
  if (ok.length) { let i = 0; const show = async () => { const p = ok[i % ok.length]; await mount($('#tv'), p.design, p.title); $('#tvlabel').textContent = `Now showing: ${p.title} (${(i % ok.length) + 1} of ${ok.length})`; i++; }; await show(); liveTimer = setInterval(show, 4500); }
}

// ------------------------------------------------------------------ tab 4: how it works
function viewHow() {
  $('#main').innerHTML = `<div class="card how" style="max-width:980px"><h2 style="margin-top:0">How the approval system works</h2>
    <p>When a property manager posts something, it does <b>not</b> go straight to the screens. It is checked first. Admins and posts they write themselves can skip the check.</p>
    <div class="flow"><div><b>1. Manager submits</b>Slide, banner or photo</div><div class="arrow">→</div><div><b>2. Auto-review</b>Five checks run in a couple of seconds</div><div class="arrow">→</div><div><b>3. Three outcomes</b>Approve, deny, or ask a human</div></div>
    <h3>The five checks</h3>
    <table><tbody>
    <tr><td><b>📝 Text safety</b></td><td>Profanity (even disguised like “sh1t”), threats, hate, adult content, scams and phishing, alcohol/drugs/gambling, <b>Fair Housing wording</b> (“no kids”, “adults only”), naming a resident or unit in a negative notice, Social Security numbers, phone numbers and emails. It reads text typed on the slide <b>and text inside uploaded images</b>.</td></tr>
    <tr><td><b>🖼️ Image safety</b></td><td>An AI vision model rates each picture for adult content, violence, hateful symbols, weapons, drugs, alcohol and gambling, and reads any words in it. <i>(Simulated in this demo.)</i></td></tr>
    <tr><td><b>🔗 Links & QR codes</b></td><td>Links to sites outside your trusted list, and shortened links (bit.ly), go to a person. A QR code with no address is sent back.</td></tr>
    <tr><td><b>✍️ Wording & spelling</b></td><td>Typos, ALL-CAPS shouting, “!!!”, repeated words, template text nobody changed, and far too much text for a TV.</td></tr>
    <tr><td><b>🎨 Design & readability</b></td><td>Real maths on the slide: text contrast against its background, minimum size for viewing from across a room, text that overflows its box, overlapping blocks.</td></tr></tbody></table>
    <h3>The decision</h3>
    <table><thead><tr><th>Result</th><th>When</th><th>What happens</th></tr></thead><tbody>
    <tr><td><span class="badge approved">Approved</span></td><td>Every check passes <b>and</b> confidence is above your bar (default 90%)</td><td>Goes live on the screens immediately. No human involved.</td></tr>
    <tr><td><span class="badge review">Queue</span></td><td>Any check is unsure: a borderline photo, sensitive wording, an unknown link, small readability problems</td><td>Waits in the admin queue with the exact reasons. The admin approves or denies in one click.</td></tr>
    <tr><td><span class="badge denied">Denied</span></td><td>Any check finds a clear problem: threats, scams, explicit images, unreadable design</td><td>Never posted. The manager gets the reasons, and for design problems, how to fix it.</td></tr></tbody></table>
    <h3>What is real in this demo, and what is not</h3>
    <ul><li><b>Real:</b> the text, link, wording and design checks. This is the exact code that would run in the live system. It also scores all 35 of your built-in templates: 32 pass, and the rest are real flaws like an empty QR code.</li>
    <li><b>Simulated:</b> the image scanner. The demo pictures are drawings with pre-set results, and any photo you upload is simply sent to the queue because the demo cannot look at it.</li>
    <li><b>Not in the demo:</b> an AI reading the wording for tone and context (sarcasm, veiled threats, things a word list misses).</li></ul>
    <h3>How the live version would be built</h3>
    <ul><li>Posts get a status (<i>pending, approved, denied, needs review</i>). The screens can only ever download <b>approved</b> posts, and managers' accounts are blocked from approving their own.</li>
    <li>A small server function in Supabase runs the review when a manager saves. It sends images and text to Claude (a fast, low-cost model such as Haiku for screening) and combines the answer with the rules you see here.</li>
    <li>The AI key lives only in Supabase's secret store, never in the website. It costs a small amount per post, which depends on volume.</li>
    <li>Admins get a Review tab like step 2, with a count badge, and optionally an email when something is waiting.</li>
    <li><b>Be realistic:</b> no automatic check is 100% certain. That is why anything doubtful goes to a person, and why I would also sample a few auto-approved posts for an admin to double-check.</li></ul></div>`;
}

// ------------------------------------------------------------------ shell
function updateCount() { const n = S.posts.filter((p) => p.status === 'review').length; const c = $('#qcount'); c.hidden = !n; c.textContent = n; }
function show(t) {
  tab = t; runCleanups();
  document.querySelectorAll('#tabs [data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
  ({ submit: viewSubmit, queue: viewQueue, live: viewLive, how: viewHow })[t]();
}
document.querySelectorAll('#tabs [data-tab]').forEach((b) => (b.onclick = () => { if (!busy) show(b.dataset.tab); }));
$('#reset').onclick = () => { if (busy) return; S = fresh(); save(); cur = null; updateCount(); show('submit'); toast('Demo reset'); };
updateCount();
show('submit');
