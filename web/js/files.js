// The vault: its index in memory, its files on the disk, and everything that creates, writes, moves or trashes one.
// App adds the screens on top of it. From here the only calls upwards are: show what changed (refresh, repaint,
// openNote, openBoard) and follow a file to its new name (sidebar.moved, boards.renamed).
import { $, h, toast, confirm } from './ui.js';
import { call } from './bridge.js';
import { VaultIndex, baseName, folderOf, joinPath, cleanName, isBoard } from './vault-index.js';
import { renameProperty, setProperty } from './properties.js';
import { addLink, unlink } from './links.js';
import { boardText } from './board.js';
import { archiveIn, place } from './places.js';
import { count, t } from './words.js';

export class Files {
  index = new VaultIndex();
  folders = [];
  vaultName = '';
  #scanning = null;
  #again = false;
  #changes = 0;
  #told = 0;

  async ask(action, args) {
    try { return await call(action, args); } catch (e) { toast(e.message, 'bad'); return null; }
  }

  // Settings of the app, then settings of this vault: its last note, its favourites, the view of each board.
  savePref(key, value) {
    this.prefs[key] = value;
    call('prefs.set', { key, value: String(value) }).catch(() => { /* a lost preference is harmless */ });
  }

  saveOwn(key, value) {
    if (this.own[key] === value) return;
    this.own[key] = value;
    call('vault.prefs.set', { key, value: String(value) }).catch(() => { /* a lost preference is harmless */ });
  }

  // A saved value that cannot be read any more counts as none.
  ownJson(key, none) { try { return JSON.parse(this.own[key]) ?? none; } catch { return none; } }

  get note() { return this.index.notes.get(this.state.current) || null; }
  // A note or a board: both are files that are written the same way.
  file(path) { return this.index.notes.get(path) || this.index.boards.get(path) || null; }

  // --- Reading ---

