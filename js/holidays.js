// Holiday detection for automatic seasonal themes (US holidays).

const dayNum = (y, m, d) => Math.floor(Date.UTC(y, m, d) / 86400000);

const nth = (y, m, wd, n) => {               // nth weekday of month -> day of month
  const first = new Date(Date.UTC(y, m, 1)).getUTCDay();
  return 1 + ((wd - first + 7) % 7) + (n - 1) * 7;
};
const last = (y, m, wd) => {                 // last weekday of month -> day of month
  const end = new Date(Date.UTC(y, m + 1, 0));
  return end.getUTCDate() - ((end.getUTCDay() - wd + 7) % 7);
};
const easter = (y) => {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return [y, month - 1, day];
};

export const HOLIDAYS = [
  { key: 'newyear',      name: "New Year's",      greeting: 'Happy New Year!',        emoji: '🎉', colors: ['#111827', '#7c3aed'], particles: ['🎉', '✨', '🥂'], before: 5, after: 1, date: (y) => [y, 0, 1] },
  { key: 'mlk',          name: 'MLK Day',         greeting: 'Martin Luther King Jr. Day', emoji: '🕊️', colors: ['#1e3a8a', '#0f172a'], particles: [], before: 0, after: 0, date: (y) => [y, 0, nth(y, 0, 1, 3)] },
  { key: 'valentines',   name: "Valentine's Day", greeting: "Happy Valentine's Day!", emoji: '💝', colors: ['#be123c', '#f472b6'], particles: ['❤️', '💕'], before: 7, after: 0, date: (y) => [y, 1, 14] },
  { key: 'stpatrick',    name: "St. Patrick's Day", greeting: "Happy St. Patrick's Day!", emoji: '🍀', colors: ['#14532d', '#16a34a'], particles: ['🍀'], before: 5, after: 0, date: (y) => [y, 2, 17] },
  { key: 'easter',       name: 'Easter',          greeting: 'Happy Easter!',          emoji: '🐣', colors: ['#7c3aed', '#fbbf24'], particles: ['🐣', '🌷'], before: 5, after: 0, date: easter },
  { key: 'mothersday',   name: "Mother's Day",    greeting: "Happy Mother's Day!",    emoji: '💐', colors: ['#be185d', '#f9a8d4'], particles: ['🌸'], before: 3, after: 0, date: (y) => [y, 4, nth(y, 4, 0, 2)] },
  { key: 'memorial',     name: 'Memorial Day',    greeting: 'Honoring Those Who Served', emoji: '🇺🇸', colors: ['#1e3a8a', '#b91c1c'], particles: [], before: 3, after: 0, date: (y) => [y, 4, last(y, 4, 1)] },
  { key: 'fathersday',   name: "Father's Day",    greeting: "Happy Father's Day!",    emoji: '👔', colors: ['#1e3a8a', '#0ea5e9'], particles: [], before: 3, after: 0, date: (y) => [y, 5, nth(y, 5, 0, 3)] },
  { key: 'juneteenth',   name: 'Juneteenth',      greeting: 'Happy Juneteenth',       emoji: '✊', colors: ['#7f1d1d', '#15803d'], particles: [], before: 0, after: 0, date: (y) => [y, 5, 19] },
  { key: 'independence', name: 'Independence Day', greeting: 'Happy 4th of July!',    emoji: '🎆', colors: ['#1e3a8a', '#b91c1c'], particles: ['🎆', '⭐'], before: 5, after: 0, date: (y) => [y, 6, 4] },
  { key: 'labor',        name: 'Labor Day',       greeting: 'Happy Labor Day!',       emoji: '🛠️', colors: ['#1e40af', '#f59e0b'], particles: [], before: 3, after: 0, date: (y) => [y, 8, nth(y, 8, 1, 1)] },
  { key: 'halloween',    name: 'Halloween',       greeting: 'Happy Halloween!',       emoji: '🎃', colors: ['#1c1917', '#ea580c'], particles: ['🎃', '🦇', '👻'], before: 12, after: 0, date: (y) => [y, 9, 31] },
  { key: 'veterans',     name: 'Veterans Day',    greeting: 'Thank You, Veterans',    emoji: '🇺🇸', colors: ['#1e3a8a', '#b91c1c'], particles: [], before: 0, after: 0, date: (y) => [y, 10, 11] },
  { key: 'thanksgiving', name: 'Thanksgiving',    greeting: 'Happy Thanksgiving!',    emoji: '🦃', colors: ['#7c2d12', '#d97706'], particles: ['🍂', '🍁'], before: 7, after: 0, date: (y) => [y, 10, nth(y, 10, 4, 4)] },
  { key: 'christmas',    name: 'Christmas',       greeting: 'Happy Holidays!',        emoji: '🎄', colors: ['#14532d', '#b91c1c'], particles: ['❄️', '✨'], before: 24, after: 1, date: (y) => [y, 11, 25] },
];

