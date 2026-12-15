// iCalendar (RFC 5545) reader: events, time zones, recurrence, exceptions.
// "Wall" values are the clock reading stored as if it were UTC, so recurrence
// maths ignores daylight saving. They become real instants only at the end.
import { t } from './words.js';
const DAY = 86400000;
const WEEKDAYS = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

// Outlook and Exchange write Windows zone names.
const WINDOWS_ZONES = {
  'UTC': 'UTC', 'GMT Standard Time': 'Europe/London', 'Greenwich Standard Time': 'Atlantic/Reykjavik',
  'Romance Standard Time': 'Europe/Paris', 'W. Europe Standard Time': 'Europe/Berlin',
  'Central Europe Standard Time': 'Europe/Budapest', 'Central European Standard Time': 'Europe/Warsaw',
  'E. Europe Standard Time': 'Europe/Chisinau', 'FLE Standard Time': 'Europe/Kiev', 'GTB Standard Time': 'Europe/Bucharest',
  'Russian Standard Time': 'Europe/Moscow', 'Turkey Standard Time': 'Europe/Istanbul', 'Israel Standard Time': 'Asia/Jerusalem',
  'Morocco Standard Time': 'Africa/Casablanca', 'South Africa Standard Time': 'Africa/Johannesburg',
  'W. Central Africa Standard Time': 'Africa/Lagos', 'Arabian Standard Time': 'Asia/Dubai', 'Arab Standard Time': 'Asia/Riyadh',
  'India Standard Time': 'Asia/Kolkata', 'SE Asia Standard Time': 'Asia/Bangkok', 'Singapore Standard Time': 'Asia/Singapore',
  'China Standard Time': 'Asia/Shanghai', 'Tokyo Standard Time': 'Asia/Tokyo', 'Korea Standard Time': 'Asia/Seoul',
  'AUS Eastern Standard Time': 'Australia/Sydney', 'New Zealand Standard Time': 'Pacific/Auckland',
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago',
  'Mountain Standard Time': 'America/Denver', 'US Mountain Standard Time': 'America/Phoenix',
  'Pacific Standard Time': 'America/Los_Angeles', 'Alaskan Standard Time': 'America/Anchorage',
  'Hawaiian Standard Time': 'Pacific/Honolulu', 'Atlantic Standard Time': 'America/Halifax',
  'E. South America Standard Time': 'America/Sao_Paulo', 'Argentina Standard Time': 'America/Buenos_Aires',
};

const formatters = new Map();
function formatter(tz) {
  if (!formatters.has(tz)) {
    let f = null;
    try {
      f = new Intl.DateTimeFormat('en-US', {
        timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
        hour: 'numeric', minute: 'numeric', second: 'numeric',
      });
    } catch { /* unknown zone: the caller falls back to the Mac's own */ }
    formatters.set(tz, f);
  }
  return formatters.get(tz);
}

function zoneName(tzid) {
  if (!tzid) return null;
  const id = tzid.replace(/^"|"$/g, '');
  if (WINDOWS_ZONES[id]) return WINDOWS_ZONES[id];
  if (formatter(id)) return id;
  const tail = /([A-Z][A-Za-z_]+\/[A-Za-z_/+-]+)$/.exec(id);
  return tail && formatter(tail[1]) ? tail[1] : null;
}

function offset(tz, instant) {
  const p = {};
  for (const part of formatter(tz).formatToParts(new Date(instant))) p[part.type] = +part.value;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(instant / 1000) * 1000;
}

export function toInstant(wall, tz) {
  if (tz === 'UTC') return wall;
  if (!tz) {
    const d = new Date(wall);
    return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()).getTime();
  }
  const first = wall - offset(tz, wall);
  return wall - offset(tz, first);
}

function parseDate(value, params) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?/.exec(value.trim());
  if (!m) return null;
  const date = !m[4];
  return {
    date,
    wall: Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)),
    tz: date ? null : m[7] ? 'UTC' : zoneName(params.TZID),
  };
}

function parseDuration(value) {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim());
  if (!m) return 0;
  const ms = (+(m[2] || 0) * 7 + +(m[3] || 0)) * DAY + (+(m[4] || 0) * 3600 + +(m[5] || 0) * 60 + +(m[6] || 0)) * 1000;
  return m[1] === '-' ? 0 : ms;
}

const unescapeText = s => s.replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));

const LINE = /^([A-Za-z0-9-]+)((?:;[^=;:]+=(?:"[^"]*"|[^;:",]*)(?:,(?:"[^"]*"|[^;:",]*))*)*):([\s\S]*)$/;