  // Brings the index up to date with the disk. Only changed files are read again.
  scan() {
    if (this.#scanning) { this.#again = true; return this.#scanning; }
    this.#scanning = (async () => {
      do {
        this.#again = false;
        const stamp = this.#changes, known = {}, { index } = this;
        for (const list of [index.notes, index.boards]) for (const n of list.values()) known[n.path] = n.mtime;
        let found;
        try { found = await call('vault.scan', { known: JSON.stringify(known) }); this.unread = ''; } catch (e) { this.unread = e.message; if (index.notes.size) toast(e.message, 'bad'); return; }
        if (stamp !== this.#changes) { this.#again = true; continue; }
        let changed = false, note = false, board = false;
        for (const f of found.notes) {
          const old = index.notes.get(f.path);
          if (old?.dirty) continue;
          if (old && old.content === f.content) { old.mtime = f.mtime; continue; }
          index.set(f.path, f.content, f.mtime);
          changed = true;
          if (f.path === this.state.current) note = true;
        }
        for (const f of found.boards) {
          const old = index.boards.get(f.path);
          if (old?.dirty) continue;
          if (old && old.content === f.content) { old.mtime = f.mtime; continue; }
          index.setBoard(f.path, f.content, f.mtime);
          changed = true;
          if (f.path === this.state.board) board = true;
        }
        for (const path of found.gone) {
          if (!this.file(path) || this.file(path).dirty) continue;
          changed = true;
          if (isBoard(path)) index.deleteBoard(path); else index.delete(path);
          if (path === this.state.current) { this.state.current = null; note = true; }
          if (path === this.state.board) { this.state.board = null; board = true; }
        }
        if (JSON.stringify(found.folders) !== JSON.stringify(this.folders)) { this.folders = found.folders; changed = true; }
        if (found.assets.length !== index.assets.length || found.assets.some((a, i) => a !== index.assets[i])) { index.setAssets(found.assets); note = true; }
        if (found.unreadable.length) toast(found.unreadable.length === 1 ? t`${found.unreadable[0]} is not plain UTF-8 text and cannot be shown.` : t`${found.unreadable.length} notes are not plain UTF-8 text and cannot be shown.`, 'bad');
        if (board) this.boards.load();
        if (note) this.notes.show(this.note);
        if (changed) this.refresh();
      } while (this.#again);
    })().finally(() => { this.#scanning = null; });
    return this.#scanning;
  }

  // --- Writing ---

  editBoard(path, content) {
    const board = this.index.boards.get(path);
    if (!board || board.content === content) return;
    this.index.setBoard(path, content, board.mtime);
    board.dirty = true;
    clearTimeout(board.timer);
    board.timer = setTimeout(() => this.write(path), 500);
    clearTimeout(this.sideTimer);
    this.sideTimer = setTimeout(() => this.details.render(), 250);
    this.boards.paintState();
  }

  edit(path, content) {
    const note = this.index.notes.get(path);
    if (!note || note.content === content) return;
    const shape = () => JSON.stringify([note.meta.links.map(l => l.target), note.meta.headings, note.meta.top, note.meta.todo]), before = shape();
    this.index.set(path, content, note.mtime);
    note.dirty = true;
    clearTimeout(note.timer);
    note.timer = setTimeout(() => this.write(path), 500);
    this.repaint(path);
    if (shape() !== before) {
      clearTimeout(this.sideTimer);
      this.sideTimer = setTimeout(() => { this.map.refresh(); this.details.render(); this.sidebar.render(); }, 250);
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
        // The text is safe, its earlier version is not. Said once in a while, not at each save.
        if (r.noCopy && Date.now() - this.#told > 600000) { this.#told = Date.now(); toast(t`Saved, but without a copy of the version before: ${r.noCopy}`, 'bad'); }
      } catch (e) { note.dirty = true; note.error = e.message; }
      this.#changes++;
      this.repaint(note.path);
    }));
  }

  // Two texts for one file: the one that is not chosen becomes an earlier version, so nothing is lost either way.
  async settle(path, mine) {
    const note = this.file(path), other = note.conflict;
    if (!other || note.settling) return;
    note.settling = true;
    const kept = await this.ask('versions.keep', { path, content: mine ? other.content : note.content, reason: 'conflict' });
    note.settling = false;
    if (!kept || note.conflict !== other) return;
    note.conflict = null;
    note.error = '';
    note.mtime = other.mtime;
    if (mine) await this.write(path);
    else { note.dirty = false; if (isBoard(path)) this.index.setBoard(path, other.content, other.mtime); else this.index.set(path, other.content, other.mtime); }
    if (isBoard(path)) this.boards.load(); else this.notes.paint();
    this.paintUnsaved();
    this.refresh();
  }

  // Puts an earlier text back. The present one becomes an earlier version in its turn. Throws when it cannot.
  async restore(path, content) {
    this.boards.finish();
    this.details.props.finish();
    const file = this.file(path);
    if (!file || file.conflict) throw new Error(t('Settle the unsaved changes first.'));
    await call('versions.keep', { path, content: file.content, reason: 'restore' });
    if (isBoard(path)) { this.editBoard(path, content); this.boards.load(); } else { this.edit(path, content); if (path === this.state.current) this.notes.paint(); }
    await this.write(path);
    this.refresh();
    if (file.dirty) throw new Error(file.error || t('This file was changed by another app at the same time. Open it to choose.'));
  }

  // Called before quitting. False means something could not be written.
  async flush() {
    this.boards?.finish();
    this.details?.props.finish();
    const open = [...this.index.notes.values(), ...this.index.boards.values()].filter(n => n.dirty || n.saving);
    await Promise.all(open.map(n => this.write(n.path)));
    return !open.some(n => n.dirty);
  }

  repaint(path) {
    if (path === this.state.current) this.notes.paintState();
    if (path === this.state.board) this.boards.paintState();
    this.paintUnsaved();
  }

  // Files whose latest text is only in memory. The open note and the open board say it on their own page,
  // so this bar is for the others: after a rename, a new status or a moved card, nothing on screen would tell.
  paintUnsaved() {
    const { view, current, board } = this.state, shown = view === 'notes' ? current : view === 'boards' ? board : null;
    const files = [...this.index.notes.values(), ...this.index.boards.values()].filter(f => (f.error || f.conflict) && f.path !== shown);
    const bar = $('#unsaved'), names = files.slice(0, 3).map(f => f.name).join(', '), reason = files.find(f => f.error)?.error;
    bar.hidden = !files.length;
    if (bar.hidden) { bar.replaceChildren(); return; }
    bar.replaceChildren(
      h('p', {}, h('strong', { text: t`Not saved: ${files.length > 3 ? t`${names} and ${files.length - 3} more` : names}.` }), ' ', reason || t('Another app changed this file at the same time.')),
      reason && h('button', { type: 'button', class: 'primary', text: t('Save again'), onclick: () => Promise.all(files.filter(f => f.error).map(f => this.write(f.path))) }),
      h('button', { type: 'button', text: t`Open "${files[0].name}"`, onclick: () => this.open(files[0].path) }));
  }

  // Properties are lines at the top of the note, so any other editor sees the same status.
  setProperty(path, key, value) { this.#top(path, text => setProperty(text, key, value)); }
  renameProperty(path, key, name) { this.#top(path, text => renameProperty(text, key, name)); }
  // `type` is the id or the name of a type; an empty one makes a plain note again.
  setType(path, type) { this.setProperty(path, 'type', type && this.typeWord(type)); }
  typeWord(type) { return this.index.types().find(x => x.id === type || x.name.toLowerCase() === type.toLowerCase())?.word || type; }

  // --- Links drawn in the galaxy ---

  linked(a, b) { return this.index.graph().edges.some(e => (e.a === a && e.b === b) || (e.a === b && e.b === a)); }

  // Writes a link to `to` on a line of its own at the end of `from`. False when there is nothing to write.
  // `text` is what is written between the brackets, for a note not written yet that no star stands for.
  link(from, to, text = null) {
    const note = this.index.notes.get(from), name = text || (to.startsWith('?') ? this.index.graph().nodes.find(n => n.id === to)?.name : this.index.linkText(to));
    if (!note || !name || from === to || this.linked(from, to)) return false;
    this.#links([[from, addLink(note.content, name)]], t`${note.name} now links to ${baseName(name)}.`);
    return true;
  }

  // Takes away the links between two notes, whichever holds them. The words they showed stay in the text.
  // Returns the number of notes changed.
  unlink(a, b) {
    const changes = [];
    for (const [from, to] of [[a, b], [b, a]]) {
      const note = this.index.notes.get(from), found = note?.meta.links.filter(l => this.index.star(l.target) === to) || [];
      if (found.length) changes.push([from, unlink(note.content, found)]);
    }
    if (changes.length) this.#links(changes, t('Link removed. Its words stay in the text.'));
    return changes.length;
  }

  // Changes the text of notes, then offers to put it back while nothing else has changed it.
  #links(changes, message, undo = true) {
    const before = changes.map(([path]) => [path, this.index.notes.get(path).content]);
    for (const [path, content] of changes) this.edit(path, content);
    if (changes.some(([path]) => path === this.state.current)) this.notes.paint();
    this.refresh();
    toast(message, '', undo && { label: t('Undo'), run: () => {
      if (changes.some(([path, content]) => this.index.notes.get(path)?.content !== content)) { toast(t('The note has changed since. Its previous versions hold the text from before.'), 'bad'); return; }
      this.#links(before, t('Put back.'), false);
    } });
  }

  #top(path, change) {
    const note = this.index.notes.get(path);
    if (!note) return;
    this.edit(path, change(note.content));
    if (path === this.state.current) this.notes.paint();
    this.refresh();
  }

  // --- New files ---

  // Where daily notes, event notes and boards go in this vault.
  place(kind) { return place(kind, [...(kind === 'boards' ? this.index.boards : this.index.notes).values()]); }

  async #create(path, content) {
    this.#changes++;
    const r = await this.ask('note.create', { path, content });
    this.#changes++;
    if (!r) return false;
    if (isBoard(path)) this.index.setBoard(path, content, r.mtime); else this.index.set(path, content, r.mtime);
    const folder = folderOf(path);
    if (folder && !this.folders.includes(folder)) this.scan();
    return true;
  }

