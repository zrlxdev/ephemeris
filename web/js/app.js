// The app: opening a vault, going from one page to another, and drawing again what changed.
// Reading and writing files is in files.js, each page in its own *-view.js, the panels in sidebar.js and details.js.
import { assetUrl, isNative } from './bridge.js';
import { $, h, toast, confirm, menu } from './ui.js';
import { baseName, cleanName, isBoard } from './vault-index.js';
import { Files } from './files.js';
import { Calendars } from './calendars.js';
import { setupDialog } from './setup.js';
import { NotesView } from './notes-view.js';
import { GalaxyView } from './galaxy-view.js';
import { CalendarView } from './calendar-view.js';
import { BoardsView } from './boards-view.js';
import { HomeView } from './home-view.js';
import { Collections } from './collections.js';
import { LibraryView } from './library-view.js';
import { Days } from './days.js';
import { Details } from './details.js';
import { Panels, narrow, tiny } from './panels.js';
import { Sidebar } from './sidebar.js';
import { able, barButtons, browserKeys, commandsOf } from './commands.js';
import { openPalette } from './palette.js';
import { startPage } from './start-page.js';
import { starter } from './starter.js';
import { startTips } from './tip.js';
import { isDated } from './places.js';
import { typeOf } from './types.js';
import { current, keys, t } from './words.js';
import { addDays, prefs as datePrefs, sameDay, startOfDay, time, until } from './dates.js';

const VIEWS = { home: t('Home'), map: t('Galaxy'), notes: t('Notes'), calendar: t('Calendar'), boards: t('Boards'), library: t('Library') };

class App extends Files {
  cal = new Calendars();
  // trail: the places visited, [{ view, path }], for Back and Forward.
  state = { view: 'map', current: null, board: null, mode: 'read', day: startOfDay(new Date()), trail: [], at: -1 };
  // Settings of the open vault, see saveOwn.
  own = {};
  commands = commandsOf(this);

  async start(boot) {
    Object.assign(datePrefs, { firstDay: boot.firstDay, hour12: boot.hour12 });
    this.prefs = boot.prefs;
    this.region = boot.region;
    if (['read', 'write'].includes(boot.prefs.mode)) this.state.mode = boot.prefs.mode;
    this.days = new Days(this);
    this.details = new Details(this);
    this.sidebar = new Sidebar(this);
    this.panels = new Panels(this);
    this.notes = new NotesView(this);
    this.map = new GalaxyView(this);
    this.calendar = new CalendarView(this);
    this.boards = new BoardsView(this);
    this.library = new LibraryView(this);
    this.collections = new Collections(this);
    this.home = new HomeView(this);
    if (boot.prefs.calendarMode === 'month') this.calendar.mode = 'month';
    this.#wire();
    this.cal.addEventListener('change', () => { this.calendar.render(); this.details.render(); this.renderCalendarState(); this.renderNext(); this.home.render(); });
    this.cal.start(boot).catch(e => toast(e.message, 'bad'));
    if (boot.vault) await this.enter(boot.vault); else startPage(this, boot.vaultProblem);
    setInterval(() => this.tick(), 20000);
  }

  // --- Vault ---

  async pickVault(action, args) {
    if (!(await this.flush())) { toast(t('A note is not saved yet. Settle it before changing vault.'), 'bad'); return; }
    const answer = await this.ask(action, args);
    if (!answer || answer.cancelled) return;
    const pages = answer.created ? starter(current()) : {};
    for (const [path, content] of Object.entries(pages)) await this.ask('note.create', { path, content: keys(content) });
    await this.enter(answer.vault, Object.keys(pages)[0] || null);
  }
  switchVault(id) { return this.pickVault('vault.switch', { id }); }

  async enter(vault, first) {
    this.index.clear();
    this.folders = [];
    Object.assign(this.state, { current: null, board: null, trail: [], at: -1 });
    this.vaultName = vault.name;
    this.vaultPath = vault.path;
    this.own = vault.prefs || {};
    this.otherVaults = vault.others || [];
    this.sidebar.enter();
    this.boards.enter();
    $('#start').hidden = true;
    $('#start').replaceChildren();
    $('#app').hidden = false;
    $('#vault-name').textContent = vault.name;
    $('#vault-name').dataset.tip = vault.path;
    this.#waiting([h('p', { text: t`Reading the notes in ${vault.name}.` })]);
    await this.scan();
    if (this.unread) {
      this.#waiting([h('h1', { text: t('The vault could not be read') }), h('p', { class: 'error', text: this.unread }), h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', text: t('Try again'), onclick: () => this.enter(vault, first) }), h('button', { type: 'button', text: t('Open another vault'), onclick: () => this.pickVault('vault.open') }))]);
      return;
    }
    $('#reading').hidden = true;
    this.#ready(true);
    const { lastNote } = this.own, { view } = this.prefs;
    // A new vault opens on its welcome page, a known one on the galaxy or the view used last.
    this.openNote(first || (this.index.notes.has(lastNote) ? lastNote : null) || this.index.resolve('Welcome') || this.index.resolve('Bienvenue') || null);
    if (!first) this.show(VIEWS[view] ? view : 'map');
    Object.assign(this.state, { trail: this.state.trail.slice(-1), at: 0 });
    this.renderTrail();
    this.renderCalendarState();
    // Offered once. After that it stays in the menu, under ⌘, and at the bottom of the file list.
    if (!this.prefs.setupOffered && !this.cal.connected) { this.savePref('setupOffered', '1'); setupDialog(this); }
  }