function parseRule(value) {
  const r = {};
  for (const pair of value.split(';')) {
    const [k, v] = pair.split('=');
    if (v) r[k.toUpperCase()] = v;
  }
  const numbers = v => (v ? v.split(',').map(Number).filter(Number.isFinite) : null);
  return {
    freq: r.FREQ,
    interval: Math.max(1, parseInt(r.INTERVAL || '1', 10) || 1),
    count: r.COUNT ? parseInt(r.COUNT, 10) : Infinity,
    until: r.UNTIL ? parseDate(r.UNTIL, {}) : null,
    byday: r.BYDAY ? r.BYDAY.split(',').map(d => {
      const m = /^([+-]?\d+)?(SU|MO|TU|WE|TH|FR|SA)$/.exec(d.trim());
      return m && { n: m[1] ? +m[1] : 0, day: WEEKDAYS[m[2]] };
    }).filter(Boolean) : null,
    bymonthday: numbers(r.BYMONTHDAY),
    bymonth: numbers(r.BYMONTH),
    bysetpos: numbers(r.BYSETPOS),
    wkst: WEEKDAYS[r.WKST] ?? 1,
  };
}

export function parseIcs(text) {
  const events = [];
  let name = '', stack = [], ev = null;
  for (const line of text.replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    const m = LINE.exec(line);
    if (!m) continue;
    const key = m[1].toUpperCase(), value = m[3];
    if (key === 'BEGIN') {
      stack.push(value.trim().toUpperCase());
      if (stack.at(-1) === 'VEVENT') ev = { exdates: [], rdates: [] };
      continue;
    }
    if (key === 'END') {
      if (stack.pop() === 'VEVENT' && ev) {
        if (ev.start && ev.status !== 'CANCELLED') events.push(ev);
        else if (ev.start && ev.recurrenceId) events.push({ ...ev, cancelled: true });
        ev = null;
      }
      continue;
    }
    if (stack.at(-1) === 'VCALENDAR' && key === 'X-WR-CALNAME') name = unescapeText(value).trim();
    if (stack.at(-1) !== 'VEVENT') continue;
    const params = {};
    for (const p of m[2].matchAll(/;([^=;:]+)=((?:"[^"]*"|[^;:"])*)/g)) params[p[1].toUpperCase()] = p[2].replace(/^"|"$/g, '');
    switch (key) {
      case 'UID': ev.uid = value.trim(); break;
      case 'SUMMARY': ev.title = unescapeText(value).trim(); break;
      case 'LOCATION': ev.location = unescapeText(value).trim(); break;
      case 'DESCRIPTION': ev.notes = unescapeText(value).trim(); break;
      case 'URL': ev.url = value.trim(); break;
      case 'STATUS': ev.status = value.trim().toUpperCase(); break;
      case 'DTSTART': ev.start = parseDate(value, params); break;
      case 'DTEND': ev.end = parseDate(value, params); break;
      case 'DURATION': ev.duration = parseDuration(value); break;
      case 'RRULE': ev.rule = parseRule(value); break;
      case 'RECURRENCE-ID': ev.recurrenceId = parseDate(value, params); break;
      case 'EXDATE': for (const v of value.split(',')) { const d = parseDate(v, params); if (d) ev.exdates.push(d); } break;
      case 'RDATE': for (const v of value.split(',')) { const d = parseDate(v, params); if (d) ev.rdates.push(d); } break;
    }
  }
  return { name, events };
}

const daysInMonth = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

function pickDays(y, months, rule, startDay) {
  // Candidate days of one period (a month, or a list of months) at midnight.
  const out = [];
  for (const m of months) {
    const total = daysInMonth(y, m), first = new Date(Date.UTC(y, m, 1)).getUTCDay();
    let days = null;
    if (rule.bymonthday) days = rule.bymonthday.map(d => (d < 0 ? total + d + 1 : d)).filter(d => d >= 1 && d <= total);
    if (rule.byday) {
      const match = new Set();
      for (const { n, day } of rule.byday) {
        const all = [];
        for (let d = 1 + ((day - first + 7) % 7); d <= total; d += 7) all.push(d);
        if (!n) all.forEach(d => match.add(d));
        else if (all.at(n > 0 ? n - 1 : n) && Math.abs(n) <= all.length) match.add(all.at(n > 0 ? n - 1 : n));
      }
      days = days ? days.filter(d => match.has(d)) : [...match];
    }
    if (!days) days = startDay <= total ? [startDay] : [];
    for (const d of days) out.push(Date.UTC(y, m, d));
  }
  return out;
}

