// Application state, commands and panels.
import { assetUrl, call, isNative } from './bridge.js';
import { $, h, icon, ICONS, toast, dialog, form, confirm, menu } from './ui.js';
import { VaultIndex, baseName, folderOf, joinPath, cleanName, isBoard } from './vault-index.js';
import { quoteYaml, setProperty } from './markdown.js';
import { boardText, freeSpot, newId, parseBoard, NOTE } from './board.js';
import { Calendars } from './calendars.js';
import { setupDialog } from './setup.js';
import { NotesView } from './notes-view.js';
import { GalaxyView } from './galaxy-view.js';
import { Sky, rotation } from './sky.js';
import { CalendarView } from './calendar-view.js';
import { BoardsView } from './boards-view.js';
import { LibraryView } from './library-view.js';
import { nearby } from './nearby.js';
import { openPalette } from './palette.js';
import { dial } from './dial.js';
import { starter } from './starter.js';
import { isDated, place } from './places.js';
import { count, current, keys, known, t } from './words.js';
import { addDays, eventTime, fromYmd, hm, longDay, prefs as datePrefs, sameDay, startOfDay, time, until, ymd } from './dates.js';

const narrow = matchMedia('(max-width: 980px)');
const tiny = matchMedia('(max-width: 720px)');
const VIEWS = { map: t('Galaxy'), notes: t('Notes'), calendar: t('Calendar'), boards: t('Boards'), library: t('Library') };

class App {
  index = new VaultIndex();
  cal = new Calendars();
  folders = [];
  vaultName = '';
  // Panels stay out of the way: each view opens only what it needs, then remembers the choice.
  panels = { map: { files: false, side: false }, notes: { files: true, side: true }, calendar: { files: false, side: true }, boards: { files: true, side: false }, library: { files: false, side: false } };
  // trail: the places visited, [{ view, path }], for Back and Forward.
  state = { view: 'map', current: null, board: null, mode: 'read', day: startOfDay(new Date()), closed: new Set(), trail: [], at: -1 };
  #scanning = null;
  #again = false;
  #changes = 0;
  #sideTurn = 0;

  commands = [
    { id: 'note.new', label: t('New note'), key: '⌘N', run: () => this.newNote() },
    { id: 'note.today', label: t("Today's note"), key: '⌘D', run: () => this.openDay(new Date()) },
    { id: 'folder.new', label: t('New folder'), key: '⇧⌘N', run: () => this.newFolder() },
    { id: 'board.new', label: t('New board'), key: '⇧⌘B', run: () => this.newBoard() },
    { id: 'event.new', label: t('New event'), key: '⇧⌘E', run: () => this.newEvent() },
    { id: 'calendars', label: t('Setup: calendars, holidays, notes'), key: '⌘,', run: () => setupDialog(this) },
    { id: 'view.notes', label: t('Show notes'), key: '⌘2', run: () => this.show('notes') },
    { id: 'view.map', label: t('Show galaxy'), key: '⌘1', run: () => this.show('map') },
    { id: 'view.calendar', label: t('Show calendar'), key: '⌘3', run: () => this.show('calendar') },
    { id: 'view.boards', label: t('Show boards'), key: '⌘4', run: () => this.show('boards') },
    { id: 'view.library', label: t('Show library: list, cards, status'), key: '⌘5', run: () => this.show('library') },
    { id: 'note.around', label: t('Explore around this note'), key: '⇧⌘G', note: true, run: () => this.explore(this.state.current) },
    { id: 'galaxy.info', label: t('Show or hide galaxy info'), key: 'H', run: () => { this.show('map'); this.map.keep({ info: !this.map.settings.info }); } },
    { id: 'galaxy.motion', label: t('Pause or resume the orbits'), key: t('Space'), run: () => { this.show('map'); this.map.keep({ paused: !this.map.settings.paused }); } },
    { id: 'note.mode', label: t('Switch between read and write'), key: '⌘E', run: () => this.setMode(this.state.mode === 'read' ? 'write' : 'read', true) },
    { id: 'note.rename', label: t('Rename note'), key: '⌘R', note: true, run: () => this.renameDialog(this.state.current) },
    { id: 'note.move', label: t('Move note to a folder'), key: '⇧⌘M', note: true, run: () => this.moveDialog(this.state.current) },
    { id: 'note.board', label: t('Add note to a board'), note: true, run: () => this.boardDialog(this.state.current) },
    { id: 'note.status', label: t('Set the status of the note'), note: true, run: () => this.statusDialog(this.state.current) },
    { id: 'note.trash', label: t('Move note to Trash'), key: '⌘⌫', note: true, run: () => this.trashNote(this.state.current) },
    { id: 'panel.files', label: t('Show or hide files'), key: keys('⌘\\'), run: () => this.togglePanel('files') },
    { id: 'panel.side', label: t('Show or hide details'), key: keys('⌥⌘\\'), run: () => this.togglePanel('side') },
    { id: 'nav.back', label: t('Back'), key: keys('⌘['), run: () => this.travel(-1) },
    { id: 'nav.forward', label: t('Forward'), key: keys('⌘]'), run: () => this.travel(1) },
    { id: 'vault.open', label: t('Open another vault'), key: '⇧⌘O', run: () => this.pickVault('vault.open') },
    { id: 'vault.create', label: t('Create a vault'), run: () => this.pickVault('vault.create') },
    { id: 'vault.reveal', label: t('Show vault in Finder'), run: () => this.ask('vault.reveal') },
    // Named in the other language, for the person who does not read this one.
    { id: 'language', label: current() === 'fr' ? 'Switch to English' : 'Passer en français', run: () => this.setLanguage(current() === 'fr' ? 'en' : 'fr') },
    { id: 'shortcuts', label: t('Keyboard shortcuts'), key: '⌘/', run: () => this.shortcuts() },
    { id: 'find', label: t('Find'), key: '⌘K', silent: true, run: () => this.find() },
  ];

  async start(boot) {
    Object.assign(datePrefs, { firstDay: boot.firstDay, hour12: boot.hour12 });
    this.prefs = boot.prefs;
    this.region = boot.region;
    if (['read', 'write'].includes(boot.prefs.mode)) this.state.mode = boot.prefs.mode;
    this.notes = new NotesView(this);
    this.map = new GalaxyView(this);
    this.calendar = new CalendarView(this);
    this.boards = new BoardsView(this);
    this.library = new LibraryView(this);
    // `panels` was written before the details of a note held its links: its closed state was only the old default.
    const saved = key => { try { return JSON.parse(boot.prefs[key] || '{}'); } catch { return {}; } };
    const old = saved('panels');
    if (old.notes) delete old.notes.side;
    for (const set of [old, saved('layout')]) for (const [v, p] of Object.entries(set)) Object.assign(this.panels[v] || {}, p);
    if (boot.prefs.calendarMode === 'month') this.calendar.mode = 'month';
    this.#wire();
    this.cal.addEventListener('change', () => { this.calendar.render(); this.renderSide(); this.renderCalendarState(); this.renderNext(); });
    this.cal.start(boot).catch(e => toast(e.message, 'bad'));
    if (boot.vault) await this.enter(boot.vault); else this.welcome(boot.vaultProblem);
    setInterval(() => this.tick(), 20000);
  }

  // --- Vault ---

  welcome(problem) {
    $('#app').hidden = true;
    const page = $('#start');
    page.hidden = false;
    const face = dial(new Date(), []), back = h('canvas', { class: 'sky', 'aria-hidden': 'true' }), sky = new Sky(back);
    const paint = () => { if (back.isConnected) sky.draw(innerWidth, innerHeight, rotation(2.2, 0.42), Math.max(innerWidth, innerHeight) * 0.85); };
    sky.redraw = paint;
    addEventListener('resize', paint);
    page.replaceChildren(back, h('main', { class: 'start-inner' },
      h('div', { class: 'start-dial', 'aria-hidden': 'true' }, face),
      h('div', { class: 'start-text' },
        h('h1', { text: 'Ephemeris' }),
        h('p', { class: 'lead', text: t('Your notes and your calendar, in one sky.') }),
        problem && h('p', { class: 'error', role: 'alert', text: problem }),
        h('div', { class: 'actions' },
          h('button', { type: 'button', class: 'primary', text: t('Create a vault'), onclick: () => this.pickVault('vault.create') }),
          h('button', { type: 'button', text: t('Open an existing folder'), onclick: () => this.pickVault('vault.open') })),
        h('p', { class: 'hint', text: t('A vault is a folder of Markdown files on this Mac. An Obsidian vault opens as it is, without its plugins.') }),
        h('button', { type: 'button', class: 'link', lang: current() === 'fr' ? 'en' : 'fr', text: this.commands.find(c => c.id === 'language').label, onclick: () => this.run('language') }))));
    paint();
  }

