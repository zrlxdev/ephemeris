// Week and month grids.
import { $, h, icon, ICONS, name } from './ui.js';
import { count, t } from './words.js';
import { addDays, addMonths, eventTime, longDay, monthsTitle, monthTitle, sameDay, startOfDay, startOfWeek, time, weekday, ymd } from './dates.js';

const HOUR = 52;

// Side-by-side columns for events that overlap.
export function columns(events) {
  const placed = [];
  let group = [], groupEnd = -Infinity;
  const close = () => {
    const count = Math.max(1, ...group.map(p => p.col + 1));
    for (const p of group) p.of = count;
    group = [];
  };
  for (const e of [...events].sort((a, b) => a.start - b.start || b.end - a.end)) {
    const end = Math.max(e.end, e.start + 25 * 60000);
    if (e.start >= groupEnd) { close(); groupEnd = -Infinity; }
    const busy = new Set(group.filter(p => p.end > e.start).map(p => p.col));
    let col = 0;
    while (busy.has(col)) col++;
    const p = { e, end, col, of: 1 };
    group.push(p);
    placed.push(p);
    groupEnd = Math.max(groupEnd, end);
  }
  close();
  return placed;
}

export class CalendarView {
  mode = 'week';
  #turn = 0;

  constructor(app) {
    this.app = app;
    this.host = $('#view-calendar');
    this.title = h('h1');
    this.weekButton = h('button', { type: 'button', text: t('Week'), onclick: () => this.setMode('week') });
    this.monthButton = h('button', { type: 'button', text: t('Month'), onclick: () => this.setMode('month') });
    this.previous = h('button', { class: 'icon', type: 'button', onclick: () => this.move(-1) }, icon(ICONS.left));
    this.next = h('button', { class: 'icon', type: 'button', onclick: () => this.move(1) }, icon(ICONS.right));
    this.notice = h('div', { class: 'banner', hidden: true });
    this.grid = h('div', { class: 'grid-host' });
    this.host.append(h('header', { class: 'cal-head' }, this.title,
      h('div', { class: 'cal-tools' }, this.previous, h('button', { type: 'button', text: t('Today'), onclick: () => app.days.pick(new Date()) }), this.next,
        h('div', { class: 'switch', role: 'group', 'aria-label': t('Calendar range') }, this.weekButton, this.monthButton),
        h('button', { type: 'button', text: t('New event'), onclick: () => app.run('event.new') }))),
    this.notice, this.grid);
    this.#nameSteps();
  }

