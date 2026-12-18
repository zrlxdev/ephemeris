// The note page: title, reader and editor.
import { $, h, icon, ICONS, menu } from './ui.js';
import { esc, render, renderLine, highlight, toggleTask } from './markdown.js';
import { frontmatter, wordsIn } from './properties.js';
import { label, typeOf } from './types.js';
import { fromYmd, longDay } from './dates.js';
import { called } from './vault-index.js';
import { fileActions } from './file-dialogs.js';
import { t } from './words.js';

const ITEM = /^(\s*)(?:([-*+])|(\d+)([.)]))(\s+)(\[[ xX]\]\s+)?(.*)$/;

export class NotesView {
  note = null;
  // Where each note was left, so that coming back does not start at the top again.
  left = new Map();

  constructor(app) {
    this.app = app;
    this.host = $('#view-notes');
    this.crumbs = h('nav', { class: 'crumbs', 'aria-label': t('Folder of this note') });
    this.saved = h('span', { class: 'save-state' });
    this.heading = h('h1', { class: 'sr' });
    this.title = h('input', { class: 'title', 'aria-label': t('Note title'), spellcheck: 'false', autocomplete: 'off', onchange: () => this.#rename(),
      onkeydown: e => {
        if (e.key === 'Enter') { e.preventDefault(); this.title.blur(); if (this.app.state.mode === 'write') this.text.focus(); }
        if (e.key === 'Escape') { this.title.value = this.note.name; this.title.blur(); }
      } });
    this.readButton = h('button', { type: 'button', text: t('Read'), onclick: () => app.setMode('read') });
    this.writeButton = h('button', { type: 'button', text: t('Write'), onclick: () => app.setMode('write') });
    const more = h('button', { class: 'icon', type: 'button', 'aria-label': t('Note actions'), 'aria-haspopup': 'menu', onclick: () => menu(more, fileActions(app, this.note.path)) }, icon(ICONS.more, 'dots'));
    this.banner = h('div', { class: 'banner', role: 'alert', hidden: true });
    this.reader = h('article', { class: 'reader', onclick: e => this.#click(e), onchange: e => this.#check(e) });
    this.mirror = h('pre', { 'aria-hidden': 'true' });
    this.text = h('textarea', { 'aria-label': t('Note text in Markdown'), spellcheck: 'false', autocapitalize: 'off', rows: 1,
      oninput: () => this.#input(), onkeydown: e => this.#key(e), onblur: () => this.#closeList(), onclick: () => this.#closeList() });
    this.editor = h('div', { class: 'editor' }, h('div', { class: 'sheet' }, this.mirror, this.text));
    this.page = h('div', { class: 'note' },
      h('header', { class: 'note-head' },
        h('div', { class: 'note-name' }, h('div', { class: 'crumb-line' }, this.crumbs, this.saved), this.heading, this.title),
        h('div', { class: 'note-tools' }, h('div', { class: 'switch', role: 'group', 'aria-label': t('Mode') }, this.readButton, this.writeButton), more)),
      this.banner, this.reader, this.editor);
    this.empty = h('div', { class: 'blank' });
    this.host.append(this.page, this.empty);
    this.list = h('ul', { class: 'suggest', role: 'listbox', 'aria-label': t('Notes to link'), id: 'suggest', hidden: true });
    document.body.append(this.list);
  }

  show(note, { section = '', line = null, focus = false } = {}) {
    const changed = this.note?.path !== note?.path;
    if (changed && this.note && !this.host.hidden) this.left.set(this.note.path, this.host.scrollTop);
    this.note = note;
    this.#closeList();
    this.page.hidden = !note;
    this.empty.hidden = !!note;
    if (!note) { this.#renderEmpty(); return; }
    this.heading.textContent = note.name;
    this.title.value = note.name;
    const steps = note.folder ? note.folder.split('/') : [];
    this.crumbs.replaceChildren(...[this.app.vaultName, ...steps].flatMap((name, i) => {
      const folder = steps.slice(0, i).join('/');
      return [i && h('span', { 'aria-hidden': 'true', text: '/' }), h('button', { type: 'button', text: name, tip: i ? t`Notes in ${folder}` : t('All notes'), onclick: () => this.app.openLibrary({ folder }) })].filter(Boolean);
    }));
    this.paint();
    if (changed) this.host.scrollTop = this.left.get(note.path) || 0;
    if (section) this.goToSection(section); else if (line !== null) this.goToLine(line);
    if (focus) {
      if (this.app.state.mode === 'write') { this.text.focus({ preventScroll: true }); this.text.setSelectionRange(note.content.length, note.content.length); } else this.reader.focus?.();
    }
  }

  #renderEmpty() {
    const none = this.app.index.notes.size === 0;
    this.empty.replaceChildren(
      h('h1', { text: none ? t('This vault has no notes yet') : t('No note is open') }),
      h('p', { text: none ? t('Write the first one, or start with a page for today.') : t('Pick one in the file list, or press ⌘K to find it by name or by content.') }),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'primary', text: t('New note'), onclick: () => this.app.run('note.new') }),
        h('button', { type: 'button', text: t("Today's note"), onclick: () => this.app.run('note.today') })));
  }

  // Draws the current mode from the note's content. Keeps the caret when text changed on disk.
  paint() {
    const { note } = this, write = this.app.state.mode === 'write';
    if (!note) return;
    this.reader.hidden = write;
    this.editor.hidden = !write;
    this.readButton.setAttribute('aria-pressed', String(!write));
    this.writeButton.setAttribute('aria-pressed', String(write));
    this.paintState();
    if (write) {
      if (this.text.value !== note.content) {
        const { selectionStart: a, selectionEnd: b } = this.text, active = document.activeElement === this.text;
        this.text.value = note.content;
        if (active) this.text.setSelectionRange(Math.min(a, note.content.length), Math.min(b, note.content.length));
      }
      this.mirror.innerHTML = highlight(note.content);
      return;
    }
    this.reader.innerHTML = render(note.content, this.app.reading(note.path));
    const first = this.reader.firstElementChild;
    if (first?.matches('.h1') && first.textContent.trim() === note.name.trim()) first.remove();
    const empty = !this.reader.childElementCount, facts = this.#facts(note);
    if (facts) this.reader.prepend(facts);
    if (empty) {
      this.reader.append(h('p', { class: 'hint' }, t('This note is empty.'), ' ', h('button', { type: 'button', class: 'link', text: t('Start writing'), onclick: () => this.app.setMode('write', true) })));
    }
  }

  // The properties above the text. They are hidden while the details panel, which lets one change them, stands beside the page.
  #facts(note) {
    const reading = this.app.reading(note.path), { rows } = frontmatter(note.content), type = typeOf(note.meta.data);
    const said = ({ key, kind, value }) => {
      if (key === 'type' && type) return type.name;
      if (kind === 'check') return value ? t('Yes') : t('No');
      if (kind === 'date') return longDay(fromYmd(value));
      const tags = /^tags?$/i.test(key), span = h('span');
      span.innerHTML = wordsIn(key, value).map(v => (tags ? renderLine(`#${v.replace(/^#/, '')}`, reading) : /\[\[|:\/\//.test(v) ? renderLine(v, reading) : esc(v))).join(tags ? ' ' : ', ');
      return span;
    };
    const shown = rows.filter(r => r.kind === 'other' || (String(r.value).length && !(r.key === 'event' && String(r.value).includes('@'))));
    return shown.length ? h('dl', { class: 'properties' }, shown.map(r => h('div', {}, h('dt', { text: label(r.key) }), h('dd', {}, r.kind === 'other' ? t('see the text') : said(r))))) : null;
  }

  // Whether the file on disk holds what is on screen, and what to do when it does not.
  paintState() {
    const { note, app } = this;
    if (!note) return;
    this.saved.textContent = note.conflict || note.error ? t('Not saved') : note.dirty ? t('Saving') : note.saving ? t('Saved') : '';
    this.banner.hidden = !note.conflict && !note.error;
    if (note.conflict) {
      this.banner.replaceChildren(h('p', { text: t('This note was changed by another app while you were writing. Which version should stay?') }),
        h('button', { type: 'button', text: t('Keep mine'), onclick: () => app.settle(note.path, true) }),
        h('button', { type: 'button', text: t('Use the other one'), onclick: () => app.settle(note.path, false) }));
    } else if (note.error) {
      this.banner.replaceChildren(h('p', { text: t`Not saved: ${note.error}` }), h('button', { type: 'button', text: t('Save again'), onclick: () => app.write(note.path) }));
    }
  }

  async #rename() {
    const ok = await this.app.renameNote(this.note.path, this.title.value);
    if (!ok && this.note) this.title.value = this.note.name;
  }

  #click(e) {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    if (a.dataset.external !== undefined) this.app.openUrl(a.href);
    else if (a.dataset.tag) this.app.find(`#${a.dataset.tag}`);
    else if (a.dataset.note !== undefined) this.app.follow(a.dataset.note, a.dataset.section);
  }

  #check(e) {
    const line = e.target.dataset.line;
    if (line === undefined) return;
    this.app.edit(this.note.path, toggleTask(this.note.content, +line));
  }

  goToSection(section) {
    const wanted = section.toLowerCase().trim();
    const head = this.note.meta.headings.find(x => x.text.toLowerCase().trim() === wanted);
    if (head) this.goToLine(head.line);
  }

  goToLine(line) {
    if (this.app.state.mode === 'read') {
      const targets = [...this.reader.querySelectorAll('[data-line]')];
      const el = targets.filter(x => +x.dataset.line <= line).at(-1);
      if (el && +el.dataset.line > 0) el.scrollIntoView({ block: 'start' }); else this.host.scrollTop = 0;
      return;
    }
    const offset = this.note.content.split('\n').slice(0, line).join('\n').length + (line ? 1 : 0);
    this.text.focus({ preventScroll: true });
    this.text.setSelectionRange(offset, offset);
    const r = this.#caret(offset);
    if (r) this.host.scrollTop += r.top - this.host.getBoundingClientRect().top - 120;
  }

  // --- Editor ---

  #input() {
    this.mirror.innerHTML = highlight(this.text.value);
    this.app.edit(this.note.path, this.text.value);
    this.#suggest();
    this.#keepCaretVisible();
  }