// ---------- per-property customisation ---------------------------------
// settings.holidays = {
//   enabled, effects, greeting_slide, greeting_seconds,
//   overrides: { <key>: { enabled, greeting, subtitle, emoji, colors, particles, density, before, after } },
//   custom:    [ { key, name, month, day, before, after, greeting, subtitle, emoji, colors, particles, density, enabled } ]
// }

const OVERRIDABLE = ['name', 'greeting', 'subtitle', 'emoji', 'colors', 'particles', 'density', 'before', 'after'];

export function holidayConfig(settings) {
  const s = settings || {};
  const h = s.holidays || {};
  return {
    enabled: h.enabled !== undefined ? h.enabled : s.holiday_themes !== false,
    effects: h.effects !== false,
    greeting_slide: h.greeting_slide !== false,
    greeting_seconds: h.greeting_seconds || 8,
    overrides: h.overrides || {},
    custom: h.custom || [],
  };
}

/** Built-in + custom holidays with the property's edits applied. */
export function holidayList(cfg) {
  const ov = (cfg && cfg.overrides) || {};
  const base = HOLIDAYS.map((h) => {
    const o = ov[h.key] || {};
    const merged = { ...h, builtin: true, edited: false, enabled: o.enabled !== false };
    for (const k of OVERRIDABLE) if (o[k] !== undefined) { merged[k] = o[k]; merged.edited = true; }
    return merged;
  });
  const custom = ((cfg && cfg.custom) || []).map((c) => ({
    density: 'normal', particles: [], before: 0, after: 0, colors: ['#1e3a8a', '#7c3aed'], emoji: '🎉', ...c,
    builtin: false, enabled: c.enabled !== false, date: (y) => [y, (c.month || 1) - 1, c.day || 1],
  }));
  return [...base, ...custom];
}

/** The holiday active on a calendar day ({y,m,d}, m is 1-12), or null. */
export function currentHoliday(parts, cfg) {
  if (cfg && cfg.enabled === false) return null;
  const today = dayNum(parts.y, parts.m - 1, parts.d);
  let best = null, bestDist = Infinity;
  for (const y of [parts.y - 1, parts.y, parts.y + 1]) {
    for (const h of holidayList(cfg)) {
      if (!h.enabled) continue;
      const [yy, mm, dd] = h.date(y);
      const n = dayNum(yy, mm, dd);
      if (today >= n - (h.before || 0) && today <= n + (h.after || 0) && Math.abs(n - today) < bestDist) {
        best = h; bestDist = Math.abs(n - today);
      }
    }
  }
  return best;
}

/** Next date (UTC midnight) on which a holiday falls, counting from `parts`. */
export function nextOccurrence(h, parts) {
  const today = dayNum(parts.y, parts.m - 1, parts.d);
  for (const y of [parts.y, parts.y + 1]) {
    const [yy, mm, dd] = h.date(y);
    if (dayNum(yy, mm, dd) >= today) return new Date(Date.UTC(yy, mm, dd));
  }
  return null;
}