  // The first lines of a note that has a type and nothing else yet.
  typed(type) { return type ? setProperty('', 'type', this.typeWord(type)) : ''; }

  async createNote(name, content = '', { folder = '', write = true } = {}) {
    const path = `${joinPath(folder, name)}.md`;
    if (!(await this.#create(path, content))) return null;
    this.refresh();
    if (write) this.state.mode = 'write';
    this.openNote(path, { focus: write });
    return path;
  }

  // Creates a note without opening it. `name` may start with a folder.
  async addFile(name, content = '') {
    const folder = folderOf(name), path = `${joinPath(folder, this.freeName(folder, cleanName(name.split('/').pop()) || t('Untitled')))}.md`;
    if (!(await this.#create(path, content))) return null;
    this.refresh();
    return path;
  }

  async createBoard(name, nodes = []) {
    const folder = this.place('boards'), path = `${folder}/${this.freeBoard(cleanName(name) || t('Board'))}.canvas`;
    if (!(await this.#create(path, boardText({ nodes, edges: [] })))) return null;
    this.openBoard(path);
    this.refresh();
    return path;
  }

  #free(files, folder, name, end) {
    const used = new Set([...files.keys()].map(p => p.toLowerCase()));
    let n = name;
    for (let i = 2; used.has(`${joinPath(folder, n)}${end}`.toLowerCase()); i++) n = `${name} ${i}`;
    return n;
  }
  freeName(folder, name) { return this.#free(this.index.notes, folder, name, '.md'); }
  freeBoard(name, folder = this.place('boards')) { return this.#free(this.index.boards, folder, name, '.canvas'); }

  // --- Moving ---

  // Also used to move: `name` may be a new name, `folder` a new place.
  async renameNote(path, name, folder = folderOf(path)) {
    const clean = cleanName(name);
    if (!clean) { toast(t('A note needs a name.'), 'bad'); return false; }
    const to = `${joinPath(folder, clean)}.md`;
    if (to === path) return clean === name.trim();
    const note = this.index.notes.get(path);
    await this.write(path);
    if (note.dirty) { toast(t('Settle the unsaved changes first.'), 'bad'); return false; }
    const changes = this.index.relink(path, to), r = await this.#rename(path, to);
    if (!r) return false;
    const { content } = note;
    this.index.delete(path);
    this.index.set(to, content, r.mtime);
    if (this.state.current === path) this.state.current = to;
    this.#moved(path, to);
    await this.#relinked(changes.map(c => ({ ...c, path: c.path === path ? to : c.path })));
    if (this.state.current === to) { this.notes.show(this.note); this.saveOwn('lastNote', to); }
    if (folder && !this.folders.includes(folder)) this.scan();
    this.refresh();
    return true;
  }

  async renameBoard(path, name, folder = folderOf(path)) {
    const clean = cleanName(name), to = `${joinPath(folder, clean)}.canvas`;
    if (!clean) { toast(t('A board needs a name.'), 'bad'); return false; }
    if (to === path) return clean === name.trim();
    const board = this.index.boards.get(path);
    this.boards.finish();
    await this.write(path);
    if (board.dirty) { toast(t('Settle the unsaved changes first.'), 'bad'); return false; }
    const changes = this.index.relink(path, to), r = await this.#rename(path, to);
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

  async #rename(from, to) {
    this.#changes++;
    const r = await this.ask('file.rename', { from, to });
    this.#changes++;
    return r;
  }

  rename(path, name, folder) { return isBoard(path) ? this.renameBoard(path, name, folder) : this.renameNote(path, name, folder); }
  // To another folder, under the same name.
  async move(path, folder) {
    if (folder === folderOf(path)) return true;
    return this.rename(path, baseName(path), folder);
  }

  // Writes the notes whose links follow a new name, and counts only those that reached the disk.
  async #relinked(changes) {
    for (const c of changes) { this.edit(c.path, c.content); await this.write(c.path); }
    const written = changes.filter(c => !this.file(c.path)?.dirty).length;
    if (written) toast(t`Links updated in ${count(written, 'note')}.`);
  }

  // Places visited, favourites and boards follow a file to its new name.
  #moved(from, to) {
    this.state.trail = this.state.trail.map(x => (x.path === from ? { ...x, path: to } : x));
    this.sidebar.moved(from, to);
    this.map.moved(from, to);
    for (const c of this.index.reboard(from, to)) this.editBoard(c.path, c.content);
    this.boards.renamed(from, to);
  }

  // --- Archive: a folder of the vault that keeps the same folders inside, so a file can go back where it was ---

  get archiveFolder() { return archiveIn(this.folders); }
  archived(path) { return path.startsWith(`${this.archiveFolder}/`); }

  async archive(path) {
    const home = this.archiveFolder, back = this.archived(path), to = back ? folderOf(path).slice(home.length + 1) : joinPath(home, folderOf(path));
    const name = isBoard(path) ? this.freeBoard(baseName(path), to) : this.freeName(to, baseName(path));
    if (await this.rename(path, name, to)) toast(back ? t`"${name}" is out of the archive.` : t`"${name}" is in the archive. It can still be found and opened.`);
  }

  // --- Trash ---

  async trashNote(path) {
    const back = new Set(this.index.backlinks(path).map(b => b.path)).size, on = this.index.boardsWith(path).length;
    const effects = [back && (back === 1 ? t('Another note links to it. That link will point to an unwritten note.') : t`${back} other notes link to it. Those links will point to an unwritten note.`),
      on && (on === 1 ? t('It is on a board, where its card will say that the note is missing.') : t`It is on ${on} boards, where its card will say that the note is missing.`)].filter(Boolean);
    if (effects.length && !(await confirm(t`Move "${baseName(path)}" to the Trash?`, effects.join(' '), t('Move to Trash')))) return;
    if (!(await this.#trash(path))) return;
    this.index.delete(path);
    if (this.state.current === path) { const next = this.recent().find(p => this.index.notes.has(p)); this.state.current = null; this.openNote(next || null, { quiet: true }); }
    this.refresh();
    toast(t`"${baseName(path)}" is in the Trash. You can put it back from Finder.`);
  }

  async trashBoard(path) {
    const board = this.index.boards.get(path), cards = board.cards.length;
    this.boards.finish();
    if (cards && !(await confirm(t`Move the board "${board.name}" to the Trash?`, t`It holds ${count(cards, 'card')}. The notes shown on it stay in the vault.`, t('Move to Trash')))) return;
    if (!(await this.#trash(path))) return;
    this.index.deleteBoard(path);
    if (this.state.board === path) { this.state.board = null; if (this.state.view === 'boards') this.boards.load(); }
    this.refresh();
    toast(t`"${board.name}" is in the Trash. You can put it back from Finder.`);
  }

  async #trash(path) {
    const file = this.file(path);
    await this.write(path);
    if (file.dirty) { toast(t('Settle the unsaved changes first.'), 'bad'); return false; }
    this.#changes++;
    const r = await this.ask('file.trash', { path });
    this.#changes++;
    return !!r;
  }

  trash(path) { return isBoard(path) ? this.trashBoard(path) : this.trashNote(path); }

  async trashFolder(path) {
    const inside = [...this.index.notes.keys(), ...this.index.boards.keys()].filter(p => p.startsWith(`${path}/`)).length;
    if (!(await confirm(t`Move the folder "${path}" to the Trash?`, inside ? t`It holds ${count(inside, 'file')}. You can put everything back from Finder.` : t('It holds no notes.'), t('Move to Trash')))) return;
    if (!(await this.flush())) { toast(t('Settle the unsaved changes first.'), 'bad'); return; }
    if (await this.ask('file.trash', { path })) await this.scan();
  }
}
