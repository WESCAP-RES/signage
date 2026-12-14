// Small shared helpers (no dependencies).

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function safeTz(tz) {
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return undefined; }
}

/** Calendar parts of `date` as seen in time zone `tz`. */
export function zonedParts(date, tz) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz(tz), hourCycle: 'h23', weekday: 'short',
    year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  });
  const o = {};
  for (const p of f.formatToParts(date)) o[p.type] = p.value;
  return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second, dow: DOW.indexOf(o.weekday) };
}

export const formatTime = (date, tz) =>
  date.toLocaleTimeString('en-US', { timeZone: safeTz(tz), hour: 'numeric', minute: '2-digit' });

export const formatDate = (date, tz) =>
  date.toLocaleDateString('en-US', { timeZone: safeTz(tz), weekday: 'long', month: 'long', day: 'numeric' });

export const weekdayShort = (date, tz) =>
  date.toLocaleDateString('en-US', { timeZone: safeTz(tz), weekday: 'short' });

const toMin = (t) => { const [h, m] = String(t).split(':'); return (+h) * 60 + (+m || 0); };

/** Monthly / yearly repeat window (see recur.js). `parts` = calendar parts in the property's time zone. */
export function recurAllows(item, parts) {
  if (!item.recur_type || !item.recur_from || !item.recur_to) return true;
  if (item.recur_type === 'monthly') {
    const dim = new Date(Date.UTC(parts.y, parts.m, 0)).getUTCDate();   // days in this month
    const f = Math.min(item.recur_from, dim), t = Math.min(item.recur_to, dim);
    return f <= t ? parts.d >= f && parts.d <= t : parts.d >= f || parts.d <= t;
  }
  const v = parts.m * 100 + parts.d;
  return item.recur_from <= item.recur_to ? v >= item.recur_from && v <= item.recur_to : v >= item.recur_from || v <= item.recur_to;
}

/** Is this slide allowed to show right now (repeat window + days of week + time-of-day window)? */
export function scheduleAllows(item, parts) {
  if (!recurAllows(item, parts)) return false;
  if (item.days && item.days.length && !item.days.includes(parts.dow)) return false;
  if (item.start_time || item.end_time) {
    const now = parts.h * 60 + parts.mi;
    const a = item.start_time ? toMin(item.start_time) : 0;
    const b = item.end_time ? toMin(item.end_time) : 24 * 60;
    if (a <= b) return now >= a && now < b;
    return now >= a || now < b; // overnight window
  }
  return true;
}
