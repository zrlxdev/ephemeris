// The small windows that ask something before a file is created, moved or put somewhere, and the menu of a file.
import { $, h, form, toast } from './ui.js';
import { call } from './bridge.js';
import { baseName, cleanName, folderOf, isBoard, joinPath } from './vault-index.js';
import { boardText, freeSpot, newId, parseBoard, NOTE } from './board.js';
import { versionsDialog } from './versions.js';
import { known, t } from './words.js';

const ready = () => !$('#app').hidden;

export function newFolder(app, parent = '') {
  if (!ready()) return;
  form(parent ? t`New folder in ${parent}` : t('New folder'), [{ name: 'name', label: t('Folder name'), required: true }], t('Create folder'), async ({ name }) => {
    const clean = cleanName(name);
    if (!clean) throw new Error(t('This name cannot be used.'));
    await call('folder.create', { path: joinPath(parent, clean) });
    await app.scan();
  });
}

export function newBoard(app) {
  if (!ready()) return;
  form(t('New board'), [{ name: 'name', label: t('Name'), value: app.freeBoard(t('Board')), required: true }], t('Create board'), async ({ name }) => {
    if (!cleanName(name)) throw new Error(t('This name cannot be used.'));
    if (!(await app.createBoard(name))) throw new Error(t('The board was not created.'));
  });
}

export function renameDialog(app, path) {
  const board = isBoard(path);
  form(board ? t('Rename board') : t('Rename note'), [{ name: 'name', label: t('Name'), value: baseName(path), required: true, hint: board ? '' : t('Links to this note are updated.') }], t('Rename'), async ({ name }) => {
    if (!(await app.rename(path, name)) && cleanName(name) !== baseName(path)) throw new Error(board ? t('The board was not renamed.') : t('The note was not renamed.'));
  });
}

export function moveDialog(app, path) {
  const folders = [...app.folders].sort((a, b) => a.localeCompare(b)).map(f => ({ value: f, label: f.split('/').join(' / ') }));
  form(t`Move "${baseName(path)}"`, [{ name: 'folder', label: t('Folder'), type: 'select', value: folderOf(path), options: [{ value: '', label: t`${app.vaultName} (top level)` }, ...folders] }], t('Move'), async ({ folder }) => {
    if (!(await app.move(path, folder))) throw new Error(t('The file was not moved.'));
  });
}

export function statusDialog(app, path, key = 'status') {
  const note = app.index.notes.get(path), used = app.index.properties().find(p => p.name === key)?.values || [];
  const { inputs } = form(key === 'status' ? t`Status of "${note.name}"` : t`${known(key)} of "${note.name}"`, [{ name: 'value', label: key === 'status' ? t('Status') : known(key), value: typeof note.meta.data[key] === 'string' ? note.meta.data[key] : '', hint: t('Written at the top of the note. Leave it empty to remove it.') }], t('Save'), ({ value }) => app.setProperty(path, key, value));
  const words = [...new Set([...used, ...(key === 'status' ? [t('To do'), t('Doing'), t('Done')] : [])])];
  inputs.value.closest('.field').append(h('div', { class: 'choices', role: 'group', 'aria-label': t('Choices') }, words.map(w => h('button', { type: 'button', text: w, onclick: () => { inputs.value.value = w; inputs.value.focus(); } }))));
}

// Puts a note on a board from anywhere. The card points at the note, nothing is copied.
export function boardDialog(app, path) {
  const boards = [...app.index.boards.values()].filter(b => !b.broken).sort((a, b) => b.mtime - a.mtime), name = baseName(path);
  const card = spot => ({ id: newId(), type: 'file', file: path, ...spot });
  const { inputs } = form(t`Add "${name}" to a board`, [
    { name: 'board', label: t('Board'), type: 'select', value: boards[0]?.path || '', options: [...boards.map(b => ({ value: b.path, label: b.name })), { value: '', label: t('A new board') }] },
    { name: 'name', label: t('Name of the new board'), value: app.freeBoard(name) },
  ], t('Add to board'), async v => {
    if (!v.board) { if (!(await app.createBoard(v.name || name, [card({ x: 0, y: 0, width: NOTE[0], height: NOTE[1] })]))) throw new Error(t('The board was not created.')); return; }
    const board = parseBoard(app.index.boards.get(v.board).content), last = board.nodes.at(-1);
    board.nodes.push(card(last ? freeSpot(board.nodes, last.x + last.width / 2, last.y + last.height / 2, NOTE) : { x: 0, y: 0, width: NOTE[0], height: NOTE[1] }));
    app.editBoard(v.board, boardText(board));
    app.openBoard(v.board);
    app.boards.pick([board.nodes.at(-1).id]);
  });
  const sync = () => { inputs.name.closest('.field').hidden = !!inputs.board.value; };
  inputs.board.addEventListener('change', sync);
  sync();
}

// A section of the side bar made by the user. Without `path` the new section starts empty.
export function sectionDialog(app, path = null) {
  const { sidebar } = app, own = sidebar.lists();
  const { inputs } = form(path ? t`Put "${baseName(path)}" in a section` : t('New section'), [
    path && { name: 'section', label: t('Section'), type: 'select', value: own[0].id, options: [...own.map(s => ({ value: s.id, label: s.name })), { value: '', label: t('A new section') }] },
    { name: 'name', label: path ? t('Name of the new section') : t('Name'), hint: t('A section of the side bar. The files stay where they are.') },
  ].filter(Boolean), path ? t('Put in the section') : t('Create section'), ({ section, name }) => {
    if (section) { sidebar.add(section, path); return; }
    if (!name) throw new Error(t`${t('Name')} is empty.`);
    sidebar.create(name, path ? [path] : []);
  });
  if (!path) return;
  const sync = () => { inputs.name.closest('.field').hidden = !!inputs.section.value; };
  inputs.section.addEventListener('change', sync);
  sync();
}

async function copyLink(app, path) {
  try { await navigator.clipboard.writeText(`[[${app.index.linkText(path)}]]`); toast(t('Link copied.')); } catch { toast(t('The link could not be copied.'), 'bad'); }
}

// What can be done with a note or a board, the same list everywhere. Shortcuts are shown for the open note, the one they act on.
export function fileActions(app, path) {
  const board = isBoard(path), keys = id => (path === app.subject ? app.commands.find(c => c.id === id)?.key : null);
  return [
    { label: app.sidebar.starred(path) ? t('Remove from favourites') : t('Add to favourites'), keys: keys('note.star'), run: () => app.sidebar.star(path) },
    { label: t('Put in a section...'), run: () => sectionDialog(app, path) },
    '-',
    !board && { label: t('Explore around it'), keys: keys('note.around'), run: () => app.explore(path) },
    !board && { label: t('Add to a board...'), run: () => boardDialog(app, path) },
    !board && { label: t('Set status...'), run: () => statusDialog(app, path) },
    !board && { label: t('Copy link text'), run: () => copyLink(app, path) },
    '-',
    { label: t('Rename...'), keys: board ? null : keys('note.rename'), run: () => renameDialog(app, path) },
    { label: t('Move to a folder...'), keys: board ? null : keys('note.move'), run: () => moveDialog(app, path) },
    { label: t('Previous versions...'), run: () => versionsDialog(app, path) },
    { label: t('Show in Finder'), run: () => app.ask('vault.reveal', { path }) },
    '-',
    { label: app.archived(path) ? t('Take out of the archive') : t('Move to the archive'), run: () => app.archive(path) },
    { label: t('Move to Trash'), keys: board ? null : keys('note.trash'), run: () => app.trash(path) },
  ].filter(Boolean);
}