function* occurrences(rule, start, limit) {
  const s = new Date(start.wall), clock = start.wall - Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
  const midnight = start.wall - clock;
  const untilPassed = wall => {
    if (!rule.until) return false;
    if (rule.until.date) return wall >= rule.until.wall + DAY;
    return rule.until.tz === 'UTC' ? toInstant(wall, start.tz) > rule.until.wall : wall > rule.until.wall;
  };
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(rule.freq)) { yield start.wall; return; }
  let emitted = 0;
  for (let i = 0; i < 40000; i++) {
    let days, periodStart;
    if (rule.freq === 'DAILY') {
      periodStart = midnight + i * rule.interval * DAY;
      const d = new Date(periodStart), total = daysInMonth(d.getUTCFullYear(), d.getUTCMonth());
      const ok = (!rule.bymonth || rule.bymonth.includes(d.getUTCMonth() + 1))
        && (!rule.byday || rule.byday.some(b => b.day === d.getUTCDay()))
        && (!rule.bymonthday || rule.bymonthday.some(n => (n < 0 ? total + n + 1 : n) === d.getUTCDate()));
      days = ok ? [periodStart] : [];
    } else if (rule.freq === 'WEEKLY') {
      periodStart = midnight - ((s.getUTCDay() - rule.wkst + 7) % 7) * DAY + i * rule.interval * 7 * DAY;
      const wanted = rule.byday ? rule.byday.map(b => b.day) : [s.getUTCDay()];
      days = wanted.map(d => periodStart + ((d - rule.wkst + 7) % 7) * DAY);
      if (rule.bymonth) days = days.filter(d => rule.bymonth.includes(new Date(d).getUTCMonth() + 1));
    } else if (rule.freq === 'MONTHLY') {
      const p = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + i * rule.interval, 1));
      periodStart = p.getTime();
      const inMonth = !rule.bymonth || rule.bymonth.includes(p.getUTCMonth() + 1);
      days = inMonth ? pickDays(p.getUTCFullYear(), [p.getUTCMonth()], rule, s.getUTCDate()) : [];
    } else {
      const y = s.getUTCFullYear() + i * rule.interval;
      periodStart = Date.UTC(y, 0, 1);
      const everyMonth = rule.bymonthday || rule.byday ? [...Array(12).keys()] : [s.getUTCMonth()];
      days = pickDays(y, rule.bymonth ? rule.bymonth.map(m => m - 1) : everyMonth, rule, s.getUTCDate());
    }
    if (periodStart > limit) return;
    days = [...new Set(days)].sort((a, b) => a - b);
    if (rule.bysetpos) days = rule.bysetpos.map(n => days.at(n > 0 ? n - 1 : n)).filter(d => d !== undefined).sort((a, b) => a - b);
    for (const day of days) {
      const wall = day + clock;
      if (wall < start.wall) continue;
      if (wall > limit || untilPassed(wall) || emitted >= rule.count) return;
      emitted++;
      yield wall;
    }
  }
}

// All occurrences that touch [from, to), as plain events with real instants.
export function eventsIn(calendar, from, to) {
  const moved = new Map();
  for (const ev of calendar.events) {
    if (!ev.recurrenceId || !ev.uid) continue;
    if (!moved.has(ev.uid)) moved.set(ev.uid, new Set());
    moved.get(ev.uid).add(toInstant(ev.recurrenceId.wall, ev.recurrenceId.tz));
  }
  const out = [];
  for (const ev of calendar.events) {
    if (ev.cancelled) continue;
    const { start } = ev, allDay = start.date;
    const firstStart = toInstant(start.wall, start.tz);
    let wallLength = allDay ? DAY : 0, length = 0;
    if (ev.end) {
      wallLength = Math.max(allDay ? DAY : 0, ev.end.wall - start.wall);
      length = Math.max(0, toInstant(ev.end.wall, ev.end.tz ?? start.tz) - firstStart);
    } else if (ev.duration) wallLength = length = ev.duration;

    const add = wall => {
      const s = toInstant(wall, start.tz), e = allDay ? toInstant(wall + wallLength, null) : s + length;
      if (s >= to || (e <= from && !(s === e && s >= from))) return;
      out.push({
        uid: ev.uid || `${ev.title}-${start.wall}`, title: ev.title || t('Untitled event'), start: s, end: e, allDay,
        location: ev.location || '', notes: ev.notes || '', url: ev.url || '',
        recurring: !!ev.rule || !!ev.recurrenceId,
      });
    };
    if (ev.recurrenceId || (!ev.rule && !ev.rdates.length)) { add(start.wall); continue; }
    const skip = new Set(moved.get(ev.uid) || []);
    for (const x of ev.exdates) skip.add(toInstant(x.wall, x.tz ?? start.tz));
    const limit = to + DAY, walls = new Set(ev.rdates.map(r => r.wall));
    if (ev.rule) for (const w of occurrences(ev.rule, start, limit)) walls.add(w); else walls.add(start.wall);
    for (const w of walls) if (!skip.has(toInstant(w, start.tz))) add(w);
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end);
}
