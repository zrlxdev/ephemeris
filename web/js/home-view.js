// Home: what needs you today, and where you were. Every line and every number is read from the notes and the calendars
// at the moment the page is drawn, and opens what it counts.
import { $, h } from './ui.js';
import { dial } from './dial.js';
import { openTasks, toggleTask } from './markdown.js';
import { byDate, whenDue } from './tasks.js';
import { dayWord } from './library-view.js';
import { addDays, ago, longDay, startOfDay, time, ymd } from './dates.js';
import { count, t } from './words.js';

const SOON = ['late', 'today', 'tomorrow', 'week'], ROWS = 8;

export class HomeView {
  #turn = 0;

  constructor(app) {
    this.app = app;
    this.host = $('#view-home');
    this.title = h('h1', { text: t('Home') });
    this.date = h('p', { class: 'hint' });
    this.today = h('section', { class: 'home-today', 'aria-labelledby': 'home-today' });
    this.tasks = h('section', { class: 'home-tasks', 'aria-labelledby': 'home-tasks' });
    this.recent = h('section', { 'aria-labelledby': 'home-recent' });
    this.kept = h('section', { 'aria-labelledby': 'home-kept' });
    this.numbers = h('section', { 'aria-labelledby': 'home-numbers' });
    this.host.append(h('div', { class: 'home' },
      h('header', { class: 'home-head' }, h('div', {}, this.title, this.date),
        h('div', { class: 'actions' }, h('button', { type: 'button', text: t("Today's note"), onclick: () => app.run('note.today') }), h('button', { type: 'button', text: t('Open the home note'), onclick: () => app.openHome() }))),
      h('div', { class: 'home-grid' }, h('div', { class: 'home-main' }, this.today, this.tasks), h('div', { class: 'home-side' }, this.recent, this.kept, this.numbers))));
  }

  async render() {
    if (this.host.hidden) return;
    const { app } = this, turn = ++this.#turn, day = startOfDay(new Date()), now = Date.now();
    this.date.textContent = longDay(day);
    const notes = [...app.index.notes.values()].filter(n => !app.archived(n.path));
    this.#tasks(notes, day);
    this.#recent(notes);
    this.#kept();
    this.#numbers(notes, day);
    // The calendars answer last: the rest of the page does not wait for them.
    const events = app.cal.connected ? await app.cal.events(day, addDays(day, 1)).catch(() => null) : [];
    if (turn !== this.#turn) return;
    const ahead = (events || []).filter(e => e.allDay || e.end > now);
    this.today.replaceChildren(h('h2', { id: 'home-today', text: t('Today') }), h('div', { class: 'home-day' }, h('div', { class: 'home-dial', 'aria-hidden': 'true' }, dial(day, events || [])),
      events === null ? h('p', { class: 'error', text: t('The calendars could not be read.') })
        : !app.cal.connected ? h('div', {}, h('p', { text: t('No calendar is connected yet.') }), h('button', { type: 'button', text: t('Connect a calendar'), onclick: () => app.run('calendars') }))
          : ahead.length ? h('ul', { class: 'home-events' }, ahead.map(e => h('li', {}, h('button', { type: 'button', onclick: () => app.days.show(e) },
            h('i', { class: 'swatch', css: { '--tint': e.color } }), h('span', { text: e.title }), h('small', { text: e.allDay ? t('All day') : e.start <= now ? t('now') : time(new Date(e.start)) })))))
            : h('p', { text: events.length ? t('Nothing else today.') : t('Nothing planned today.') })));
  }

  // Tasks that are late or due within a week, with a box that ticks them in their note.
  #tasks(notes, day) {
    const { app } = this, all = notes.filter(n => n.meta.todo).flatMap(n => openTasks(n).map(x => ({ ...x, n, name: n.name })));
    const soon = byDate(all.filter(x => x.due), day).filter(([when]) => SOON.includes(when)).flatMap(([, list]) => list), shown = soon.slice(0, ROWS);
    const left = all.length;
    this.tasks.replaceChildren(h('header', {}, h('h2', { id: 'home-tasks', text: t('Tasks due soon') }), h('small', { class: 'badge', text: String(soon.length) })),
      shown.length ? h('ul', { class: 'home-list' }, shown.map(x => h('li', {}, h('label', { class: 'task' }, h('input', { type: 'checkbox', onchange: () => { app.edit(x.n.path, toggleTask(x.n.content, x.line)); this.render(); } }), h('span', { text: x.text || t('Empty task') })),
        h('small', { class: `due ${whenDue(x.due, day)}`, text: dayWord(x.due) }), h('button', { type: 'button', class: 'mini note-of', text: x.name, 'aria-label': t`Open ${x.name} at this task`, onclick: () => app.openNote(x.n.path, { line: x.line }) }))))
        : h('p', { class: 'hint', text: left ? t('No task is due this week. Give a task a date in the library, or write 📅 and a date after it.') : t('No open task. In a note, start a line with - [ ] to make one.') }),
      left > 0 && h('button', { type: 'button', class: 'link', text: t`All open tasks by date (${left})`, onclick: () => { app.library.settings.tasksBy = 'date'; app.openTasks(); } }));
  }

