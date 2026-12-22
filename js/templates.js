// Ready-made slide templates. Each builds a full design using the property's brand colours.

import { defaults as D, shade, uid } from './design.js';

const T = (x, y, w, h, text, o = {}) => D.text({ x, y, w, h, text, ...o });
const R = (x, y, w, h, o = {}) => D.shape({ x, y, w, h, radius: 0, ...o });
const C = (x, y, w, h, o = {}) => D.shape({ x, y, w, h, shape: 'ellipse', ...o });
const IMG = (x, y, w, h, o = {}) => D.image({ x, y, w, h, ...o });
const WG = (kind, x, y, w, h, o = {}) => D.widget({ kind, x, y, w, h, ...o });
const Q = (x, y, s, url, o = {}) => D.qr({ x, y, w: s, h: s, url, ...o });
const grad = (a, b, angle = 135) => ({ type: 'gradient', c1: a, c2: b, angle });
const solid = (c) => ({ type: 'solid', color: c });
const mk = (canvas, bg, elements, w = 1920, h = 1080) => ({ canvas, w, h, bg, effects: { holiday: true }, elements });

// ---------- Reminder templates (rent, inspections, boxes, trash, safety…) -------------
// Edit the wording/dates in the slide maker after choosing one.
const REMINDERS = [
  { id: 'r-rent', name: 'Rent due reminder', emoji: '🏠', color: '#2563eb', label: 'Friendly reminder', title: 'Rent is due on the 1st', body: 'Pay online through the resident portal or drop your payment at the leasing office. Late fees apply after the 5th.', foot: 'Questions? Stop by the leasing office.', cal: { top: 'MONTHLY', big: '1st', sub: 'RENT DUE' }, recur: ['monthly', 25, 1] },
  { id: 'r-late', name: 'Late fee notice', emoji: '⏰', color: '#b91c1c', label: 'Important', title: 'Late fees begin on the 6th', body: 'Rent received after the 5th is subject to a late fee. Pay today through the resident portal to avoid extra charges.', foot: 'Need help? Please talk to the leasing office.', cal: { top: 'MONTHLY', big: '6th', sub: 'LATE FEE STARTS' }, recur: ['monthly', 1, 6] },
  { id: 'r-inspect', name: 'Upcoming unit inspection', emoji: '🔍', color: '#0f766e', label: 'Upcoming inspection', title: 'Unit inspections are coming up', body: 'Our team will enter units between 9 AM and 5 PM. Please clear walkways, secure pets, and keep smoke detectors easy to reach.', foot: 'Need another time? Contact the leasing office.', cal: { top: 'MAR', big: '12', sub: 'TUESDAY' } },
  { id: 'r-pest', name: 'Pest control service', emoji: '🐜', color: '#6d28d9', label: 'Pest control', title: 'Pest control is coming', body: 'Technicians will treat units and common areas. Please clear under sinks and move pet food, dishes and toys.', foot: 'Report pest problems anytime in the resident portal.', cal: { top: 'APR', big: '3', sub: 'THURSDAY' } },
  { id: 'r-boxes', name: 'Break down your boxes', emoji: '📦', color: '#b45309', label: 'Please help', title: 'Please break down your boxes', body: 'Flatten all cardboard before placing it in the recycling dumpster. Full dumpsters get skipped by the hauler, so flat boxes keep our community clean.', foot: 'Thank you for keeping our community tidy!' },
  { id: 'r-trash', name: 'Trash & recycling pickup', emoji: '🗑️', color: '#15803d', label: 'Pickup schedule', title: 'Trash & recycling pickup', body: 'Trash: Monday & Thursday\nRecycling: Wednesday\nPlease place all bags inside the dumpsters.', foot: 'Bulk items? Contact the leasing office.' },
  { id: 'r-fire', name: 'Fire alarm testing', emoji: '🔔', color: '#b91c1c', label: 'Safety notice', title: 'Fire alarm testing', body: 'Annual fire alarm and sprinkler testing will take place. You may hear alarms and see strobe lights. No action is needed unless the alarm continues.', foot: 'Thank you for your patience.', cal: { top: 'MAY', big: '8', sub: 'WEDNESDAY' } },
  { id: 'r-smoke', name: 'Test your smoke detectors', emoji: '🔥', color: '#c2410c', label: 'Safety tip', title: 'Test your smoke detectors', body: 'Press the test button once a month and replace batteries twice a year. Report any detector that beeps or does not work.', foot: 'Your safety matters to us.' },
  { id: 'r-filter', name: 'Change your HVAC filter', emoji: '💨', color: '#0369a1', label: 'Maintenance tip', title: 'Time to change your air filter', body: 'Replace your HVAC filter every 1–3 months. A clean filter saves energy and keeps your air fresh. Need one? Ask the office.' },
  { id: 'r-quiet', name: 'Quiet hours', emoji: '🤫', color: '#4338ca', label: 'Community', title: 'Quiet hours: 10 PM – 8 AM', body: 'Please keep noise down so all of our neighbors can rest. Thank you for being considerate.' },
  { id: 'r-parking', name: 'Parking reminder', emoji: '🚗', color: '#1d4ed8', label: 'Parking', title: 'Park in your assigned space', body: 'Unauthorized or inoperable vehicles may be towed at the owner’s expense. Guests must display a visitor parking pass.' },
  { id: 'r-pet', name: 'Pick up after your pet', emoji: '🐕', color: '#0e7490', label: 'Pet policy', title: 'Please pick up after your pet', body: 'Waste stations are at each building entrance. Pets must be leashed in all common areas. Thank you, neighbors!' },
  { id: 'r-package', name: 'Package pickup', emoji: '📬', color: '#1d4ed8', label: 'Packages', title: 'Packages are waiting for you', body: 'Please pick up packages within 7 days. Bring a photo ID and your unit number to the leasing office.' },
  { id: 'r-lease', name: 'Lease renewal', emoji: '📝', color: '#0f766e', label: 'Lease renewal', title: 'Your lease renewal is coming up', body: 'Renewal offers are going out soon. Stop by the office or check the resident portal to review your options.', cal: { top: 'DEADLINE', big: '30', sub: 'DAYS BEFORE END' } },
  { id: 'r-pipes', name: 'Protect your pipes', emoji: '🥶', color: '#0369a1', label: 'Winter tip', title: 'Protect your pipes this winter', body: 'Let faucets drip on freezing nights, keep your heat on, and open cabinet doors under sinks. Report leaks right away.' },
  { id: 'r-wipes', name: 'Only flush toilet paper', emoji: '🚽', color: '#0f766e', label: 'Maintenance tip', title: 'Only flush toilet paper', body: '“Flushable” wipes clog pipes and cause costly backups. Please throw wipes, paper towels and feminine products in the trash.' },
  { id: 'r-water', name: 'Water shut-off notice', emoji: '🚰', color: '#b45309', label: 'Service notice', title: 'Water shut-off for repairs', body: 'Water will be off from 9 AM to 1 PM. Please store water ahead of time and avoid using appliances during the shut-off.', cal: { top: 'JUN', big: '21', sub: 'TUESDAY' } },
  { id: 'r-moveout', name: 'Move-out reminder', emoji: '🚚', color: '#7c2d12', label: 'Moving out?', title: 'Moving out? Here is your checklist', body: 'Give written notice, schedule your move-out inspection, return all keys and fobs, and leave a forwarding address.' },
  { id: 'r-closure', name: 'Office closure', emoji: '📅', color: '#334155', label: 'Office notice', title: 'The leasing office will be closed', body: 'Emergency maintenance is still available 24/7. For anything urgent, call the after-hours maintenance line.', cal: { top: 'DEC', big: '25', sub: 'THURSDAY' } },
];