  // Until the notes are read, buttons that need them are switched off instead of doing nothing.
  #ready(yes) {
    for (const b of document.querySelectorAll('.views button, #view-menu, #find, #new-note, #toggle-files, #toggle-side')) b.disabled = !yes;
    if (!yes) $('#go-back').disabled = $('#go-forward').disabled = true;
  }

  // Fills the main area while there is nothing to show yet, or when the vault cannot be read.
  #waiting(content) {
    this.#ready(false);
    $('#view-menu').textContent = VIEWS.map;
    this.state.view = 'map';
    for (const v of Object.keys(VIEWS)) $(`#view-${v}`).hidden = true;
    this.boards.target();
    // Nothing to list yet, so no panel stands beside or over this page.
    for (const id of ['files', 'side']) this.panels.set(id, false);
    $('#reading').replaceChildren(...content);
    $('#reading').hidden = false;
  }

  // Draws everything that shows notes. The galaxy comes before the panel, which lists its stars.
  refresh() { this.map.refresh(); this.sidebar.render(); this.details.render(); this.calendar.render(); this.boards.paint(); this.library.render(); this.home.render(); this.renderTrail(); }

  // What the reader needs to draw a note: how its links and images resolve.
  reading(path) {
    const { index } = this;
    return { path, resolve: x => index.resolve(x) || index.resolveAsset(x), asset: x => { const p = index.resolveAsset(x); return p && assetUrl(p); } };
  }

  // 'auto' follows the Mac. The page starts again, because every view holds its words.
  async setLanguage(choice) {
    if (!(await this.flush())) { toast(t('Settle the unsaved changes first.'), 'bad'); return; }
    this.prefs.language = choice;
    if (await this.ask('language.set', { language: choice })) location.reload();
  }

  // --- Navigation ---

  // The file that commands act on: the board on screen, or else the open note.
  get subject() { return (this.state.view === 'boards' && this.state.board) || this.state.current; }

  show(view, { quiet = false } = {}) {
    // Nothing to show while the vault cannot be read: the message stays.
    if (this.unread && !this.index.notes.size) return;
    this.boards.finish();
    this.#leave();
    this.state.view = view;
    this.paintUnsaved();
    $('#app').dataset.view = view;
    this.savePref('view', view);
    this.panels.apply();
    for (const v of Object.keys(VIEWS)) $(`#view-${v}`).hidden = v !== view;
    this.boards.target();
    $('#view-menu').textContent = VIEWS[view];
    // The library has no details of its own: its rows already say everything.
    $('#toggle-side').hidden = view === 'library';
    document.querySelectorAll('.views button').forEach(b => { if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    if (view === 'map') { this.map.refresh(); this.renderNext(); }
    if (view === 'calendar') this.calendar.render();
    if (view === 'boards') this.boards.load();
    if (view === 'library') this.library.render();
    if (view === 'home') this.home.render();
    if (!quiet) this.#visit(view, view === 'notes' ? this.state.current : view === 'boards' ? this.state.board : view === 'map' ? this.map.centre : null);
    this.sidebar.render();
    this.details.render();
  }

  // Back and Forward: a note leads back to the board or the galaxy it was opened from.
  // The galaxy is remembered with the note it was centred on.
  #leave() { this.details.props.finish(); const here = this.state.trail[this.state.at]; if (here?.view === 'map' && this.state.view === 'map') here.path = this.map.centre; }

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
      Object.assign(button.dataset, { tip: button.getAttribute('aria-label'), keys: keys(step < 0 ? '⌘[' : '⌘]') });
    }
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

  open(path) { if (isBoard(path)) this.openBoard(path); else this.openNote(path); }

  openNote(path, { section, line, focus, quiet } = {}) {
    if (path && !this.index.notes.has(path)) return;
    const old = this.note, stay = this.state.view === 'notes';
    this.#leave();
    if (old?.dirty) this.write(old.path);
    this.state.current = path || null;
    this.map.options.centre = null;
    if (path) { this.sidebar.opened(path); this.saveOwn('lastNote', path); }
    // Shown before the page is filled: a place in the text can only be scrolled to on a visible page.
    if (!stay) this.show('notes', { quiet: true });
    if (path && !quiet) this.#visit('notes', path); else this.renderTrail();
    this.notes.show(this.note, { section, line, focus });
    this.paintUnsaved();
    this.panels.leave();
    if (stay) { this.sidebar.render(); this.details.render(); }
  }

  openBoard(path, { quiet = false } = {}) {
    if (path && !this.index.boards.has(path)) return;
    this.boards.finish();
    this.state.board = path || null;
    if (path) this.sidebar.opened(path);
    this.panels.leave();
    this.show('boards', { quiet });
  }

  // The note at the centre of the galaxy. Without one, this offers to write it.
  async openHome() {
    const path = this.sidebar.home();
    if (path) this.openNote(path);
    else if (await confirm(t('No home note yet'), t('The home note sits at the centre of the galaxy. It is a good place for the links you come back to most.'), t('Create a home note'))) await this.createHome();
  }
  createHome() { return this.createNote(t('Home'), `# ${t('Home')}\n\n${t('This note is the centre of your galaxy. Link the notes you come back to most.')}\n`, { write: false }); }

  // Files opened lately, without the open one.
  recent() { return this.sidebar.recents.filter(p => p !== this.state.current && this.file(p)); }

  // The galaxy seen from one note.
  explore(path) {
    this.map.set({ around: true, centre: path === this.state.current ? null : path });
    if (this.state.view !== 'map') this.show('map');
    this.map.whole();
  }

  openLibrary(filter) { this.library.only(filter); this.library.notes(); this.show('library'); }
  openTasks() { this.library.tasks(); this.show('library'); }

  // `type` is given to the note when it has to be written first.
  follow(target, section = '', type = '') {
    if (!target) { this.notes.goToSection(section); return; }
    const path = this.index.resolve(target);
    const file = path ? null : this.index.resolveAsset(target);
    if (path) this.openNote(path, { section });
    else if (isBoard(file)) this.openBoard(file);
    else if (file) this.ask('vault.reveal', { path: file });
    else {
      const parts = target.replace(/\.md$/i, '').split('/').map(cleanName).filter(Boolean);
      if (parts.length) this.createNote(parts.join('/'), this.typed(type));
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

  // A new note goes beside the open one, unless that one belongs to a day, an event or the archive.
  beside() { const { note } = this; return note?.folder && !isDated(note.folder, [note]) && !this.archived(note.path) ? note.folder : ''; }
  // One that has a type goes with most of the others of this type.
  homeOf(type) {
    const folders = new Map();
    for (const n of this.index.notes.values()) if (typeOf(n.meta.data)?.id === type && !this.archived(n.path)) folders.set(n.folder, (folders.get(n.folder) || 0) + 1);
    return folders.size ? [...folders].sort((a, b) => b[1] - a[1])[0][0] : this.beside();
  }

  // The properties of the open note are at the top of the details. On a narrow window this panel covers the page.
  showProperties(asked = false) {
    if (this.state.view !== 'notes') this.show('notes');
    if ($('#side').hidden && (asked || !narrow.matches)) { this.panels.set('side', true); this.details.render(); }
    if (asked) this.details.props.ask('type');
  }

  async newNote(folder) {
    if ($('#app').hidden) return;
    const into = folder ?? this.beside();
    const path = await this.createNote(this.freeName(into, t('Untitled')), '', { folder: into });
    if (path) { this.notes.title.focus(); this.notes.title.select(); }
  }

  // --- The day ---

  renderCalendarState() {
    const n = this.cal.mac.length + this.cal.feeds.length, broken = this.cal.feeds.filter(f => f.state === 'error').length;
    $('#link-calendars').replaceChildren(h('span', { text: t('Calendars') }), h('small', { class: broken ? 'error' : '', text: broken ? t`${broken} not refreshed` : n ? t`${n} connected` : t('Connect one') }));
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

  tick() {
    const today = startOfDay(new Date());
    if (this.lastDay && !sameDay(this.lastDay, today)) { if (sameDay(this.state.day, this.lastDay)) this.state.day = today; this.refresh(); }
    this.lastDay = today;
    this.details.tick();
    this.calendar.tick();
    this.renderNext();
  }

  // --- Wiring ---

  run(id) {
    const c = this.commands.find(x => x.id === id);
    if (!c || !able(this, c)) return;
    if ($('#app').hidden && !id.startsWith('vault.') && !['shortcuts', 'language'].includes(id)) return;
    if ($('dialog[open]')) return;
    c.run();
  }

  #wire() {
    startTips();
    barButtons(this);
    document.querySelectorAll('.views button').forEach(b => b.addEventListener('click', () => this.show(b.dataset.view)));
    const views = $('#view-menu'), vault = $('#vault-menu');
    views.addEventListener('click', () => menu(views, Object.entries(VIEWS).map(([id, label]) => ({ label, run: () => this.show(id) }))));
    vault.addEventListener('click', () => this.sidebar.vaultMenu(vault));
    this.lastDay = startOfDay(new Date());
    if (!isNative) browserKeys(this);
    addEventListener('blur', () => this.flush());
    addEventListener('focus', () => { if (!$('#app').hidden) this.scan(); });
    // Files dropped on the window would otherwise replace the page.
    for (const type of ['dragover', 'drop']) addEventListener(type, e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  }

  receive(event, detail) {
    if (event === 'vault' && !$('#app').hidden) this.scan();
    else if (event === 'calendars') this.cal.loadMac().catch(() => {});
    else if (event === 'online') this.cal.refreshFeeds();
    else if (event === 'command') this.run(detail);
    else if (event === 'paste') this.boards.pasted(JSON.parse(detail));
    else if (event === 'drop') this.boards.dropped(JSON.parse(detail));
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
