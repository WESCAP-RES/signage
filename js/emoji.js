// Emoji as images, so every display shows crisp, identical emoji no matter what the
// device's browser or fonts support (smart TVs often render emoji tiny or blurry).
// Artwork: Twemoji (CC-BY 4.0) bundled in /assets/emoji, with a CDN fallback for rarely used ones.

const BASE = new URL('../assets/emoji/', import.meta.url).href;
const BASE3D = new URL('../assets/emoji3d/', import.meta.url).href;
const CDN = 'https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/';

const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
export const graphemes = (s) => (seg ? Array.from(seg.segment(String(s || '')), (x) => x.segment) : Array.from(String(s || '')));

const escHtml = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Does this single grapheme look like an emoji (and not plain text like (c) or digits)? */
export function isEmoji(g) {
  if (!g) return false;
  const cps = Array.from(g, (c) => c.codePointAt(0));
  if (cps.includes(0xfe0f) || cps.includes(0x200d) || cps.includes(0x20e3)) return true;
  if (cps[0] >= 0x1f1e6 && cps[0] <= 0x1f1ff) return true;       // flags
  const c = cps[0];
  return c >= 0x1f000 || (c >= 0x2600 && c <= 0x27bf) || (c >= 0x231a && c <= 0x23ff) || c === 0x2b50 || c === 0x2b55 || c === 0x2b1b || c === 0x2b1c;
}

/** Twemoji file name (without extension) for an emoji grapheme. */
export function emojiFile(g) {
  const cps = Array.from(g, (c) => c.codePointAt(0));
  const keep = cps.includes(0x200d);
  return cps.filter((c) => keep || c !== 0xfe0f).map((c) => c.toString(16)).join('-');
}

// '3d' = Microsoft Fluent 3D (the Windows 11 look, bundled in /assets/emoji3d); 'flat' = Twemoji.
let style = '3d';
export function setEmojiStyle(s) { style = s === 'flat' ? 'flat' : '3d'; }

function img(g) {
  const f = emojiFile(g);
  const flat = `${BASE}${f}.svg`;
  const cdn = `${CDN}${f}.svg`;
  // Try the chosen style first, then fall back: local flat -> CDN flat -> the emoji character itself (alt text).
  const first = style === '3d' ? `${BASE3D}${f}.png` : flat;
  const rest = style === '3d' ? `${flat}|${cdn}` : cdn;
  return `<img class="emo" src="${first}" data-f="${rest}" alt="${escHtml(g)}" draggable="false" onerror="var i=this,l=(i.dataset.f||'').split('|'),u=l.shift();i.dataset.f=l.join('|');if(u){i.src=u}else{i.onerror=null}">`;
}

/** Escape text for HTML and swap every emoji for an image. Safe to assign to innerHTML. */
export function emo(text) {
  const s = String(text == null ? '' : text);
  if (!s) return '';
  return graphemes(s).map((g) => (isEmoji(g) ? img(g) : escHtml(g))).join('');
}

// ---------- picker library (also decides which files get bundled) ----------
export const EMOJI_GROUPS = [
  ['Holidays & seasons', ['🎄', '🎅', '❄️', '⛄', '🎁', '🕎', '🎃', '👻', '🦇', '🕸️', '🍂', '🍁', '🦃', '🥧', '🎆', '🎇', '🎉', '🎊', '🥂', '🍾', '❤️', '💕', '💝', '🌹', '🍀', '🐣', '🐰', '🌷', '🌸', '🇺🇸', '🎖️', '🕊️', '🪔', '🧧', '🌻', '☀️', '🏖️', '🛠️']],
  ['Reminders & alerts', ['⏰', '📅', '🗓️', '📌', '📍', '⚠️', '🚨', '🔔', '📣', '📢', '🤫', '⛔', '🚫', '✅', '❗', '❓', 'ℹ️', '📝', '📋', '📄', '✉️', '📬', '📦', '🗑️', '♻️', '🚮', '🔍', '🔒', '🔓', '💳', '💵']],
  ['Home & building', ['🏠', '🏢', '🏡', '🔑', '🚪', '🛋️', '🛏️', '🚿', '🛁', '🧺', '🧹', '🧼', '🪴', '🔧', '🔨', '🪜', '💡', '🔌', '🌡️', '🔥', '💧', '🚰', '🚽', '💨', '🥶', '🐜', '🔥']],
  ['People & pets', ['👋', '🙏', '👏', '👍', '😀', '😊', '🥳', '😎', '🤝', '💪', '👨‍👩‍👧‍👦', '🧑‍🔧', '🧑‍💼', '🐕', '🐈', '🐾']],
  ['Weather & nature', ['☀️', '🌤️', '⛅', '☁️', '🌧️', '🌦️', '⛈️', '🌨️', '🌈', '🌙', '🌊', '🌲', '🌳', '🌺', '🍃', '🌫️']],
  ['Fun, food & travel', ['🏊', '🏋️', '🎾', '⚽', '🏀', '🎮', '🎬', '🎵', '🍕', '🍔', '🌮', '🍦', '🍰', '☕', '🥤', '🍉', '🍎', '🚗', '🚲', '🚚', '🚒', '🚑', '✈️', '🅿️', '🚧']],
  ['Symbols', ['✨', '⭐', '💯', '✔️', '➡️', '⬆️', '⬇️', '🔴', '🟢', '🟡', '🔵', '🛠️']],
];

/** Small modal grid; calls onPick(emojiCharacter) when one is chosen. */
export function openEmojiPicker(onPick) {
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.style.zIndex = 120;
  ov.innerHTML = `<div class="modal" style="max-width:560px"><header><h3>Pick an emoji</h3><button class="x" data-close>&times;</button></header>
    <div class="mb" style="max-height:60vh;overflow:auto">${EMOJI_GROUPS.map(([name, list]) => `<h4 style="margin:12px 0 6px;font-size:12px;color:#64748b;text-transform:uppercase;letter-spacing:.06em">${name}</h4>
      <div class="emoji-grid">${[...new Set(list)].map((e) => `<button type="button" data-e="${e}" title="${e}">${emo(e)}</button>`).join('')}</div>`).join('')}
    <p class="muted small" style="margin-top:14px">You can also type or paste any emoji directly into the text box.</p></div></div>`;
  document.body.appendChild(ov);
  ov.addEventListener('click', (e) => {
    const b = e.target.closest('[data-e]');
    if (b) { onPick(b.dataset.e); ov.remove(); return; }
    if (e.target === ov || e.target.closest('[data-close]')) ov.remove();
  });
}
