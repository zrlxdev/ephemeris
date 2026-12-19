// Boards: a free space where notes are laid out, joined and grouped.
// A note card only points at its note, so moving or removing it never changes or copies the note.
import { $, h, svg, icon, ICONS, form, menu, pinch, toast } from './ui.js';
import { IMAGE, render } from './markdown.js';
import { baseName, cleanName, folderOf } from './vault-index.js';
import { openPalette } from './palette.js';
import { assetUrl, isNative, thumbUrl } from './bridge.js';
import { count, t } from './words.js';
import { ago } from './dates.js';
import { fileActions } from './file-dialogs.js';
import { BoardMap } from './board-map.js';
import { tiny } from './panels.js';
import { ALIGN, COLORS, LEAST, NOTE, SHAPES, STEP, TEXT, addCards, align, anchor, boardText, bounds, cardsOf, curve, fit, freeSpot, inside, layer, newId, parseBoard, readCards, setShape, shapeOf, sides, snap, spread, touches, webAddress, wire } from './board.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');
const TONES = { 1: t('Red'), 2: t('Orange'), 3: t('Yellow'), 4: t('Green'), 5: t('Cyan'), 6: t('Purple') };
// What each kind of card is called, for a screen reader and in the details panel.
const KINDS = { note: t('note'), board: t('board'), missing: t('missing note'), text: t('written card'), group: t('group'), link: t('web link'), image: t('picture'), pdf: t('PDF document'), file: t('file'), other: t('card') };
const SHAPE_NAMES = { pill: t('Pill'), circle: t('Circle'), diamond: t('Diamond'), parallelogram: t('Parallelogram') };
// The two shapes that a rounded border cannot draw.
const POINTS = { diamond: '50,1 99,50 50,99 1,50', parallelogram: '16,1 99,1 84,99 1,99' };
const ALIGN_NAMES = { left: t('Align left edges'), centre: t('Align centres'), right: t('Align right edges'), top: t('Align top edges'), middle: t('Align middles'), bottom: t('Align bottom edges') };
const LINK = [300, 120], PDF = [240, 320], FILE = [260, 200];
// Files that a card opens in their own app. The Mac side checks again; anything else is shown in the Finder.
const OPENS = /\.(pdf|png|jpe?g|gif|webp|avif|heic|bmp|tiff?|mp4|mov|m4v|mp3|m4a|wav|aiff?|txt|rtf|docx?|xlsx?|pptx?|pages|numbers|key|csv|epub|odt|ods|odp)$/i;
const tone = c => COLORS[c] || (/^#[0-9a-f]{6}$/i.test(c || '') ? c : null);
const when = ms => { const a = ago(ms); return a === t('now') ? t('edited just now') : /^\d/.test(a) ? t`edited ${a} ago` : t`edited in ${a}`; };

export class BoardsView {
  file = null;
  board = null;
  // Where the window looks: screen = board * k + (x, y).
  cam = { x: 0, y: 0, k: 1 };
  picked = new Set();
  wire = null;
  past = [];
  ahead = [];
  cards = new Map();
  // Shown in the shortcut list.
  keys = [[t('On a board: open or edit a card'), t('Enter')], [t('On a board: move a card'), t('Arrows, ⇧ for more')], [t('On a board: connect a card'), 'C'], [t('On a board: take a card off'), '⌫'], [t('On a board: pick several'), t('⇧ click, ⇧ drag')], [t('On a board: undo, redo'), '⌘Z, ⇧⌘Z'], [t('On a board: duplicate'), t('⌘D, or ⌥ drag')], [t('On a board: copy, cut, paste'), '⌘C, ⌘X, ⌘V'], [t('On a board: more actions'), '⇧F10'], [t('On a board: whole board'), '0']];

  constructor(app) {
    this.app = app;
    this.host = $('#view-boards');
    this.list = h('div', { class: 'board-list' });

    this.title = h('input', { class: 'title', 'aria-label': t('Board name'), spellcheck: 'false', autocomplete: 'off', onchange: () => this.#rename(),
      onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); this.title.blur(); this.stage.focus(); } if (e.key === 'Escape') { this.title.value = this.file.name; this.title.blur(); } } });
    this.saved = h('span', { class: 'save-state' });
    this.back = h('button', { type: 'button', class: 'icon', 'aria-label': t('Undo'), keys: '⌘Z', onclick: () => this.undo() }, icon(ICONS.undo));
    this.again = h('button', { type: 'button', class: 'icon', 'aria-label': t('Redo'), keys: '⇧⌘Z', onclick: () => this.redo() }, icon(ICONS.redo));
    const more = h('button', { class: 'icon', type: 'button', 'aria-label': t('Board actions'), 'aria-haspopup': 'menu', onclick: () => menu(more, fileActions(app, this.file.path)) }, icon(ICONS.more, 'dots'));
    this.banner = h('div', { class: 'banner', role: 'alert', hidden: true });

    this.wires = svg('svg', { class: 'wires', width: 1, height: 1 });
    this.surface = h('div', { class: 'surface' }, this.wires);
    this.hint = h('p', { class: 'board-hint', hidden: true, text: t('This board is empty. Add a note below, drag one from the file list or a file from the Finder, or double click anywhere to write.') });
    this.frame = h('div', { class: 'marquee', hidden: true });
    this.stage = h('div', { class: 'stage', tabindex: '0', role: 'group', 'aria-label': t('Board. Tab goes from card to card, arrow keys move the view, plus and minus zoom, 0 shows everything.') }, this.surface, this.frame, this.hint);
    this.tools = h('div', { class: 'picked', role: 'group', 'aria-label': t('Selection'), hidden: true });
    this.level = h('span', { class: 'level' });
    this.foot = h('div', { class: 'board-tools' },
      h('button', { type: 'button', class: 'primary', text: t('Add note'), onclick: () => this.addNote() }), h('button', { type: 'button', text: t('Write a card'), onclick: () => this.addText() }),
      this.extra = h('button', { type: 'button', text: t('Shape, link, file'), 'aria-haspopup': 'menu', onclick: () => menu(this.extra, this.#addItems(null, this.extra)) }),
      h('span', { class: 'gap' }), this.mapButton = h('button', { type: 'button', class: 'map-toggle', text: t('Map'), tip: t('A small map of the whole board, in the corner'), 'aria-pressed': 'true', onclick: () => this.#toggleMap() }), h('button', { type: 'button', class: 'icon', 'aria-label': t('Zoom out'), onclick: () => this.zoom(0.8) }, icon('M4 10h12')), this.level,
      h('button', { type: 'button', class: 'icon', 'aria-label': t('Zoom in'), onclick: () => this.zoom(1.25) }, icon('M10 4v12M4 10h12')), h('button', { type: 'button', text: t('Fit'), tip: t('Show the whole board'), keys: '0', onclick: () => this.whole() }));
    this.page = h('div', { class: 'board' },
      h('header', { class: 'board-head' }, h('div', { class: 'note-name' }, h('div', { class: 'crumb-line' }, h('nav', { class: 'crumbs', 'aria-label': t('All boards') }, h('button', { type: 'button', text: t('Boards'), onclick: () => app.openBoard(null) })), this.saved), h('h1', { class: 'sr', text: t('Board') }), this.title),
        h('div', { class: 'note-tools' }, this.back, this.again, more)),
      this.banner, h('div', { class: 'stage-host' }, this.stage, this.tools), this.foot);
    this.map = new BoardMap($('.stage-host', this.page), (x, y) => this.#aim({ x: this.stage.clientWidth / 2 - x * this.cam.k, y: this.stage.clientHeight / 2 - y * this.cam.k }));
    this.host.append(this.list, this.page);
    new ResizeObserver(() => { if (this.stage.clientWidth && this.waiting) { this.waiting = false; this.#look(); } this.#mapView(); }).observe(this.stage);
    this.#listen();
  }

  // --- Opening ---

  // Another vault: how far each of its boards was moved and zoomed.
  enter() { this.seen = new Map(Object.entries(this.app.ownJson('boardCams', {}))); this.mapOn = this.app.ownJson('boardMap', true) !== false; }

  // Tells the Mac side where files dropped or pasted on the open board go, and whether ⌘V is for the board.
  target() {
    const on = !this.host.hidden && !!this.board && !!this.file && !$('#app').hidden, folder = on ? folderOf(this.file.path) : null;
    const paste = on && this.stage.contains(document.activeElement) && !this.writing, key = JSON.stringify([folder, paste]);
    if (key === this.told) return;
    this.told = key;
    if (isNative) this.app.ask('board.target', { folder, paste });
  }

  // Shows the board of the app's state, or the list of boards.
  load() {
    this.finish();
    const { app } = this, file = app.index.boards.get(app.state.board) || null, same = file && this.file?.path === file.path && this.board;
    this.file = file;
    this.board = null;
    if (!same) { this.past = []; this.ahead = []; this.picked.clear(); this.wire = null; this.linking = null; }
    this.page.hidden = !file;
    this.list.hidden = !!file;
    if (!file) { this.#renderList(); return; }
    this.title.value = file.name;
    try { this.board = parseBoard(file.content); } catch { /* told in the banner, and never written over */ }
    if (same && this.read !== file.content) { this.past = []; this.ahead = []; }
    this.#kept(file.content);
    this.paint();
    if (!same) { if (this.stage.clientWidth) this.#look(); else this.waiting = true; }
  }

  #look() {
    const seen = this.seen.get(this.file?.path);
    if (seen) this.#aim({ x: seen[0], y: seen[1], k: seen[2] }); else this.whole(false);
  }

  #renderList() {
    if (this.host.hidden) return;
    const { app } = this, all = [...app.index.boards.values()].sort((a, b) => b.mtime - a.mtime);
    const create = h('button', { type: 'button', class: 'primary', text: t('New board'), onclick: () => app.run('board.new') });
    this.list.replaceChildren(...(all.length ? [
      h('header', {}, h('h1', { text: t('Boards') }), create),
      h('ul', {}, all.map(b => h('li', {}, h('button', { type: 'button', onclick: () => app.openBoard(b.path) }, h('strong', { text: b.name }), h('small', { text: b.broken ? t('Cannot be read') : count(b.cards.length, 'card') }), h('small', { text: when(b.mtime) }))))),
    ] : [h('div', { class: 'blank' }, h('h1', { text: t('No boards yet') }), h('p', { text: t('A board is a free space to lay out your notes, join them with arrows and group them. Cards show the real notes: moving one never changes or copies it.') }), h('div', { class: 'actions' }, create))]));
  }

  async #rename() { if (!(await this.app.renameBoard(this.file.path, this.title.value)) && this.file) this.title.value = this.file.name; }

  // The app moved or renamed a file: the open board reads its cards again.
  renamed(from, to) {
    if (this.seen.has(from)) { this.seen.set(to, this.seen.get(from)); this.seen.delete(from); }
    if (!this.file || (this.file.path !== from && this.read === this.file.content)) return;
    const { picked } = this;
    this.file = this.app.index.boards.get(this.app.state.board) || null;
    if (!this.file) return;
    this.title.value = this.file.name;
    try { this.board = parseBoard(this.file.content); } catch { return; }
    this.#kept(this.file.content);
    // Earlier steps hold the old name, so undo would bring back a missing note.
    this.past = [];
    this.ahead = [];
    this.picked = picked;
    this.paint();
  }

  // --- Changing ---

  #node(id) { return this.board?.nodes.find(n => n.id === id) || null; }

  // read: the last step as it is in the file. plain: the same step as this app writes it, to tell whether something changed.
  #kept(text) { this.read = text; this.plain = this.board ? boardText(this.board) : null; }

  // Keeps the step for undo and lets the app write the file.
  #commit() {
    const text = boardText(this.board), changed = text !== this.plain;
    if (changed) { this.past = [...this.past, this.read].slice(-100); this.ahead = []; this.#kept(text); }
    this.app.editBoard(this.file.path, this.read);
    this.paint();
  }

  #go(from, to) {
    this.finish();
    if (!from.length || !this.board) return;
    to.push(this.read);
    const text = from.pop();
    this.board = parseBoard(text);
    this.#kept(text);
    this.app.editBoard(this.file.path, this.read);
    this.paint();
  }
  undo() { this.#go(this.past, this.ahead); }
  redo() { this.#go(this.ahead, this.past); }

  #middle() { const { k, x, y } = this.cam; return [(this.stage.clientWidth / 2 - x) / k, (this.stage.clientHeight / 2 - y) / k]; }

  #add(node, at, size) {
    const spot = at ? { x: snap(at[0] - size[0] / 2), y: snap(at[1] - size[1] / 2), width: size[0], height: size[1] } : freeSpot(this.board.nodes, ...this.#middle(), size);
    const made = { id: newId(), ...node, ...spot };
    this.board.nodes.push(made);
    this.picked = new Set([made.id]);
    this.wire = null;
    return made;
  }

  addNote(at = null) {
    if (!this.board) return;
    openPalette(this.app, '', { title: t('Add a note to the board'), pick: async path => { this.addFile(path, at); } });
  }

  addFile(path, at = null) {
    const n = this.#add({ type: 'file', file: path }, at, NOTE);
    this.#commit();
    this.#reveal(n);
    this.cards.get(n.id)?.focus({ preventScroll: true });
    return n;
  }

  addText(at = null) {
    if (!this.board) return;
    this.finish();
    const n = this.#add({ type: 'text', text: '' }, at, TEXT);
    this.paint();
    this.#reveal(n);
    this.#edit(n, true);
  }

  connect(from, to, more = {}) {
    if (from === to) return;
    if (this.board.edges.some(e => e.fromNode === from && e.toNode === to)) { toast(t('These cards are already connected.')); return; }
    this.board.edges.push({ id: newId(), fromNode: from, toNode: to, ...more });
    this.#commit();
  }

  remove() {
    const { board, picked } = this;
    if (!board) return;
    if (this.wire) { board.edges = board.edges.filter(e => e.id !== this.wire); this.wire = null; } else if (picked.size) {
      board.nodes = board.nodes.filter(n => !picked.has(n.id));
      board.edges = board.edges.filter(e => !picked.has(e.fromNode) && !picked.has(e.toNode));
      picked.clear();
    } else return;
    this.#commit();
    this.stage.focus();
  }

  group() {
    const nodes = this.board.nodes.filter(n => this.picked.has(n.id)), box = bounds(nodes);
    if (!box) return;
    form(t('Group these cards'), [{ name: 'label', label: t('Name of the group') }], t('Group'), async ({ label }) => {
      const made = { id: newId(), type: 'group', x: box.x - 20, y: box.y - 40, width: box.width + 40, height: box.height + 60, ...(label && { label }) };
      this.board.nodes.unshift(made);
      this.picked = new Set([made.id]);
      this.#commit();
    });
  }

  #paintTone(value) {
    for (const n of this.board.nodes) if (this.picked.has(n.id)) { if (value) n.color = value; else delete n.color; }
    this.#commit();
  }

  addShape(shape, at = null) {
    if (!this.board) return;
    this.finish();
    const n = this.#add({ type: 'text', text: '', styleAttributes: { shape } }, at, SHAPES[shape]);
    this.paint();
    this.#reveal(n);
    this.#edit(n, true);
  }

  addLink(at = null) {
    if (!this.board) return;
    form(t('Add a web link'), [{ name: 'url', label: t('Web address'), placeholder: 'https://', required: true }], t('Add'), async ({ url }) => {
      const clean = webAddress(url) || webAddress(`https://${url}`);
      if (!clean) throw new Error(t('This is not a web address. It starts with https:// and has no spaces.'));
      this.#addCard({ type: 'link', url: clean }, at, LINK);
    });
  }

  // Pictures and documents chosen on the Mac, copied into the folder of the board.
  async addFiles(at = null) {
    if (!this.board || !isNative) return;
    const found = await this.app.ask('board.choose', { folder: folderOf(this.file.path) });
    if (found && !found.cancelled) await this.pasted(found, at);
  }

  #addCard(node, at, size) {
    const n = this.#add(node, at, size);
    this.#commit();
    this.#reveal(n);
    this.cards.get(n.id)?.focus({ preventScroll: true });
    return n;
  }

  // Moves the chosen cards; what lies in a chosen group goes with it.
  #arrange(how) {
    const nodes = this.#chosen(), held = new Map(nodes.filter(n => n.type === 'group').map(g => [g, inside(g, this.board.nodes).filter(x => !this.picked.has(x.id))]));
    for (const [n, dx, dy] of how(nodes)) for (const x of held.get(n) || []) { x.x += dx; x.y += dy; }
    this.#commit();
  }

  // --- Copies ---

  duplicate() {
    if (!this.board || !this.picked.size) return;
    this.finish();
    this.picked = new Set(addCards(this.board, cardsOf(this.board, this.picked), STEP * 3, STEP * 3));
    this.wire = null;
    this.#commit();
    this.#reveal(bounds(this.#chosen()));
  }

  // The cards go on the clipboard twice: as cards for a board, and as text for anywhere else.
  copy() {
    if (!this.board || !this.picked.size) return;
    const part = cardsOf(this.board, this.picked), { index } = this.app;
    const words = n => (n.type === 'text' ? n.text : n.type === 'link' ? n.url : n.type === 'file' ? (index.notes.has(n.file) || index.boards.has(n.file) ? `[[${baseName(n.file)}]]` : n.file) : n.label || '');
    this.clip = boardText(part);
    if (isNative) this.app.ask('board.copy', { cards: this.clip, text: part.nodes.map(words).filter(Boolean).join('\n\n') });
  }

  // What ⌘V brought: cards copied from a board, files, or text. At the pointer when it is over the board.
  async pasted({ cards, files, text, problem, skipped } = {}, at = this.pasteAt ?? this.pointer ?? null) {
    this.pasteAt = null;
    if (!this.board) return;
    this.finish();
    if (problem) toast(problem, 'bad');
    if (skipped?.length) toast(t`Folders are not added to a board: ${skipped.join(', ')}`);
    const part = cards && readCards(cards);
    if (part) {
      const box = bounds(part.nodes), [cx, cy] = at || this.#middle();
      this.picked = new Set(addCards(this.board, part, snap(cx - box.x - box.width / 2), snap(cy - box.y - box.height / 2)));
      this.wire = null;
      this.#commit();
      this.#reveal(bounds(this.#chosen()));
    } else if (files?.length) await this.#addPaths(files, at);
    else if (typeof text === 'string' && text.trim()) {
      const url = webAddress(text);
      if (url) this.#addCard({ type: 'link', url }, at, LINK);
      else this.#addCard({ type: 'text', text: text.slice(0, 20000) }, at, text.length > 240 ? [360, 260] : TEXT);
    }
  }

  // Files dropped from the Finder: the Mac side has copied them into the vault and says where they landed.
  dropped({ x, y, ...found }) {
    this.stage.classList.remove('drop');
    return this.pasted(found, this.#atPoint(x, y));
  }

  async #addPaths(paths, at) {
    const { app } = this, { index } = app, board = this.board;
    const fresh = paths.filter(p => !/\.(md|canvas)$/i.test(p) && !index.assets.includes(p));
    if (fresh.length) index.setAssets([...index.assets, ...fresh].sort());
    if (paths.some(p => /\.(md|canvas)$/i.test(p) && !app.file(p))) await app.scan();
    const sizes = await Promise.all(paths.map(p => this.#sizeFor(p))), [cx, cy] = at || this.#middle(), made = [];
    if (this.board !== board) return;
    paths.forEach((file, i) => { const n = { id: newId(), type: 'file', file, ...freeSpot(board.nodes, cx, cy, sizes[i]) }; board.nodes.push(n); made.push(n.id); });
    this.picked = new Set(made);
    this.wire = null;
    this.#commit();
    this.#reveal(bounds(this.#chosen()));
  }

  // A picture keeps its proportions, below the name of the card.
  #sizeFor(path) {
    if (/\.pdf$/i.test(path)) return PDF;
    if (/\.(md|canvas)$/i.test(path)) return NOTE;
    if (!IMAGE.test(path) || !assetUrl(path)) return FILE;
    return new Promise(done => {
      const img = new Image(), stop = setTimeout(() => done(NOTE), 1500);
      img.onload = () => { clearTimeout(stop); const k = Math.min(1, 360 / Math.max(img.naturalWidth, img.naturalHeight, 1)); done([Math.max(LEAST[0], snap(img.naturalWidth * k)), Math.max(LEAST[1], snap(img.naturalHeight * k) + 40)]); };
      img.onerror = () => { clearTimeout(stop); done(NOTE); };
      img.src = assetUrl(path);
    });
  }

  #label(thing, title, name) {
    form(title, [{ name: 'label', label: name, value: thing.label || '' }], t('Save'), async ({ label }) => { if (label) thing.label = label; else delete thing.label; this.#commit(); });
  }

  // A written card becomes a note of the vault; the card then shows that note.
  #toNote(n) {
    const first = n.text.split('\n').map(l => l.replace(/^[#>*\-\s[\]x]+|[*`=~]/gi, '').trim()).find(Boolean) || t('Card');
    form(t('Turn the card into a note'), [{ name: 'name', label: t('Name of the note'), value: first.slice(0, 60), required: true }], t('Create note'), async ({ name }) => {
      const path = await this.app.addFile(cleanName(name), n.text);
      if (!path) throw new Error(t('The note was not created.'));
      const { text, ...rest } = n;
      this.board.nodes[this.board.nodes.indexOf(this.#node(n.id))] = { ...rest, type: 'file', file: path, width: Math.max(n.width, 240), height: Math.max(n.height, 140) };
      this.#commit();
    });
  }

  // --- Writing on a card ---

  #edit(n, fresh = false) {
    this.finish();
    const el = this.cards.get(n.id), was = n.text;
    const text = h('textarea', { 'aria-label': t('Card text in Markdown'), value: n.text, spellcheck: 'false',
      oninput: () => { n.text = text.value; this.app.editBoard(this.file.path, boardText(this.board)); },
      onkeydown: e => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); this.finish(); (this.cards.get(n.id) || this.stage).focus({ preventScroll: true }); } } });
    text.addEventListener('blur', () => this.finish());
    this.writing = { n, was, fresh, text };
    el.classList.add('writing');
    $('.card-body', el).replaceChildren(text);
    $('.card-body', el).inert = false;
    text.focus({ preventScroll: true });
    text.setSelectionRange(n.text.length, n.text.length);
    this.#paintTools();
  }

  // Ends the writing of a card. Called before anything that leaves the board.
  finish() {
    const { writing } = this;
    if (!writing) return;
    this.writing = null;
    const { n, fresh, text } = writing;
    n.text = text.value;
    this.cards.get(n.id)?.classList.remove('writing');
    this.cards.get(n.id)?.removeAttribute('data-key');
    if (fresh && !n.text.trim() && !shapeOf(n)) { this.board.nodes = this.board.nodes.filter(x => x !== n); this.picked.delete(n.id); this.board.edges = this.board.edges.filter(e => e.fromNode !== n.id && e.toNode !== n.id); }
    this.#commit();
    this.target();
  }

  open(id) {
    const n = this.#node(id), { app } = this;
    if (!n) return;
    if (n.type === 'text') this.#edit(n);
    else if (n.type === 'group') this.#label(n, t('Rename the group'), t('Name of the group'));
    else if (n.type === 'link') app.openUrl(n.url);
    else if (n.type === 'file') {
      if (app.index.boards.has(n.file)) app.openBoard(n.file);
      else if (app.index.notes.has(n.file)) app.openNote(n.file);
      else if (app.index.assets.includes(n.file)) this.#openFile(n.file);
      else if (/\.md$/i.test(n.file)) app.addFile(n.file.replace(/\.md$/i, ''), '').then(() => this.paint());
    }
  }

  #openFile(path) { if (OPENS.test(path)) this.app.ask('board.open', { path }); else this.app.ask('vault.reveal', { path }); }

  // --- Looking ---

  #aim(cam, glide = false) {
    Object.assign(this.cam, cam);
    const { x, y, k } = this.cam;
    this.surface.classList.toggle('glide', glide && !still.matches);
    this.surface.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
    // From afar the text of a card is too small to read: only its name stays, at a readable size.
    this.surface.classList.toggle('far', k < 0.5);
    this.surface.style.setProperty('--far', `${Math.min(64, 15 / k)}px`);
    this.level.textContent = `${Math.round(k * 100)}%`;
    this.#mapView();
    clearTimeout(this.camTimer);
    this.camTimer = setTimeout(() => {
      if (!this.file) return;
      this.seen.delete(this.file.path);
      this.seen.set(this.file.path, [Math.round(x), Math.round(y), +k.toFixed(3)]);
      this.app.saveOwn('boardCams', JSON.stringify(Object.fromEntries([...this.seen].slice(-40))));
    }, 500);
  }

  zoom(by, cx = this.stage.clientWidth / 2, cy = this.stage.clientHeight / 2, glide = true) {
    const { x, y, k } = this.cam, to = Math.max(0.08, Math.min(3, k * by));
    this.#aim({ k: to, x: cx - ((cx - x) / k) * to, y: cy - ((cy - y) / k) * to }, glide);
  }

  whole(glide = true) {
    const box = this.board && bounds(this.board.nodes), { clientWidth: w, clientHeight: t } = this.stage;
    if (w) this.#aim(box ? fit(box, w, t, Math.min(60, w * 0.06)) : { k: 1, x: w / 2, y: t / 2 }, glide);
  }

  // Moves the view just enough to show a card.
  #reveal(n) {
    const { x, y, k } = this.cam, { clientWidth: w, clientHeight: t } = this.stage, pad = 24;
    // The selection bar lies over the top of the board.
    const top = this.tools.hidden ? pad : this.tools.offsetHeight + 30;
    const shift = (from, size, room, first) => (from < first || size > room - first - pad ? first - from : from + size > room - pad ? room - pad - from - size : 0);
    const dx = shift(n.x * k + x, n.width * k, w, pad), dy = shift(n.y * k + y, n.height * k, t, top);
    if (dx || dy) this.#aim({ x: x + dx, y: y + dy }, true);
  }

  // Picks cards and brings them into view: used by the details panel and by links from elsewhere.
  pick(ids) {
    if (!this.board) return;
    this.picked = new Set(ids.filter(id => this.#node(id)));
    this.wire = null;
    this.paint();
    const nodes = this.board.nodes.filter(n => this.picked.has(n.id));
    if (nodes.length) { if (this.cam.k < 0.5) this.zoom(0.8 / this.cam.k); this.#reveal(bounds(nodes)); this.cards.get(nodes[0].id)?.focus({ preventScroll: true }); }
  }

  // --- Drawing ---

  paint() {
    if (this.host.hidden) return;
    if (!this.file) { this.#renderList(); return; }
    this.paintState();
    const nodes = this.board?.nodes || [], ids = new Set(nodes.map(n => n.id));
    for (const id of [...this.picked]) if (!ids.has(id)) this.picked.delete(id);
    // A card that goes away while it holds the keyboard hands it to the board.
    for (const [id, el] of this.cards) if (!ids.has(id)) { const held = el.contains(document.activeElement); el.remove(); this.cards.delete(id); if (held) this.stage.focus({ preventScroll: true }); }
    // Groups lie under the connections, cards above them in the order of the file. Tab meets the cards before the connections.
    nodes.forEach((n, i) => { const el = this.#card(n); el.style.zIndex = n.type === 'group' ? 0 : i + 2; if (!el.parentNode) this.surface.insertBefore(el, this.wires); });
    this.#paintWires();
    this.hint.hidden = !this.board || nodes.length > 0;
    this.map.draw(nodes, this.picked, tone);
    this.map.show(this.mapOn && nodes.length > 0);
    this.mapButton.setAttribute('aria-pressed', String(!!this.mapOn));
    this.#mapView();
    this.#paintTools();
    this.target();
  }

  #mapView() { if (this.stage.clientWidth) this.map.view(this.cam, this.stage.clientWidth, this.stage.clientHeight); }

  // For the commands of the search box.
  toggleMap() { this.#toggleMap(); }
  shapes() { if (this.board) this.#shapeMenu(this.extra, null, null); }
  selectAll() { if (!this.board) return; this.picked = new Set(this.board.nodes.map(x => x.id)); this.wire = null; this.paint(); }

  #toggleMap() {
    this.mapOn = !this.mapOn;
    this.app.saveOwn('boardMap', JSON.stringify(this.mapOn));
    this.paint();
  }

  paintState() {
    const { file, app } = this;
    if (!file || this.host.hidden) return;
    const unread = !this.board;
    this.saved.textContent = file.conflict || file.error ? t('Not saved') : file.dirty ? t('Saving') : file.saving ? t('Saved') : '';
    this.back.disabled = !this.past.length;
    this.again.disabled = !this.ahead.length;
    for (const b of this.foot.querySelectorAll('button')) b.disabled = unread;
    this.banner.hidden = !unread && !file.conflict && !file.error;
    if (unread) this.banner.replaceChildren(h('p', { text: t('This file is not a board that Ephemeris can read. It is left as it is.') }), h('button', { type: 'button', text: t('Show in Finder'), onclick: () => app.ask('vault.reveal', { path: file.path }) }));
    else if (file.conflict) this.banner.replaceChildren(h('p', { text: t('This board was changed by another app while you were working on it. Which version should stay?') }), h('button', { type: 'button', text: t('Keep mine'), onclick: () => app.settle(file.path, true) }), h('button', { type: 'button', text: t('Use the other one'), onclick: () => app.settle(file.path, false) }));
    else if (file.error) this.banner.replaceChildren(h('p', { text: t`Not saved: ${file.error}` }), h('button', { type: 'button', text: t('Save again'), onclick: () => app.write(file.path) }));
  }

  // What a card is called, for its heading, the details panel and a screen reader.
  name(n) {
    if (n.type === 'file') return baseName(n.file) || n.file;
    if (n.type === 'group') return n.label || t('Group without a name');
    if (n.type === 'link') { try { return new URL(n.url).host; } catch { return t('Web link'); } }
    if (n.type === 'text') return n.text.split('\n').map(l => l.replace(/^[#>*\-\s]+|[*`=~[\]]/g, '').trim()).find(Boolean)?.slice(0, 60) || t('Empty card');
    return t('Card of another app');
  }

  #kind(n) {
    const { index } = this.app;
    if (n.type !== 'file') return ['text', 'group', 'link'].includes(n.type) ? n.type : 'other';
    return index.notes.has(n.file) ? 'note' : index.boards.has(n.file) ? 'board' : index.assets.includes(n.file) ? (IMAGE.test(n.file) ? 'image' : /\.pdf$/i.test(n.file) ? 'pdf' : 'file') : 'missing';
  }

  #card(n) {
    const kind = this.#kind(n), { index, state } = this.app, name = this.name(n), shape = shapeOf(n), words = shape ? SHAPE_NAMES[shape].toLowerCase() : KINDS[kind];
    let el = this.cards.get(n.id);
    if (!el) {
      el = h('div', { 'data-id': n.id, tabindex: '0', role: 'button' }, h('p', { class: 'card-name' }), h('div', { class: 'card-body reader', inert: true }),
        ['top', 'right', 'bottom', 'left'].map(s => h('i', { class: `port ${s}`, 'data-side': s, 'aria-hidden': 'true', tip: t('Drag to another card to connect them') })), h('i', { class: 'grip', 'aria-hidden': 'true', tip: t('Drag to resize') }));
      this.cards.set(n.id, el);
    }
    const writing = this.writing?.n.id === n.id, color = tone(n.color);
    el.className = `card of-${kind}${shape ? ` shape shape-${shape}` : ''}${this.picked.has(n.id) ? ' on' : ''}${kind === 'note' && n.file === state.current ? ' here' : ''}${writing ? ' writing' : ''}${color ? ' toned' : ''}`;
    el.setAttribute('aria-pressed', String(this.picked.has(n.id)));
    el.setAttribute('aria-label', `${name}, ${words}`);
    if (color) el.style.setProperty('--tone', color); else el.style.removeProperty('--tone');
    let outline = el.querySelector(':scope > .outline');
    if (POINTS[shape]) { if (!outline) el.prepend(outline = svg('svg', { class: 'outline', viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('polygon', { 'vector-effect': 'non-scaling-stroke' }))); outline.firstChild.setAttribute('points', POINTS[shape]); } else outline?.remove();
    this.#place(el, n);
    $('.card-name', el).textContent = name;
    // The body is drawn again only when what it shows has changed.
    const note = kind === 'note' && index.notes.get(n.file), key = JSON.stringify([kind, n.text, n.url, n.file, n.subpath, note && note.mtime, note && note.content.length]);
    if (writing || (el.dataset.key === key && !note?.dirty)) return el;
    el.dataset.key = key;
    const body = $('.card-body', el), say = text => body.replaceChildren(h('p', { class: 'hint', text }));
    body.inert = true;
    if (kind === 'note') this.#drawNote(body, note, n.subpath);
    else if (kind === 'text') { body.innerHTML = render(n.text, this.app.reading(this.file.path)); if (!body.childElementCount && !shape) say(t('Press Enter to write.')); }
    else if (kind === 'image') { const url = assetUrl(n.file); if (url) body.replaceChildren(h('img', { src: url, alt: name })); else say(n.file); }
    else if (kind === 'board') say(count(index.boards.get(n.file).cards.length, 'card'));
    else if (kind === 'missing') say(t`${n.file} is not in this vault any more.`);
    else if (kind === 'link') say(n.url);
    else if (kind === 'pdf' || kind === 'file') this.#drawFile(body, n.file, kind);
    else if (kind === 'other') say(t('Ephemeris cannot show this card. It is kept in the file.'));
    else body.replaceChildren();
    return el;
  }

  // A picture of the first page, made by Quick Look. Its kind and folder when there is none.
  #drawFile(body, path, kind) {
    const words = h('p', { class: 'hint', text: [kind === 'pdf' && t('PDF document'), folderOf(path) || t('File of this vault')].filter(Boolean).join(', ') }), url = OPENS.test(path) && thumbUrl(path);
    if (!url) { body.replaceChildren(words); return; }
    const img = h('img', { src: url, alt: '' });
    img.addEventListener('error', () => img.replaceWith(words), { once: true });
    body.replaceChildren(img);
  }

  #drawNote(body, note, subpath) {
    let { content } = note;
    const at = subpath && note.meta.headings.findIndex(x => x.text.toLowerCase() === subpath.slice(1).toLowerCase());
    if (at >= 0 && subpath) { const { line, level } = note.meta.headings[at], end = note.meta.headings.slice(at + 1).find(x => x.level <= level)?.line; content = content.split('\n').slice(line, end).join('\n'); }
    // A card shows the start of its note; the whole text is one double click away.
    body.innerHTML = render(content.slice(0, 2500), this.app.reading(note.path));
    const first = body.firstElementChild;
    if (first?.matches('.h1') && first.textContent.trim() === note.name.trim()) first.remove();
    if (!body.childElementCount) body.replaceChildren(h('p', { class: 'hint', text: t('This note is empty.') }));
  }

  #place(el, n) { Object.assign(el.style, { left: `${n.x}px`, top: `${n.y}px`, width: `${n.width}px`, height: `${n.height}px` }); }

  #paintWires() {
    const byId = new Map((this.board?.nodes || []).map(n => [n.id, n])), focused = this.wires.contains(document.activeElement) ? document.activeElement.dataset.wire : null;
    for (const el of this.surface.querySelectorAll('.wire-label')) el.remove();
    this.wires.replaceChildren(...(this.board?.edges || []).map(e => {
      const a = byId.get(e.fromNode), b = byId.get(e.toNode);
      if (!a || !b) return null;
      const { path, heads, middle } = wire(e, a, b), on = this.wire === e.id, label = [t`${this.name(a)} connected to ${this.name(b)}`, e.label].filter(Boolean).join(', ');
      if (e.label) this.surface.append(h('p', { class: `wire-label${on ? ' on' : ''}`, css: { left: `${middle[0]}px`, top: `${middle[1]}px` }, 'aria-hidden': 'true', text: e.label }));
      const line = svg('path', { d: path, class: 'line' }), color = tone(e.color), tip = svg('path', { d: heads || 'M0 0', class: 'head' });
      if (color) for (const p of [line, tip]) p.style.setProperty('--tone', color);
      return svg('g', { class: on ? 'on' : '' }, line, tip, svg('path', { d: path, class: 'hit', 'data-wire': e.id, tabindex: 0, role: 'button', 'aria-label': label, 'aria-pressed': String(on) }));
    }).filter(Boolean));
    if (focused) (this.wires.querySelector(`[data-wire="${focused}"]`) || this.stage).focus({ preventScroll: true });
  }

  // What can be done with the selection, always in the same place.
  #paintTools() {
    const { picked, board, app } = this, nodes = board?.nodes.filter(n => picked.has(n.id)) || [], edge = board?.edges.find(e => e.id === this.wire), only = nodes.length === 1 && nodes[0], kind = only && this.#kind(only);
    const button = (text, run, more = {}) => h('button', { type: 'button', text, onclick: run, ...more });
    const focused = this.tools.contains(document.activeElement) ? document.activeElement.textContent : null;
    let say = '', rows = [];
    if (this.linking) { say = t`Choose the card to connect with "${this.name(this.#node(this.linking))}".`; rows = [button(t('Cancel'), () => this.#link(null))]; }
    else if (edge) {
      const ends = [edge.fromNode, edge.toNode].map(id => this.#node(id)).map(n => (n ? this.name(n) : '?'));
      say = t`${ends[0]} connected to ${ends[1]}`;
      rows = this.#edgeItems(edge).filter(i => i && i !== '-').map(i => button(i.label, i.run));
    } else if (nodes.length) {
      const colour = button(t('Colour'), () => this.#colourMenu(colour), { 'aria-haspopup': 'menu' }), lined = button(t('Align'), () => this.#alignMenu(lined), { 'aria-haspopup': 'menu' });
      const shaper = button(t('Shape'), () => this.#shapeMenu(shaper, only), { 'aria-haspopup': 'menu' }), first = only && this.#first(only, kind);
      say = only ? this.name(only) : count(nodes.length, 'card');
      rows = [first && button(first, () => this.open(only.id)), kind === 'text' && !shapeOf(only) && button(t('Turn into a note'), () => this.#toNote(only)), only && button(t('Connect'), () => this.#link(only.id), { tip: t('Connect'), keys: 'C' }),
        nodes.length > 1 && button(t('Group'), () => this.group()), nodes.length > 1 && lined, colour, kind === 'text' && shaper, button(t('Duplicate'), () => this.duplicate(), { keys: '⌘D' }),
        button(this.#removeWords(nodes, kind), () => this.remove(), { tip: kind === 'note' ? t('The note stays in the vault') : null })];
    }
    this.tools.hidden = !rows.length || !!this.writing;
    this.tools.replaceChildren(h('p', { role: this.linking ? 'status' : null, text: say }), ...rows.filter(Boolean));
    if (focused) [...this.tools.querySelectorAll('button')].find(b => b.textContent === focused)?.focus();
    this.stage.classList.toggle('linking', !!this.linking);
    this.side(true);
  }

  #chosen() { return this.board?.nodes.filter(n => this.picked.has(n.id)) || []; }

  // The first thing a card does, as on Enter and on a double click.
  #first(n, kind) {
    if (['image', 'pdf', 'file'].includes(kind)) return OPENS.test(n.file) ? t('Open') : t('Show in Finder');
    return { note: t('Open note'), board: t('Open board'), text: t('Write'), group: t('Rename'), link: t('Open link'), missing: /\.md$/i.test(n.file || '') ? t('Write it again') : '' }[kind] || '';
  }

  #removeWords(nodes, kind) { return nodes.length > 1 ? t('Take them off') : kind === 'text' || kind === 'group' ? t('Remove') : t('Take off'); }

  #edgeItems(edge) {
    return [
      { label: edge.label ? t('Change label') : t('Add label'), run: () => this.#label(edge, t('Label of the connection'), t('Label')) },
      { label: t('Turn around'), run: () => { Object.assign(edge, { fromNode: edge.toNode, toNode: edge.fromNode }); [edge.fromSide, edge.toSide] = [edge.toSide, edge.fromSide]; for (const k of ['fromSide', 'toSide']) if (!edge[k]) delete edge[k]; this.#commit(); } },
      { label: edge.toEnd === 'none' ? t('Show arrow') : t('Hide arrow'), run: () => { if (edge.toEnd === 'none') delete edge.toEnd; else edge.toEnd = 'none'; this.#commit(); } },
      { label: t('Remove'), keys: '⌫', run: () => this.remove() },
    ];
  }

  // --- Menus ---

  #colourMenu(anchor) {
    const tones = (value, label) => ({ label, run: () => this.#paintTone(value) });
    menu(anchor, [tones('', t('No colour')), ...Object.entries(TONES).map(([v, label]) => tones(v, label))]);
  }

  // The shape of a written card, or a new shape when there is no card.
  #shapeMenu(anchor, n = null, at = null) {
    const now = n && shapeOf(n);
    menu(anchor, [n && { label: t('Rectangle'), checked: !now, run: () => { setShape(n, null); this.#commit(); } },
      ...Object.entries(SHAPE_NAMES).map(([shape, label]) => ({ label, checked: n ? now === shape : undefined, run: () => { if (n) { setShape(n, shape); this.#commit(); } else this.addShape(shape, at); } }))]);
  }

  #alignMenu(anchor) {
    const few = this.#chosen().length < 3;
    menu(anchor, [...ALIGN.map(how => ({ label: ALIGN_NAMES[how], run: () => this.#arrange(nodes => align(nodes, how)) })), '-',
      { label: t('Space evenly across'), disabled: few, run: () => this.#arrange(nodes => spread(nodes, 'x')) },
      { label: t('Space evenly down'), disabled: few, run: () => this.#arrange(nodes => spread(nodes, 'y')) }]);
  }

  // What can be added at a place of the board, or in the middle of the view when there is no place.
  #addItems(at, anchor) {
    return [{ label: t('Add a shape...'), run: () => this.#shapeMenu(anchor, null, at) }, { label: t('Add a web link...'), run: () => this.addLink(at) },
      isNative && { label: t('Add pictures or files...'), run: () => this.addFiles(at) }];
  }

  // The menu of a right click, or of ⇧F10: on a card, on a connection, or on an empty place.
  #menu(anchor, el, at) {
    const edge = el?.dataset?.wire && this.board.edges.find(e => e.id === el.dataset.wire), n = !edge && el?.closest?.('.card') && this.#node(el.closest('.card').dataset.id);
    if (edge) { this.picked.clear(); this.wire = edge.id; this.paint(); menu(anchor, this.#edgeItems(edge)); return; }
    if (!n) {
      menu(anchor, [{ label: t('Add a note here...'), run: () => this.addNote(at) }, { label: t('Write a card here'), run: () => this.addText(at) }, ...this.#addItems(at, anchor),
        { label: t('Paste'), keys: '⌘V', disabled: !isNative && !this.clip, run: () => { this.pasteAt = at; if (!isNative) { this.pasted({ cards: this.clip }); return; } this.stage.focus({ preventScroll: true }); this.target(); this.app.ask('edit.paste'); } }, '-',
        { label: t('Select all'), keys: '⌘A', disabled: !this.board.nodes.length, run: () => { this.picked = new Set(this.board.nodes.map(x => x.id)); this.wire = null; this.paint(); } },
        { label: t('Show the whole board'), keys: '0', run: () => this.whole() }, ...(tiny.matches ? [] : [{ label: this.mapOn ? t('Hide the map') : t('Show the map'), run: () => this.#toggleMap() }])]);
      return;
    }
    if (!this.picked.has(n.id)) { this.picked = new Set([n.id]); this.wire = null; this.paint(); }
    const nodes = this.#chosen(), only = nodes.length === 1 && nodes[0], kind = only && this.#kind(only), first = only && this.#first(only, kind);
    menu(anchor, [first && { label: first, keys: '↩', run: () => this.open(only.id) }, kind === 'text' && !shapeOf(only) && { label: t('Turn into a note'), run: () => this.#toNote(only) },
      ['image', 'pdf', 'file'].includes(kind) && OPENS.test(only.file) && { label: t('Show in Finder'), run: () => this.app.ask('vault.reveal', { path: only.file }) },
      only && { label: t('Connect'), keys: 'C', run: () => this.#link(only.id) }, nodes.length > 1 && { label: t('Group'), run: () => this.group() }, '-',
      { label: t('Duplicate'), keys: '⌘D', run: () => this.duplicate() }, { label: t('Copy'), keys: '⌘C', run: () => this.copy() }, '-',
      { label: t('Colour...'), run: () => this.#colourMenu(anchor) }, kind === 'text' && { label: t('Shape...'), run: () => this.#shapeMenu(anchor, only) }, nodes.length > 1 && { label: t('Align...'), run: () => this.#alignMenu(anchor) },
      { label: t('Bring to front'), run: () => { layer(this.board, this.picked, true); this.#commit(); } }, { label: t('Send to back'), run: () => { layer(this.board, this.picked, false); this.#commit(); } }, '-',
      { label: this.#removeWords(nodes, kind), keys: '⌫', run: () => this.remove() }]);
  }

  // Connecting without a mouse drag: the next card that is chosen is the other end.
  #link(id) { this.linking = id; this.#paintTools(); if (id) this.cards.get(id)?.focus({ preventScroll: true }); }

  // --- Details panel ---

  // The cards as a list, and the links of the chosen note that are not on the board yet.
  side(quiet = false) {
    const { board, app } = this, key = JSON.stringify([this.file?.path, board?.nodes.map(n => [n.id, this.name(n)]), [...this.picked]]);
    if (quiet) { if (this.sideKey !== key && app.state.view === 'boards' && !$('#side').hidden) { clearTimeout(this.sideTimer); this.sideTimer = setTimeout(() => app.details.render(), 60); } return []; }
    this.sideKey = key;
    if (!board) return [h('section', {}, h('h2', { text: t('Cards') }), h('p', { class: 'hint', text: this.file ? t('This board cannot be read.') : t('Open a board to see its cards here.') }))];
    const only = this.picked.size === 1 && this.#node([...this.picked][0]), own = only?.type === 'file' && app.index.notes.has(only.file) ? only.file : null, on = new Set(board.nodes.map(n => n.file).filter(Boolean));
    const near = own ? [...new Map([...app.index.outgoing(own), ...app.index.backlinks(own)].map(x => [x.path, x.name]))].filter(([path]) => !on.has(path)) : [];
    const cards = board.nodes.filter(n => n.type !== 'group'), groups = board.nodes.filter(n => n.type === 'group');
    const row = n => h('li', {}, h('button', { type: 'button', 'aria-pressed': String(this.picked.has(n.id)), onclick: () => this.pick([n.id]) }, h('span', { text: this.name(n) }), h('small', { text: KINDS[this.#kind(n)] })));
    return [
      own && h('section', {}, h('h2', { text: t`Linked with ${baseName(own)}` }), near.length
        ? h('ul', { class: 'links mentions' }, near.slice(0, 30).map(([path, name]) => h('li', {}, h('button', { type: 'button', onclick: () => app.openNote(path) }, h('strong', { text: name }), h('span', { text: folderOf(path) })), h('button', { type: 'button', class: 'mini', text: t('Add'), 'aria-label': t`Add ${name} to the board`, onclick: () => this.#addLinked(only.id, path) }))))
        : h('p', { class: 'hint', text: t('Every note linked with this one is already here.') })),
      h('section', {}, h('h2', { text: t('Cards') }), cards.length ? h('ul', { class: 'stars' }, cards.slice(0, 200).map(row)) : h('p', { class: 'hint', text: t('No cards yet.') })),
      groups.length > 0 && h('section', {}, h('h2', { text: t('Groups') }), h('ul', { class: 'stars' }, groups.map(row))),
    ].filter(Boolean);
  }

  #addLinked(from, path) {
    const a = this.#node(from), spot = freeSpot(this.board.nodes, a.x + a.width * 1.5 + 60, a.y + a.height / 2, NOTE), made = { id: newId(), type: 'file', file: path, ...spot };
    this.board.nodes.push(made);
    this.board.edges.push({ id: newId(), fromNode: from, toNode: made.id });
    this.#commit();
    this.#reveal(made);
  }

  // --- Mouse ---

  #at(e) { return this.#atPoint(e.clientX, e.clientY); }
  #atPoint(left, top) { const box = this.stage.getBoundingClientRect(), { x, y, k } = this.cam; return [(left - box.left - x) / k, (top - box.top - y) / k]; }

  #listen() {
    const { stage } = this;
    stage.addEventListener('pointerdown', e => this.#down(e));
    stage.addEventListener('pointermove', e => this.#move(e));
    stage.addEventListener('pointerup', e => this.#up(e));
    stage.addEventListener('pointercancel', () => { this.grab = null; this.frame.hidden = true; this.thread?.remove(); if (this.file) { this.load(); } });
    stage.addEventListener('dblclick', e => {
      if (!this.board || e.target.closest('.writing')) return;
      // The captured pointer reports the board itself, so the card is looked up by its place.
      const hit = document.elementFromPoint(e.clientX, e.clientY), card = hit?.closest('.card'), edge = hit?.dataset.wire;
      if (card) this.open(card.dataset.id); else if (edge) this.#label(this.board.edges.find(x => x.id === edge), t('Label of the connection'), t('Label')); else this.addText(this.#at(e));
    });
    stage.addEventListener('wheel', e => {
      if (e.target.closest('.writing')) return;
      e.preventDefault();
      const box = stage.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX - box.left, e.clientY - box.top, false);
      else this.#aim({ x: this.cam.x - (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX), y: this.cam.y - (e.shiftKey && !e.deltaX ? 0 : e.deltaY) });
    }, { passive: false });
    pinch(stage, (by, x, y) => { const box = stage.getBoundingClientRect(); this.zoom(by, x - box.left, y - box.top, false); });
    stage.addEventListener('focusin', e => { const n = this.#node(e.target.dataset?.id); if (n && !this.grab && e.target.matches(':focus-visible')) this.#reveal(n); this.target(); });
    stage.addEventListener('focusout', () => setTimeout(() => this.target()));
    // Where a paste lands: under the pointer while it is over the board.
    stage.addEventListener('pointermove', e => { this.pointer = this.#at(e); });
    stage.addEventListener('pointerleave', () => { this.pointer = null; });
    stage.addEventListener('contextmenu', e => {
      if (!this.board || e.target.closest('.writing')) return;
      e.preventDefault();
      this.finish();
      // A captured pointer reports the board itself, so the card is looked up by its place.
      this.#menu({ x: e.clientX, y: e.clientY }, document.elementFromPoint(e.clientX, e.clientY), this.#at(e));
    });
    stage.addEventListener('keydown', e => this.#key(e));
    // On the whole page: a click outside the board must not stop undo from working.
    document.addEventListener('keydown', e => {
      if (this.host.hidden || !this.board || !(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'z' || e.target.matches('input, textarea') || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      if (e.shiftKey) this.redo(); else this.undo();
    });
    // Notes dragged from the file list, files from the Finder (the Mac side copies them), web links from a browser.
    const own = e => this.board && ['application/x-ephemeris-file', 'text/uri-list', ...(isNative ? ['Files'] : [])].some(type => e.dataTransfer?.types.includes(type));
    stage.addEventListener('dragover', e => { if (own(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; stage.classList.add('drop'); } });
    stage.addEventListener('dragleave', e => { if (!stage.contains(e.relatedTarget)) stage.classList.remove('drop'); });
    stage.addEventListener('drop', e => {
      stage.classList.remove('drop');
      if (!own(e)) return;
      e.preventDefault();
      const path = e.dataTransfer.getData('application/x-ephemeris-file'), links = e.dataTransfer.getData('text/uri-list').split(/\r?\n/).filter(l => !l.startsWith('#')).map(webAddress).filter(Boolean);
      if (path) { if (path !== this.file.path && this.app.file(path)) this.addFile(path, this.#at(e)); }
      else if (!e.dataTransfer.types.includes('Files') && links.length) this.pasted({ text: links[0] }, this.#at(e));
    });
  }

  #down(e) {
    if (!this.board || (e.button !== 0 && e.button !== 1)) return;
    const { target } = e, el = target.closest('.card');
    let n = el && this.#node(el.dataset.id);
    if (el?.classList.contains('writing')) return;
    this.finish();
    this.stage.setPointerCapture(e.pointerId);
    const grab = this.grab = { x: e.clientX, y: e.clientY, at: this.#at(e), cam: { ...this.cam }, moved: false, kind: 'pan' };
    if (e.button === 1) return;
    if (target.dataset.wire) { this.picked.clear(); this.wire = target.dataset.wire; grab.kind = 'wire'; this.paint(); this.wires.querySelector(`[data-wire="${this.wire}"]`)?.focus({ preventScroll: true }); return; }
    if (!n) {
      if (this.linking) { this.#link(null); grab.kind = 'none'; return; }
      if (e.shiftKey) { grab.kind = 'frame'; grab.had = new Set(this.picked); }
      return;
    }
    if (this.linking) { const from = this.linking; grab.kind = 'none'; this.#link(null); this.connect(from, n.id); return; }
    if (target.matches('.port')) { Object.assign(grab, { kind: 'thread', n, side: target.dataset.side }); return; }
    grab.n = n;
    grab.was = this.picked.has(n.id);
    this.wire = null;
    if (e.shiftKey) { if (!grab.was) this.picked.add(n.id); } else if (!grab.was) this.picked = new Set([n.id]);
    if (e.altKey && !target.matches('.grip')) {
      // ⌥ drag: the copies move, the cards stay.
      const part = cardsOf(this.board, this.picked), made = addCards(this.board, part, 0, 0);
      this.picked = new Set(made);
      grab.n = n = this.#node(made[part.nodes.findIndex(x => x.id === n.id)]);
      grab.was = grab.copied = true;
      this.paint();
    }
    if (target.matches('.grip')) Object.assign(grab, { kind: 'size', size: [n.width, n.height] });
    else {
      // A group takes along the cards that lie inside it.
      const set = new Set(this.board.nodes.filter(x => this.picked.has(x.id)));
      for (const g of [...set]) if (g.type === 'group') for (const x of inside(g, this.board.nodes)) set.add(x);
      Object.assign(grab, { kind: 'move', from: [...set].map(x => [x, x.x, x.y]) });
    }
    this.cards.get(n.id)?.focus({ preventScroll: true });
    this.paint();
  }

  #move(e) {
    const g = this.grab;
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y, { k } = this.cam;
    if (!g.moved && Math.hypot(dx, dy) < 4) return;
    g.moved = true;
    if (g.kind === 'pan') { this.stage.classList.add('panning'); this.#aim({ x: g.cam.x + dx, y: g.cam.y + dy }); }
    if (g.kind === 'move') for (const [n, x, y] of g.from) { n.x = snap(x + dx / k); n.y = snap(y + dy / k); this.#place(this.cards.get(n.id), n); }
    if (g.kind === 'size') { g.n.width = Math.max(LEAST[0], snap(g.size[0] + dx / k)); g.n.height = Math.max(LEAST[1], snap(g.size[1] + dy / k)); this.#place(this.cards.get(g.n.id), g.n); }
    if (g.kind === 'move' || g.kind === 'size') this.#paintWires();
    if (g.kind === 'thread') {
      const to = this.#at(e), over = this.#under(e), start = anchor(g.n, g.side);
      this.thread ??= svg('path', { class: 'line thread' });
      this.wires.append(this.thread);
      this.thread.setAttribute('d', over && over !== g.n ? curve(start, g.side, anchor(over, sides(g.n, over)[1]), sides(g.n, over)[1]).path : curve(start, g.side, to, '').path);
      for (const [id, el] of this.cards) el.classList.toggle('target', over?.id === id && over !== g.n);
    }
    if (g.kind === 'frame') {
      const [x2, y2] = this.#at(e), [x1, y1] = g.at, box = { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
      this.frame.hidden = false;
      Object.assign(this.frame.style, { left: `${box.x * k + this.cam.x}px`, top: `${box.y * k + this.cam.y}px`, width: `${box.width * k}px`, height: `${box.height * k}px` });
      this.picked = new Set([...g.had, ...this.board.nodes.filter(n => (n.type === 'group' ? inside(box, [n]).length : touches(n, box))).map(n => n.id)]);
      for (const [id, el] of this.cards) el.classList.toggle('on', this.picked.has(id));
    }
  }

  // The card under the pointer, the smallest one first so that a group does not hide its cards.
  #under(e) { const [x, y] = this.#at(e); return this.board.nodes.filter(n => x >= n.x && x <= n.x + n.width && y >= n.y && y <= n.y + n.height).sort((a, b) => a.width * a.height - b.width * b.height)[0] || null; }

  #up(e) {
    const g = this.grab;
    this.grab = null;
    this.stage.classList.remove('panning');
    this.frame.hidden = true;
    if (!g) return;
    if (g.kind === 'thread') {
      this.thread?.remove();
      for (const el of this.cards.values()) el.classList.remove('target');
      if (!g.moved) { this.picked = new Set([g.n.id]); this.paint(); return; }
      const over = this.#under(e);
      if (over === g.n) return;
      if (over && over.type !== 'group') { this.connect(g.n.id, over.id, { fromSide: g.side }); return; }
      // Dropped on an empty place: a new card, already connected.
      const n = this.#add({ type: 'text', text: '' }, this.#at(e), TEXT);
      this.board.edges.push({ id: newId(), fromNode: g.n.id, toNode: n.id });
      this.paint();
      this.#edit(n, true);
      return;
    }
    if (g.kind === 'move' && g.moved) {
      // What was moved last lies on top.
      const moved = new Set(g.from.map(([n]) => n));
      this.board.nodes = [...this.board.nodes.filter(n => !moved.has(n)), ...this.board.nodes.filter(n => moved.has(n))];
    }
    if (['move', 'size'].includes(g.kind) && g.moved) { this.#commit(); return; }
    // ⌥ click without a drag: no copy.
    if (g.copied) { this.board = parseBoard(this.read); this.picked = new Set(); this.paint(); return; }
    if (g.kind === 'move') { if (e.shiftKey) { if (g.was) this.picked.delete(g.n.id); } else this.picked = new Set([g.n.id]); this.paint(); return; }
    if (g.kind === 'pan' && !g.moved && (this.picked.size || this.wire)) { this.picked.clear(); this.wire = null; }
    if (g.kind === 'pan' || g.kind === 'frame') this.paint();
  }

  // --- Keyboard ---

  #key(e) {
    if (!this.board || this.writing || e.altKey) return;
    const id = e.target.dataset.id, edge = e.target.dataset.wire, mod = e.metaKey || e.ctrlKey, arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (mod) {
      const key = e.key.toLowerCase();
      // As with the arrows: the card that holds the keyboard is the one meant, when it is not chosen yet.
      if (id && !this.picked.has(id) && ['d', 'c', 'x'].includes(key) && !e.shiftKey) { this.picked = new Set([id]); this.wire = null; this.paint(); }
      if (key === 'a') { this.picked = new Set(this.board.nodes.map(n => n.id)); this.wire = null; this.paint(); } else if (e.shiftKey || !this.picked.size && key !== 'v') return;
      else if (key === 'd') this.duplicate();
      else if (key === 'c') this.copy();
      else if (key === 'x') { this.copy(); this.remove(); }
      // In the app ⌘V goes through Edit > Paste, where the Mac side reads the clipboard.
      else if (key === 'v' && !isNative) { if (this.clip) this.pasted({ cards: this.clip }); else navigator.clipboard?.readText().then(text => this.pasted({ text }), () => {}); }
      else return;
      e.preventDefault();
      return;
    }
    if ((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') {
      const box = (this.cards.get(id) || e.target).getBoundingClientRect(), n = this.#node(id);
      this.#menu(id || edge ? e.target : { x: box.left + box.width / 2, y: box.top + box.height / 2 }, e.target, n ? [n.x + n.width / 2, n.y + n.height / 2] : this.#middle());
      e.preventDefault();
      return;
    }
    if (arrow && id) {
      if (!this.picked.has(id)) this.picked = new Set([id]);
      const by = e.shiftKey ? STEP * 5 : STEP, set = new Set(this.board.nodes.filter(n => this.picked.has(n.id)));
      for (const g of [...set]) if (g.type === 'group') for (const n of inside(g, this.board.nodes)) set.add(n);
      for (const n of set) { n.x += arrow[0] * by; n.y += arrow[1] * by; }
      this.#commit();
      this.#reveal(this.#node(id));
      this.cards.get(id).focus({ preventScroll: true });
    } else if (arrow) this.#aim({ x: this.cam.x - arrow[0] * 60, y: this.cam.y - arrow[1] * 60 }, true);
    else if (e.key === 'Enter' && id) { if (this.linking) { const from = this.linking; this.#link(null); this.connect(from, id); } else this.open(id); } else if (e.key === ' ' && id) {
      if (this.linking) { const from = this.linking; this.#link(null); this.connect(from, id); } else { if (this.picked.has(id)) this.picked.delete(id); else this.picked.add(id); this.wire = null; this.paint(); }
    } else if ((e.key === 'Enter' || e.key === ' ') && edge) { this.picked.clear(); this.wire = this.wire === edge ? null : edge; this.paint(); } else if (e.key === 'Delete' || e.key === 'Backspace') {
      if (id && !this.picked.size) this.picked = new Set([id]);
      if (edge) this.wire = edge;
      this.remove();
    } else if (e.key === 'Escape' && this.linking) this.#link(null);
    else if (e.key === 'Escape' && (this.picked.size || this.wire)) { this.picked.clear(); this.wire = null; this.paint(); } else if (e.key.toLowerCase() === 'c' && id) { this.picked = new Set([id]); this.paint(); this.#link(id); } else if (e.key === '+' || e.key === '=') this.zoom(1.25);
    else if (e.key === '-') this.zoom(0.8);
    else if (e.key === '0') this.whole();
    else return;
    e.preventDefault();
  }
}