const remind = (o) => ({
  id: o.id, name: o.name, category: 'Reminders',
  make: (b) => {
    const acc = b.accent;
    const els = [
      C(1180, -300, 950, 950, { fill: '#ffffff', opacity: 0.07 }), C(-260, 720, 640, 640, { fill: '#ffffff', opacity: 0.06 }),
      T(120, 150, o.label.length * 24 + 90, 64, o.label, { size: 30, weight: 800, upper: true, ls: 5, color: '#111827', fill: acc, align: 'center', valign: 'middle', radius: 40 }),
      T(120, 250, 1040, 360, o.title, { size: o.title.length > 34 ? 92 : 108, weight: 800, lh: 1.04 }),
      T(120, 640, 1040, 280, o.body, { size: o.body.length > 150 ? 38 : 44, weight: 400, lh: 1.4, color: '#e2e8f0' }),
      T(120, 960, 1100, 50, o.foot || '{property}', { size: 30, weight: 600, opacity: 0.95 }),
    ];
    if (o.cal) {
      els.push(
        R(1260, 210, 540, 640, { fill: '#ffffff', radius: 44, shadow: true }), R(1260, 210, 540, 170, { fill: acc, radius: 44 }), R(1260, 300, 540, 80, { fill: acc }),
        T(1260, 225, 540, 140, o.cal.top, { size: o.cal.top.length > 5 ? 56 : 92, weight: 800, color: '#111827', align: 'center', valign: 'middle', ls: 6 }),
        T(1260, 390, 540, 290, o.cal.big, { size: o.cal.big.length > 2 ? 190 : 280, weight: 800, color: '#0f172a', align: 'center', valign: 'middle', lh: 1 }),
        T(1260, 700, 540, 80, o.cal.sub, { size: o.cal.sub.length > 12 ? 34 : 46, weight: 700, color: '#475569', align: 'center', ls: 4 }),
        C(1720, 120, 170, 170, { fill: '#ffffff', shadow: true }), T(1720, 120, 170, 170, o.emoji, { size: 96, align: 'center', valign: 'middle', lh: 1 }));
    } else {
      els.push(C(1230, 170, 560, 560, { fill: '#ffffff', opacity: 0.14 }), C(1290, 230, 440, 440, { fill: '#ffffff', opacity: 0.14 }),
        T(1230, 170, 560, 560, o.emoji, { size: 300, align: 'center', valign: 'middle', lh: 1 }));
    }
    const d = mk('landscape', grad(o.color, shade(o.color, -62), 140), els);
    // Suggested repeat window (applied to the slide's schedule when picked; editable afterwards)
    if (o.recur) d.recur = { type: o.recur[0], from: o.recur[1], to: o.recur[2], title: o.name };
    return d;
  },
});

