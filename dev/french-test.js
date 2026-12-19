// Walks through every screen in French and reports words left in English, missing sentences and text that is cut off.
// In the browser console at /web/index.html?access=granted&lang=fr :  (await import('/dev/french-test.js')).run()
import { steady } from './click-test.js';
import { FR } from '/web/js/fr.js';
import { current, missing } from '/web/js/words.js';
import { fileActions } from '/web/js/file-dialogs.js';
import { startPage } from '/web/js/start-page.js';
const wait = ms => new Promise(r => setTimeout(r, ms));
const all = (s, r = document) => [...r.querySelectorAll(s)];
// English sentences whose French is different, with their holes as "anything".
const english = Object.keys(FR).filter(k => !'#='.includes(k[0]) && FR[k] !== k).map(k => new RegExp(`^${k.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\\?\{\d\\?\}/g, '.+')}$`));
// Sentences made only of holes and signs match anything.
const sure = english.filter(r => /[A-Za-z]{2,}/.test(r.source.replace(/\.\+/g, '')));
const SMALL = /\b(the|this|that|with|your|from|note is|and|notes? linked|links?|today|open|show|hide|write|edited|cards?|boards?|calendars?|folder|untitled|done|doing)\b/i;

export async function run() {
  const stood = await steady(), { app } = window, left = new Map(), cut = new Map(), seen = new Set();
  // Names and texts that come from the sample notes, calendars and events, in English on purpose.
  const own = text => [...app.index.notes.values(), ...app.index.boards.values()].some(n => text.includes(n.name)) || window.mock.events.some(e => text.includes(e.title)) || /Switch to English|^(Work|Family|Holidays|Projects|Daily|Guide|home|planning|iCloud|Google|My vault|Supplier|Before spring|needs|example\.com|Boards$)/.test(text) || /^(Actions pour Boards|The disk is full\.)$/.test(text); // A folder name, and the stand-in's error that macOS gives in the user's language.
  const scan = place => {
    const texts = [];
    for (const el of all('body *')) {
      if (el.closest('.reader, .editor, .tile-text, .result-text, .card-body, .links span, #tree .file, #tree .folder, svg') || !el.checkVisibility?.()) continue;
      for (const n of el.childNodes) if (n.nodeType === 3 && n.data.trim()) texts.push(n.data.trim());
      for (const a of ['aria-label', 'data-tip', 'placeholder']) if (el.getAttribute(a)) texts.push(el.getAttribute(a));
      if (el.matches('button, label, h1, h2, h3, th, legend, small, .hint, p') && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 1 && getComputedStyle(el).overflow !== 'visible' && !own(el.textContent)) cut.set(`${place}: ${el.textContent.trim().slice(0, 60)}`, [el.scrollWidth, el.clientWidth]);
    }
    for (const text of texts) {
      seen.add(text);
      if (own(text)) continue;
      if (sure.some(r => r.test(text)) || SMALL.test(text)) left.set(text.slice(0, 110), place);
    }
    const page = document.documentElement;
    if (page.scrollWidth > innerWidth + 1) cut.set(`${place}: the page is wider than the window`, [page.scrollWidth, innerWidth]);
    const bar = document.querySelector('.bar'), kids = bar && all('.bar > *:not([hidden])').filter(e => e.offsetWidth).map(e => e.getBoundingClientRect());
    for (let i = 1; kids && i < kids.length; i++) if (kids[i].left < kids[i - 1].right - 1 || kids[i].right > innerWidth) { cut.set(`${place}: the top bar overlaps`, i); break; }
  };
  const close = () => { for (const d of all('dialog[open]').reverse()) d.close(); };
  const garden = 'Projects/Garden redesign.md';
  if (app.map.settings.paused) app.run('galaxy.motion');
  app.show('map'); await wait(400); scan('galaxie'); app.panels.set('side', true); app.details.render(); await wait(200); scan('galaxie, filtres');
  app.explore(garden); await wait(400); scan('autour d\'une note'); app.map.select(app.map.nodes.find(n => n.id === garden)); await wait(200); scan('note choisie'); app.map.select(null); app.map.set({ around: false, centre: null });
  app.map.set({ folder: 'Nulle part' }); await wait(200); scan('galaxie vide'); app.map.clear?.(); app.panels.set('side', false);
  app.openNote(garden); app.setMode('read'); await wait(300); scan('note'); app.setMode('write'); await wait(200); scan('écriture');
  app.openNote('Projects/Plant list.md'); app.setMode('read'); await wait(300); scan('note 2');
  app.state.current = null; app.notes.show(null); await wait(60); scan('aucune note'); app.openNote(garden);
  app.show('calendar'); app.calendar.setMode('week'); await wait(400); scan('semaine'); app.calendar.setMode('month'); await wait(400); scan('mois'); app.calendar.setMode('week');
  app.openBoard(null); await wait(200); scan('tableaux'); app.openBoard('Boards/Garden ideas.canvas'); app.panels.set('side', true); await wait(500); scan('tableau');
  for (const n of app.boards.board.nodes) { app.boards.pick([n.id]); await wait(90); scan(`carte ${n.type}`); }
  app.boards.pick(app.boards.board.nodes.map(n => n.id)); await wait(90); scan('plusieurs cartes'); app.boards.pick([]);
  app.boards.wire = 'e1'; app.boards.paint?.(); await wait(90); scan('liaison'); app.boards.wire = null;
  // Version 1.5: the menus of a board, a shape, the map and the form for a web link.
  const boardMenu = async (x, y, place) => { document.querySelector('#view-boards .stage').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y })); await wait(90); scan(place); document.querySelector('.menu')?.remove(); };
  const middle = id => { const r = document.querySelector(`#view-boards .card[data-id="${id}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  await boardMenu(...middle('t1'), 'menu d\'une carte'); await boardMenu(...middle('n1'), 'menu d\'une note');
  { const r = document.querySelector('#view-boards .stage').getBoundingClientRect(); await boardMenu(r.left + 20, r.bottom - 20, 'menu d\'une place vide'); }
  app.boards.pick(['n1', 'n2', 't1']); await wait(60); all('.picked button').find(b => b.textContent === 'Aligner')?.click(); await wait(90); scan('menu aligner'); document.querySelector('.menu')?.remove();
  app.boards.pick(['t1']); await wait(60); all('.picked button').find(b => b.textContent === 'Forme')?.click(); await wait(90); scan('menu des formes'); document.querySelector('.menu')?.remove();
  all('.board-tools button').find(b => b.textContent === 'Forme, lien, fichier')?.click(); await wait(90); scan('menu ajouter'); document.querySelector('.menu')?.remove();
  app.boards.addLink(); await wait(200); scan('fenêtre lien web'); close(); app.boards.pick([]);
  app.boards.addShape('diamond', [900, 0]); await wait(90); app.boards.finish(); await wait(90); scan('formes'); app.boards.undo();
  for (const mode of ['list', 'cards', 'status', 'tasks']) { app.openLibrary(); document.querySelector(`[data-mode=${mode}]`).click(); await wait(200); scan(`bibliothèque, ${mode}`); }
  app.library.only({ text: 'zzqq' }); app.library.render(); await wait(60); scan('tâches, rien'); app.library.notes(); app.library.render(); await wait(60); scan('bibliothèque, rien'); app.library.only({}); app.library.render();
  // Types and properties: each type, a menu, the windows, and the note page without its panel.
  app.openNote(garden); app.panels.set('side', true); app.details.render(); for (const type of ['project', 'person', 'resource', 'concept', 'recette', '']) { app.setType(garden, type); await wait(120); scan(`type ${type}`); }
  app.setType(garden, 'project'); app.setProperty(garden, 'people', ['[[Sam]]']); app.setProperty(garden, 'due', '2027-01-04'); app.setProperty(garden, 'url', 'https://example.com/a'); await wait(120); scan('propriétés');
  for (const [key, label] of [['status', 'texte'], ['people', 'liste']]) { document.querySelector(`.prop[data-prop=${key}] > .icon`).click(); await wait(60); scan(`menu d'une propriété, ${label}`); document.querySelector('.menu')?.remove(); }
  all('.side-body button').find(b => b.textContent === 'Ajouter une propriété').click(); await wait(120); scan('ajouter une propriété'); document.querySelector('dialog input').click(); await wait(60); scan('propriétés proposées'); close();
  document.querySelector('.prop[data-prop=status] > .icon').click(); await wait(60); all('.menu button').find(b => b.textContent.startsWith('Renommer')).click(); await wait(120); scan('renommer une propriété'); close();
  const kind = document.querySelector('#prop-type'); kind.value = '+'; kind.dispatchEvent(new Event('change')); await wait(120); scan('nouveau type'); close();
  app.panels.set('side', false); await wait(120); scan('propriétés dans la page'); app.openLibrary(); for (const mode of ['list', 'cards']) { document.querySelector(`[data-mode=${mode}]`).click(); await wait(120); scan(`types, ${mode}`); } app.show('map'); app.panels.set('side', true); app.details.render(); await wait(200); scan('galaxie, types');
  app.openNote(garden); app.panels.set('side', true); await wait(200);
  for (const id of ['object.new', 'note.type', 'find', 'shortcuts', 'calendars', 'event.new', 'folder.new', 'board.new', 'note.rename', 'note.move', 'note.board', 'note.status']) { app.run(id); await wait(350); scan(`fenêtre ${id}`); close(); await wait(60); }
  app.run('calendars'); await wait(200); for (const b of all('.setup .switch button')) { b.click(); await wait(60); scan(`réglages, ${b.textContent}`); } document.querySelector('.setup form button[type=submit]').click(); await wait(80); scan('réglages, adresse vide'); close();
  app.run('find'); await wait(200); const q = document.querySelector('.palette input'); for (const v of ['garden', '#home', 'zzqq', 'statut', '> tableau', '']) { q.value = v; q.dispatchEvent(new Event('input')); await wait(60); scan(`recherche ${v}`); } close();
  // Home, collections and tasks by date.
  app.show('home'); await wait(300); scan('accueil');
  app.collections.edit(); await wait(120); scan('nouvelle collection'); document.querySelector('#f-name').value = 'Projets'; document.querySelector('#f-query').value = 'statut:planning'; document.querySelector('dialog[open] form').requestSubmit(); await wait(300); scan('collection');
  app.show('home'); await wait(300); scan('accueil, une collection');
  app.openTasks(); app.library.settings.tasksBy = 'date'; app.library.render(); await wait(120); scan('tâches par date'); all('.by-date li button').find(b => b.textContent === 'Date')?.click(); await wait(120); scan('date d\'une tâche'); close(); app.library.settings.tasksBy = 'note';
  app.openLibrary({ text: 'garden' }); await wait(120); scan('bibliothèque, mots');
  for (const path of [garden, 'Boards/Garden ideas.canvas']) { const items = fileActions(app, path).filter(i => i !== '-').map(i => i.label); for (const l of items) if (sure.some(r => r.test(l))) left.set(l, 'menu'); }
  // The side bar, its menus and what they open.
  const press = async (el, ms = 200) => { el?.click(); await wait(ms); }, more = el => el.closest('.row').querySelector('.row-more'), shut = () => document.querySelector('.menu')?.remove();
  app.openNote(garden); app.panels.set('files', true); app.sidebar.render(); await wait(200); scan('barre latérale');
  for (const s of ['[data-go=tasks]', '[data-section=files]', '[data-section=recent]', '[data-section=fav]', '[data-section=collections]', '[data-collection]', '.folder', '[data-in=files].file']) { const row = document.querySelector(`#tree ${s}`); if (!row) { left.set(`no row ${s}`, 'barre latérale'); continue; } await press(more(row)); scan(`menu ${s}`); shut(); }
  await press(document.querySelector('#vault-menu')); scan('menu du coffre'); shut();
  await press(more(document.querySelector('#tree [data-in=files].file'))); await press(all('.menu button').find(b => b.textContent.startsWith('Mettre dans une section'))); scan('section'); close();
  app.run('section.new'); await wait(200); scan('nouvelle section'); close();
  app.archive('Projects/Budget.md'); await wait(300); scan('archivée'); await press(document.querySelector('#tree [data-section=archive]')); scan('archives'); const put = [...app.index.notes.keys()].find(p => p.endsWith('/Budget.md')); if (!put.startsWith('Archives/')) left.set(put, 'archives'); app.archive(put); await wait(300); scan('sortie des archives');
  app.openNote('Projects/Plant list.md'); await app.ask('versions.keep', { path: 'Projects/Plant list.md', content: 'Une ligne\n', reason: 'edit' }); app.run('note.versions'); await wait(400); scan('versions'); close();
  app.openNote([...app.index.notes.keys()].find(p => p.startsWith('Guide/'))); app.run('note.versions'); await wait(300); scan('aucune version'); close(); app.openNote(garden);
  for (const p of [garden, 'Projects/Budget.md']) { app.trashNote(p); await wait(150); scan('corbeille'); close(); }
  app.trashFolder('Projects'); await wait(150); scan('corbeille, dossier'); close();
  app.days.show((await app.cal.events(app.state.day, new Date(+app.state.day + 86400000)))[0]); await wait(150); scan('événement'); close();
  // The message of the stand-in for the Mac side stays in English.
  window.mock.full = true; app.setProperty('Projects/Budget.md', 'status', 'À faire'); await wait(800); scan('non enregistré');
  const bar = !document.querySelector('#unsaved').hidden && document.querySelector('#unsaved').textContent; window.mock.full = false; document.querySelector('#unsaved .primary')?.click(); await wait(300);
  const saved = document.querySelector('#unsaved').hidden && window.mock.files.get('Projects/Budget.md').content.includes('À faire');
  document.querySelector('#start').hidden = true; startPage(app, 'Le dossier du coffre est introuvable : ~/Notes'); await wait(200); scan('accueil'); document.querySelector('#start').hidden = true; document.querySelector('#start').replaceChildren(); document.querySelector('#app').hidden = false;
  return { language: current(), html: document.documentElement.lang, width: innerWidth, texts: seen.size, missing: [...missing], english: Object.fromEntries(left), cut: Object.fromEntries(cut), bar, saved, stood };
}
