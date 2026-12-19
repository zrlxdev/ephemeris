// The side bar: pages to go to, then sections. Favourites and the sections made by the user hold files in a free order;
// Recent fills itself; Files is the vault as it is on the disk; Archive is one folder of it, shown apart.
// The order, the favourites and what is open are kept for each vault, in the settings of the app and never in the vault.
import { $, h, icon, ICONS, menu, confirm } from './ui.js';
import { Tree } from './tree.js';
import { newBoard, newFolder, fileActions, sectionDialog } from './file-dialogs.js';
import { baseName, folderOf, isBoard, joinPath } from './vault-index.js';
import { homeOf } from './orbits.js';
import { isDated } from './places.js';
import { count, keys, t } from './words.js';

const GO = ['home', 'today', 'tasks', 'boards'], SECTIONS = ['fav', 'collections', 'recent', 'files', 'archive'], RECENT = 6;
const FILE = 'application/x-ephemeris-file', PLACE = 'application/x-ephemeris-place';
// The sphere and its orbit, the hand of the dial, a ticked box, two linked cards.
const SIGNS = { home: 'M3.5 9L10 3.5L16.5 9V16.5H12V12H8V16.5H3.5z', today: 'M10 3.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M10 10V6M10 10l2.8 1.8', tasks: 'M3.5 3.5h13v13h-13zM6.5 10l2.5 2.5 4.5-5', boards: 'M2.5 4h6.5v5h-6.5zM11 11h6.5v5h-6.5zM5.75 9v4.5H11' };
const coarse = matchMedia('(pointer: coarse)');
const order = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;
const without = (list, x) => list.filter(y => y !== x);
// Puts x in front of the item at `at`, counted before x was taken out.
const place = (list, x, at) => { const was = list.indexOf(x), out = without(list, x); out.splice(was >= 0 && was < at ? at - 1 : at, 0, x); return out; };

export class Sidebar {
  #cache = null;
  #dragged = null;

