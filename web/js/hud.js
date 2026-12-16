// The information column over the galaxy: today, recent edits, open tasks, folders.
// Every line is read from the vault or the calendars and opens what it names.
import { h } from './ui.js';
import { dial } from './dial.js';
import { t } from './words.js';
import { ago, time } from './dates.js';

export class Hud {
  constructor(app) {
    this.app = app;
    this.day = h('section', { 'aria-label': t('Today') });
    this.recent = h('section', { 'aria-label': t('Recent edits') });
    this.tasks = h('section', { 'aria-label': t('Open tasks') });
    this.legend = h('div', { class: 'sky-legend', role: 'group', 'aria-label': t('Folders') });
    this.host = h('div', { class: 'hud' }, this.day, this.recent, this.tasks, this.legend);
  }

  setDay(day, events) {
    const now = Date.now(), ahead = events.filter(e => !e.allDay && e.end > now).slice(0, 3), { cal } = this.app;
    this.day.replaceChildren(dial(day, events), ahead.length
      ? h('ul', {}, ahead.map(e => h('li', {}, h('button', { type: 'button', onclick: () => this.app.days.show(e) }, h('i', { class: 'swatch', css: { '--tint': e.color } }), h('span', { text: e.title }), h('small', { text: e.start <= now ? t('now') : time(new Date(e.start)) })))))
      : cal.connected ? h('p', { text: events.length ? t('Nothing else today.') : t('Nothing planned today.') }) : h('button', { type: 'button', class: 'link', text: t('Connect a calendar'), onclick: () => this.app.run('calendars') }));
  }

  render() {
    const { app } = this, { map } = app;
    if (!map?.groups) return;
    const notes = [...app.index.notes.values()].filter(n => !app.archived(n.path)).sort((a, b) => b.mtime - a.mtime), todo = notes.filter(n => n.meta.todo);
    const list = (title, total, rows, value) => [h('h2', {}, title, total !== null && h('small', { class: 'badge', text: String(total) })), h('ul', {}, rows.slice(0, 7).map(n => h('li', {}, h('button', { type: 'button', tip: n.name, 'data-tip-when': 'cut', onclick: () => app.openNote(n.path), onmouseenter: () => map.point(n.path), onmouseleave: () => map.point(null), onfocus: () => map.point(n.path), onblur: () => map.point(null) }, h('span', { text: n.name }), h('small', { text: String(value(n)) })))))];
    this.#swap(this.recent, notes.length ? list(t('Recent edits'), null, notes, n => ago(n.mtime)) : []);
    this.#swap(this.tasks, todo.length ? list(t('Open tasks'), todo.reduce((s, n) => s + n.meta.todo, 0), todo, n => n.meta.todo) : []);

    const { folder } = map.options;
    this.#swap(this.legend, map.groups.map(g => h('button', { type: 'button', 'aria-pressed': String(folder === g.name), tip: folder === g.name ? t('Show every folder') : t`Show only ${g.name}`,
      onclick: () => map.set({ folder: folder === g.name ? null : g.name }), onmouseenter: () => map.hint(g.name), onmouseleave: () => map.hint(null), onfocus: () => map.hint(g.name), onblur: () => map.hint(null) }, h('i', { css: { '--tint': map.colorOf(g.name) } }), h('span', { text: g.name }), h('small', { text: String(g.count) }))));
    this.legend.classList.toggle('filtered', !!folder);
  }

  // Replaces a list without losing the keyboard's place in it.
  #swap(host, content) {
    const at = host.contains(document.activeElement) ? [...host.querySelectorAll('button')].indexOf(document.activeElement) : -1;
    host.replaceChildren(...content);
    if (at >= 0) host.querySelectorAll('button')[at]?.focus();
  }
}