const CORE = [
  { id: 'bold', name: 'Bold announcement', category: 'Notices', make: (b) => mk('landscape', grad(b.primary, shade(b.primary, -62)), [
    C(1250, -260, 950, 950, { fill: '#ffffff', opacity: 0.08 }), C(-250, 700, 700, 700, { fill: '#ffffff', opacity: 0.06 }),
    T(140, 190, 270, 64, 'NOTICE', { size: 32, weight: 800, upper: true, ls: 6, color: '#111827', fill: b.accent, align: 'center', valign: 'middle', radius: 40 }),
    T(140, 290, 1500, 330, 'Your headline goes here', { size: 124, weight: 800, lh: 1.02 }),
    T(140, 650, 1300, 240, 'Add the details residents and visitors need to know. Keep it short and easy to read from across the room.', { size: 44, weight: 400, lh: 1.35, color: '#e2e8f0' }),
    T(140, 960, 1100, 50, '{property}', { size: 30, weight: 600, opacity: 0.75 })]) },

  { id: 'event', name: 'Event poster', category: 'Events', make: (b) => mk('landscape', solid('#0f172a'), [
    R(0, 0, 700, 1080, { fill: b.accent }),
    T(40, 150, 620, 120, 'JUN', { size: 100, weight: 800, color: '#111827', align: 'center', ls: 10 }),
    T(40, 260, 620, 380, '21', { size: 330, weight: 800, color: '#111827', align: 'center', lh: 1 }),
    T(40, 700, 620, 80, 'SATURDAY', { size: 52, weight: 700, color: '#111827', align: 'center', ls: 8 }),
    T(790, 190, 1020, 330, 'Summer BBQ & Social', { size: 124, weight: 800, lh: 1.02 }),
    R(790, 560, 140, 10, { fill: b.accent, radius: 5 }),
    T(790, 620, 1020, 300, '5:00 PM – 8:00 PM\nClubhouse Patio\nFood, music & games for everyone', { size: 46, weight: 500, lh: 1.55, color: '#e2e8f0' }),
    T(790, 960, 1000, 50, '{property}', { size: 30, weight: 600, opacity: 0.7 })]) },

  { id: 'welcome', name: 'Welcome', category: 'General', make: (b) => mk('landscape', grad(b.primary, shade(b.primary, -45), 135), [
    C(-300, -300, 900, 900, { fill: '#ffffff', opacity: 0.1 }), C(1400, 600, 800, 800, { fill: '#ffffff', opacity: 0.08 }),
    T(0, 240, 1920, 230, 'Welcome', { size: 220, weight: 800, align: 'center', shadow: true }),
    T(0, 480, 1920, 120, '{property}', { size: 84, weight: 600, align: 'center' }),
    R(880, 640, 160, 8, { fill: '#ffffff', radius: 4, opacity: 0.8 }),
    WG('date', 0, 720, 1920, 80, { size: 52, weight: 500, align: 'center' }),
    WG('clock', 0, 800, 1920, 160, { size: 130, weight: 800, align: 'center' })]) },

  { id: 'maintenance', name: 'Maintenance notice', category: 'Notices', make: () => mk('landscape', solid('#111827'), [
    R(0, 0, 48, 1080, { fill: '#f59e0b' }),
    T(150, 130, 300, 280, '🛠️', { size: 230 }),
    T(150, 420, 1500, 150, 'Scheduled maintenance', { size: 112, weight: 800 }),
    T(150, 590, 1500, 260, 'Date: Tuesday, June 21\nTime: 9:00 AM – 1:00 PM\nAffected: Elevators & hallway lighting', { size: 48, weight: 500, lh: 1.5, color: '#e5e7eb' }),
    T(150, 920, 1500, 60, 'We apologize for any inconvenience. Thank you for your patience.', { size: 34, color: '#9ca3af', weight: 400 })]) },

  { id: 'photohero', name: 'Photo hero', category: 'General', make: (b) => mk('landscape', solid('#0b1220'), [
    IMG(0, 0, 1920, 1080, { radius: 0 }),
    R(0, 380, 1920, 700, { fill: '#00000000', fill2: '#000000dd', angle: 180 }),
    T(120, 700, 1500, 200, 'Make it an unforgettable summer', { size: 110, weight: 800, lh: 1.02, shadow: true }),
    R(120, 640, 120, 10, { fill: b.accent, radius: 5 }),
    T(120, 930, 1400, 60, '{property}', { size: 36, weight: 600, opacity: 0.85 })]) },

  { id: 'splitphoto', name: 'Split with photo', category: 'General', make: (b) => mk('landscape', solid(shade(b.primary, -70)), [
    IMG(1000, 0, 920, 1080, { radius: 0 }),
    R(1000, 0, 14, 1080, { fill: b.accent }),
    T(110, 200, 800, 70, 'WHAT’S NEW', { size: 34, weight: 800, ls: 6, color: b.accent }),
    T(110, 290, 820, 400, 'New fitness center now open', { size: 98, weight: 800, lh: 1.05 }),
    T(110, 720, 800, 230, 'Open 24/7 for all residents. Bring your key fob to get in.', { size: 42, weight: 400, lh: 1.4, color: '#e2e8f0' })]) },

  { id: 'hours', name: 'Office hours', category: 'General', make: (b) => mk('landscape', solid('#f8fafc'), [
    R(0, 0, 1920, 260, { fill: b.primary }),
    T(120, 70, 1500, 130, 'Office Hours', { size: 100, weight: 800, valign: 'middle' }),
    T(120, 340, 700, 520, 'Monday\nTuesday\nWednesday\nThursday\nFriday\nSaturday\nSunday', { size: 54, weight: 700, color: '#0f172a', lh: 1.5 }),
    T(760, 340, 800, 520, '9:00 AM – 5:00 PM\n9:00 AM – 5:00 PM\n9:00 AM – 5:00 PM\n9:00 AM – 5:00 PM\n9:00 AM – 5:00 PM\n10:00 AM – 2:00 PM\nClosed', { size: 54, weight: 500, color: '#334155', lh: 1.5 }),
    Q(1500, 400, 300, 'https://', { fg: '#0f172a' }),
    T(1450, 720, 400, 100, 'Scan to contact the office', { size: 28, color: '#64748b', align: 'center', weight: 500 }),
    T(120, 960, 1500, 50, '{property}', { size: 30, color: '#64748b', weight: 600 })]) },

  { id: 'wifi', name: 'Wi-Fi information', category: 'General', make: (b) => mk('landscape', grad(shade(b.primary, -40), shade(b.primary, -75)), [
    T(140, 150, 1000, 150, 'Free Wi-Fi', { size: 130, weight: 800 }),
    T(140, 330, 1000, 60, 'Connect to our guest network', { size: 40, weight: 400, color: '#cbd5e1' }),
    T(140, 480, 1000, 50, 'NETWORK', { size: 30, weight: 700, ls: 5, color: b.accent }),
    T(140, 535, 1100, 120, 'Guest-Network', { size: 88, weight: 800 }),
    T(140, 700, 1000, 50, 'PASSWORD', { size: 30, weight: 700, ls: 5, color: b.accent }),
    T(140, 755, 1100, 120, 'welcome2025', { size: 88, weight: 800 }),
    R(1240, 250, 540, 600, { fill: '#ffffff', radius: 36, shadow: true }),
    Q(1290, 300, 440, 'WIFI:T:WPA;S:Guest-Network;P:welcome2025;;', { radius: 8 }),
    T(1240, 770, 540, 60, 'Scan to join', { size: 34, weight: 700, color: '#111827', align: 'center' })]) },

  { id: 'rent', name: 'Payment reminder', category: 'Notices', make: (b) => mk('landscape', grad('#0f172a', shade(b.primary, -50)), [
    C(1150, 100, 700, 700, { fill: b.accent, opacity: 0.16 }),
    T(130, 170, 900, 70, 'FRIENDLY REMINDER', { size: 36, weight: 800, ls: 6, color: b.accent }),
    T(130, 270, 1200, 330, 'Rent is due on the 1st', { size: 120, weight: 800, lh: 1.02 }),
    T(130, 650, 1100, 200, 'Pay online anytime through the resident portal. Scan the code or visit the office.', { size: 42, weight: 400, lh: 1.4, color: '#cbd5e1' }),
    R(1370, 230, 420, 480, { fill: '#ffffff', radius: 32 }),
    Q(1405, 265, 350, 'https://', { radius: 6 }),
    T(1370, 640, 420, 60, 'Resident portal', { size: 30, weight: 700, color: '#111827', align: 'center' })]) },

  { id: 'spotlight', name: 'Staff spotlight', category: 'People', make: (b) => mk('landscape', solid('#f1f5f9'), [
    R(0, 0, 760, 1080, { fill: b.primary }),
    IMG(130, 250, 500, 500, { radius: 250 }),
    T(60, 790, 640, 90, 'Alex Morgan', { size: 66, weight: 800, align: 'center' }),
    T(60, 880, 640, 60, 'Community Manager', { size: 36, weight: 500, align: 'center', opacity: 0.85 }),
    T(860, 140, 900, 80, 'EMPLOYEE SPOTLIGHT', { size: 34, weight: 800, ls: 6, color: b.primary }),
    T(860, 250, 940, 500, '“Alex goes above and beyond every single day to make our residents feel at home.”', { size: 70, weight: 700, color: '#0f172a', lh: 1.2, italic: true }),
    T(860, 800, 940, 120, 'Celebrating 5 years with {property}', { size: 40, weight: 500, color: '#475569' })]) },

  { id: 'weathermsg', name: 'Weather + message', category: 'Dynamic', make: (b) => mk('landscape', grad(b.primary, shade(b.primary, -65)), [
    R(80, 80, 780, 920, { fill: '#ffffff', opacity: 0.12, radius: 40 }),
    T(130, 130, 700, 60, '{city}', { size: 42, weight: 600, opacity: 0.9 }),
    WG('weather', 130, 220, 700, 220, { size: 110 }),
    WG('forecast', 120, 560, 720, 380, { size: 64 }),
    T(960, 220, 880, 80, 'TODAY AT {property}', { size: 32, weight: 800, ls: 5, color: b.accent }),
    T(960, 320, 880, 380, 'Pool open 10 AM – 8 PM', { size: 96, weight: 800, lh: 1.05 }),
    T(960, 740, 880, 200, 'Bring a towel and enjoy the sunshine!', { size: 44, weight: 400, color: '#e2e8f0', lh: 1.4 }),
    WG('clock', 960, 900, 880, 100, { size: 64, weight: 700, opacity: 0.9 })]) },

  { id: 'cards', name: 'Three info cards', category: 'General', make: (b) => mk('landscape', solid('#0f172a'), [
    T(100, 70, 1720, 140, 'Community Highlights', { size: 92, weight: 800, align: 'center', valign: 'middle' }),
    ...[0, 1, 2].flatMap((i) => [
      R(100 + i * 590, 260, 540, 720, { fill: '#1e293b', radius: 36 }),
      R(100 + i * 590, 260, 540, 14, { fill: [b.accent, b.primary, '#22c55e'][i], radius: 0 }),
      T(100 + i * 590, 330, 540, 200, ['🏊', '🧺', '📦'][i], { size: 150, align: 'center' }),
      T(130 + i * 590, 560, 480, 90, ['Pool', 'Laundry', 'Package room'][i], { size: 56, weight: 800, align: 'center' }),
      T(130 + i * 590, 670, 480, 260, ['Open daily\n10 AM – 8 PM', 'Open 24 hours\nCard-operated', 'Pick up with your\nunit number'][i], { size: 38, weight: 400, align: 'center', color: '#cbd5e1', lh: 1.4 })])]) },

  { id: 'greeting', name: 'Holiday greeting', category: 'Seasonal', make: () => mk('landscape', grad('#14532d', '#b91c1c', 135), [
    T(0, 90, 1920, 400, '🎄', { size: 330, align: 'center' }),
    T(0, 520, 1920, 200, 'Happy Holidays!', { size: 170, weight: 800, align: 'center', font: 'Playfair Display', shadow: true }),
    T(0, 750, 1920, 100, 'Wishing you a season full of joy', { size: 56, weight: 400, align: 'center', color: '#fde68a' }),
    T(0, 920, 1920, 60, 'from everyone at {property}', { size: 36, weight: 600, align: 'center', opacity: 0.85 })]) },

  { id: 'thanks', name: 'Quote / thank you', category: 'General', make: (b) => mk('landscape', grad(shade(b.primary, -30), shade(b.accent, -35), 120), [
    T(140, 40, 400, 400, '“', { size: 520, weight: 800, font: 'Playfair Display', opacity: 0.22, lh: 1 }),
    T(240, 250, 1440, 480, 'Thank you for being part of our community.', { size: 112, weight: 700, font: 'Playfair Display', lh: 1.12, align: 'center', valign: 'middle' }),
    T(240, 800, 1440, 70, '— The {property} team', { size: 46, weight: 500, align: 'center', opacity: 0.9 })]) },

  { id: 'portrait-notice', name: 'Portrait notice', category: 'Portrait', canvas: 'portrait', make: (b) => mk('portrait', grad(b.primary, shade(b.primary, -65), 160), [
    C(450, -300, 900, 900, { fill: '#ffffff', opacity: 0.08 }),
    T(100, 260, 300, 64, 'NOTICE', { size: 32, weight: 800, upper: true, ls: 6, color: '#111827', fill: b.accent, align: 'center', valign: 'middle', radius: 40 }),
    T(100, 370, 880, 700, 'Your headline goes here', { size: 130, weight: 800, lh: 1.02 }),
    T(100, 1150, 880, 500, 'Add the details people need to know. Portrait screens are great for hallways and elevators.', { size: 48, weight: 400, lh: 1.4, color: '#e2e8f0' }),
    T(100, 1790, 880, 50, '{property}', { size: 32, weight: 600, opacity: 0.75 })], 1080, 1920) },

  { id: 'portrait-event', name: 'Portrait event', category: 'Portrait', canvas: 'portrait', make: (b) => mk('portrait', solid('#0f172a'), [
    R(0, 0, 1080, 700, { fill: b.accent }),
    T(60, 130, 960, 110, 'SAT · JUN 21', { size: 90, weight: 800, color: '#111827', align: 'center', ls: 8 }),
    T(60, 250, 960, 380, '5PM', { size: 330, weight: 800, color: '#111827', align: 'center', lh: 1 }),
    T(80, 800, 920, 400, 'Summer BBQ & Social', { size: 120, weight: 800, lh: 1.05, align: 'center' }),
    T(80, 1250, 920, 300, 'Clubhouse Patio\nFood, music & games', { size: 52, weight: 500, align: 'center', lh: 1.5, color: '#cbd5e1' }),
    T(80, 1790, 920, 50, '{property}', { size: 32, weight: 600, align: 'center', opacity: 0.7 })], 1080, 1920) },
];

export const TEMPLATES = [...REMINDERS.map(remind), ...CORE];

export const BLANKS = [
  { id: 'blank-landscape', name: 'Blank landscape', canvas: 'landscape', w: 1920, h: 1080 },
  { id: 'blank-portrait', name: 'Blank portrait', canvas: 'portrait', w: 1080, h: 1920 },
  { id: 'blank-square', name: 'Blank square', canvas: 'square', w: 1080, h: 1080 },
];

export function blankDesign(b, canvas) {
  const sz = BLANKS.find((x) => x.canvas === canvas) || BLANKS[0];
  return mk(sz.canvas, grad(b.primary, shade(b.primary, -62)), [], sz.w, sz.h);
}

export function templateDesign(id, brand) {
  const t = TEMPLATES.find((x) => x.id === id);
  const d = t.make({ primary: '#2563eb', accent: '#f59e0b', ...brand });
  d.elements.forEach((e) => { e.id = uid(); });
  return d;
}
