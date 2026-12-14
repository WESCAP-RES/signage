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

/** Is this slide allowed to show right now (days of week + time-of-day window)? */
export function scheduleAllows(item, parts) {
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
