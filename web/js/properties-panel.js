// The properties of the open note, at the top of the details panel. A field writes its line of the note once it is left.
// Each row is updated in place, so going from one field to the next, with Tab or the mouse, is never cut short.
import { h, icon, ICONS, menu } from './ui.js';
import { frontmatter, LINK, wordsIn } from './properties.js';
import { field, fieldsOf, label, typeOf } from './types.js';
import { propertyDialog, renamePropertyDialog, typeDialog } from './file-dialogs.js';
import { suggest } from './suggest.js';
import { baseName } from './vault-index.js';
import { t } from './words.js';

const WEB = /^https?:\/\/\S+$/i, MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const asLink = path => `[[${path}]]`;

export class PropertiesPanel {
  #path = null;
  #type = null;
  #order = [];
  #rows = new Map();
  // Properties asked for and still empty: [{ key, kind }]. Nothing is written before they hold something.
  #asked = [];

  constructor(app) {
    this.app = app;
    this.kind = h('select', { id: 'prop-type', onchange: () => this.#setType() });
    this.first = h('div', { class: 'prop' }, h('label', { for: 'prop-type', text: t('Type') }), h('div', { class: 'prop-value' }, this.kind));
    this.list = h('div', { class: 'props' });
    this.add = h('button', { type: 'button', text: t('Add a property'), onclick: () => propertyDialog(app, this.#path, (key, kind) => this.ask(key, kind)) });
    this.el = h('section', { hidden: true }, h('h2', { text: t('Properties') }), this.first, this.list, this.add);
  }

  show(note) {
    this.el.hidden = !note;
    if (!note) { this.#path = null; return; }
    const { index } = this.app, notes = [...index.notes.values()], { rows } = frontmatter(note.content), type = typeOf(note.meta.data), moved = note.path !== this.#path;
    if (moved) { this.#path = note.path; this.#asked = []; this.#rows.clear(); this.list.replaceChildren(); }
    const plain = rows.find(r => r.key === 'type')?.kind ?? 'text';
    this.first.hidden = plain !== 'text';
    this.#types(type);
    // The line that ties a note to its event is of no use to a reader.
    const held = new Map(rows.filter(r => !(r.key === 'type' && plain === 'text') && !(r.key === 'event' && String(r.value).includes('@'))).map(r => [r.key, r]));
    const spelled = new Map([...held.keys()].map(k => [k.toLowerCase(), k])), own = k => spelled.get(k.toLowerCase()) || k;
    const wanted = [...new Set([...(type ? fieldsOf(type.id, notes) : []).map(own), ...held.keys(), ...this.#asked.map(a => own(a.key))])];
    // A property that has just been filled in stays where it is on screen.
    this.#order = moved || type?.id !== this.#type ? wanted : [...this.#order.filter(k => wanted.includes(k)), ...wanted.filter(k => !this.#order.includes(k))];
    this.#type = type?.id;
    for (const [key, row] of this.#rows) if (!this.#order.includes(key)) { row.el.remove(); this.#rows.delete(key); }
    this.#order.forEach((key, i) => {
      const line = held.get(key), kind = this.#kindOf(key, line);
      let row = this.#rows.get(key);
      if (row?.kind !== kind) { const next = this.#row(key, kind); row?.el.replaceWith(next.el); this.#rows.set(key, (row = next)); }
      if (this.list.children[i] !== row.el) this.list.insertBefore(row.el, this.list.children[i] || null);
      row.more.hidden = !line && !this.#asked.some(a => own(a.key) === key);
      row.set(line);
    });
  }

  // Writes what has been typed and not yet left, before the note is. Going away by a shortcut fires no event on the field.
  finish() {
    for (const row of [...this.#rows.values()]) {
      row.close?.();
      if (row.input && row.input === document.activeElement) row.save?.();
    }
  }

  // Shows an empty field for a property, ready to be filled in.
  ask(key, kind) {
    const { app } = this, there = [...this.#rows.keys()].find(k => k.toLowerCase() === key.toLowerCase());
    if (!there && key !== 'type') { this.#asked.push({ key, kind }); this.show(app.note); }
    const input = key === 'type' ? this.kind : (this.#rows.get(there || key) || {}).input;
    setTimeout(() => { input?.focus(); input?.scrollIntoView({ block: 'nearest' }); });
  }

  #kindOf(key, line) {
    if (line?.kind === 'other') return 'other';
    const usual = this.#asked.find(a => a.key === key)?.kind || field(key).kind || this.app.index.kindOf(key) || 'text';
    if (!line || (line.kind === 'text' && !line.value) || (line.kind === 'list' && !line.value.length)) return usual;
    return line.kind === 'text' && usual === 'list' ? 'list' : line.kind;
  }

  #write(key, value) {
    // A field that is emptied stays on screen until another note is opened.
    if (!value.length && value !== true && value !== false && !this.#asked.some(a => a.key === key)) this.#asked.push({ key, kind: this.#rows.get(key)?.kind });
    this.app.setProperty(this.#path, key, value);
  }

  // --- The type ---

  #types(type) {
    const all = this.app.index.types(), options = [['', t('Note')], ...all.map(x => [x.id, x.name]), ['+', t('Another type...')]], said = JSON.stringify(options);
    if (this.kind.dataset.said !== said) { this.kind.replaceChildren(...options.map(([value, text]) => h('option', { value, text }))); this.kind.dataset.said = said; }
    this.kind.value = type?.id || '';
  }

  #setType() {
    const { value } = this.kind;
    if (value !== '+') { this.app.setType(this.#path, value); return; }
    this.kind.value = this.#type || '';
    typeDialog(this.app, this.#path, '+');
  }

  // --- One row for each kind ---

  #row(key, kind) {
    const id = `prop-${key.replace(/[^\p{L}\p{N}]+/gu, '-')}-${kind}`, name = label(key), made = { text: () => this.#text(key, id), date: () => this.#date(key, id), check: () => this.#check(key, id), list: () => this.#list(key, id), other: () => this.#other(key, id) }[kind]();
    const more = h('button', { type: 'button', class: 'icon', 'aria-label': t`Actions for ${name}`, 'aria-haspopup': 'menu', onclick: () => menu(more, this.#actions(key, kind)) }, icon(ICONS.more, 'dots'));
    return { ...made, kind, more, el: h('div', { class: `prop ${kind}`, 'data-prop': key }, h(kind === 'other' ? 'span' : 'label', { for: kind === 'other' ? null : id, text: name }), h('div', { class: 'prop-value' }, made.body), more) };
  }

  #actions(key, kind) {
    const { app } = this, path = this.#path, value = app.note?.meta.data[key] ?? '', there = app.note && frontmatter(app.note.content).rows.some(r => r.key === key);
    return [
      there && { label: t('Rename...'), run: () => renamePropertyDialog(app, path, key) },
      kind === 'text' && { label: t('Make it a list'), run: () => { this.#as(key, 'list'); if (value) app.setProperty(path, key, [value]); else this.show(app.note); } },
      kind === 'list' && wordsIn(key, value).length < 2 && !field(key).kind && { label: t('Make it a single value'), run: () => { this.#as(key, 'text'); if (value.length) app.setProperty(path, key, wordsIn(key, value)[0]); else this.show(app.note); } },
      '-',
      { label: t('Remove'), run: () => { this.#asked = this.#asked.filter(a => a.key !== key); if (there) app.setProperty(path, key, ''); else this.show(app.note); this.add.focus(); } },
    ];
  }
  #as(key, kind) { this.#asked = [...this.#asked.filter(a => a.key !== key), { key, kind }]; }

  #text(key, id) {
    const input = h('input', { type: 'text', id, autocomplete: 'off', spellcheck: 'false' }), open = h('button', { type: 'button', class: 'mini', text: t('Open') }), tokens = h('div', { class: 'tokens' });
    let now = '';
    const save = () => { const value = input.value.trim(); if (value !== now) this.#write(key, value); };
    input.addEventListener('change', save);
    this.#keys(input, () => now);
    const close = suggest(input, () => this.#choices(key, input.value), value => { input.value = value; save(); });
    open.addEventListener('click', () => this.app.openUrl(MAIL.test(now) ? `mailto:${now}` : now));
    const set = line => {
      const value = line?.value || '', link = LINK.test(value);
      // While something else is being typed, what is typed stays.
      if (document.activeElement !== input || input.value === now) input.value = value;
      now = value;
      // A link alone is shown as the note it leads to.
      tokens.replaceChildren(...(link ? [this.#token(key, value, () => { this.#write(key, ''); input.focus(); })] : []));
      input.hidden = link;
      open.hidden = !WEB.test(value) && !MAIL.test(value);
      open.setAttribute('aria-label', t`Open ${value}`);
    };
    return { body: [tokens, input, open], input, set, save, close };
  }

  #date(key, id) {
    const input = h('input', { type: 'date', id });
    let now = '';
    // While a year is being typed the field goes through dates of long ago, and through none at all.
    const save = left => { const { value } = input; if (value === now || (value ? value < '1000' : !left)) return; this.#write(key, value); };
    input.addEventListener('change', () => save(false));
    // The window going to the back is not the field being left.
    input.addEventListener('blur', () => save(document.activeElement !== input));
    return { body: [input], input, save: () => save(false), set: line => { const value = line?.value || ''; if (value !== now || document.activeElement !== input) input.value = value; now = value; } };
  }

  #check(key, id) {
    const input = h('input', { type: 'checkbox', id, onchange: () => this.#write(key, input.checked) });
    return { body: [input], input, set: line => { input.checked = line?.value === true; } };
  }

  #list(key, id) {
    const { link } = field(key), tags = /^tags?$/i.test(key), tokens = h('ul', { class: 'tokens' }), input = h('input', { type: 'text', id, autocomplete: 'off', spellcheck: 'false', placeholder: t('Add') });
    let now = [];
    const add = typed => {
      let value = typed.trim();
      input.value = '';
      if (tags) value = value.replace(/^#+/, '').replace(/\s+/g, '-');
      // A person is named by a link, so that the project and the person know each other.
      if (link && value && !value.includes('[[') && !WEB.test(value)) value = asLink(this.#linkText(value));
      if (value && !now.some(v => v.toLowerCase() === value.toLowerCase())) this.#write(key, [...now, value]);
    };
    input.addEventListener('change', () => add(input.value));
    this.#keys(input, () => '');
    const close = suggest(input, () => this.#choices(key, input.value).filter(x => !now.includes(x.value ?? x)), add);
    return { body: [tokens, input], input, close, save: () => add(input.value), set: line => {
      now = wordsIn(key, line?.value);
      tokens.hidden = !now.length;
      tokens.replaceChildren(...now.map(v => h('li', {}, this.#token(key, v, () => { this.#write(key, now.filter(x => x !== v)); input.focus(); }))));
    } };
  }

  // YAML that this panel does not edit. It is shown as it stands, with the way to its lines.
  #other(key) {
    const text = h('pre', { tabindex: '0' });
    return { body: [text, h('button', { type: 'button', class: 'mini', text: t('Edit in the text'), onclick: () => { this.app.setMode('write'); this.app.notes.goToLine(frontmatter(this.app.note.content).rows.find(r => r.key === key)?.from || 0); } })], set: line => { text.textContent = line ? this.app.note.content.split(/\r?\n/).slice(line.from, line.to).join('\n').slice(0, 400) : ''; } };
  }

  // One value of a list: the note, the page or the tag it names, and a button that takes it off.
  #token(key, value, remove) {
    const { app } = this, m = LINK.exec(value), [target, section] = m ? m[1].split('#') : [], said = m ? m[2] || baseName(target) : /^tags?$/i.test(key) ? `#${value}` : value;
    const go = m ? () => app.follow(target, section, field(key).link) : said[0] === '#' ? () => app.find(said) : WEB.test(value) ? () => app.openUrl(value) : null;
    const missing = m && !app.index.resolve(target) && !app.index.resolveAsset(target);
    return h('span', { class: 'token' }, go ? h('button', { type: 'button', class: missing ? 'unwritten' : '', text: said, tip: missing ? t('Not written yet. Click to create it.') : null, onclick: go }) : h('span', { text: said }),
      h('button', { type: 'button', class: 'icon', 'aria-label': t`Remove ${said}`, onclick: remove }, icon(ICONS.close)));
  }

  // Enter writes and stays in the field, Escape gives back what was there.
  #keys(input, was) {
    input.addEventListener('keydown', e => {
      if (e.isComposing || !['Enter', 'Escape'].includes(e.key)) return;
      e.preventDefault();
      if (e.key === 'Escape') input.value = was(); else input.dispatchEvent(new Event('change'));
    });
  }

  #linkText(name) { const { index } = this.app, path = index.resolve(name); return path ? index.linkText(path) : name; }

  // Words already used for this property, or the notes to link when two brackets are typed.
  #choices(key, typed) {
    const { index, note } = this.app, { link } = field(key);
    const links = some => some.filter(n => n !== note).map(n => ({ value: asLink(index.linkText(n.path)), label: link ? n.name : asLink(n.name), detail: n.folder }));
    if (typed.startsWith('[[')) return links([...index.notes.values()]);
    if (/^tags?$/i.test(key)) return index.tags().map(x => ({ value: x.name, label: `#${x.name}` }));
    if (link) { const here = links([...index.notes.values()].filter(n => typeOf(n.meta.data)?.id === link)); return [...here, ...index.values(key).filter(v => LINK.test(v) && !here.some(x => x.value === v)).map(v => ({ value: v, label: LINK.exec(v)[1] }))]; }
    return [...new Set([...index.values(key), ...(key === 'status' ? [t('To do'), t('Doing'), t('Done')] : [])])];
  }
}
