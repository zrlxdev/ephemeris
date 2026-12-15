// The library: the same notes as a list, as cards, or in columns by status.
// It stores nothing of its own. A column is a property written in the notes, and dropping a card there changes that line.
import { $, h, menu } from './ui.js';
import { excerpt } from './markdown.js';
import { count, known, t } from './words.js';
import { ago } from './dates.js';

const PAGE = 100, SORTS = { edited: t('Last edited'), name: t('Name'), links: t('Most linked'), todo: t('Most open tasks') };
// The usual order of work, in both languages. A status that is not here stands in the middle.
const STEPS = [['to do', 'todo', 'à faire'], ['next', 'ensuite'], ['planning', 'à planifier', 'planifié'], ['doing', 'in progress', 'en cours'], ['waiting', 'en attente'], ['done', 'terminé', 'terminée', 'fait']];
const rank = v => { const i = STEPS.findIndex(s => s.includes(v.normalize('NFC').toLowerCase())); return i < 0 ? 3.5 : i; };
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

export class LibraryView {
  // Kept between two launches, unlike the filters.
  settings = { mode: 'list', sort: 'edited', by: 'status' };
  filter = { text: '', folder: '', tag: '' };
  shown = PAGE;

  constructor(app) {
    this.app = app;
    this.host = $('#view-library');
    try { Object.assign(this.settings, JSON.parse(app.prefs.library || '{}')); } catch { /* keep the defaults */ }
    this.search = h('input', { id: 'lib-text', type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: t('Words in the name'), oninput: () => this.#narrow({ text: this.search.value }) });
    const select = (id, change) => h('select', { id, onchange: e => change(e.target.value) });
    this.folder = select('lib-folder', folder => this.#narrow({ folder }));
    this.tag = select('lib-tag', tag => this.#narrow({ tag }));
    this.sort = select('lib-sort', sort => this.#keep({ sort }));
    this.by = select('lib-by', by => this.#keep({ by }));
    this.modes = ['list', 'cards', 'status'].map(mode => h('button', { type: 'button', 'data-mode': mode, text: { list: t('List'), cards: t('Cards'), status: t('Status') }[mode], onclick: () => this.#keep({ mode }) }));
    this.total = h('p', { class: 'hint', role: 'status' });
    this.clear = h('button', { type: 'button', text: t('Clear filters'), onclick: () => { this.only({}); this.render(); this.search.focus(); } });
    const field = (label, input) => h('div', { class: 'field' }, h('label', { for: input.id, text: label }), input);
    this.byField = field(t('Columns'), this.by);
    this.body = h('div', { class: 'lib-body' });
    this.host.append(h('header', { class: 'lib-head' }, h('div', {}, h('h1', { text: t('Library') }), this.total), h('div', { class: 'switch', role: 'group', 'aria-label': t('Show the notes as') }, this.modes)),
      h('div', { class: 'lib-tools' }, field(t('Find'), this.search), field(t('Folder'), this.folder), field(t('Tag'), this.tag), field(t('Sort by'), this.sort), this.byField, this.clear), this.body);
  }

  #keep(change) { Object.assign(this.settings, change); this.shown = PAGE; this.app.savePref('library', JSON.stringify(this.settings)); this.render(); }
  #narrow(change) { Object.assign(this.filter, change); this.shown = PAGE; this.render(); }
  // Starts again from one filter, for instance the folder named above a note.
  only(filter) { this.filter = { text: '', folder: '', tag: '', ...filter }; this.shown = PAGE; }

  #options(select, rows, value) {
    select.replaceChildren(...rows.map(([v, text]) => h('option', { value: v, text })));
    select.value = value;
  }

  #notes() {
    const { index } = this.app, { text, folder, tag } = this.filter, words = text.trim().toLowerCase(), links = new Map(index.graph().nodes.map(n => [n.id, n.links]));
    const order = { edited: (a, b) => b.mtime - a.mtime, links: (a, b) => links.get(b.path) - links.get(a.path), todo: (a, b) => b.meta.todo - a.meta.todo }[this.settings.sort] || (() => 0);
    this.links = links;
    return [...index.notes.values()].filter(n => (!words || n.name.toLowerCase().includes(words)) && (!folder || n.folder === folder || n.folder.startsWith(`${folder}/`)) && (!tag || [...n.meta.tags].some(x => same(x, tag) || x.toLowerCase().startsWith(`${tag.toLowerCase()}/`))))
      .sort((a, b) => order(a, b) || a.name.localeCompare(b.name, 'en', { numeric: true }));
  }

  render() {
    if (this.host.hidden) return;
    const { index } = this.app, { settings, filter } = this, all = index.notes.size;
    // Only folders that hold a note, with the folders above them.
    const folders = [...new Set([...index.notes.values()].flatMap(n => n.folder.split('/').map((_, i, parts) => parts.slice(0, i + 1).join('/'))))].filter(Boolean);
    const groups = index.properties().map(p => p.name), by = groups.includes(settings.by) ? settings.by : 'status';
    if (filter.folder && !folders.includes(filter.folder)) filter.folder = '';
    this.#options(this.folder, [['', t('Every folder')], ...[...folders].sort((a, b) => a.localeCompare(b)).map(f => [f, f.split('/').join(' / ')])], filter.folder);
    const tags = index.tags();
    if (filter.tag && !tags.some(x => same(x.name, filter.tag))) filter.tag = '';
    this.#options(this.tag, [['', t('Every tag')], ...tags.map(x => [x.name, `#${x.name} (${x.count})`])], filter.tag);
    this.#options(this.sort, Object.entries(SORTS), settings.sort);
    this.#options(this.by, [...new Set(['status', ...groups])].map(g => [g, known(g)]), by);
    this.byField.hidden = settings.mode !== 'status' || groups.filter(g => g !== 'status').length === 0;
    if (document.activeElement !== this.search) this.search.value = filter.text;
    for (const b of this.modes) b.setAttribute('aria-pressed', String(b.dataset.mode === settings.mode));
    const notes = this.#notes(), narrowed = !!(filter.text.trim() || filter.folder || filter.tag);
    this.total.textContent = narrowed ? t`${notes.length} of ${count(all, 'note')}` : count(all, 'note');
    this.clear.hidden = !narrowed;

    const focused = this.body.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    if (!notes.length) this.#empty(all);
    else if (settings.mode === 'status') this.#columns(notes, by);
    else {
      const some = notes.slice(0, this.shown), more = notes.length - some.length;
      this.body.replaceChildren(settings.mode === 'cards' ? h('ul', { class: 'lib-cards' }, some.map(n => h('li', {}, this.#tile(n)))) : this.#table(some, by, groups.includes(by)),
        ...(more > 0 ? [h('button', { type: 'button', class: 'lib-more', 'data-key': 'more', text: t`Show ${Math.min(PAGE, more)} more`, onclick: () => { this.shown += PAGE; this.render(); } })] : []));
    }
    if (focused) [...this.body.querySelectorAll('[data-key]')].find(b => b.dataset.key === focused)?.focus({ preventScroll: true });
  }

  #empty(all) {
    this.body.replaceChildren(h('div', { class: 'blank' }, h('h2', { text: all ? t('No note matches') : t('This vault has no notes yet') }), h('p', { text: all ? t('Nothing fits these filters together.') : t('Notes you write appear here.') }),
      h('div', { class: 'actions' }, all ? h('button', { type: 'button', class: 'primary', text: t('Show every note'), onclick: () => { this.only({}); this.render(); } }) : h('button', { type: 'button', class: 'primary', text: t('New note'), onclick: () => this.app.run('note.new') }))));
  }

  #value(n, by) { const v = n.meta.data[by]; return typeof v === 'string' ? v : ''; }
  #tags(n) { return [...n.meta.tags].map(x => `#${x}`).join(' '); }

  #table(notes, by, has) {
    const some = (n, one) => (n ? count(n, one) : '');
    return h('table', { class: 'lib-table' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: t('Note') }), has && h('th', { scope: 'col', text: known(by)[0].toUpperCase() + known(by).slice(1) }), h('th', { scope: 'col', class: 'wide', text: t('Open tasks') }), h('th', { scope: 'col', class: 'wide', text: t('Links') }), h('th', { scope: 'col', class: 'wide', text: t('Tags') }), h('th', { scope: 'col', text: t('Edited') }))),
      h('tbody', {}, notes.map(n => h('tr', {}, h('td', {}, h('button', { type: 'button', class: 'lib-name', 'data-key': n.path, onclick: () => this.app.openNote(n.path) }, h('strong', { text: n.name }), n.folder && h('small', { text: n.folder }))),
        has && h('td', { text: this.#value(n, by) }), h('td', { class: 'wide', text: some(n.meta.todo, 'task') }), h('td', { class: 'wide', text: some(this.links.get(n.path), 'link') }), h('td', { class: 'wide', text: this.#tags(n) }), h('td', { class: 'nowrap', text: ago(n.mtime) })))));
  }

  // The first words tell two notes apart when their names do not.
  #tile(n, more = {}) {
    return h('button', { type: 'button', class: 'tile', 'data-key': n.path, onclick: () => this.app.openNote(n.path), ...more }, h('strong', { text: n.name }), h('span', { class: 'tile-text', text: excerpt(n.content, n.name, 150) || t('Empty note') }),
      h('small', { text: [n.folder, n.meta.todo && t`${n.meta.todo} to do`, this.#tags(n)].filter(Boolean).join(', ') }));
  }

  #columns(notes, by) {
    const { app } = this, found = app.index.properties().find(p => p.name === by)?.values || [];
    const values = [...found].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    const move = (path, value) => { app.setProperty(path, by, value); };
    const column = value => {
      const here = notes.filter(n => same(this.#value(n, by), value)), title = value || t`No ${known(by)}`, few = here.slice(0, 40);
      const zone = h('section', { class: 'column', 'aria-label': `${title}, ${here.length}`,
        ondragover: e => { if (!e.dataTransfer.types.includes('application/x-ephemeris-file')) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; zone.classList.add('drop'); },
        ondragleave: e => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('drop'); },
        ondrop: e => { const path = e.dataTransfer.getData('application/x-ephemeris-file'); zone.classList.remove('drop'); if (!path) return; e.preventDefault(); if (app.index.notes.has(path)) move(path, value); } },
      h('h2', {}, h('span', { text: title }), h('small', { text: String(here.length) })),
      here.length ? h('ul', {}, few.map(n => {
        const change = h('button', { type: 'button', class: 'mini', 'data-key': `${n.path} move`, text: t('Move'), 'aria-label': t`Change the ${known(by)} of ${n.name}`, 'aria-haspopup': 'menu',
          onclick: () => menu(change, [...values.filter(v => !same(v, this.#value(n, by))).map(v => ({ label: v, run: () => move(n.path, v) })), value && { label: t`No ${known(by)}`, run: () => move(n.path, '') }, { label: t('Another one...'), run: () => app.statusDialog(n.path, by) }]) });
        return h('li', {}, this.#tile(n, { draggable: 'true', ondragstart: e => { e.dataTransfer.setData('application/x-ephemeris-file', n.path); e.dataTransfer.effectAllowed = 'copyMove'; } }), change);
      })) : h('p', { class: 'hint', text: t('Drop a note here.') }), here.length > few.length && h('p', { class: 'hint', text: t`${here.length - few.length} more. Use the filters to narrow the list.` }));
      return zone;
    };
    this.body.replaceChildren(...(values.length ? [] : [h('p', { class: 'lib-tip', text: t`No note has a ${known(by)} yet. Use Move on a card to give it one: each value becomes a column.` })]), h('div', { class: 'columns' }, [...values, ''].map(column)));
  }
}
