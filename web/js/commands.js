// Everything the app can be asked to do by name: from the Mac menu, the search box, a shortcut or a button.
// `note` commands need an open note, `file` ones an open note or board.
import { $, h, dialog } from './ui.js';
import { setupDialog } from './setup.js';
import { boardDialog, linkDialog, moveDialog, newBoard, newFolder, objectDialog, renameDialog, sectionDialog, statusDialog, typeDialog, unlinkDialog } from './file-dialogs.js';
import { LAYOUTS } from './layouts.js';
import { layoutName } from './galaxy-view.js';
import { versionsDialog } from './versions.js';
import { current, keys, t } from './words.js';
import { isNative } from './bridge.js';
import { tiny } from './panels.js';

export function commandsOf(app) {
  const note = run => () => run(app, app.state.current), file = run => () => run(app, app.subject), galaxy = run => () => { app.show('map'); run(app.map); };
  return [
    { id: 'note.new', label: t('New note'), key: '⌘N', run: () => app.newNote() },
    { id: 'object.new', label: t('New project, person or other type'), key: '⌥⌘N', run: () => objectDialog(app) },
    { id: 'note.today', label: t("Today's note"), key: '⌘D', run: () => app.days.open(new Date()) },
    { id: 'folder.new', label: t('New folder'), key: '⇧⌘N', run: () => newFolder(app) },
    { id: 'board.new', label: t('New board'), key: '⇧⌘B', run: () => newBoard(app) },
    { id: 'event.new', label: t('New event'), key: '⇧⌘E', run: () => app.days.create() },
    { id: 'calendars', label: t('Setup: calendars, holidays, notes'), key: '⌘,', run: () => setupDialog(app) },
    { id: 'view.home', label: t('Show home'), key: '⇧⌘H', run: () => app.show('home') },
    { id: 'go.home', label: t('Open the home note'), run: () => app.openHome() },
    { id: 'go.tasks', label: t('Show open tasks'), run: () => app.openTasks() },
    { id: 'view.notes', label: t('Show notes'), key: '⌘2', run: () => app.show('notes') },
    { id: 'view.map', label: t('Show galaxy'), key: '⌘1', run: () => app.show('map') },
    { id: 'view.calendar', label: t('Show calendar'), key: '⌘3', run: () => app.show('calendar') },
    { id: 'view.boards', label: t('Show boards'), key: '⌘4', run: () => app.show('boards') },
    { id: 'view.library', label: t('Show library: list, cards, status'), key: '⌘5', run: () => app.show('library') },
    // On the board on screen.
    { id: 'board.note', label: t('Board: add a note'), board: true, run: () => app.boards.addNote() },
    { id: 'board.text', label: t('Board: write a card'), board: true, run: () => app.boards.addText() },
    { id: 'board.shape', label: t('Board: add a shape'), board: true, run: () => app.boards.shapes() },
    { id: 'board.link', label: t('Board: add a web link'), board: true, run: () => app.boards.addLink() },
    ...(isNative ? [{ id: 'board.files', label: t('Board: add pictures or files'), board: true, run: () => app.boards.addFiles() }] : []),
    { id: 'board.all', label: t('Board: select every card'), board: true, run: () => app.boards.selectAll() },
    { id: 'board.whole', label: t('Board: show the whole board'), board: true, run: () => app.boards.whole() },
    { id: 'board.map', label: t('Board: show or hide the map'), board: true, wide: true, run: () => app.boards.toggleMap() },
    { id: 'note.around', label: t('Explore around this note'), key: '⇧⌘G', note: true, run: () => app.explore(app.state.current) },
    { id: 'galaxy.info', label: t('Show or hide galaxy info'), key: 'H', run: galaxy(map => map.keep({ info: !map.settings.info })) },
    { id: 'galaxy.motion', label: t('Pause or resume the orbits'), key: t('Space'), run: galaxy(map => map.keep({ paused: !map.settings.paused })) },
    { id: 'galaxy.layout', label: t('Next galaxy layout'), key: 'L', run: galaxy(map => map.nextLayout()) },
    ...LAYOUTS.map(id => ({ id: `galaxy.${id}`, label: t`Galaxy layout: ${layoutName(id)}`, run: galaxy(map => map.keep({ layout: id })) })),
    { id: 'galaxy.settings', label: t('Galaxy settings'), run: galaxy(map => map.settingsPanel()) },
    { id: 'note.link', label: t('Link this note to another note...'), note: true, run: note(linkDialog) },
    { id: 'note.unlink', label: t('Remove a link of this note...'), note: true, run: note(unlinkDialog) },
    { id: 'note.mode', label: t('Switch between read and write'), key: '⌘E', run: () => app.setMode(app.state.mode === 'read' ? 'write' : 'read', true) },
    { id: 'note.star', label: t('Add to or remove from favourites'), key: '⇧⌘D', file: true, run: () => app.sidebar.star(app.subject) },
    { id: 'section.new', label: t('New section in the side bar'), run: () => sectionDialog(app) },
    { id: 'collection.new', label: t('New collection'), run: () => app.collections.edit() },
    { id: 'note.rename', label: t('Rename note'), key: '⌘R', note: true, run: note(renameDialog) },
    { id: 'note.move', label: t('Move note to a folder'), key: '⇧⌘M', note: true, run: note(moveDialog) },
    { id: 'note.board', label: t('Add note to a board'), note: true, run: note(boardDialog) },
    { id: 'note.type', label: t('Set the type of the note'), note: true, run: note(typeDialog) },
    { id: 'note.properties', label: t('Edit the properties of the note'), note: true, run: () => app.showProperties(true) },
    { id: 'note.status', label: t('Set the status of the note'), note: true, run: note(statusDialog) },
    { id: 'note.versions', label: t('Previous versions'), file: true, run: file(versionsDialog) },
    { id: 'note.archive', label: t('Archive, or take out of the archive'), file: true, run: () => app.archive(app.subject) },
    { id: 'note.trash', label: t('Move note to Trash'), key: '⌘⌫', note: true, run: () => app.trashNote(app.state.current) },
    { id: 'panel.files', label: t('Show or hide files'), key: keys('⌘\\'), run: () => app.panels.toggle('files') },
    { id: 'panel.side', label: t('Show or hide details'), key: keys('⌥⌘\\'), run: () => app.panels.toggle('side') },
    { id: 'nav.back', label: t('Back'), key: keys('⌘['), run: () => app.travel(-1) },
    { id: 'nav.forward', label: t('Forward'), key: keys('⌘]'), run: () => app.travel(1) },
    { id: 'vault.open', label: t('Open another vault'), key: '⇧⌘O', run: () => app.pickVault('vault.open') },
    { id: 'vault.create', label: t('Create a vault'), run: () => app.pickVault('vault.create') },
    { id: 'vault.reveal', label: t('Show vault in Finder'), run: () => app.ask('vault.reveal') },
    // Named in the other language, for the person who does not read this one.
    { id: 'language', label: current() === 'fr' ? 'Switch to English' : 'Passer en français', run: () => app.setLanguage(current() === 'fr' ? 'en' : 'fr') },
    { id: 'shortcuts', label: t('Keyboard shortcuts'), key: '⌘/', run: () => shortcuts(app) },
    { id: 'find', label: t('Find'), key: '⌘K', silent: true, run: () => app.find() },
    { id: 'find.commands', label: t('Run a command'), key: '⇧⌘P', silent: true, run: () => app.find('>') },
  ];
}