  async pickVault(action) {
    if (!(await this.flush())) { toast(t('A note is not saved yet. Settle it before changing vault.'), 'bad'); return; }
    const answer = await this.ask(action);
    if (!answer || answer.cancelled) return;
    const pages = answer.created ? starter(current()) : {};
    for (const [path, content] of Object.entries(pages)) await this.ask('note.create', { path, content: keys(content) });
    await this.enter(answer.vault, Object.keys(pages)[0] || null);
  }

  async enter(vault, first) {
    this.index.clear();
    this.folders = [];
    Object.assign(this.state, { current: null, board: null, trail: [], at: -1 });
    this.vaultName = vault.name;
    this.vaultPath = vault.path;
    $('#start').hidden = true;
    $('#start').replaceChildren();
    $('#app').hidden = false;
    $('#vault-name').textContent = vault.name;
    $('#vault-name').title = vault.path;
    $('#tree').replaceChildren(h('p', { class: 'hint', text: t('Reading the vault') }));
    this.#waiting([h('p', { text: t`Reading the notes in ${vault.name}.` })]);
    await this.scan();
    if (this.unread) {
      this.#waiting([h('h1', { text: t('The vault could not be read') }), h('p', { class: 'error', text: this.unread }), h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', text: t('Try again'), onclick: () => this.enter(vault, first) }), h('button', { type: 'button', text: t('Open another vault'), onclick: () => this.pickVault('vault.open') }))]);
      $('#tree').replaceChildren();
      return;
    }
    $('#reading').hidden = true;
    this.#ready(true);
    const last = this.index.notes.has(this.prefs.lastNote) ? this.prefs.lastNote : null;
    // A new vault opens on its welcome page, a known one on the galaxy or the view used last.
    const view = this.prefs.view;
    this.openNote(first || last || this.index.resolve('Welcome') || this.index.resolve('Bienvenue') || null);
    if (!first) this.show(VIEWS[view] ? view : 'map');
    Object.assign(this.state, { trail: this.state.trail.slice(-1), at: 0 });
    this.renderTrail();
    this.renderCalendarState();
    // Offered once. After that it stays in the menu, under ⌘, and at the bottom of the file list.
    if (!this.prefs.setupOffered && !this.cal.connected) { this.savePref('setupOffered', '1'); setupDialog(this); }
  }

