// Find box: notes by name, boards, collections, commands, and text inside notes, ranked, with the words marked.
// Typed first, ">" keeps only the commands. With `pick` it only chooses a note, for instance to put it on a board.
import { h, removeOnClose } from './ui.js';
import { called, fuzzy, cleanName } from './vault-index.js';
import { able } from './commands.js';
import { asked, parseQuery, searchNotes } from './search.js';
import { t } from './words.js';

const SHOWN = 20, KEPT = 6;

// A text with its found words inside <mark>.
export function marked(text, marks = []) {
  const out = [];
  let at = 0;
  for (const [a, b] of marks) { if (a > at) out.push(text.slice(at, a)); out.push(h('mark', { text: text.slice(a, b) })); at = b; }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

// The last searches of this vault, newest first.
export const searches = app => app.ownJson('searches', []).filter(x => typeof x === 'string');
export function keepSearch(app, q) {
  const text = q.trim();
  if (text.length < 2 || text.startsWith('>')) return;
  app.saveOwn('searches', JSON.stringify([text, ...searches(app).filter(x => x !== text)].slice(0, KEPT)));
}

export function openPalette(app, start = '', { pick = null, title = t('Find notes and commands') } = {}) {
  let rows = [], picked = 0;
  const list = h('div', { class: 'results', role: 'listbox', id: 'results', 'aria-label': t('Results') });
  const input = h('input', { type: 'text', role: 'combobox', 'aria-label': title, 'aria-expanded': 'true', 'aria-controls': 'results', 'aria-autocomplete': 'list',
    placeholder: pick ? t('Note name, words or #tag') : t('Note name, words, #tag or command'), autocomplete: 'off', spellcheck: 'false', value: start, oninput: () => search() });
  const help = h('p', { class: 'palette-help', id: 'palette-help', text: pick ? t('"a phrase", -left out, #tag, folder:, type:') : t('"a phrase", -left out, #tag, folder:, type:, status:, is:task. Start with > for commands.') });
  input.setAttribute('aria-describedby', 'palette-help');
  const box = h('dialog', { class: 'palette', 'aria-label': title }, input, list, help);

  const run = i => { const row = rows[i]; if (!row) return; if (!row.stay) box.close(); row.run(); if (row.stay) input.focus(); };
  const mark = i => {
    picked = i;
    const all = list.querySelectorAll('[role=option]');
    all.forEach((el, k) => el.setAttribute('aria-selected', String(k === i)));
    all[i]?.scrollIntoView({ block: 'nearest' });
    if (all[i]) input.setAttribute('aria-activedescendant', all[i].id); else input.removeAttribute('aria-activedescendant');
  };

  function search() {
    const q = input.value.trim(), notes = [...app.index.notes.values()], boards = pick ? [] : [...app.index.boards.values()];
    const open = (path, more) => (pick ? pick(path) : app.openNote(path, more));
    const commands = pick ? [] : app.commands.filter(c => !c.silent && able(app, c)), used = pick ? [] : app.ownJson('commandsUsed', []);
    const command = c => ({ label: c.label, detail: c.key || '', run: () => { app.saveOwn('commandsUsed', JSON.stringify([c.id, ...used.filter(x => x !== c.id)].slice(0, 8))); app.run(c.id); } });
    const groups = [];
    if (!pick && q.startsWith('>')) {
      // Commands only: the ones used last first, then the others in their order.
      const words = q.slice(1).trim(), first = c => { const i = used.indexOf(c.id); return i < 0 ? used.length : i; };
      const found = words ? commands.map(c => ({ c, s: fuzzy(words, c.label) })).filter(x => x.s >= 0).sort((a, b) => a.s - b.s).map(x => x.c) : [...commands].sort((a, b) => first(a) - first(b));
      if (found.length) groups.push([t('Commands'), found.map(command)]);
    } else if (!q) {
      const recent = (pick ? [app.state.current, ...app.recent()] : app.recent()).map(p => app.file(p)).filter(f => f && (!pick || app.index.notes.has(f.path))).slice(0, 6);
      if (recent.length) groups.push([t('Recent'), recent.map(n => ({ label: n.name, detail: app.index.boards.has(n.path) ? t('board') : n.folder, run: () => (app.index.boards.has(n.path) ? app.openBoard(n.path) : open(n.path)) }))]);
      const before = searches(app);
      if (before.length) groups.push([t('Recent searches'), before.map(x => ({ label: x, detail: t('search'), stay: true, run: () => { input.value = x; search(); } }))]);
      if (pick) { const rest = notes.filter(n => !recent.includes(n)).sort((a, b) => b.mtime - a.mtime).slice(0, 40); if (rest.length) groups.push([t('Notes'), rest.map(n => ({ label: n.name, detail: n.folder, run: () => open(n.path) }))]); }
      if (commands.length) groups.push([t('Commands'), commands.map(command)]);
    } else {
      const query = parseQuery(q), plain = !query.tags.length && !query.fields.length && !query.notTags.length, shown = new Set();
      if (plain && !q.startsWith('#')) {
        const named = notes.map(n => ({ n, ...called(q, n) })).filter(x => x.score >= 0).sort((a, b) => a.score - b.score || a.n.name.localeCompare(b.n.name)).slice(0, 8);
        named.forEach(x => shown.add(x.n.path));
        if (named.length) groups.push([t('Notes'), named.map(({ n, alias }) => ({ label: n.name, detail: alias ? t`also called ${alias}` : n.folder, run: () => open(n.path) }))]);
        const kept = pick ? [] : (app.collections?.list() || []).filter(c => fuzzy(q, c.name) >= 0).slice(0, 3);
        if (kept.length) groups.push([t('Collections'), kept.map(c => ({ label: c.name, detail: t('collection'), run: () => app.collections.open(c.id) }))]);
        const laid = boards.map(n => ({ n, s: fuzzy(q, n.name) })).filter(x => x.s >= 0).sort((a, b) => a.s - b.s).slice(0, 4);
        if (laid.length) groups.push([t('Boards'), laid.map(({ n }) => ({ label: n.name, detail: n.folder, run: () => app.openBoard(n.path) }))]);
        const able = commands.map(c => ({ c, s: fuzzy(q, c.label) })).filter(x => x.s >= 0 && x.s < 20).sort((a, b) => a.s - b.s).slice(0, 4);
        if (able.length) groups.push([t('Commands'), able.map(({ c }) => ({ label: c.label, detail: c.key || '', run: () => command(c).run() }))]);
      }
      // Ranked, and every one of them counted: the rest is one click away, in the library.
      const found = q.length > 1 && asked(query) ? searchNotes(notes, query, { limit: SHOWN + shown.size }) : { total: 0, results: [] };
      // A note already listed by its name is not listed again; it is still counted.
      const hits = found.results.filter(x => !shown.has(x.path)).slice(0, SHOWN);
      if (hits.length || found.total > shown.size) {
        const rows = hits.map(x => ({ label: x.name, labelMarks: x.nameMarks, sub: x.text, subMarks: x.marks, detail: x.folder, run: () => { keepSearch(app, q); open(x.path, { line: x.line }); } }));
        if (!pick) rows.push({ label: t`See all ${found.total} in the library`, more: true, run: () => { keepSearch(app, q); app.openLibrary({ text: q }); } });
        groups.push([plain ? t('In the text') : t('Notes that fit'), rows]);
      }
      const name = cleanName(q);
      if (name && plain && !q.startsWith('#') && !app.index.resolve(name)) groups.push([t('Create'), [{ label: t`New note "${name}"`, run: async () => { if (!pick) { app.createNote(name); return; } const path = await app.addFile(name); if (path) pick(path); } }]]);
    }
    rows = groups.flatMap(g => g[1]);
    let k = 0;
    list.replaceChildren(...(rows.length ? groups.map(([title, items]) => h('div', { role: 'group', 'aria-label': title }, h('p', { class: 'group', 'aria-hidden': 'true', text: title }),
      items.map(r => { const i = k++; return h('div', { role: 'option', id: `r${i}`, class: r.more ? 'more' : null, 'aria-selected': 'false', onclick: () => run(i), onmousemove: () => { if (picked !== i) mark(i); } },
        h('span', { class: 'result-name' }, ...marked(r.label, r.labelMarks)), r.detail && h('small', { text: r.detail }), r.sub && h('span', { class: 'result-text' }, ...marked(r.sub, r.subMarks))); })))
      : [h('p', { class: 'hint', text: t`Nothing matches "${q}".` })]));
    mark(0);
  }

  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') mark((picked + 1) % (rows.length || 1));
    else if (e.key === 'ArrowUp') mark((picked - 1 + rows.length) % (rows.length || 1));
    else if (e.key === 'Enter' && !e.isComposing) run(picked);
    else return;
    e.preventDefault();
  });
  box.addEventListener('mousedown', e => { if (e.target === box) box.close(); });
  removeOnClose(box);
  document.body.append(box);
  box.showModal();
  search();
  input.focus();
  input.setSelectionRange(start.length, start.length);
}
