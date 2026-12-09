// Break reminder schedules. Pure functions (no Electron), so they can be tested with plain Node.
//
// alarm:    at `time`, either once (on `date`), every day, or on the chosen weekdays (`days`, Sunday = 0)
// interval: every `everyMinutes`, counted from `from`, until `to`, on the chosen weekdays
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const WEEKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [0, 6];

function minutesOf(hhmm) {
  const [h, m] = String(hhmm || '').split(':').map(Number);
  return Number.isFinite(h) ? Math.max(0, Math.min(24 * 60, h * 60 + (m || 0))) : 0;
}
function dayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
const at = (day, minutes) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes).getTime();
function daysOf(item) {
  const d = Array.isArray(item.days) ? item.days.filter((x) => x >= 0 && x <= 6) : [];
  return d.length ? d : ALL_DAYS;
}

// The first time strictly after `after` (ms) when this item should fire, or null if never again.
function nextFire(item, after) {
  if (!item || !item.enabled) return null;
  const base = new Date(after);
  if (item.mode === 'interval') {
    const every = Math.max(5, Math.min(24 * 60, Math.round(Number(item.everyMinutes) || 60)));
    const from = minutesOf(item.from || '00:00');
    let to = item.to ? minutesOf(item.to) : 24 * 60;
    if (to <= from) to = 24 * 60; // an end before the start means "until midnight"
    const days = daysOf(item);
    for (let k = 0; k < 8; k++) {
      const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + k);
      if (!days.includes(day.getDay())) continue;
      // the first fire is one interval after the start: 9:00 every 60 min -> 10:00, 11:00, ...
      for (let m = from + every; m <= to; m += every) {
        const t = at(day, m);
        if (t > after) return t;
      }
    }
    return null;
  }
  // alarm
  const tm = minutesOf(item.time || '13:00');
  if (item.repeat === 'once') {
    const [y, mo, d] = String(item.date || '').split('-').map(Number);
    if (!y) return null;
    const t = new Date(y, mo - 1, d, 0, tm).getTime();
    return t > after ? t : null;
  }
  const days = item.repeat === 'days' ? daysOf(item) : ALL_DAYS;
  for (let k = 0; k < 8; k++) {
    const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + k);
    if (!days.includes(day.getDay())) continue;
    const t = at(day, tm);
    if (t > after) return t;
  }
  return null;
}

function fmtTime(hhmm) {
  const m = minutesOf(hhmm);
  return new Date(2000, 0, 1, 0, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}
function daysText(days) {
  const d = [...new Set(days)].sort();
  if (d.length === 7) return 'every day';
  if (d.join() === WEEKDAYS.join()) return 'Mon–Fri';
  if (d.join() === WEEKEND.join()) return 'weekends';
  return d.map((x) => DAY_NAMES[x]).join(', ');
}
// "Every day at 1:00 PM", "Every 45 min, 9:00 AM – 6:00 PM, Mon–Fri", "Once on Tue 9 Dec at 3:30 PM"
function describe(item) {
  if (item.mode === 'interval') {
    const every = Number(item.everyMinutes) || 60;
    const len = every === 60 ? 'hour' : every % 60 === 0 ? `${every / 60} hours` : `${every} min`;
    const win = item.from || item.to ? `, ${fmtTime(item.from || '00:00')} – ${fmtTime(item.to || '24:00')}` : '';
    return `Every ${len}${win}, ${daysText(daysOf(item))}`;
  }
  if (item.repeat === 'once') {
    const [y, mo, d] = String(item.date || '').split('-').map(Number);
    const date = y ? new Date(y, mo - 1, d).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) : '?';
    return `Once on ${date} at ${fmtTime(item.time)}`;
  }
  const days = item.repeat === 'days' ? daysOf(item) : ALL_DAYS;
  const dt = daysText(days);
  return `${dt === 'every day' ? 'Every day' : dt === 'weekends' ? 'Weekends' : dt} at ${fmtTime(item.time)}`;
}

module.exports = { nextFire, describe, dayKey, minutesOf, DAY_NAMES, ALL_DAYS, WEEKDAYS, WEEKEND };
