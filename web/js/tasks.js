// When a task is due. The date is written in the line itself, as the Tasks plugin of Obsidian writes it ("📅 2026-12-24"),
// or as a field ("[due:: 2026-12-24]"), so that other apps read it too.
import { addDays, fromYmd, ymd } from './dates.js';

const SIGN = /\s*\u{1F4C5}\uFE0F?\s*(\d{4}-\d{2}-\d{2})/u, FIELD = /\s*[[(]due::\s*(\d{4}-\d{2}-\d{2})\s*[\])]/iu;
const real = s => !!s && ymd(fromYmd(s)) === s;

// { text, due } with the date taken out of the text, or due null.
export function dueIn(text) {
  for (const re of [SIGN, FIELD]) { const m = re.exec(text); if (m && real(m[1])) return { text: text.replace(re, '').trim(), due: m[1] }; }
  return { text, due: null };
}

// The same line with another date, or none. The sign already there is kept; a new one is written as the Tasks plugin does.
export function setDue(line, due) {
  const field = FIELD.exec(line);
  if (field) return due ? line.replace(FIELD, m => m.replace(field[1], due)) : line.replace(FIELD, '');
  if (SIGN.test(line)) return due ? line.replace(SIGN, ` \u{1F4C5} ${due}`) : line.replace(SIGN, '');
  return due ? `${line.replace(/\s+$/, '')} \u{1F4C5} ${due}` : line;
}

export const WHEN = ['late', 'today', 'tomorrow', 'week', 'later', 'none'];
// Where a date falls from `today`: one of WHEN.
export function whenDue(due, today = new Date()) {
  if (!due) return 'none';
  const day = ymd(today);
  if (due < day) return 'late';
  if (due === day) return 'today';
  if (due === ymd(addDays(today, 1))) return 'tomorrow';
  return due <= ymd(addDays(today, 7)) ? 'week' : 'later';
}

// Tasks in groups by date, soonest first, without the empty groups: [[when, tasks]].
export function byDate(tasks, today = new Date()) {
  const groups = new Map(WHEN.map(w => [w, []]));
  for (const x of tasks) groups.get(whenDue(x.due, today)).push(x);
  for (const list of groups.values()) list.sort((a, b) => (a.due || '').localeCompare(b.due || '') || a.name.localeCompare(b.name, 'en', { numeric: true }) || a.line - b.line);
  return [...groups].filter(([, list]) => list.length);
}
