// The 24-hour dial: noon at the top, midnight at the bottom, events as arcs.
import { svg } from './ui.js';
import { count, t } from './words.js';
import { DAY, addDays, sameDay, startOfDay, time, weekday, monthShort } from './dates.js';

const C = 120;
const point = (hour, r) => {
  const a = (hour / 24) * 2 * Math.PI + Math.PI / 2;
  return [C + Math.cos(a) * r, C + Math.sin(a) * r];
};
const f = n => n.toFixed(2);

function arc(from, to, r) {
  const [x1, y1] = point(from, r), [x2, y2] = point(Math.min(to, from + 23.99), r);
  return `M${f(x1)} ${f(y1)}A${r} ${r} 0 ${to - from > 12 ? 1 : 0} 1 ${f(x2)} ${f(y2)}`;
}

// Puts overlapping events on separate tracks, three at most.
function tracks(events) {
  const ends = [];
  return events.map(e => {
    let t = ends.findIndex(end => end <= e.start);
    if (t < 0) t = ends.length;
    ends[t] = e.end;
    return Math.min(t, 2);
  });
}

export function dial(day, events, now = new Date()) {
  const from = startOfDay(day).getTime(), to = addDays(day, 1).getTime(), today = sameDay(day, now);
  const timed = events.filter(e => !e.allDay), lanes = tracks(timed);
  const hour = ms => ((Math.min(Math.max(ms, from), to) - from) / (to - from)) * 24;
  const ticks = [], numerals = [];
  for (let h = 0; h < 48; h++) {
    const big = h % 12 === 0, whole = h % 2 === 0;
    const [x1, y1] = point(h / 2, big ? 98 : whole ? 102 : 105), [x2, y2] = point(h / 2, 108);
    ticks.push(svg('line', { x1: f(x1), y1: f(y1), x2: f(x2), y2: f(y2), class: big ? 'tick big' : 'tick' }));
  }
  for (const h of [0, 6, 12, 18]) {
    const [x, y] = point(h, h % 12 ? 119 : 115.5);
    numerals.push(svg('text', { x: f(x), y: f(y + 3.5), class: 'numeral' }, String(h)));
  }
  const arcs = timed.map((e, i) => {
    const a = hour(e.start), b = Math.max(hour(e.end), a + 0.25);
    const path = svg('path', { d: arc(a, b, 90 - lanes[i] * 9), class: today && e.end < now ? 'event past' : 'event' });
    path.style.stroke = e.color;
    return path;
  });
  const hand = [];
  if (today) {
    const h = ((now.getTime() - from) / DAY) * 24, [x1, y1] = point(h, 60), [x2, y2] = point(h, 108);
    hand.push(svg('line', { x1: f(x1), y1: f(y1), x2: f(x2), y2: f(y2), class: 'hand' }));
  }
  const top = today ? time(now) : String(day.getDate());
  const below = today ? `${weekday(day)} ${day.getDate()} ${monthShort(day)}` : `${weekday(day)}, ${monthShort(day)}`;
  return svg('svg', { viewBox: '-8 -8 256 256', class: 'dial', role: 'img', 'aria-label': t`Day dial with ${count(timed.length, 'timed event')}. The list below gives the same events.` },
    svg('circle', { cx: C, cy: C, r: 108, class: 'rim' }), svg('circle', { cx: C, cy: C, r: 60, class: 'hub' }),
    ...ticks, ...numerals, ...arcs, ...hand,
    svg('text', { x: C, y: C + 6, class: top.length > 5 ? 'clock small' : 'clock' }, top), svg('text', { x: C, y: C + 25, class: 'date' }, below));
}