  constructor(app) {
    this.app = app;
    this.tree = new Tree($('#tree'), { draw: row => this.#draw(row), open: (row, yes) => this.#open(row, yes), move: (row, step) => this.#step(row, step) });
    this.names = { home: t('Home'), today: t("Today's note"), tasks: t('Tasks'), boards: t('Boards'), fav: t('Favourites'), collections: t('Collections'), recent: t('Recent'), files: t('Files'), archive: t('Archive') };
    this.#listen();
    coarse.addEventListener('change', () => this.render());
  }

  // --- What is kept ---

  // Called when a vault opens. Anything unreadable or unknown is left out, anything missing takes its usual place.
  enter() {
    const { app } = this, list = x => (Array.isArray(x) ? x.filter(y => typeof y === 'string') : []), saved = app.ownJson('sidebar', {});
    const go = list(saved.go).filter(id => GO.includes(id)), known = (Array.isArray(saved.sections) ? saved.sections : []).filter(s => s && (SECTIONS.includes(s.id) || (typeof s.name === 'string' && /^s\w+$/.test(s.id))));
    this.go = [...new Set([...go, ...GO])];
    // A section that is new in this version takes its place after the one before it in the usual order.
    const sections = [...known];
    SECTIONS.forEach((id, i) => {
      if (sections.some(s => s.id === id)) return;
      const after = SECTIONS.slice(0, i).reverse().map(x => sections.findIndex(s => s.id === x)).find(k => k >= 0);
      sections.splice(after === undefined ? sections.length : after + 1, 0, { id });
    });
    this.sections = sections.map(s => (s.id === 'fav' || s.name ? { id: s.id, name: s.name, items: list(s.items) } : { id: s.id }));
    // The archive is closed until it is asked for, and so are collections until there is one.
    this.shut = new Set(saved.shut ? list(saved.shut) : ['archive']);
    if (!known.some(s => s.id === 'collections') && !app.collections.list().length) this.shut.add('collections');
    this.recents = list(app.ownJson('recent', []));
    this.closed = new Set(list(app.ownJson('closed', [])));
    this.#cache = null;
    this.tree.host.scrollTop = 0;
  }

  #keep() { this.app.saveOwn('sidebar', JSON.stringify({ go: this.go, sections: this.sections, shut: [...this.shut] })); this.render(); }

  // The sections that hold files chosen by the user, favourites first.
  lists() { return this.sections.filter(s => s.items).map(s => ({ id: s.id, name: s.name || this.names.fav })); }
  #section(id) { return this.sections.find(s => s.id === id); }
  starred(path) { return this.#section('fav').items.includes(path); }
  unfold(id) { if (this.shut.delete(id)) this.#keep(); }

  star(path) {
    const fav = this.#section('fav');
    if (fav.items.includes(path)) fav.items = without(fav.items, path); else { fav.items.push(path); this.shut.delete('fav'); }
    this.#keep();
  }
  add(id, path, at = Infinity) { const s = this.#section(id); s.items = place(s.items, path, Math.min(at, s.items.length)); this.shut.delete(id); this.#keep(); }
  remove(id, path) { const s = this.#section(id); s.items = without(s.items, path); this.#keep(); }
  create(name, items = []) {
    const id = `s${Date.now().toString(36)}`;
    this.sections.splice(this.sections.findIndex(s => s.id === 'fav') + 1, 0, { id, name, items });
    this.#keep();
    this.tree.go(id);
  }
  async #drop(id) {
    const s = this.#section(id);
    if (s.items.length && !(await confirm(t`Remove the section "${s.name}"?`, t('Only the section goes away. Its files stay in the vault.'), t('Remove')))) return;
    this.sections = this.sections.filter(x => x !== s);
    this.#keep();
  }

  // A file was opened: it comes first in Recent, and the folders above it are open.
  opened(path) {
    this.recents = [path, ...without(this.recents, path)].slice(0, 20);
    this.app.saveOwn('recent', JSON.stringify(this.recents));
    let shown = false;
    for (let f = folderOf(path); f; f = folderOf(f)) shown = this.closed.delete(f) || shown;
    if (shown) this.#keepClosed();
  }
  #keepClosed() { this.#cache = null; this.app.saveOwn('closed', JSON.stringify([...this.closed])); }

  moved(from, to) {
    const follow = list => list.map(p => (p === from ? to : p));
    this.recents = follow(this.recents);
    for (const s of this.sections) if (s.items) s.items = follow(s.items);
    this.app.saveOwn('recent', JSON.stringify(this.recents));
    this.app.saveOwn('sidebar', JSON.stringify({ go: this.go, sections: this.sections, shut: [...this.shut] }));
  }

  // --- Rows ---

  render() {
    if ($('#files').hidden || !this.sections) return;
    const { app } = this, { index } = app, tall = coarse.matches ? 44 : 30, rows = [], shown = path => app.file(path);
    this.current = app.state.view === 'boards' ? app.state.board : app.state.current;
    const todo = [...index.notes.values()].reduce((n, x) => n + (app.archived(x.path) ? 0 : x.meta.todo), 0);
    const counts = { tasks: todo, boards: index.boards.size };
    this.go.forEach((id, i) => rows.push({ kind: 'go', key: id, id, name: this.names[id], count: counts[id] || 0, height: tall + 2, level: 1, place: i + 1, of: this.go.length + this.sections.length }));
    const trees = this.#trees();
    this.sections.forEach((s, i) => {
      const items = s.items ? s.items.map(shown).filter(Boolean) : s.id === 'recent' ? this.recents.map(shown).filter(Boolean).slice(0, RECENT) : null, inside = trees[s.id], open = !this.shut.has(s.id);
      const many = s.id === 'archive' ? inside.count : 0;
      rows.push({ kind: 'section', key: s.id, id: s.id, name: s.name || this.names[s.id], count: many, open, height: tall + 12, level: 1, place: this.go.length + i + 1, of: this.go.length + this.sections.length });
      if (!open) return;
      if (s.id === 'collections') {
        const kept = app.collections.list();
        kept.forEach((c, k) => rows.push({ kind: 'collection', key: `collections:${c.id}`, id: c.id, c, name: c.name, count: app.collections.count(c), height: tall, level: 2, place: k + 1, of: kept.length }));
        if (!kept.length) rows.push({ kind: 'hint', key: 'collections:hint', section: s.id, text: t('Searches you keep appear here.'), still: true, height: 46, level: 2, place: 1, of: 1 });
        return;
      }
      if (items) items.forEach((n, k) => rows.push({ kind: 'file', key: `${s.id}:${n.path}`, section: s.id, n, name: n.name, height: tall, level: 2, place: k + 1, of: items.length }));
      // One by one: a spread of ten thousand rows would overflow the stack of the engine.
      else for (const r of inside.rows) rows.push(r);
      if (!(items || inside.rows).length) {
        const text = { recent: t('Files you open appear here.'), files: t('No notes yet.'), archive: t('Archive a note from its menu to put it away here.') }[s.id] || t('Drag a note here, or pick it in the menu of a note.');
        rows.push({ kind: 'hint', key: `${s.id}:hint`, section: s.id, text, still: true, height: 46, level: 2, place: 1, of: 1 });
      }
    });
    this.tree.set(rows);
  }

  // Files and Archive as rows. Sorting thousands of names takes time, so it is done again only when one appears, goes away or is hidden.
  #trees() {
    const { app } = this, { index, folders } = app, home = app.archiveFolder, tall = coarse.matches ? 44 : 30;
    const now = [index.shape, folders, home, tall];
    if (this.#cache && now.every((x, i) => x === this.#cache.of[i])) return this.#cache;
    const fresh = path => ({ folders: new Map(), files: [], path });
    const root = fresh('');
    const dig = path => {
      let at = root;
      for (const part of path.split('/')) { if (!part) continue; if (!at.folders.has(part)) at.folders.set(part, fresh(joinPath(at.path, part))); at = at.folders.get(part); }
      return at;
    };
    folders.forEach(dig);
    for (const files of [index.notes, index.boards]) for (const n of files.values()) dig(n.folder).files.push(n);
    const put = (node, section, level, rows) => {
      const inner = [...node.folders].filter(([, f]) => f.path !== home).sort((a, b) => order(a[0], b[0])), down = isDated(node.path, node.files) ? -1 : 1, of = inner.length + node.files.length;
      inner.forEach(([name, f], i) => {
        const open = !this.closed.has(f.path);
        rows.push({ kind: 'folder', key: `${section}:${f.path}`, section, path: f.path, name, open, height: tall, level, place: i + 1, of });
        if (open) put(f, section, level + 1, rows);
      });
      node.files.sort((a, b) => down * order(a.name, b.name)).forEach((n, i) => rows.push({ kind: 'file', key: `${section}:${n.path}`, section, n, name: n.name, height: tall, level, place: inner.length + i + 1, of }));
      return rows;
    };
    const count = node => node.files.length + [...node.folders.values()].reduce((n, f) => n + count(f), 0), away = root.folders.get(home);
    return (this.#cache = { of: now, files: { rows: put(root, 'files', 2, []) }, archive: { rows: away ? put(away, 'archive', 2, []) : [], count: away ? count(away) : 0 } });
  }

  #draw(row) {
    const more = () => h('button', { class: 'icon row-more', type: 'button', 'aria-label': t`Actions for ${row.name}`, 'aria-haspopup': 'menu', onclick: e => menu(e.currentTarget, this.#menu(row)) }, icon(ICONS.more, 'dots'));
    const indent = { '--deep': row.level - 2 };
    if (row.kind === 'hint') return h('div', { class: 'row hint', role: 'none' }, h('p', { text: row.text }));
    if (row.kind === 'go') {
      return h('div', { class: 'row', role: 'none' }, h('button', { type: 'button', class: 'go', draggable: 'true', 'data-go': row.id, 'aria-current': this.#here(row.id) ? 'page' : null, onclick: () => this.#go(row.id) },
        icon(SIGNS[row.id]), h('span', { text: row.name }), row.count > 0 && h('small', { class: 'badge', text: String(row.count) })), more());
    }
    if (row.kind === 'section') {
      return h('div', { class: 'row', role: 'none' }, h('button', { type: 'button', class: 'section', draggable: 'true', 'data-section': row.id, onclick: () => this.#open(row, !row.open) },
        h('span', { text: row.name }), icon('M7.5 5.5L12.5 10l-5 4.5'), row.count > 0 && h('small', { class: 'badge', text: String(row.count) })), more());
    }
    if (row.kind === 'folder') {
      return h('div', { class: 'row', role: 'none' }, h('button', { type: 'button', class: 'folder', css: indent, 'data-path': row.path, 'data-in': row.section, tip: row.name, 'data-tip-when': 'cut', onclick: () => this.#open(row, !row.open) },
        icon('M7.5 5.5L12.5 10l-5 4.5'), h('span', { text: row.name })), more());
    }
    if (row.kind === 'collection') {
      const here = this.app.state.view === 'library' && this.app.library.collection === row.id && this.app.library.title.textContent === row.name;
      return h('div', { class: 'row', role: 'none' }, h('button', { type: 'button', class: 'file collection', css: indent, 'data-collection': row.id, 'aria-current': here ? 'page' : null, tip: row.c.query, onclick: () => this.app.collections.open(row.id) },
        h('span', { text: row.name }), h('small', { class: 'badge', text: String(row.count), 'aria-label': row.c.mode === 'tasks' ? count(row.count, 'open task') : count(row.count, 'note') })), more());
    }
    const { path } = row.n, board = isBoard(path);
    return h('div', { class: 'row', role: 'none' }, h('button', { type: 'button', class: 'file', css: indent, draggable: 'true', 'data-path': path, 'data-in': row.section, 'aria-current': path === this.current ? 'page' : null, tip: row.name, 'data-tip-when': 'cut', onclick: () => this.app.open(path) },
      h('span', { text: row.name }), board && h('small', { class: 'badge', text: t('board') })), more());
  }

  #here(id) {
    const { view, current, board } = this.app.state;
    return id === 'home' ? view === 'home' : id === 'tasks' ? view === 'library' && this.app.library.settings.mode === 'tasks' : id === 'boards' ? view === 'boards' && !board : false;
  }

  home() { return homeOf([...this.app.index.notes.values()].filter(n => !n.folder).map(n => ({ id: n.path, name: n.name, folder: '', written: true }))); }

  #go(id) {
    const { app } = this;
    app.panels.lead(id === 'tasks' ? 'library' : id === 'boards' ? 'boards' : id === 'home' ? 'home' : 'notes');
    if (id === 'home') app.show('home');
    else if (id === 'today') app.days.open(new Date());
    else if (id === 'tasks') app.openTasks();
    else app.openBoard(null);
    if (id !== 'boards') app.panels.leave();
  }

  #open(row, yes) {
    if (row.kind === 'section') { if (yes) this.shut.delete(row.id); else this.shut.add(row.id); this.#keep(); return; }
    if (row.kind !== 'folder') return;
    if (yes) this.closed.delete(row.path); else this.closed.add(row.path);
    this.#keepClosed();
    this.render();
  }

  // --- Menus ---

  #menu(row) {
    const { app } = this, up = { label: t('Move up'), keys: '⌥↑', run: () => this.#step(row, -1), disabled: !this.#can(row, -1) }, down = { label: t('Move down'), keys: '⌥↓', run: () => this.#step(row, 1), disabled: !this.#can(row, 1) };
    const create = { label: t('New section...'), run: () => sectionDialog(app) };
    if (row.kind === 'go') return [up, down];
    if (row.kind === 'section') {
      const own = this.#section(row.id);
      return [
        row.id === 'files' && { label: t('New note'), keys: '⌘N', run: () => app.newNote('') }, row.id === 'files' && { label: t('New project, person or other type'), keys: '⌥⌘N', run: () => app.run('object.new') }, row.id === 'files' && { label: t('New folder...'), keys: '⇧⌘N', run: () => newFolder(app) }, row.id === 'files' && { label: t('New board...'), keys: '⇧⌘B', run: () => newBoard(app) },
        row.id === 'files' && { label: t('Close every folder'), run: () => { for (const f of app.folders) this.closed.add(f); this.#keepClosed(); this.render(); } },
        row.id === 'collections' && { label: t('New collection...'), run: () => app.collections.edit() },
        row.id === 'recent' && { label: t('Clear this list'), disabled: !this.recents.length, run: () => { this.recents = []; app.saveOwn('recent', '[]'); this.render(); } },
        own.name && { label: t('Rename...'), run: () => this.#rename(own) }, own.name && { label: t('Remove the section'), run: () => this.#drop(own.id) },
        '-', up, down, '-', create].filter(Boolean);
    }
    if (row.kind === 'collection') {
      return [{ label: t('Open'), run: () => app.collections.open(row.id) }, { label: t('Change...'), run: () => app.collections.edit(row.c) }, '-', up, down, '-', { label: t('Remove the collection'), run: () => app.collections.remove(row.id) }];
    }
    if (row.kind === 'folder') {
      return [{ label: t('New note here'), run: () => app.newNote(row.path) }, { label: t('New folder here...'), run: () => newFolder(app, row.path) }, { label: t('Show in the library'), run: () => { app.panels.lead('library'); app.openLibrary({ folder: row.path }); } }, '-',
        { label: t('Show in Finder'), run: () => app.ask('vault.reveal', { path: row.path }) }, '-', { label: t('Move to Trash'), run: () => app.trashFolder(row.path) }];
    }
    const list = this.#section(row.section);
    return [...(list.items ? [up, down, list.id !== 'fav' && { label: t`Take out of "${list.name}"`, run: () => this.remove(list.id, row.n.path) }, '-'] : []), ...fileActions(app, row.n.path)];
  }

  async #rename(section) {
    const { form } = await import('./ui.js');
    form(t('Rename the section'), [{ name: 'name', label: t('Name'), value: section.name, required: true }], t('Rename'), ({ name }) => { section.name = name; this.#keep(); });
  }

  // --- Free order ---

  // The list a row belongs to, and its rank there.
  #rank(row) {
    if (row.kind === 'go') return [this.go, this.go.indexOf(row.id)];
    if (row.kind === 'collection') { const list = this.app.collections.list().map(c => c.id); return [list, list.indexOf(row.id)]; }
    if (row.kind === 'section') return [this.sections, this.sections.findIndex(s => s.id === row.id)];
    const items = row.kind === 'file' && this.#section(row.section).items;
    return items ? [items, items.indexOf(row.n.path)] : [null, -1];
  }
  #can(row, step) { const [list, at] = this.#rank(row); return !!list && at + step >= 0 && at + step < list.length; }
  #step(row, step) {
    if (!this.#can(row, step)) return;
    const [list, at] = this.#rank(row);
    if (row.kind === 'collection') { this.app.collections.move(row.id, step); this.tree.go(row.key); return; }
    [list[at], list[at + step]] = [list[at + step], list[at]];
    this.#keep();
    this.tree.go(row.key);
  }

  // What letting go over a row would do: { mark, run }, or null.
  #target(row, below) {
    const what = this.#dragged, { app } = this;
    if (!row || !what) return null;
    const side = below ? 'after' : 'before', section = row.kind === 'section' ? row.id : row.section;
    if (what.kind === 'go') return row.kind === 'go' && row.id !== what.id ? { mark: side, run: () => { this.go = place(this.go, what.id, this.go.indexOf(row.id) + below); this.#keep(); } } : null;
    if (what.kind === 'section') {
      if (!section || section === what.id || row.kind !== 'section') return null;
      const moved = this.#section(what.id), at = this.sections.findIndex(s => s.id === section);
      return { mark: side, run: () => { this.sections = place(this.sections, moved, at + below); this.#keep(); } };
    }
    const { path } = what, list = this.#section(section);
    if (!list) return null;
    if (list.items) {
      if (row.kind !== 'file') return { mark: 'over', run: () => this.add(section, path, row.kind === 'section' ? 0 : undefined) };
      return row.n.path === path ? null : { mark: side, run: () => this.#carry(what, section, list.items.indexOf(row.n.path) + below) };
    }
    if (row.kind === 'folder') return row.path === folderOf(path) ? null : { mark: 'over', run: () => app.move(path, row.path) };
    if (row.kind === 'section' && row.id === 'files' && folderOf(path)) return app.archived(path) ? { mark: 'over', run: () => app.archive(path) } : { mark: 'over', run: () => app.move(path, '') };
    if (row.kind === 'section' && row.id === 'archive' && !app.archived(path)) return { mark: 'over', run: () => app.archive(path) };
    return null;
  }

  // From one section of the user to another, a file moves. From anywhere else it is added.
  #carry(what, section, at) {
    if (what.section !== section && this.#section(what.section)?.items) this.#section(what.section).items = without(this.#section(what.section).items, what.path);
    this.add(section, what.path, at);
  }

  #listen() {
    const { host } = this.tree;
    let marked = null;
    const clear = () => { marked?.classList.remove('before', 'after', 'over'); marked = null; };
    host.addEventListener('contextmenu', e => { const row = this.tree.row(e.target); if (!row || row.still) return; e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, this.#menu(row)); });
    host.addEventListener('dragstart', e => {
      const row = this.tree.row(e.target);
      if (!row) return;
      this.#dragged = row.kind === 'file' ? { kind: 'file', path: row.n.path, section: row.section } : { kind: row.kind, id: row.id };
      e.dataTransfer.effectAllowed = 'copyMove';
      // Boards and the status columns of the library take files too.
      if (row.kind === 'file') e.dataTransfer.setData(FILE, row.n.path); else e.dataTransfer.setData(PLACE, row.id);
    });
    const find = e => {
      // A card of the library can be dropped here as well; what it holds is only known once it is let go.
      if (!this.#dragged && e.dataTransfer.types.includes(FILE)) this.#dragged = { kind: 'file', path: e.dataTransfer.getData(FILE), section: null };
      const el = e.target.closest?.('.row'), r = el?.getBoundingClientRect();
      return { el, goal: el && this.#target(this.tree.row(el), Number(e.clientY > r.top + r.height / 2)) };
    };
    host.addEventListener('dragover', e => {
      const { el, goal } = find(e);
      if (marked !== el || !goal) clear();
      if (!goal) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      el.classList.remove('before', 'after', 'over');
      el.classList.add(goal.mark);
      marked = el;
    });
    host.addEventListener('dragleave', e => { if (!host.contains(e.relatedTarget)) clear(); });
    host.addEventListener('drop', e => {
      const path = e.dataTransfer.getData(FILE);
      if (this.#dragged?.kind === 'file' && path) this.#dragged.path = path;
      const { goal } = find(e);
      clear();
      this.#dragged = null;
      if (!goal) return;
      e.preventDefault();
      goal.run();
    });
    addEventListener('dragend', () => { clear(); this.#dragged = null; });
  }

  // The menu beside the name of the vault: new things, then this vault and the others.
  vaultMenu(button) {
    const { app } = this, run = id => { const c = app.commands.find(x => x.id === id); return { label: c.label, keys: c.key, run: () => app.run(id) }; };
    menu(button, [run('note.new'), run('object.new'), run('board.new'), run('folder.new'), { label: t('New section...'), run: () => sectionDialog(app) }, '-', run('vault.reveal'), run('panel.files'), '-',
      ...(app.otherVaults || []).slice(0, 8).map(v => ({ label: t`Go to "${v.name}"`, run: () => app.switchVault(v.id) })), run('vault.open'), run('vault.create')]);
  }
}