  #recent(notes) {
    const { app } = this, last = [...notes].sort((a, b) => b.mtime - a.mtime).slice(0, 6);
    this.recent.replaceChildren(h('h2', { id: 'home-recent', text: t('Where you were') }), last.length
      ? h('ul', { class: 'home-list' }, last.map(n => h('li', {}, h('button', { type: 'button', class: 'home-row', onclick: () => app.openNote(n.path) }, h('span', { text: n.name }), h('small', { text: ago(n.mtime) })))))
      : h('p', { class: 'hint', text: t('Notes you write appear here.') }));
  }

  #kept() {
    const { app } = this, list = app.collections.list();
    this.kept.replaceChildren(h('h2', { id: 'home-kept', text: t('Collections') }), list.length
      ? h('ul', { class: 'home-list' }, list.map(c => { const n = app.collections.count(c); return h('li', {}, h('button', { type: 'button', class: 'home-row', tip: c.query, onclick: () => app.collections.open(c.id) }, h('span', { text: c.name }), h('small', { class: 'badge', text: String(n), 'aria-label': c.mode === 'tasks' ? count(n, 'open task') : count(n, 'note') }))); }))
      : h('p', { class: 'hint', text: t('Keep a search here, such as type:project status:doing, to find its notes again.') }),
      h('button', { type: 'button', class: 'link', text: t('New collection...'), onclick: () => app.collections.edit() }));
  }

  // The vault in numbers. Each one is counted now, from the notes, and opens the notes it counts.
  #numbers(notes, day) {
    const { app } = this, { index } = app, graph = index.graph(), today = ymd(day);
    const tasks = notes.reduce((s, n) => s + n.meta.todo, 0), late = notes.flatMap(n => (n.meta.todo ? openTasks(n) : [])).filter(x => x.due && x.due < today).length;
    const week = notes.filter(n => n.mtime > Date.now() - 7 * 86400000).length;
    const rows = [
      [notes.length, t('notes'), () => app.openLibrary({})],
      [index.boards.size, t('boards'), () => app.openBoard(null)],
      [graph.edges.length, t('links between notes'), () => app.show('map')],
      [tasks, t('open tasks'), () => { app.library.settings.tasksBy = 'note'; app.openTasks(); }],
      [late, t('late tasks'), () => { app.library.settings.tasksBy = 'date'; app.openTasks(); }],
      [week, t('notes changed in 7 days'), () => { app.library.settings.sort = 'edited'; app.openLibrary({}); }],
    ];
    this.numbers.replaceChildren(h('h2', { id: 'home-numbers', text: t('In this vault') }),
      h('ul', { class: 'home-numbers' }, rows.map(([n, what, go]) => h('li', {}, h('button', { type: 'button', onclick: go }, h('strong', { text: String(n) }), h('span', { text: what }))))));
  }
}
