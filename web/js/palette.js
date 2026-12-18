// Find box: notes by name, boards, commands, and text inside notes.
// With `pick` it only chooses a note, for instance to put it on a board.
import { h, removeOnClose } from './ui.js';
import { called, fuzzy, cleanName } from './vault-index.js';
import { able } from './commands.js';
import { t } from './words.js';

export function openPalette(app, start = '', { pick = null, title = t('Find notes and commands') } = {}) {
  let rows = [], picked = 0;
  const list = h('div', { class: 'results', role: 'listbox', id: 'results', 'aria-label': t('Results') });
  const input = h('input', { type: 'text', role: 'combobox', 'aria-label': title, 'aria-expanded': 'true', 'aria-controls': 'results', 'aria-autocomplete': 'list',
    placeholder: pick ? t('Note name, words or #tag') : t('Note name, words, #tag or command'), autocomplete: 'off', spellcheck: 'false', value: start, oninput: () => search() });
  const box = h('dialog', { class: 'palette', 'aria-label': title }, input, list);

  const run = i => { const row = rows[i]; if (!row) return; box.close(); row.run(); };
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
    const commands = pick ? [] : app.commands.filter(c => !c.silent && able(app, c));
    const groups = [];
    if (!q) {
      const recent = (pick ? [app.state.current, ...app.recent()] : app.recent()).map(p => app.file(p)).filter(f => f && (!pick || app.index.notes.has(f.path))).slice(0, 6);
      if (recent.length) groups.push([t('Recent'), recent.map(n => ({ label: n.name, detail: app.index.boards.has(n.path) ? t('board') : n.folder, run: () => (app.index.boards.has(n.path) ? app.openBoard(n.path) : open(n.path)) }))]);
      if (pick) { const rest = notes.filter(n => !recent.includes(n)).sort((a, b) => b.mtime - a.mtime).slice(0, 40); if (rest.length) groups.push([t('Notes'), rest.map(n => ({ label: n.name, detail: n.folder, run: () => open(n.path) }))]); }
      if (commands.length) groups.push([t('Commands'), commands.map(c => ({ label: c.label, detail: c.key || '', run: () => app.run(c.id) }))]);
    } else {
      if (!q.startsWith('#')) {
        const named = notes.map(n => ({ n, ...called(q, n) })).filter(x => x.score >= 0).sort((a, b) => a.score - b.score || a.n.name.localeCompare(b.n.name)).slice(0, 8);
        if (named.length) groups.push([t('Notes'), named.map(({ n, alias }) => ({ label: n.name, detail: alias ? t`also called ${alias}` : n.folder, run: () => open(n.path) }))]);
        const laid = boards.map(n => ({ n, s: fuzzy(q, n.name) })).filter(x => x.s >= 0).sort((a, b) => a.s - b.s).slice(0, 4);
        if (laid.length) groups.push([t('Boards'), laid.map(({ n }) => ({ label: n.name, detail: n.folder, run: () => app.openBoard(n.path) }))]);
        const able = commands.map(c => ({ c, s: fuzzy(q, c.label) })).filter(x => x.s >= 0 && x.s < 20).sort((a, b) => a.s - b.s).slice(0, 4);
        if (able.length) groups.push([t('Commands'), able.map(({ c }) => ({ label: c.label, detail: c.key || '', run: () => app.run(c.id) }))]);
      }
      const text = q.length > 1 ? app.index.search(q, 20) : [];
      if (text.length) groups.push([q.startsWith('#') ? t('Notes with this tag') : t('In the text'), text.map(x => ({ label: x.name, sub: x.text, run: () => open(x.path, { line: x.line }) }))]);
      const name = cleanName(q);
      if (name && !q.startsWith('#') && !app.index.resolve(name)) groups.push([t('Create'), [{ label: t`New note "${name}"`, run: async () => { if (!pick) { app.createNote(name); return; } const path = await app.addFile(name); if (path) pick(path); } }]]);
    }
    rows = groups.flatMap(g => g[1]);
    let k = 0;
    list.replaceChildren(...(rows.length ? groups.map(([title, items]) => h('div', { role: 'group', 'aria-label': title }, h('p', { class: 'group', 'aria-hidden': 'true', text: title }),
      items.map(r => { const i = k++; return h('div', { role: 'option', id: `r${i}`, 'aria-selected': 'false', onclick: () => run(i), onmousemove: () => { if (picked !== i) mark(i); } },
        h('span', { class: 'result-name', text: r.label }), r.detail && h('small', { text: r.detail }), r.sub && h('span', { class: 'result-text', text: r.sub })); })))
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