  // Screen position of a character, measured in the mirror that sits behind the text.
  #caret(offset) {
    const walker = document.createTreeWalker(this.mirror, NodeFilter.SHOW_TEXT);
    let left = offset, node;
    while ((node = walker.nextNode())) {
      if (left <= node.length) {
        const range = document.createRange();
        range.setStart(node, left);
        range.setEnd(node, Math.min(left + 1, node.length));
        const rects = range.getClientRects();
        return rects[0] || range.getBoundingClientRect();
      }
      left -= node.length;
    }
    return null;
  }

  #keepCaretVisible() {
    const r = this.#caret(this.text.selectionEnd), box = this.host.getBoundingClientRect();
    if (!r || !r.height) return;
    if (r.bottom > box.bottom - 60) this.host.scrollTop += r.bottom - box.bottom + 60;
    else if (r.top < box.top + 20) this.host.scrollTop -= box.top + 20 - r.top;
  }

  // Goes through the browser's own editing so that Undo works.
  insert(value, from = this.text.selectionStart, to = this.text.selectionEnd) {
    this.text.focus();
    this.text.setSelectionRange(from, to);
    const done = value ? document.execCommand('insertText', false, value) : from === to || document.execCommand('delete');
    if (!done) {
      this.text.setRangeText(value, from, to, 'end');
      this.#input();
    }
  }

  #wrap(mark, close = mark) {
    const { selectionStart: a, selectionEnd: b, value } = this.text, inner = value.slice(a, b);
    if (value.slice(a - mark.length, a) === mark && value.slice(b, b + close.length) === close) {
      this.insert(inner, a - mark.length, b + close.length);
      this.text.setSelectionRange(a - mark.length, b - mark.length);
    } else {
      this.insert(mark + inner + close, a, b);
      this.text.setSelectionRange(a + mark.length, b + mark.length);
    }
  }

  #key(e) {
    if (!this.list.hidden && this.#listKey(e)) return;
    const { text } = this, { selectionStart: a, selectionEnd: b, value } = text;
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
      const marks = { b: ['**'], i: ['*'], l: ['[[', ']]'] }[e.key.toLowerCase()];
      if (marks) { e.preventDefault(); this.#wrap(...marks); if (marks[1]) this.#suggest(); }
      return;
    }
    if (e.isComposing) return;
    const from = value.lastIndexOf('\n', a - 1) + 1;
    if (e.key === 'Enter' && a === b && !e.shiftKey) {
      const line = value.slice(from, a), item = ITEM.exec(line), quote = /^(\s*>\s?)(.*)$/.exec(line);
      const lead = item ? item[1] + (item[2] || Number(item[3]) + 1 + item[4]) + item[5] + (item[6] ? '[ ] ' : '') : quote?.[1];
      if (!lead) return;
      e.preventDefault();
      if ((item ? item[7] : quote[2]).trim()) this.insert(`\n${lead}`); else this.insert('', from, a);
    } else if (e.key === 'Tab') {
      // Outside a list, Tab keeps its usual role and moves to the next control.
      const end = value.indexOf('\n', b) < 0 ? value.length : value.indexOf('\n', b), lines = value.slice(from, end).split('\n');
      if (!lines.some(l => ITEM.test(l))) return;
      e.preventDefault();
      const next = lines.map(l => (e.shiftKey ? l.replace(/^(\t| {1,2})/, '') : `  ${l}`));
      const first = next[0].length - lines[0].length, total = next.join('\n').length - lines.join('\n').length;
      this.insert(next.join('\n'), from, end);
      text.setSelectionRange(Math.max(from, a + first), Math.max(from, b + total));
    }
  }

  // --- Link suggestions, opened by [[ ---

  #suggest() {
    const { selectionStart: a, value } = this.text;
    const m = /\[\[([^[\]\n|#]*)$/.exec(value.slice(Math.max(0, a - 200), a));
    if (!m || document.activeElement !== this.text) { this.#closeList(); return; }
    const found = [...this.app.index.notes.values()].filter(n => n.path !== this.note.path)
      .map(n => ({ n, ...called(m[1], n) })).filter(x => x.score >= 0)
      .sort((x, y) => x.score - y.score || x.n.name.localeCompare(y.n.name)).slice(0, 7);
    if (!found.length) { this.#closeList(); return; }
    this.from = a - m[1].length;
    this.picked = 0;
    this.list.replaceChildren(...found.map((x, i) => h('li', { role: 'option', id: `s${i}`, 'aria-selected': String(i === 0), onmousedown: e => { e.preventDefault(); this.#pick(x); } },
      h('span', { text: x.alias || x.n.name }), (x.alias || x.n.folder) && h('small', { text: x.alias ? x.n.name : x.n.folder }))));
    this.found = found;
    this.list.hidden = false;
    this.text.setAttribute('aria-controls', 'suggest');
    this.text.setAttribute('aria-activedescendant', 's0');
    const r = this.#caret(this.from);
    if (!r) return;
    this.list.style.left = `${Math.min(r.left, innerWidth - this.list.offsetWidth - 12)}px`;
    this.list.style.top = `${r.bottom + this.list.offsetHeight + 12 > innerHeight ? r.top - this.list.offsetHeight - 6 : r.bottom + 6}px`;
  }

  #listKey(e) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) {
      this.picked = (this.picked + step + this.found.length) % this.found.length;
      [...this.list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === this.picked)));
      this.text.setAttribute('aria-activedescendant', `s${this.picked}`);
    } else if (e.key === 'Enter' || e.key === 'Tab') this.#pick(this.found[this.picked]);
    else if (e.key === 'Escape') this.#closeList();
    else return false;
    e.preventDefault();
    e.stopPropagation();
    return true;
  }

  // A note found by another name is linked under its own, and the text shows the other.
  #pick({ n, alias }) {
    const at = this.text.selectionStart, closed = this.text.value.startsWith(']]', at);
    const start = this.from;
    this.#closeList();
    this.insert(`${this.app.index.linkText(n.path)}${alias ? `|${alias}` : ''}]]`, start, closed ? at + 2 : at);
    this.#closeList();
  }

  #closeList() {
    if (!this.list || this.list.hidden) return;
    this.list.hidden = true;
    this.text.removeAttribute('aria-activedescendant');
    this.text.removeAttribute('aria-controls');
  }
}