  // Fills the main area while there is nothing to show yet, or when the vault cannot be read.
  // Until the notes are read, buttons that need them are switched off instead of doing nothing.
  #ready(yes) {
    for (const b of document.querySelectorAll('.views button, #view-menu, #find, #new-note, #toggle-files, #toggle-side')) b.disabled = !yes;
    if (!yes) $('#go-back').disabled = $('#go-forward').disabled = true;
  }

  #waiting(content) {
    this.#ready(false);
    $('#view-menu').textContent = VIEWS.map;
    this.state.view = 'map';
    for (const v of Object.keys(VIEWS)) $(`#view-${v}`).hidden = true;
    // Nothing to list yet, so no panel stands beside or over this page.
    for (const id of ['files', 'side']) this.setPanel(id, false);
    $('#reading').replaceChildren(...content);
    $('#reading').hidden = false;
  }

  // Brings the index up to date with the disk. Only changed notes are read again.
  scan() {
    if (this.#scanning) { this.#again = true; return this.#scanning; }
    this.#scanning = (async () => {
      do {
        this.#again = false;
        const stamp = this.#changes, known = {};
        for (const list of [this.index.notes, this.index.boards]) for (const n of list.values()) known[n.path] = n.mtime;
        let found;
        try { found = await call('vault.scan', { known }); this.unread = ''; } catch (e) { this.unread = e.message; if (this.index.notes.size) toast(e.message, 'bad'); return; }
        if (stamp !== this.#changes) { this.#again = true; continue; }
        const seen = new Set();
        let changed = false, currentChanged = false;
        for (const f of found.notes) {
          seen.add(f.path);
          const note = this.index.notes.get(f.path);
          if (f.content === undefined || note?.dirty) continue;
          if (note && note.content === f.content) { note.mtime = f.mtime; continue; }
          this.index.set(f.path, f.content, f.mtime);
          changed = true;
          if (f.path === this.state.current) currentChanged = true;
        }
        for (const n of [...this.index.notes.values()]) {
          if (seen.has(n.path) || n.dirty) continue;
          this.index.delete(n.path);
          changed = true;
          if (n.path === this.state.current) { this.state.current = null; currentChanged = true; }
        }
        let boardChanged = false;
        const boards = new Set(found.boards.map(b => b.path));
        for (const f of found.boards) {
          const board = this.index.boards.get(f.path);
          if (f.content === undefined || board?.dirty) continue;
          if (board && board.content === f.content) { board.mtime = f.mtime; continue; }
          this.index.setBoard(f.path, f.content, f.mtime);
          changed = true;
          if (f.path === this.state.board) boardChanged = true;
        }
        for (const b of [...this.index.boards.values()]) {
          if (boards.has(b.path) || b.dirty) continue;
          this.index.deleteBoard(b.path);
          changed = true;
          if (b.path === this.state.board) { this.state.board = null; boardChanged = true; }
        }
        if (boardChanged) this.boards.load();
        if (JSON.stringify(found.folders) !== JSON.stringify(this.folders)) { this.folders = found.folders; changed = true; }
        if (found.assets.length !== this.index.assets.length || found.assets.some((a, i) => a !== this.index.assets[i])) { this.index.setAssets(found.assets); currentChanged = true; }
        if (found.unreadable.length) toast(found.unreadable.length === 1 ? t`${found.unreadable[0]} is not plain UTF-8 text and cannot be shown.` : t`${found.unreadable.length} notes are not plain UTF-8 text and cannot be shown.`, 'bad');
        if (currentChanged) this.notes.show(this.note);
        if (changed) this.refresh();
      } while (this.#again);
    })().finally(() => { this.#scanning = null; });
    return this.#scanning;
  }

  get note() { return this.index.notes.get(this.state.current) || null; }
  // A note or a board: both are files that are written the same way.
  file(path) { return this.index.notes.get(path) || this.index.boards.get(path) || null; }

  // The galaxy comes before the panel, which lists its stars.
  refresh() { this.renderTree(); this.map.refresh(); this.renderSide(); this.calendar.render(); this.boards.paint(); this.library.render(); this.renderTrail(); }

  // What the reader needs to draw a note: how its links and images resolve.
  reading(path) {
    const { index } = this;
    return { path, resolve: x => index.resolve(x) || index.resolveAsset(x), asset: x => { const p = index.resolveAsset(x); return p && assetUrl(p); } };
  }

  async ask(action, args) {
    try { return await call(action, args); } catch (e) { toast(e.message, 'bad'); return null; }
  }

  savePref(key, value) {
    this.prefs[key] = value;
    call('prefs.set', { key, value: String(value) }).catch(() => { /* a lost preference is harmless */ });
  }

  // 'auto' follows the Mac. The page starts again, because every view holds its words.
  async setLanguage(choice) {
    if (!(await this.flush())) { toast(t('Settle the unsaved changes first.'), 'bad'); return; }
    this.prefs.language = choice;
    if (await this.ask('language.set', { language: choice })) location.reload();
  }

  // --- Saving ---

  editBoard(path, content) {
    const board = this.index.boards.get(path);
    if (!board || board.content === content) return;
    this.index.setBoard(path, content, board.mtime);
    board.dirty = true;
    clearTimeout(board.timer);
    board.timer = setTimeout(() => this.write(path), 500);
    clearTimeout(this.sideTimer);
    this.sideTimer = setTimeout(() => this.renderSide(), 250);
    this.boards.paintState();
  }

  #repaint(path) {
    if (path === this.state.current) this.notes.paintState();
    if (path === this.state.board) this.boards.paintState();
    this.#paintUnsaved();
  }

  // Files whose latest text is only in memory. The open note and the open board say it on their own page,
  // so this bar is for the others: after a rename, a new status or a moved card, nothing on screen would tell.
  #paintUnsaved() {
    const { view, current, board } = this.state, shown = view === 'notes' ? current : view === 'boards' ? board : null;
    const files = [...this.index.notes.values(), ...this.index.boards.values()].filter(f => (f.error || f.conflict) && f.path !== shown);
    const bar = $('#unsaved'), names = files.slice(0, 3).map(f => f.name).join(', '), reason = files.find(f => f.error)?.error;
    bar.hidden = !files.length;
    if (bar.hidden) { bar.replaceChildren(); return; }
    const open = f => (isBoard(f.path) ? this.openBoard(f.path) : this.openNote(f.path));
    bar.replaceChildren(
      h('p', {}, h('strong', { text: t`Not saved: ${files.length > 3 ? t`${names} and ${files.length - 3} more` : names}.` }), ' ', reason || t('Another app changed this file at the same time.')),
      reason && h('button', { type: 'button', class: 'primary', text: t('Save again'), onclick: () => Promise.all(files.filter(f => f.error).map(f => this.write(f.path))) }),
      h('button', { type: 'button', text: t`Open "${files[0].name}"`, onclick: () => open(files[0]) }));
  }

  edit(path, content) {
    const note = this.index.notes.get(path);
    if (!note || note.content === content) return;
    const before = JSON.stringify([note.meta.links.map(l => l.target), note.meta.headings, note.meta.data]);
    this.index.set(path, content, note.mtime);
    note.dirty = true;
    clearTimeout(note.timer);
    note.timer = setTimeout(() => this.write(path), 500);
    this.#repaint(path);
    if (JSON.stringify([note.meta.links.map(l => l.target), note.meta.headings, note.meta.data]) !== before) {
      clearTimeout(this.sideTimer);
      this.sideTimer = setTimeout(() => { this.map.refresh(); this.renderSide(); }, 250);
    }
    if (path === this.state.current && this.state.mode === 'read') this.notes.paint();
  }

  write(path) {
    const note = this.file(path);
    if (!note) return Promise.resolve();
    clearTimeout(note.timer);
    return (note.saving = (note.saving || Promise.resolve()).then(async () => {
      if (!note.dirty || note.conflict) return;
      note.dirty = false;
      note.error = '';
      this.#changes++;
      try {
        let r = await call('note.write', { path: note.path, content: note.content, expected: note.mtime });
        if (r.missing) {
          r = await call('note.write', { path: note.path, content: note.content });
          toast(t('This file had been moved or deleted. Ephemeris wrote it again.'));
        }
        if (r.conflict) { note.dirty = true; note.conflict = { content: r.content, mtime: r.mtime }; } else note.mtime = r.mtime;
      } catch (e) { note.dirty = true; note.error = e.message; }
      this.#changes++;
      this.#repaint(note.path);
    }));
  }

  async settle(path, mine) {
    const note = this.file(path), other = note.conflict;
    note.conflict = null;
    note.error = '';
    note.mtime = other.mtime;
    if (mine) await this.write(path);
    else { note.dirty = false; if (isBoard(path)) this.index.setBoard(path, other.content, other.mtime); else this.index.set(path, other.content, other.mtime); }
    if (isBoard(path)) this.boards.load(); else this.notes.paint();
    this.#paintUnsaved();
    this.refresh();
  }

  // Called before quitting. False means something could not be written.
  async flush() {
    this.boards?.finish();
    const open = [...this.index.notes.values(), ...this.index.boards.values()].filter(n => n.dirty || n.saving);
    await Promise.all(open.map(n => this.write(n.path)));
    return !open.some(n => n.dirty);
  }

  // --- Navigation ---

  show(view, { quiet = false } = {}) {
    // Nothing to show while the vault cannot be read: the message stays.
    if (this.unread && !this.index.notes.size) return;
    this.boards.finish();
    const boards = [view, this.state.view].includes('boards');
    this.#leave();
    this.state.view = view;
    this.#paintUnsaved();
    $('#app').dataset.view = view;
    this.savePref('view', view);
    this.applyPanels();
    for (const v of Object.keys(VIEWS)) $(`#view-${v}`).hidden = v !== view;
    $('#view-menu').textContent = VIEWS[view];
    // The library has no details of its own: its rows already say everything.
    $('#toggle-side').hidden = view === 'library';
    document.querySelectorAll('.views button').forEach(b => { if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (view === 'map') { this.map.refresh(); this.renderNext(); }
    if (view === 'calendar') this.calendar.render();
    if (view === 'boards') this.boards.load();
    if (view === 'library') this.library.render();
    if (!quiet) this.#visit(view, view === 'notes' ? this.state.current : view === 'boards' ? this.state.board : view === 'map' ? this.map.centre : null);
    // The file list marks the open board there, and the open note everywhere else.
    if (boards) this.renderTree();
    this.renderSide();
  }

  // --- Back and Forward: a note leads back to the board or the galaxy it was opened from ---

  // The galaxy is remembered with the note it was centred on.
  #leave() { const here = this.state.trail[this.state.at]; if (here?.view === 'map' && this.state.view === 'map') here.path = this.map.centre; }

  #visit(view, path) {
    const { trail, at } = this.state, here = trail[at];
    if (here?.view !== view || here.path !== path) {
      this.state.trail = [...trail.slice(0, at + 1), { view, path }].slice(-100);
      this.state.at = this.state.trail.length - 1;
    }
    this.renderTrail();
  }

  #step(step) {
    const { trail } = this.state;
    let i = this.state.at + step;
    while (trail[i]?.path && trail[i].view !== 'map' && !this.file(trail[i].path)) i += step;
    return trail[i] ? i : -1;
  }

  renderTrail() {
    for (const [id, step] of [['#go-back', -1], ['#go-forward', 1]]) {
      const i = this.#step(step), to = this.state.trail[i], button = $(id);
      button.disabled = i < 0;
      const name = to && (to.path && to.view !== 'map' ? baseName(to.path) : VIEWS[to.view]);
      button.setAttribute('aria-label', step < 0 ? (to ? t`Back to ${name}` : t('Back')) : to ? t`Forward to ${name}` : t('Forward'));
      button.title = `${button.getAttribute('aria-label')} (${keys(step < 0 ? '⌘[' : '⌘]')})`;
    }
  }

  openNote(path, { section, line, focus, quiet } = {}) {
    if (path && !this.index.notes.has(path)) return;
    const old = this.note;
    this.#leave();
    if (old?.dirty) this.write(old.path);
    this.state.current = path || null;
    this.map.options.centre = null;
    if (this.state.view !== 'notes') this.show('notes', { quiet: true });
    if (path && !quiet) this.#visit('notes', path); else this.renderTrail();
    if (path) { for (let f = folderOf(path); f; f = folderOf(f)) this.state.closed.delete(f); this.savePref('lastNote', path); }
    this.notes.show(this.note, { section, line, focus });
    this.#paintUnsaved();
    if (tiny.matches) this.setPanel('files', false);
    this.renderTree();
    this.renderSide();
  }

  travel(step) {
    const i = this.#step(step);
    if (i < 0) return;
    this.#leave();
    this.state.at = i;
    const { view, path } = this.state.trail[i];
    if (view === 'notes') this.openNote(path, { quiet: true });
    else {
      if (view === 'boards') this.state.board = path;
      if (view === 'map') this.map.set({ around: !!path, centre: path });
      this.show(view, { quiet: true });
    }
    this.renderTrail();
  }

  recent() { return [...new Set([...this.state.trail].reverse().filter(x => x.view !== 'map').map(x => x.path))].filter(p => p && p !== this.state.current); }

  // The galaxy seen from one note.
  explore(path) {
    this.map.set({ around: true, centre: path === this.state.current ? null : path });
    if (this.state.view !== 'map') this.show('map');
    this.map.whole();
  }

  openLibrary(filter) { this.library.only(filter); this.show('library'); }

  follow(target, section = '') {
    if (!target) { this.notes.goToSection(section); return; }
    const path = this.index.resolve(target);
    const file = path ? null : this.index.resolveAsset(target);
    if (path) this.openNote(path, { section });
    else if (isBoard(file)) this.openBoard(file);
    else if (file) this.ask('vault.reveal', { path: file });
    else {
      const parts = target.replace(/\.md$/i, '').split('/').map(cleanName).filter(Boolean);
      if (parts.length) this.createNote(parts.join('/'));
    }
  }

  openUrl(url) { this.ask('open.url', { url }); }
  find(text = '') { if (!$('#app').hidden && !$('dialog[open]')) openPalette(this, text); }

  setMode(mode, focus = true) {
    if (!this.note) return;
    this.state.mode = mode;
    this.savePref('mode', mode);
    if (this.state.view !== 'notes') this.show('notes');
    this.notes.paint();
    if (focus && mode === 'write') this.notes.text.focus({ preventScroll: true });
  }

  // --- Notes and folders ---

  async createNote(name, content = '', { folder = '', write = true } = {}) {
    const path = `${joinPath(folder, name)}.md`;
    this.#changes++;
    const r = await this.ask('note.create', { path, content });
    this.#changes++;
    if (!r) return null;
    this.index.set(path, content, r.mtime);
    const parent = folderOf(path);
    if (parent && !this.folders.includes(parent)) this.scan();
    this.refresh();
    if (write) { this.state.mode = 'write'; }
    this.openNote(path, { focus: write });
    return path;
  }

  // Creates a note without opening it. `name` may start with a folder.
  async addFile(name, content = '') {
    const folder = folderOf(name), path = `${joinPath(folder, this.freeName(folder, cleanName(name.split('/').pop()) || t('Untitled')))}.md`;
    this.#changes++;
    const r = await this.ask('note.create', { path, content });
    this.#changes++;
    if (!r) return null;
    this.index.set(path, content, r.mtime);
    if (folder && !this.folders.includes(folder)) this.scan();
    this.refresh();
    return path;
  }

  freeName(folder, name) {
    const used = new Set([...this.index.notes.keys()].map(p => p.toLowerCase()));
    let n = name;
    for (let i = 2; used.has(`${joinPath(folder, n)}.md`.toLowerCase()); i++) n = `${name} ${i}`;
    return n;
  }

  async newNote(folder = this.note?.folder && !isDated(this.note.folder, [this.note]) ? this.note.folder : '') {
    if ($('#app').hidden) return;
    const path = await this.createNote(this.freeName(folder, t('Untitled')), '', { folder });
    if (path) { this.notes.title.focus(); this.notes.title.select(); }
  }

  newFolder(parent = '') {
    if ($('#app').hidden) return;
    form(parent ? t`New folder in ${parent}` : t('New folder'), [{ name: 'name', label: t('Folder name'), required: true }], t('Create folder'), async ({ name }) => {
      const clean = cleanName(name);
      if (!clean) throw new Error(t('This name cannot be used.'));
      await call('folder.create', { path: joinPath(parent, clean) });
      await this.scan();
    });
  }

  // Also used to move: `name` may be a new name, `folder` a new place.
  async renameNote(path, name, folder = folderOf(path)) {
    const clean = cleanName(name);
    if (!clean) { toast(t('A note needs a name.'), 'bad'); return false; }
    const to = `${joinPath(folder, clean)}.md`;
    if (to === path) return clean === name.trim();
    const note = this.index.notes.get(path);
    await this.write(path);
    if (note.dirty) { toast(t('Settle the unsaved changes first.'), 'bad'); return false; }
    const changes = this.index.relink(path, to);
    this.#changes++;
    const r = await this.ask('file.rename', { from: path, to });
    if (!r) { this.#changes++; return false; }
    const { content } = note;
    this.index.delete(path);
    this.index.set(to, content, r.mtime);
    this.#changes++;
    this.#moved(path, to);
    if (this.state.current === path) this.state.current = to;
    await this.#relinked(changes.map(c => ({ ...c, path: c.path === path ? to : c.path })));
    if (this.state.current === to) { this.notes.show(this.note); this.savePref('lastNote', to); }
    if (!this.folders.includes(folder) && folder) this.scan();
    this.refresh();
    return true;
  }

  // Writes the notes whose links follow a new name, and counts only those that reached the disk.
  async #relinked(changes) {
    for (const c of changes) { this.edit(c.path, c.content); await this.write(c.path); }
    const written = changes.filter(c => !this.file(c.path)?.dirty).length;
    if (written) toast(t`Links updated in ${count(written, 'note')}.`);
  }

  // Places visited and boards follow a file to its new name.
  #moved(from, to) {
    this.state.trail = this.state.trail.map(x => (x.path === from ? { ...x, path: to } : x));
    for (const c of this.index.reboard(from, to)) this.editBoard(c.path, c.content);
    this.boards.renamed(from, to);
  }

  renameDialog(path) {
    if (isBoard(path)) {
      form(t('Rename board'), [{ name: 'name', label: t('Name'), value: baseName(path), required: true }], t('Rename'), async ({ name }) => { if (!(await this.renameBoard(path, name)) && cleanName(name) !== baseName(path)) throw new Error(t('The board was not renamed.')); });
      return;
    }
    form(t('Rename note'), [{ name: 'name', label: t('Name'), value: baseName(path), required: true, hint: t('Links to this note are updated.') }], t('Rename'), async ({ name }) => {
      if (!(await this.renameNote(path, name)) && cleanName(name) !== baseName(path)) throw new Error(t('The note was not renamed.'));
    });
  }

  moveDialog(path) {
    form(t`Move "${baseName(path)}"`, [{ name: 'folder', label: t('Folder'), type: 'select', value: folderOf(path), options: [{ value: '', label: t`${this.vaultName} (top level)` }, ...[...this.folders].sort((a, b) => a.localeCompare(b)).map(f => ({ value: f, label: f.split('/').join(' / ') }))] }], t('Move'), async ({ folder }) => {
      if (!(await (isBoard(path) ? this.renameBoard(path, baseName(path), folder) : this.renameNote(path, baseName(path), folder)))) throw new Error(t('The file was not moved.'));
    });
  }

  async trashNote(path) {
    const back = new Set(this.index.backlinks(path).map(b => b.path)).size, on = this.index.boardsWith(path).length;
    const effects = [back && (back === 1 ? t('Another note links to it. That link will point to an unwritten note.') : t`${back} other notes link to it. Those links will point to an unwritten note.`),
      on && (on === 1 ? t('It is on a board, where its card will say that the note is missing.') : t`It is on ${on} boards, where its card will say that the note is missing.`)].filter(Boolean);
    if (effects.length && !(await confirm(t`Move "${baseName(path)}" to the Trash?`, effects.join(' '), t('Move to Trash')))) return;
    const note = this.index.notes.get(path);
    await this.write(path);
    if (note.dirty) { toast(t('Settle the unsaved changes first.'), 'bad'); return; }
    this.#changes++;
    const r = await this.ask('file.trash', { path });
    this.#changes++;
    if (!r) return;
    this.index.delete(path);
    if (this.state.current === path) { const next = this.recent().find(p => this.index.notes.has(p)); this.state.current = null; this.openNote(next || null, { quiet: true }); }
    this.refresh();
    toast(t`"${baseName(path)}" is in the Trash. You can put it back from Finder.`);
  }

  async trashFolder(path) {
    const inside = [...this.index.notes.keys(), ...this.index.boards.keys()].filter(p => p.startsWith(`${path}/`)).length;
    if (!(await confirm(t`Move the folder "${path}" to the Trash?`, inside ? t`It holds ${count(inside, 'file')}. You can put everything back from Finder.` : t('It holds no notes.'), t('Move to Trash')))) return;
    if (!(await this.flush())) { toast(t('Settle the unsaved changes first.'), 'bad'); return; }
    if (await this.ask('file.trash', { path })) await this.scan();
  }

  noteActions(path) {
    if (isBoard(path)) return [
      { label: t('Rename...'), run: () => this.renameDialog(path) },
      { label: t('Move to a folder...'), run: () => this.moveDialog(path) },
      { label: t('Show in Finder'), run: () => this.ask('vault.reveal', { path }) },
      { label: t('Move to Trash'), run: () => this.trashBoard(path) },
    ];
    return [
      { label: t('Explore around it'), run: () => this.explore(path) },
      { label: t('Add to a board...'), run: () => this.boardDialog(path) },
      { label: t('Set status...'), run: () => this.statusDialog(path) },
      { label: t('Rename...'), run: () => this.renameDialog(path) },
      { label: t('Move to a folder...'), run: () => this.moveDialog(path) },
      { label: t('Copy link text'), run: async () => { try { await navigator.clipboard.writeText(`[[${this.index.linkText(path)}]]`); toast(t('Link copied.')); } catch { toast(t('The link could not be copied.'), 'bad'); } } },
      { label: t('Show in Finder'), run: () => this.ask('vault.reveal', { path }) },
      { label: t('Move to Trash'), run: () => this.trashNote(path) },
    ];
  }

  // Properties are lines at the top of the note, so any other editor sees the same status.
  setProperty(path, key, value) {
    const note = this.index.notes.get(path);
    if (!note) return;
    this.edit(path, setProperty(note.content, key, value));
    if (path === this.state.current) this.notes.paint();
    this.refresh();
  }

  statusDialog(path, key = 'status') {
    const note = this.index.notes.get(path), used = this.index.properties().find(p => p.name === key)?.values || [];
    const { inputs } = form(key === 'status' ? t`Status of "${note.name}"` : t`${known(key)} of "${note.name}"`, [{ name: 'value', label: key === 'status' ? t('Status') : known(key), value: typeof note.meta.data[key] === 'string' ? note.meta.data[key] : '', hint: t('Written at the top of the note. Leave it empty to remove it.') }], t('Save'), ({ value }) => this.setProperty(path, key, value));
    const words = [...new Set([...used, ...(key === 'status' ? [t('To do'), t('Doing'), t('Done')] : [])])];
    inputs.value.closest('.field').append(h('div', { class: 'choices', role: 'group', 'aria-label': t('Choices') }, words.map(w => h('button', { type: 'button', text: w, onclick: () => { inputs.value.value = w; inputs.value.focus(); } }))));
  }

  // --- Boards ---

  openBoard(path, { quiet = false } = {}) {
    if (path && !this.index.boards.has(path)) return;
    this.boards.finish();
    this.state.board = path || null;
    if (path) for (let f = folderOf(path); f; f = folderOf(f)) this.state.closed.delete(f);
    if (tiny.matches) this.setPanel('files', false);
    this.show('boards', { quiet });
  }

  freeBoard(name, folder = this.place('boards')) {
    const used = new Set([...this.index.boards.keys()].map(p => p.toLowerCase()));
    let n = name;
    for (let i = 2; used.has(`${joinPath(folder, n)}.canvas`.toLowerCase()); i++) n = `${name} ${i}`;
    return n;
  }

  async createBoard(name, nodes = []) {
    const folder = this.place('boards'), path = `${folder}/${this.freeBoard(cleanName(name) || t('Board'))}.canvas`, content = boardText({ nodes, edges: [] });
    this.#changes++;
    const r = await this.ask('note.create', { path, content });
    this.#changes++;
    if (!r) return null;
    this.index.setBoard(path, content, r.mtime);
    if (!this.folders.includes(folder)) this.scan();
    this.openBoard(path);
    this.refresh();
    return path;
  }

  newBoard() {
    if ($('#app').hidden) return;
    form(t('New board'), [{ name: 'name', label: t('Name'), value: this.freeBoard(t('Board')), required: true }], t('Create board'), async ({ name }) => {
      if (!cleanName(name)) throw new Error(t('This name cannot be used.'));
      if (!(await this.createBoard(name))) throw new Error(t('The board was not created.'));
    });
  }

  async renameBoard(path, name, folder = folderOf(path)) {
    const clean = cleanName(name), to = `${joinPath(folder, clean)}.canvas`;
    if (!clean) { toast(t('A board needs a name.'), 'bad'); return false; }
    if (to === path) return clean === name.trim();
    const board = this.index.boards.get(path);
    this.boards.finish();
    await this.write(path);
    if (board.dirty) { toast(t('Settle the unsaved changes first.'), 'bad'); return false; }
    const changes = this.index.relink(path, to);
    this.#changes++;
    const r = await this.ask('file.rename', { from: path, to });
    this.#changes++;
    if (!r) return false;
    const { content } = board;
    this.index.deleteBoard(path);
    this.index.setBoard(to, content, r.mtime);
    if (this.state.board === path) this.state.board = to;
    this.#moved(path, to);
    await this.#relinked(changes);
    if (folder && !this.folders.includes(folder)) this.scan();
    this.refresh();
    return true;
  }

  async trashBoard(path) {
    const board = this.index.boards.get(path), cards = board.cards.length;
    this.boards.finish();
    if (cards && !(await confirm(t`Move the board "${board.name}" to the Trash?`, t`It holds ${count(cards, 'card')}. The notes shown on it stay in the vault.`, t('Move to Trash')))) return;
    await this.write(path);
    this.#changes++;
    const r = await this.ask('file.trash', { path });
    this.#changes++;
    if (!r) return;
    this.index.deleteBoard(path);
    if (this.state.board === path) { this.state.board = null; if (this.state.view === 'boards') this.boards.load(); }
    this.refresh();
    toast(t`"${board.name}" is in the Trash. You can put it back from Finder.`);
  }

  // Puts a note on a board from anywhere. The card points at the note, nothing is copied.
  boardDialog(path) {
    const boards = [...this.index.boards.values()].filter(b => !b.broken).sort((a, b) => b.mtime - a.mtime), name = baseName(path);
    const card = spot => ({ id: newId(), type: 'file', file: path, ...spot });
    const { inputs } = form(t`Add "${name}" to a board`, [
      { name: 'board', label: t('Board'), type: 'select', value: boards[0]?.path || '', options: [...boards.map(b => ({ value: b.path, label: b.name })), { value: '', label: t('A new board') }] },
      { name: 'name', label: t('Name of the new board'), value: this.freeBoard(name) },
    ], t('Add to board'), async v => {
      if (!v.board) { if (!(await this.createBoard(v.name || name, [card({ x: 0, y: 0, width: NOTE[0], height: NOTE[1] })]))) throw new Error(t('The board was not created.')); return; }
      const board = parseBoard(this.index.boards.get(v.board).content), last = board.nodes.at(-1);
      board.nodes.push(card(last ? freeSpot(board.nodes, last.x + last.width / 2, last.y + last.height / 2, NOTE) : { x: 0, y: 0, width: NOTE[0], height: NOTE[1] }));
      this.editBoard(v.board, boardText(board));
      this.openBoard(v.board);
      this.boards.pick([board.nodes.at(-1).id]);
    });
    const sync = () => { inputs.name.closest('.field').hidden = !!inputs.board.value; };
    inputs.board.addEventListener('change', sync);
    sync();
  }

  // --- Days and events ---

  // Where daily notes, event notes and boards go in this vault.
  place(kind) { return place(kind, [...(kind === 'boards' ? this.index.boards : this.index.notes).values()]); }

  pickDay(d) {
    this.state.day = startOfDay(d);
    this.calendar.render();
    this.renderSide();
  }

  async openDay(d) {
    if ($('#app').hidden) return;
    const name = ymd(d), found = this.index.resolve(name);
    if (found) { this.openNote(found); return; }
    let agenda = '';
    if (this.cal.connected) {
      const events = await this.cal.events(startOfDay(d), addDays(d, 1)).catch(() => []);
      agenda = `## ${t('Agenda')}\n\n${events.length ? events.map(e => `- ${e.allDay ? t('All day') : time(new Date(e.start))}: ${this.eventNote(e) ? `[[${this.index.linkText(this.eventNote(e))}|${this.#plain(e.title)}]]` : this.#plain(e.title)}`).join('\n') : t('Nothing planned.')}\n\n`;
    }
    await this.createNote(name, `---\ndate: ${name}\n---\n${agenda}## ${t('Notes')}\n\n`, { folder: this.place('daily') });
  }

  #plain(s) { return s.replace(/[[\]|\n]/g, ' ').replace(/\s+/g, ' ').trim(); }

  eventNote(e) {
    const version = this.index.notes;
    let once = null;
    for (const n of version.values()) {
      const id = n.meta.data.event;
      if (!id) continue;
      if (id === e.id) return n.path;
      if (!e.recurring && e.uid && String(id).startsWith(`${e.uid}@`)) once = n.path;
    }
    return once;
  }

  async openEventNote(e) {
    const found = this.eventNote(e);
    if (found) { this.openNote(found); return; }
    const d = new Date(e.start), folder = this.place('events'), name = this.freeName(folder, `${ymd(d)} ${cleanName(e.title) || t('Event')}`);
    const lines = ['---', `event: ${quoteYaml(e.id)}`, `date: ${ymd(d)}`, `time: ${quoteYaml(eventTime(e))}`, `calendar: ${quoteYaml(e.calendarName)}`];
    if (e.location) lines.push(`location: ${quoteYaml(e.location)}`);
    await this.createNote(name, `${lines.join('\n')}\n---\n${t`Day: ${`[[${ymd(d)}]]`}`}\n\n## ${t('Notes')}\n\n\n## ${t('Next steps')}\n\n- [ ] `, { folder });
  }

  showEvent(e) {
    const strip = s => { const page = new DOMParser().parseFromString(s.replace(/<br\s*\/?>|<\/p>/gi, '\n'), 'text/html'); return page.body.textContent.replace(/\n{3,}/g, '\n\n').trim(); };
    const note = this.eventNote(e), link = [e.url, e.location, e.notes].map(s => /https:\/\/[^\s<>"]+/.exec(s || '')?.[0]).find(Boolean);
    const text = e.notes ? strip(e.notes) : '';
    const row = (k, v) => v && h('div', {}, h('dt', { text: k }), h('dd', { text: v }));
    const box = dialog(e.title, [
      h('dl', { class: 'facts' }, row(t('Day'), longDay(new Date(e.start))), row(t('Time'), eventTime(e)),
        h('div', {}, h('dt', { text: t('Calendar') }), h('dd', {}, h('i', { class: 'swatch', css: { '--tint': e.color } }), e.calendarName)), row(t('Place'), e.location)),
      text && h('p', { class: 'event-text', tabindex: '0', text: text.slice(0, 4000) }),
      h('div', { class: 'actions' },
        link && h('button', { type: 'button', text: t`Open ${new URL(link).host}`, onclick: () => this.openUrl(link) }),
        h('button', { type: 'button', class: 'primary', text: note ? t('Open its note') : t('Write a note'), onclick: () => { box.close(); this.openEventNote(e); } }))]);
    $('.actions .primary', box).focus();
  }

  newEvent(at = null) {
    if ($('#app').hidden) return;
    const places = this.cal.writable;
    if (!places.length) {
      const box = dialog(t('New event'), [h('p', { text: this.cal.access === 'granted' ? t('None of the calendars on this Mac accepts new events.') : t('To add events, let Ephemeris use the calendars on this Mac. Calendars added by link are read only.') }),
        h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', text: t('See calendars'), onclick: () => { box.close(); setupDialog(this); } }))]);
      return;
    }
    const day = this.state.view === 'calendar' ? this.state.day : new Date(), now = new Date();
    const start = at || new Date(day.getFullYear(), day.getMonth(), day.getDate(), sameDay(day, now) ? Math.min(22, now.getHours() + 1) : 9);
    const last = places.some(c => c.id === this.prefs.newEventCalendar) ? this.prefs.newEventCalendar : places[0].id;
    const { inputs } = form(t('New event'), [
      { name: 'title', label: t('Title'), required: true },
      { name: 'date', label: t('Day'), type: 'date', value: ymd(start), required: true },
      { name: 'from', label: t('Starts'), type: 'time', value: hm(start), half: true },
      { name: 'to', label: t('Ends'), type: 'time', value: hm(new Date(start.getTime() + 3600000)), half: true },
      { name: 'allDay', label: t('All day'), type: 'checkbox' },
      { name: 'calendar', label: t('Calendar'), type: 'select', value: last, options: places.map(c => ({ value: c.id, label: `${c.name} (${c.account})` })) },
      { name: 'location', label: t('Place (optional)') },
    ], t('Add event'), async v => {
      const d = fromYmd(v.date);
      if (!d) throw new Error(t('Pick a valid day.'));
      let a = d, b = addDays(d, 1);
      if (!v.allDay) {
        const clock = s => { const m = /^(\d{1,2}):(\d{2})/.exec(s); if (!m) throw new Error(t('Fill in both times, or check "All day".')); return [+m[1], +m[2]]; };
        a = new Date(d.getFullYear(), d.getMonth(), d.getDate(), ...clock(v.from));
        b = new Date(d.getFullYear(), d.getMonth(), d.getDate(), ...clock(v.to));
        if (b <= a) throw new Error(t('The event must end after it starts.'));
      }
      await call('calendar.create', { title: v.title, calendar: v.calendar, start: a.getTime(), end: b.getTime(), allDay: v.allDay, location: v.location });
      this.savePref('newEventCalendar', v.calendar);
      this.cal.changed();
      this.pickDay(d);
      toast(t`"${v.title}" is in your calendar.`);
    });
    inputs.allDay.addEventListener('change', () => { inputs.from.disabled = inputs.to.disabled = inputs.allDay.checked; });
  }

  // --- Calendars ---

  renderCalendarState() {
    const n = this.cal.mac.length + this.cal.feeds.length, broken = this.cal.feeds.filter(f => f.state === 'error').length;
    $('#link-calendars').replaceChildren(h('span', { text: t('Calendars') }), h('small', { class: broken ? 'error' : '', text: broken ? t`${broken} not refreshed` : n ? t`${n} connected` : t('Connect one') }));
  }

  // --- Panels ---

  setPanel(id, open) {
    $(`#${id}`).hidden = !open;
    for (const b of document.querySelectorAll(`button[aria-controls="${id}"]`)) b.setAttribute('aria-expanded', String(open));
    if (open && tiny.matches) this.setPanel(id === 'files' ? 'side' : 'files', false);
  }

  applyPanels() {
    const want = this.panels[this.state.view];
    this.setPanel('files', want.files && !tiny.matches);
    this.setPanel('side', want.side && !narrow.matches);
  }

  togglePanel(id) {
    const open = $(`#${id}`).hidden;
    this.setPanel(id, open);
    if (open && id === 'side') this.renderSide();
    // On a narrow window a panel covers the page, so it is only opened for the moment.
    if (tiny.matches || (id === 'side' && narrow.matches)) return;
    this.panels[this.state.view][id] = open;
    this.savePref('layout', JSON.stringify(this.panels));
  }

  // The day over the galaxy: the dial, and one quiet line when the information column is hidden.
  async renderNext() {
    if (this.state.view !== 'map') return;
    const day = startOfDay(new Date()), now = Date.now();
    const events = await this.cal.events(day, addDays(day, 1)).catch(() => []);
    const e = events.find(x => !x.allDay && x.end > now);
    this.map.hud.setDay(day, events);
    this.map.setNext(e, e && (e.start <= now ? t`${e.title}, until ${time(new Date(e.end))}` : `${e.title}, ${until(e.start - now)}`));
  }

  renderTree() {
    const focused = document.activeElement?.closest?.('#tree [data-path]')?.dataset.path;
    const root = { folders: new Map(), notes: [], path: '' };
    const dig = path => path.split('/').filter(Boolean).reduce((at, part) => {
      if (!at.folders.has(part)) at.folders.set(part, { folders: new Map(), notes: [], path: joinPath(at.path, part) });
      return at.folders.get(part);
    }, root);
    this.folders.forEach(dig);
    for (const n of [...this.index.notes.values(), ...this.index.boards.values()]) dig(n.folder).notes.push(n);
    const open = this.state.view === 'boards' ? this.state.board : this.state.current;
    const order = (a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });
    const rowMenu = (path, name, items) => { const b = h('button', { class: 'icon row-more', type: 'button', 'aria-label': t`Actions for ${name}`, 'aria-haspopup': 'menu', onclick: () => menu(b, items()) }, icon(ICONS.more, 'dots')); return b; };
    const context = items => e => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, items()); };
    const branch = node => {
      const dir = isDated(node.path, node.notes) ? -1 : 1;
      return h('ul', {},
        [...node.folders].sort((a, b) => order(a[0], b[0])).map(([name, f]) => {
          const open = !this.state.closed.has(f.path);
          const items = () => [{ label: t('New note here'), run: () => this.newNote(f.path) }, { label: t('New folder here...'), run: () => this.newFolder(f.path) }, { label: t('Show in Finder'), run: () => this.ask('vault.reveal', { path: f.path }) }, { label: t('Move to Trash'), run: () => this.trashFolder(f.path) }];
          return h('li', {}, h('div', { class: 'row', oncontextmenu: context(items) },
            h('button', { type: 'button', class: 'folder', 'data-path': f.path, 'aria-expanded': String(open), onclick: () => { if (open) this.state.closed.add(f.path); else this.state.closed.delete(f.path); this.renderTree(); } }, icon('M7.5 5.5L12.5 10l-5 4.5'), h('span', { text: name })),
            rowMenu(f.path, name, items)), open && branch(f));
        }),
        node.notes.sort((a, b) => dir * order(a.name, b.name)).map(n => h('li', {}, h('div', { class: 'row', oncontextmenu: context(() => this.noteActions(n.path)) },
          h('button', { type: 'button', class: 'file', 'data-path': n.path, 'aria-current': n.path === open ? 'page' : null, title: n.name, draggable: 'true', onclick: () => (isBoard(n.path) ? this.openBoard(n.path) : this.openNote(n.path)),
            ondragstart: e => { e.dataTransfer.setData('application/x-ephemeris-file', n.path); e.dataTransfer.effectAllowed = 'copy'; } }, h('span', { text: n.name }), isBoard(n.path) && h('small', { text: t('board') })),
          rowMenu(n.path, n.name, () => this.noteActions(n.path))))));
    };
    const tree = $('#tree'), top = tree.scrollTop;
    tree.replaceChildren(this.index.notes.size || this.index.boards.size || this.folders.length ? branch(root) : h('p', { class: 'hint', text: t('No notes yet.') }));
    tree.scrollTop = top;
    if (focused) [...tree.querySelectorAll('[data-path]')].find(b => b.dataset.path === focused)?.focus();
  }

  async renderSide() {
    const turn = ++this.#sideTurn, side = $('#side'), { view } = this.state;
    if ($('#app').hidden) return;
    if (view === 'map') { this.#mapSide(side); return; }
    if (view === 'boards') { this.#fillSide(side, this.boards.side()); return; }
    if (view === 'library') { side.replaceChildren(); return; }
    const noteDay = view === 'notes' ? fromYmd(this.note?.meta.data.date) || fromYmd(this.note?.name) : null;
    const day = view === 'calendar' ? this.state.day : noteDay || startOfDay(new Date());
    let events = [], failure = '';
    try { events = await this.cal.events(day, addDays(day, 1)); } catch (e) { failure = e.message; }
    if (turn !== this.#sideTurn) return;
    this.sideDay = { day, events };
    const parts = [this.#daySection(day, events, failure, view)];
    // Links come first, except on a page about a day.
    if (view === 'notes' && this.note) parts[noteDay ? 'push' : 'unshift'](...this.#linkSections());
    this.#fillSide(side, parts);
  }

  // Draws the panel again without losing the keyboard's place or the scroll.
  #fillSide(side, parts) {
    const focused = side.contains(document.activeElement) ? [...side.querySelectorAll('button')].indexOf(document.activeElement) : -1, top = side.scrollTop;
    side.replaceChildren(...parts.filter(Boolean));
    side.scrollTop = top;
    if (focused >= 0) side.querySelectorAll('button')[focused]?.focus();
  }

  #nextLine(events) {
    const now = Date.now(), on = events.find(e => !e.allDay && e.start <= now && e.end > now), next = events.find(e => !e.allDay && e.start > now);
    if (on) return t`Until ${time(new Date(on.end))}: ${on.title}`;
    return next ? `${next.title} ${until(next.start - now)}` : '';
  }

  #daySection(day, events, failure, view) {
    const today = sameDay(day, new Date()), daily = this.index.resolve(ymd(day));
    const loading = this.cal.feeds.some(f => f.state === 'loading');
    return h('section', { class: 'day' }, h('h2', { text: today ? t('Today') : longDay(day) }), h('div', { class: 'dial-host' }, dial(day, events)),
      today && h('p', { class: 'next', text: this.#nextLine(events) }),
      failure ? h('p', { class: 'error', text: t`The events could not be read: ${failure}` })
        : events.length ? h('ul', { class: 'agenda' }, events.map(e => h('li', {}, h('button', { type: 'button', onclick: () => this.showEvent(e) },
          h('span', { class: 'agenda-time', text: e.allDay ? t('All day') : e.start < day.getTime() ? t('Earlier') : time(new Date(e.start)) }), h('i', { class: 'swatch', css: { '--tint': e.color } }), h('span', { text: e.title })))))
          : this.cal.connected ? h('p', { class: 'hint', text: loading ? t('Reading your calendars.') : t('Nothing planned.') })
            : h('div', {}, h('p', { class: 'hint', text: t('Connect a calendar to see the day here.') }), h('button', { type: 'button', text: t('Connect a calendar'), onclick: () => setupDialog(this) })),
      daily !== this.state.current && h('button', { type: 'button', text: today ? t("Open today's note") : daily ? t('Open the note of this day') : t('Write a note for this day'), onclick: () => this.openDay(day) }));
  }

  #linkSections() {
    const { note } = this, back = this.index.backlinks(note.path), missing = this.index.unresolved(note.path), heads = note.meta.headings;
    const ahead = this.index.outgoing(note.path), said = this.index.mentions(note.path), boards = this.index.boardsWith(note.path);
    const plain = s => s.replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/^[-*>\s#]+/, '').slice(0, 120);
    const grouped = new Map();
    for (const b of back) grouped.set(b.path, [...(grouped.get(b.path) || []), b]);
    return [
      nearby(this, note.path),
      h('section', {}, h('h2', { text: t('Linked from') }), grouped.size ? h('ul', { class: 'links' }, [...grouped].map(([path, list]) => h('li', {}, h('button', { type: 'button', onclick: () => this.openNote(path, { line: list[0].line }) }, h('strong', { text: list[0].name }), h('span', { text: plain(list[0].text) }))))) : h('p', { class: 'hint', text: t('No other note links here yet.') })),
      said.length && h('section', {}, h('h2', { text: t('Named but not linked') }), h('ul', { class: 'links mentions' }, said.map(m => h('li', {}, h('button', { type: 'button', onclick: () => this.openNote(m.path, { line: m.line }) }, h('strong', { text: m.name }), h('span', { text: plain(m.text) })),
        h('button', { type: 'button', class: 'mini', text: t('Link'), 'aria-label': t`Link the mention in ${m.name}`, onclick: () => { this.edit(m.path, this.index.linkMention(note.path, m)); this.renderSide(); toast(t`"${m.name}" now links here.`); } }))))),
      ahead.length && h('section', {}, h('h2', { text: t('Links to') }), h('ul', { class: 'links' }, ahead.map(x => h('li', {}, h('button', { type: 'button', onclick: () => this.openNote(x.path) }, h('strong', { text: x.name })))))),
      boards.length && h('section', {}, h('h2', { text: t('On boards') }), h('ul', { class: 'links' }, boards.map(b => h('li', {}, h('button', { type: 'button', onclick: () => { this.openBoard(b.path); this.boards.pick(b.cards.filter(c => c.file === note.path).map(c => c.id)); } }, h('strong', { text: b.name })))))),
      missing.length && h('section', {}, h('h2', { text: t('Not written yet') }), h('ul', { class: 'links' }, missing.map(x => h('li', {}, h('button', { type: 'button', 'aria-label': t`Create ${x}`, onclick: () => this.follow(x) }, h('strong', { class: 'unwritten', text: x })))))),
      heads.length > 1 && h('section', {}, h('h2', { text: t('Outline') }), h('ul', { class: 'outline' }, heads.map(x => h('li', { class: `o${x.level}` }, h('button', { type: 'button', text: x.text, onclick: () => this.notes.goToLine(x.line) }))))),
    ];
  }

  #mapSide(side) {
    const { options } = this.map, ranked = [...this.map.nodes].filter(n => n.match).sort((a, b) => b.links - a.links || a.name.localeCompare(b.name));
    const list = h('ul', { class: 'stars' });
    const fill = () => {
      const now = [...this.map.nodes].filter(n => n.match).sort((a, b) => b.links - a.links || a.name.localeCompare(b.name));
      list.replaceChildren(...now.slice(0, 60).map(n => h('li', {}, h('button', { type: 'button', class: n.written ? '' : 'unwritten', onclick: () => this.map.select(this.map.nodes.find(x => x.id === n.id)), onmouseenter: () => this.map.point(n.id), onmouseleave: () => this.map.point(null), onfocus: () => this.map.point(n.id), onblur: () => this.map.point(null) },
        h('span', { text: n.name }), h('small', { text: count(n.links, 'link') })))), ...(now.length ? [] : [h('p', { class: 'hint', text: t('No star matches.') })]));
    };
    const box = (label, key) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: options[key], onchange: e => change({ [key]: e.target.checked }) }), h('span', { text: label }));
    const state = h('p', { class: 'filter-state', role: 'status' }), clear = h('button', { type: 'button', text: t('Clear filters'), onclick: () => { this.map.clear(); this.renderSide(); } });
    const tell = () => { const { now, all } = this.map.shown; state.textContent = now === all ? t`${count(all, 'note')} shown` : t`${now} of ${count(all, 'note')} shown`; clear.hidden = !this.map.active; };
    const change = options => { this.map.set(options); fill(); tell(); };
    const pick = (id, label, key, rows) => h('div', { class: 'field' }, h('label', { for: id, text: label }), h('select', { id, onchange: e => change({ [key]: key === 'hubs' ? Number(e.target.value) : e.target.value }) }, rows.map(([value, text]) => h('option', { value, text, selected: String(options[key]) === String(value) }))));
    const tags = this.index.tags(), most = Math.max(0, ...this.index.graph().nodes.map(n => n.links));
    side.replaceChildren(
      h('section', { class: 'map-tools' }, h('h2', { text: t('Filters') }),
        h('div', { class: 'field' }, h('label', { for: 'map-filter', text: t('Highlight notes') }), h('input', { id: 'map-filter', type: 'text', value: options.filter, placeholder: t('Name or folder'), autocomplete: 'off', spellcheck: 'false', oninput: e => change({ filter: e.target.value }) })),
        tags.length > 0 && pick('map-tag', t('Tag'), 'tag', [['', t('Every note')], ...tags.map(x => [x.name.toLowerCase(), `#${x.name} (${x.count})`])]),
        most > 5 && pick('map-hubs', t('Very linked notes'), 'hubs', [[0, t('Show all')], ...[5, 10, 25, 50].filter(n => n < most).map(n => [n, t`Hide above ${n} links`])]),
        box(t('Show notes not written yet'), 'unwritten'), box(t('Show daily and event notes'), 'dated'), box(t('Show notes without links'), 'alone'), box(t('Draw every link'), 'links'),
        h('div', { class: 'filter-foot' }, state, clear),
        h('div', { class: 'field' }, h('label', { for: 'map-sky', text: t('Sky') }), h('select', { id: 'map-sky', onchange: e => this.map.keep({ sky: e.target.value }) }, [['color', t('Teal and amber')], ['silver', t('Silver')]].map(([value, text]) => h('option', { value, text, selected: this.map.settings.sky === value }))))),
      h('section', {}, h('h2', { text: t('How to read it') }), h('ul', { class: 'legend' },
        h('li', {}, h('i', { class: 'star orbit' }), t('A band of orbits: one folder')), h('li', {}, h('i', { class: 'star big' }), t('Brighter: more links')), h('li', {}, h('i', { class: 'star hollow' }), t('Hollow: linked, not written yet')), h('li', {}, h('i', { class: 'star here' }), t('Orange: the open note'))),
        h('p', { class: 'hint', text: t('Around a note, each orbit is one link further away.') }), h('p', { class: 'hint', text: t('Drag to turn, scroll to zoom, double click to open. Lights that cross the disc follow real links.') })),
      h('section', {}, h('h2', { text: ranked.length ? t('Most linked') : t('Notes') }), list));
    fill();
    tell();
  }

  shortcuts() {
    const rows = [...this.commands.filter(c => c.key).map(c => [c.label, c.key]), ...this.boards.keys, [t('Bold, italic, link while writing'), '⌘B, ⌘I, ⌘L'], [t('Nest a list item'), 'Tab, ⇧Tab']];
    dialog(t('Keyboard shortcuts'), h('dl', { class: 'keys' }, rows.map(([a, b]) => h('div', {}, h('dt', { text: a }), h('dd', {}, h('kbd', { text: b }))))));
  }

  // --- Wiring ---

  run(id) {
    const c = this.commands.find(x => x.id === id);
    if (!c || (c.note && !this.note)) return;
    if ($('#app').hidden && !id.startsWith('vault.') && !['shortcuts', 'language'].includes(id)) return;
    if ($('dialog[open]')) return;
    c.run();
  }

  tick() {
    const host = $('#side .dial-host'), today = startOfDay(new Date());
    if (this.lastDay && !sameDay(this.lastDay, today)) { if (sameDay(this.state.day, this.lastDay)) this.state.day = today; this.refresh(); }
    this.lastDay = today;
    if (host && this.sideDay) {
      host.replaceChildren(dial(this.sideDay.day, this.sideDay.events));
      const next = $('#side .next');
      if (next) next.textContent = this.#nextLine(this.sideDay.events);
    }
    this.calendar.tick();
    this.renderNext();
  }

  #wire() {
    document.querySelectorAll('.views button').forEach(b => b.addEventListener('click', () => this.show(b.dataset.view)));
    const on = (id, command) => $(id).addEventListener('click', () => this.run(command));
    on('#go-back', 'nav.back'); on('#go-forward', 'nav.forward');
    const views = $('#view-menu');
    views.addEventListener('click', () => menu(views, Object.entries(VIEWS).map(([id, label]) => ({ label, run: () => this.show(id) }))));
    on('#find', 'find'); on('#new-note', 'note.new'); on('#toggle-files', 'panel.files'); on('#toggle-side', 'panel.side'); on('#link-calendars', 'calendars');
    $('#vault-menu').addEventListener('click', () => menu($('#vault-menu'), ['note.new', 'board.new', 'folder.new', 'vault.reveal', 'vault.open', 'vault.create'].map(id => ({ label: this.commands.find(c => c.id === id).label, run: () => this.run(id) }))));
    for (const media of [narrow, tiny]) media.addEventListener('change', () => this.applyPanels());
    this.lastDay = startOfDay(new Date());

    // In the app these keys belong to the Mac menu; in a browser they are handled here.
    const bound = { k: 'find', n: 'note.new', d: 'note.today', e: 'note.mode', r: 'note.rename', 1: 'view.map', 2: 'view.notes', 3: 'view.calendar', 4: 'view.boards', 5: 'view.library', ',': 'calendars', '/': 'shortcuts', '[': 'nav.back', ']': 'nav.forward', '\\': 'panel.files' };
    if (!isNative) addEventListener('keydown', e => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || !bound[e.key]) return;
      e.preventDefault();
      this.run(bound[e.key]);
    });
    addEventListener('blur', () => this.flush());
    addEventListener('focus', () => { if (!$('#app').hidden) this.scan(); });
    // Files dropped on the window would otherwise replace the page.
    for (const type of ['dragover', 'drop']) addEventListener(type, e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  }

  receive(event, detail) {
    if (event === 'vault' && !$('#app').hidden) this.scan();
    else if (event === 'calendars') this.cal.loadMac().catch(() => {});
    else if (event === 'command') this.run(detail);
  }
}

const app = new App();
window.ephemeris = { receive: (e, d) => app.receive(e, d), flush: () => app.flush() };
// For the tests only: the released app never sets this.
if (!isNative || window.ephemerisTest) window.app = app;
export const start = boot => app.start(boot);
export function failed(e) {
  const page = $('#start');
  page.hidden = false;
  page.replaceChildren(h('main', { class: 'start-inner' }, h('div', { class: 'start-text' }, h('h1', { text: t('Ephemeris could not start') }), h('p', { class: 'error', role: 'alert', text: e.message }), h('button', { type: 'button', text: t('Try again'), onclick: () => location.reload() }))));
}