// Whether a command has what it needs at this moment.
export const able = (app, c) => (!c.note || !!app.note) && (!c.file || !!app.file(app.subject)) && (!c.board || (app.state.view === 'boards' && !!app.boards.board)) && (!c.wide || !tiny.matches);

function shortcuts(app) {
  const more = [[t('In the side bar: go to a row'), t('Arrows, Home, End, a letter')], [t('In the side bar: change the order'), '⌥↑, ⌥↓'], [t('Bold, italic, link while writing'), '⌘B, ⌘I, ⌘L'], [t('Nest a list item'), 'Tab, ⇧Tab']];
  const rows = [...app.commands.filter(c => c.key).map(c => [c.label, c.key]), ...app.boards.keys, ...more];
  dialog(t('Keyboard shortcuts'), h('dl', { class: 'keys' }, rows.map(([a, b]) => h('div', {}, h('dt', { text: a }), h('dd', {}, h('kbd', { text: b }))))));
}

// In the app these keys belong to the Mac menu; in a browser they are handled here.
const BOUND = { k: 'find', n: 'note.new', d: 'note.today', e: 'note.mode', r: 'note.rename', 1: 'view.map', 2: 'view.notes', 3: 'view.calendar', 4: 'view.boards', 5: 'view.library', ',': 'calendars', '/': 'shortcuts', '[': 'nav.back', ']': 'nav.forward', '\\': 'panel.files' };
export function browserKeys(app) {
  addEventListener('keydown', e => {
    if (e.defaultPrevented || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || !BOUND[e.key]) return;
    e.preventDefault();
    app.run(BOUND[e.key]);
  });
}

// The buttons of the top bar that do the same as a command.
export function barButtons(app) {
  for (const [id, command] of [['#go-back', 'nav.back'], ['#go-forward', 'nav.forward'], ['#find', 'find'], ['#new-note', 'note.new'], ['#toggle-files', 'panel.files'], ['#toggle-side', 'panel.side'], ['#link-calendars', 'calendars']]) $(id).addEventListener('click', () => app.run(command));
}
