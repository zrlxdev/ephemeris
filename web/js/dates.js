// Date helpers. Words follow the language of the app; week start and 12/24 h follow the Mac.
import { current, t } from './words.js';

export const DAY = 86400000;
export const prefs = { firstDay: 1, hour12: false };

const pad = n => String(n).padStart(2, '0');
const loc = () => (current() === 'fr' ? 'fr-FR' : prefs.hour12 ? 'en-US' : 'en-GB');
// French writes days and months in small letters, except at the start of a title.
const title = s => s[0].toUpperCase() + s.slice(1);
const cache = new Map();
function fmt(options) {
  const key = loc() + JSON.stringify(options);
  if (!cache.has(key)) cache.set(key, new Intl.DateTimeFormat(loc(), options));
  return cache.get(key);
}

export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export function fromYmd(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
}
export const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const addMonths = (d, n) => {
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last));
};
export const sameDay = (a, b) => ymd(a) === ymd(b);
export const startOfWeek = d => addDays(d, -((d.getDay() - prefs.firstDay + 7) % 7));

export const time = d => fmt({ hour: prefs.hour12 ? 'numeric' : '2-digit', minute: '2-digit', hour12: prefs.hour12 }).format(d);
export const longDay = d => title(fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d));
export const shortDay = d => fmt({ weekday: 'short', day: 'numeric', month: 'short' }).format(d);
export const weekday = d => fmt({ weekday: 'short' }).format(d);
export const monthTitle = d => title(fmt({ month: 'long', year: 'numeric' }).format(d));
export const monthShort = d => fmt({ month: 'short' }).format(d);
export const monthsTitle = (a, b) => title(t`${monthShort(a)} to ${monthShort(b)} ${b.getFullYear()}`);

export function eventTime(e) {
  const s = new Date(e.start), f = new Date(e.end);
  if (e.allDay) {
    const last = addDays(f, -1);
    return last > s ? t`All day, ${shortDay(s)} to ${shortDay(last)}` : t('All day');
  }
  if (e.end <= e.start) return time(s);
  const from = sameDay(s, f) ? [time(s), time(f)] : [`${shortDay(s)} ${time(s)}`, `${shortDay(f)} ${time(f)}`];
  return t`${from[0]} to ${from[1]}`;
}

export function until(ms) {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 1) return t('now');
  if (min < 60) return t`in ${min} min`;
  const hours = Math.floor(min / 60), rest = min % 60;
  return rest ? t`in ${hours} h ${rest} min` : t`in ${hours} h`;
}

// How long ago, short: "now", "12 min", "3 h", "5 d", then a date.
export function ago(ms, now = Date.now()) {
  const min = Math.floor(Math.max(0, now - ms) / 60000);
  if (min < 1) return t('now');
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.floor(min / 60)} h`;
  if (min < 43200) return t`${Math.floor(min / 1440)} d`;
  return fmt({ month: 'short', year: 'numeric' }).format(new Date(ms));
}
