// Repeat windows for slides and banners: "every month from the 25th through the 1st",
// or "every year from Dec 1 through Dec 31". Used by the dashboard (UI) and the player (logic lives in util.js).

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MON = MONTHS.map((m) => m.slice(0, 3));

const ord = (n) => {
  const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

/** Short text for lists, e.g. "🔁 25th–1st monthly". Empty when there is no repeat. */
export function describeRecur(r) {
  if (!r || !r.recur_type || !r.recur_from || !r.recur_to) return '';
  if (r.recur_type === 'monthly') return `🔁 ${ord(r.recur_from)}–${ord(r.recur_to)} monthly`;
  const f = r.recur_from, t = r.recur_to;
  return `🔁 ${MON[Math.floor(f / 100) - 1]} ${f % 100}–${MON[Math.floor(t / 100) - 1]} ${t % 100} yearly`;
}

/**
 * Draws the "Repeat" controls into `box` and keeps `st` ({recur_type, recur_from, recur_to}) updated.
 * onChange() is called after every edit.
 */
export function mountRecur(box, st, onChange = () => {}) {
  const dayOpts = (sel) => Array.from({ length: 31 }, (_, i) => i + 1)
    .map((n) => `<option value="${n}" ${n === sel ? 'selected' : ''}>${n === 31 ? '31 (last day)' : ord(n)}</option>`).join('');
  const monOpts = (sel) => MONTHS.map((m, i) => `<option value="${i + 1}" ${i + 1 === sel ? 'selected' : ''}>${m}</option>`).join('');

  const hint = () => {
    if (st.recur_type === 'monthly') {
      const f = +st.recur_from, t = +st.recur_to;
      return f > t
        ? `Shows from the ${ord(f)} of each month through the ${ord(t)} of the <b>next</b> month.`
        : `Shows from the ${ord(f)} through the ${ord(t)} of every month.`;
    }
    if (st.recur_type === 'yearly') return 'Shows between these dates every year.';
    return '';
  };

  const draw = () => {
    const t = st.recur_type || '';
    let h = `<label class="f"><span class="l">Repeat</span><select data-r="type">
      <option value="" ${t === '' ? 'selected' : ''}>Does not repeat</option>
      <option value="monthly" ${t === 'monthly' ? 'selected' : ''}>Every month</option>
      <option value="yearly" ${t === 'yearly' ? 'selected' : ''}>Every year</option></select></label>`;
    if (t === 'monthly') {
      h += `<div class="cols2"><label class="f"><span class="l">From day</span><select data-r="from">${dayOpts(+st.recur_from)}</select></label>
        <label class="f"><span class="l">Through day</span><select data-r="to">${dayOpts(+st.recur_to)}</select></label></div>`;
    } else if (t === 'yearly') {
      const f = +st.recur_from, to = +st.recur_to;
      h += `<div class="cols2"><label class="f"><span class="l">From</span><div class="row" style="flex-wrap:nowrap"><select data-r="fm">${monOpts(Math.floor(f / 100))}</select><select data-r="fd" style="width:90px">${dayOpts(f % 100)}</select></div></label>
        <label class="f"><span class="l">Through</span><div class="row" style="flex-wrap:nowrap"><select data-r="tm">${monOpts(Math.floor(to / 100))}</select><select data-r="td" style="width:90px">${dayOpts(to % 100)}</select></div></label></div>`;
    }
    if (t) h += `<p class="muted small" data-hint style="margin:-6px 0 8px">${hint()}${t === 'monthly' ? ' On shorter months, “31” means the last day.' : ''}</p>`;
    box.innerHTML = h;
  };

  box.addEventListener('change', (e) => {
    const k = e.target.dataset && e.target.dataset.r;
    if (!k) return;
    const v = e.target.value;
    if (k === 'type') {
      if (!v) { st.recur_type = null; st.recur_from = null; st.recur_to = null; }
      else if (v === 'monthly') { st.recur_type = 'monthly'; st.recur_from = 1; st.recur_to = 5; }
      else { st.recur_type = 'yearly'; st.recur_from = 1201; st.recur_to = 1231; }
      draw();
    } else {
      if (st.recur_type === 'monthly') { if (k === 'from') st.recur_from = +v; else st.recur_to = +v; }
      else {
        const q = (sel) => +box.querySelector(`[data-r="${sel}"]`).value;
        st.recur_from = q('fm') * 100 + q('fd'); st.recur_to = q('tm') * 100 + q('td');
      }
      const hEl = box.querySelector('[data-hint]');
      if (hEl) hEl.innerHTML = hint() + (st.recur_type === 'monthly' ? ' On shorter months, “31” means the last day.' : '');
    }
    onChange();
  });
  draw();
}