  #nameSteps() {
    const week = this.mode === 'week';
    name(this.previous, week ? t('Previous week') : t('Previous month'));
    name(this.next, week ? t('Next week') : t('Next month'));
  }

  setMode(mode) { this.mode = mode; this.scrolled = false; this.app.savePref('calendarMode', mode); this.render(); }

  move(step) {
    const day = this.app.state.day;
    this.app.days.pick(this.mode === 'week' ? addDays(day, 7 * step) : addMonths(day, step));
  }

  async render() {
    if (this.host.hidden) return;
    const turn = ++this.#turn, { day } = this.app.state, { cal } = this.app, week = this.mode === 'week';
    this.weekButton.setAttribute('aria-pressed', String(week));
    this.monthButton.setAttribute('aria-pressed', String(!week));
    this.#nameSteps();
    const from = week ? startOfWeek(day) : startOfWeek(new Date(day.getFullYear(), day.getMonth(), 1));
    const days = Array.from({ length: week ? 7 : 42 }, (_, i) => addDays(from, i));
    const last = days.at(-1);
    this.title.textContent = week && from.getMonth() !== last.getMonth()
      ? monthsTitle(from, last) : monthTitle(week ? from : day);
    this.grid.setAttribute('aria-busy', 'true');
    let events = [], failure = '';
    try { events = await cal.events(days[0], addDays(last, 1)); } catch (e) { failure = e.message; }
    if (turn !== this.#turn) return;
    this.grid.removeAttribute('aria-busy');
    const broken = cal.feeds.filter(f => f.state === 'error');
    this.notice.hidden = cal.connected && !failure && !broken.length;
    if (!cal.connected) {
      this.notice.replaceChildren(h('p', { text: t('No calendar is connected yet. Bring in iCloud, Google, Outlook or any iCal address.') }),
        h('button', { type: 'button', class: 'primary', text: t('Connect a calendar'), onclick: () => this.app.run('calendars') }));
    } else if (failure) {
      this.notice.replaceChildren(h('p', { text: t`The events could not be read: ${failure}` }), h('button', { type: 'button', text: t('Read again'), onclick: () => { cal.changed(); } }));
    } else if (broken.length) {
      this.notice.replaceChildren(h('p', { text: [t`${broken.map(f => f.name).join(', ')} could not be refreshed.`, broken[0].error, broken[0].data && t('The last saved copy is shown.')].filter(Boolean).join(' ') }),
        h('button', { type: 'button', text: t('See calendars'), onclick: () => this.app.run('calendars') }));
    }
    const old = $('.week-scroll', this.grid)?.scrollTop;
    this.grid.replaceChildren(week ? this.#week(days, events) : this.#month(days, events));
    const scroller = $('.week-scroll', this.grid);
    if (scroller) {
      if (this.scrolled && old !== undefined) scroller.scrollTop = old;
      else { scroller.scrollTop = 7.5 * HOUR; this.scrolled = true; }
    }
  }

  #dayHead(d) {
    const note = this.app.index.resolve(ymd(d)), today = sameDay(d, new Date());
    return h('button', { type: 'button', class: `day-head${today ? ' today' : ''}`, 'aria-pressed': String(sameDay(d, this.app.state.day)), 'aria-label': [longDay(d), today && t('today'), note && t('has a daily note')].filter(Boolean).join(', '), onclick: () => this.app.days.pick(d) },
      h('span', { text: weekday(d) }), h('strong', { text: String(d.getDate()) }), note && h('i', { class: 'has-note', tip: t('This day has a note') }));
  }

  #chip(e, extra = '') {
    const note = this.app.days.noteOf(e), past = e.end < Date.now();
    return h('button', { type: 'button', class: `chip ${extra}${past ? ' past' : ''}`, css: { '--tint': e.color }, tip: `${e.title}\n${eventTime(e)}\n${e.calendarName}`, onclick: () => this.app.days.show(e) },
      h('span', { class: 'chip-title', text: e.title }), !e.allDay && h('span', { class: 'chip-time', text: time(new Date(e.start)) }), note && h('i', { class: 'has-note', tip: t('This event has a note') }));
  }

  #week(days, events) {
    const now = new Date(), allDay = events.filter(e => e.allDay || e.end - e.start >= 86400000), timed = events.filter(e => !allDay.includes(e));
    const inDay = (e, d) => e.start < addDays(d, 1).getTime() && (e.end > d.getTime() || e.start >= d.getTime());
    const top = h('div', { class: 'week-top' }, h('div', { class: 'axis-gap' }), days.map(d => this.#dayHead(d)),
      h('div', { class: 'axis-gap all-day-label', text: allDay.length ? t('All day') : '' }),
      days.map(d => h('div', { class: 'all-day' }, allDay.filter(e => inDay(e, d)).map(e => this.#chip(e)))));
    const axis = h('div', { class: 'axis', 'aria-hidden': 'true' }, Array.from({ length: 23 }, (_, i) => {
      const at = new Date(2026, 0, 1, i + 1);
      return h('span', { css: { top: `${(i + 1) * HOUR}px` }, text: time(at) });
    }));
    const cols = days.map(d => {
      const start = d.getTime(), end = addDays(d, 1).getTime(), px = ms => ((Math.min(Math.max(ms, start), end) - start) / (end - start)) * 24 * HOUR;
      const col = h('div', { class: `day-col${sameDay(d, now) ? ' today' : ''}`, ondblclick: e => {
        if (e.target !== col) return;
        const hour = Math.floor((e.offsetY / HOUR) * 2) / 2;
        this.app.days.create(new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(hour), (hour % 1) * 60));
      } });
      for (const p of columns(timed.filter(e => inDay(e, d)))) {
        const y = px(p.e.start), height = Math.max(22, px(p.e.end) - y - 2);
        const chip = this.#chip(p.e, height < 40 ? 'short' : 'tall');
        chip.style.top = `${y}px`;
        chip.style.height = `${height}px`;
        chip.style.left = `calc(${(p.col / p.of) * 100}% + 2px)`;
        chip.style.width = `calc(${100 / p.of}% - 4px)`;
        col.append(chip);
      }
      if (sameDay(d, now)) col.append(h('div', { class: 'now-line', css: { top: `${px(now.getTime())}px` } }));
      return col;
    });
    return h('div', { class: 'week-scroll', tabindex: '0', role: 'region', 'aria-label': t('Week, hour by hour') }, h('div', { class: 'week' }, top, h('div', { class: 'week-body', css: { height: `${24 * HOUR}px` } }, axis, cols)));
  }

  #month(days, events) {
    const month = this.app.state.day.getMonth();
    return h('div', { class: 'month-scroll' }, h('div', { class: 'month' },
      days.slice(0, 7).map(d => h('div', { class: 'month-day-name', text: weekday(d) })),
      days.map(d => {
        const from = d.getTime(), to = addDays(d, 1).getTime();
        const list = events.filter(e => e.start < to && (e.end > from || e.start >= from)), room = list.length > 4 ? 3 : 4;
        return h('div', { class: `cell${d.getMonth() === month ? '' : ' other'}` }, this.#dayHead(d),
          list.slice(0, room).map(e => this.#chip(e)),
          list.length > room && h('button', { type: 'button', class: 'more', text: t`${list.length - room} more`, 'aria-label': t`${list.length - room} more events on ${longDay(d)}`, onclick: () => { this.app.state.day = startOfDay(d); this.setMode('week'); this.app.details.render(); } }));
      })));
  }

  // Moves the line that marks the current time.
  tick() {
    const line = $('.now-line', this.host), now = new Date();
    if (line) line.style.top = `${((now - startOfDay(now)) / 3600000) * HOUR}px`;
  }
}
