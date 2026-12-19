// Clicks through the side bar, the archive, the tasks, the previous versions, the panels and the labels, with the stand-in data.
// In the browser console at /web/index.html?access=granted :  (await import('/dev/side-test.js')).run()
import { steady } from './click-test.js';
const wait = ms => new Promise(r => setTimeout(r, ms));
const $ = (s, r = document) => r.querySelector(s), all = (s, r = document) => [...r.querySelectorAll(s)];

export async function run() {
  await steady();
  const out = [], { app } = window, { files, own, copies } = window.mock, { sidebar } = app;
  const check = (name, ok, got = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` [${JSON.stringify(got)}]`}`);
  const step = async (name, fn) => { try { await fn(); } catch (e) { out.push(`FAIL ${name} threw ${e.message} after "${out.at(-1)}"`); all('dialog[open]').forEach(d => d.close()); $('.menu')?.remove(); } };
  const click = async (el, ms = 60) => { if (!el) throw new Error('missing element'); el.focus?.(); el.click(); await wait(ms); };
  const byText = (s, text, r) => all(s, r).find(e => e.textContent.trim().startsWith(text));
  const dlg = () => all('dialog[open]').at(-1), fill = (el, v) => { el.value = v; for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true })); };
  const key = async (k, more = {}) => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more })); await wait(40); };
  const rows = (section, kind = 'file') => all(`#tree [data-in="${section}"].${kind}`).map(b => b.dataset.path);
  const more = el => $('.row-more', el.closest('.row')), choose = async (el, label) => { await click(more(el)); await click(byText('.menu button', label), 150); };
  const drop = async (from, to, low = false) => {
    const data = new DataTransfer(), r = to.getBoundingClientRect(), at = { bubbles: true, cancelable: true, dataTransfer: data, clientX: r.left + 20, clientY: low ? r.bottom - 3 : r.top + 3 };
    from.dispatchEvent(new DragEvent('dragstart', at)); to.dispatchEvent(new DragEvent('dragover', at)); const mark = to.closest('.row').className; to.dispatchEvent(new DragEvent('drop', at)); dispatchEvent(new DragEvent('dragend')); await wait(200); return mark;
  };
  const garden = 'Projects/Garden redesign.md', budget = 'Projects/Budget.md', plants = 'Projects/Plant list.md', board = 'Boards/Garden ideas.canvas';
  app.openNote(garden); await wait(150);

  await step('pages', async () => {
    check('four pages at the top', all('#tree .go').map(b => b.dataset.go).join() === 'home,today,tasks,boards', all('#tree .go').map(b => b.dataset.go));
    await click($('#tree [data-go=home]')); check('home opens the home page', app.state.view === 'home' && $('#tree [data-go=home]').getAttribute('aria-current') === 'page', app.state.view);
    await click(byText('#view-home button', 'Open the home note')); check('and its button the note at the centre', app.state.current === 'Welcome.md' && app.state.view === 'notes', app.state.current);
    await click($('#tree [data-go=boards]')); check('boards opens the list of boards', app.state.view === 'boards' && !app.state.board && !!$('#tree [data-go=boards][aria-current]'));
    await click($('#tree [data-go=today]'), 250); check("today opens today's note", /^Daily\//.test(app.state.current) && app.state.view === 'notes', app.state.current);
    app.openNote(garden); await wait(60);
  });
  await step('favourites', async () => {
    check('favourites start empty and say how to fill them', rows('fav').length === 0 && !!byText('#tree .hint', 'Drag a note here'));
    app.run('note.star'); await wait(60); check('the open note becomes a favourite', rows('fav').join() === garden && JSON.parse(own.sidebar).sections[0].items[0] === garden);
    await choose($(`#tree [data-in=files][data-path="${budget}"]`), 'Add to favourites'); check('from the menu', rows('fav').join() === [garden, budget].join(), rows('fav'));
    const mark = await drop($(`#tree [data-in=files][data-path="${board}"]`), $(`#tree [data-in=fav][data-path="${budget}"]`)); check('a board dropped between two', rows('fav').join() === [garden, board, budget].join() && / before/.test(mark), [rows('fav'), mark]);
    await drop($(`#tree [data-in=fav][data-path="${garden}"]`), $(`#tree [data-in=fav][data-path="${budget}"]`), true); check('order by drag', rows('fav').join() === [board, budget, garden].join(), rows('fav'));
    $(`#tree [data-in=fav][data-path="${garden}"]`).focus(); await key('ArrowUp', { altKey: true }); check('order with the keyboard', rows('fav').join() === [board, garden, budget].join() && document.activeElement.dataset.path === garden, [rows('fav'), document.activeElement.dataset.path]);
    await choose($(`#tree [data-in=fav][data-path="${budget}"]`), 'Remove from favourites'); check('taken off', !rows('fav').includes(budget));
    await app.renameNote(garden, 'Garden plan'); await wait(200); check('a favourite follows a new name', rows('fav').includes('Projects/Garden plan.md') && rows('recent').includes('Projects/Garden plan.md'), rows('fav')); await app.renameNote('Projects/Garden plan.md', 'Garden redesign'); await wait(200);
  });
  await step('recent', async () => {
    app.openNote(budget); app.openNote(plants); await wait(60); check('latest first', rows('recent').slice(0, 2).join() === [plants, budget].join(), rows('recent')); check('kept for this vault', JSON.parse(own.recent)[0] === plants && own.lastNote === plants);
    await choose($('#tree [data-section=recent]'), 'Clear this list'); check('cleared', rows('recent').length === 0 && !!byText('#tree .hint', 'Files you open'));
  });
  await step('sections', async () => {
    // Collections start closed while there is none, so that the files below stay on screen.
    check('collections start closed', sidebar.shut.has('collections') && !!$('#tree [data-section=collections]'));
    await click($('#vault-menu')); await click(byText('.menu button', 'New section')); await click($('button.primary', dlg())); check('a section needs a name', $('.error', dlg()).textContent === 'Name is empty.', $('.error', dlg())?.textContent);
    fill($('#f-name'), 'Reading'); await click($('button.primary', dlg()), 120); const id = sidebar.lists().find(s => s.name === 'Reading')?.id; check('new section', !!id && !!byText('#tree .section', 'Reading'));
    await choose($(`#tree [data-in=files][data-path="${plants}"]`), 'Put in a section'); fill($('#f-section'), id); await click($('button.primary', dlg()), 120); check('a note put in it', rows(id).join() === plants, rows(id));
    const before = all('#tree .section').map(b => b.dataset.section); await drop($(`#tree [data-section=${id}]`), $('#tree [data-section=files]'), true); check('sections change places', all('#tree .section').map(b => b.dataset.section).indexOf(id) > before.indexOf(id), all('#tree .section').map(b => b.dataset.section));
    await choose($(`#tree [data-section=${id}]`), 'Rename'); fill($('#f-name'), 'To read'); await click($('button.primary', dlg()), 120); check('section renamed', !!byText('#tree .section', 'To read'));
    await click($(`#tree [data-section=${id}]`)); check('section closed', rows(id).length === 0 && $(`#tree [data-section=${id}]`).getAttribute('aria-expanded') === 'false'); await click($(`#tree [data-section=${id}]`));
    await choose($(`#tree [data-section=${id}]`), 'Remove the section'); check('asks before removing', dlg()?.textContent.includes('Its files stay')); await click($('button.primary', dlg()), 120); check('section removed, file kept', !sidebar.lists().some(s => s.id === id) && files.has(plants));
    await drop($('#tree [data-go=boards]'), $('#tree [data-go=home]')); check('pages change places', all('#tree .go').map(b => b.dataset.go).join() === 'boards,home,today,tasks', all('#tree .go').map(b => b.dataset.go)); check('first page cannot go up', sidebar.go[0] === 'boards');
    await click(more($('#tree [data-go=boards]'))); check('and its menu says so', byText('.menu button', 'Move up').disabled && !byText('.menu button', 'Move down').disabled); $('.menu').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(30);
  });
  await step('collections', async () => {
    await click($('#tree [data-section=collections]'));
    check('and open with a click', !sidebar.shut.has('collections'));
    check('collections say how to fill them', !!byText('#tree .hint', 'Searches you keep'));
    await choose($('#tree [data-section=collections]'), 'New collection'); await click($('button.primary', dlg())); check('a collection needs a name', $('.error', dlg()).textContent === 'Name is empty.', $('.error', dlg())?.textContent);
    fill($('#f-name'), 'Planning'); fill($('#f-query'), 'status:planning'); await click($('button.primary', dlg()), 150);
    const row = () => $('#tree [data-collection]');
    check('a collection is listed with its count', $('span', row())?.textContent === 'Planning' && $('.badge', row()).textContent === '1' && $('.badge', row()).getAttribute('aria-label') === '1 note', row()?.textContent);
    check('and opened in the library', app.state.view === 'library' && app.library.title.textContent === 'Planning' && all('#view-library .lib-name strong').map(x => x.textContent).join() === 'Garden redesign' && row().getAttribute('aria-current') === 'page');
    await choose(row(), 'Change'); fill($('#f-query'), '#home'); await click($('button.primary', dlg()), 150); check('changed, and counted again', row().querySelector('.badge').textContent === '2', row()?.textContent);
    app.openLibrary({ text: 'lavender' }); await wait(80);
    check('a search can be kept from the library', !app.library.keepButton.hidden && app.library.changeButton.hidden);
    await click(app.library.keepButton); check('with the words already written', $('#f-query').value === 'lavender'); fill($('#f-name'), 'Herbs'); await click($('button.primary', dlg()), 150);
    check('and is then the collection on screen', app.library.title.textContent === 'Herbs' && app.library.keepButton.hidden && !app.library.changeButton.hidden && all('#tree [data-collection]').length === 2);
    app.library.search.value = 'lavender thyme'; app.library.search.dispatchEvent(new Event('input', { bubbles: true })); await wait(80);
    check('a changed search is no longer the collection', app.library.title.textContent === 'Library' && !app.library.keepButton.hidden);
    for (const id of app.collections.list().map(c => c.id)) { await choose($(`#tree [data-collection=${id}]`), 'Remove the collection'); check('asks before removing a collection', dlg()?.textContent.includes('Its notes stay')); await click($('button.primary', dlg()), 120); }
    check('removed, notes kept', !all('#tree [data-collection]').length && files.has('Projects/Garden redesign.md') && !!byText('#tree .hint', 'Searches you keep'));
    await click($('#tree [data-section=collections]'));
    app.openNote(garden); await wait(60);
  });
  await step('keyboard', async () => {
    const one = () => all('#tree button').filter(b => b.tabIndex === 0 && !b.matches('.row-more')); $('#tree [data-go=boards]').focus(); check('one row takes Tab', one().length === 1, one().length);
    await key('ArrowDown'); check('down', document.activeElement.dataset.go === 'home'); await key('End'); check('end', document.activeElement.closest('.row') === all('#tree .row').findLast(r => !r.matches('.hint')), document.activeElement.outerHTML.slice(0, 90)); await key('Home'); check('home', document.activeElement.dataset.go === 'boards');
    const folder = $('#tree [data-in=files].folder[data-path=Projects]'); folder.focus(); await key('ArrowLeft'); check('left closes a folder', !rows('files').includes(budget)); await key('ArrowRight'); check('right opens it', rows('files').includes(budget) && document.activeElement.dataset.path === 'Projects');
    await key('ArrowRight'); check('right goes in', document.activeElement.dataset.path === budget, document.activeElement.dataset.path); await key('ArrowLeft'); check('left goes back to the folder', document.activeElement.dataset.path === 'Projects'); await key('g'); check('a letter goes to a name', document.activeElement.textContent.startsWith('G'), document.activeElement.textContent);
    const item = $(`#tree [data-in=files][data-path="${budget}"]`); check('rows say their place', item.getAttribute('role') === 'treeitem' && item.getAttribute('aria-level') === '3' && +item.getAttribute('aria-setsize') === 3 && +item.getAttribute('aria-posinset') === 1, [item.getAttribute('aria-level'), item.getAttribute('aria-setsize'), item.getAttribute('aria-posinset')]);
  });
  await step('moving', async () => {
    await drop($(`#tree [data-in=files][data-path="${plants}"]`), $('#tree .folder[data-path=Guide]')); check('a note dropped on a folder moves', files.has('Guide/Plant list.md') && !files.has(plants)); await drop($('#tree [data-in=files][data-path="Guide/Plant list.md"]'), $('#tree .folder[data-path=Projects]')); check('and back', files.has(plants));
    await drop($(`#tree [data-in=files][data-path="${plants}"]`), $('#tree [data-section=files]')); check('dropped on Files goes to the top', files.has('Plant list.md')); await app.move('Plant list.md', 'Projects'); await wait(150);
  });
  await step('tasks', async () => {
    app.setMode('read', false); await click($('#tree [data-go=tasks]'), 150); const total = [...app.index.notes.values()].reduce((n, x) => n + x.meta.todo, 0);
    check('tasks of every note', all('.lib-tasks input').length === total && $('#tree [data-go=tasks] .badge').textContent === String(total), [all('.lib-tasks input').length, total]); check('marked in the side bar', $('#tree [data-go=tasks]').getAttribute('aria-current') === 'page');
    const box = () => byText('.lib-tasks label', 'Order seeds').querySelector('input'); await click(box(), 700); check('ticked in the file', files.get(garden).content.includes('- [x] Order seeds')); check('and still there, struck through', box().checked && byText('.lib-tasks label', 'Order seeds').matches('.done')); check('counted', $('#tree [data-go=tasks] .badge').textContent === String(total - 1), $('#tree [data-go=tasks] .badge').textContent);
    await click(box(), 700); check('taken back', files.get(garden).content.includes('- [ ] Order seeds')); fill($('#lib-folder'), 'Daily'); await wait(60); check('filters apply', !byText('.lib-tasks label', 'Order seeds')); await click(byText('.lib-body button', 'Show every task'), 60); check('and can be cleared', !!byText('.lib-tasks label', 'Order seeds'));
    await click($('.lib-tasks li .mini'), 120); check('opens the note at the task', app.state.view === 'notes'); app.openLibrary({ folder: 'Projects' }); await wait(60); check('the library shows notes again', app.library.settings.mode === 'list' && $('#lib-folder').value === 'Projects');
  });
  await step('archive', async () => {
    app.openNote(budget); const stars = app.map.nodes.length; await choose($(`#tree [data-in=files][data-path="${budget}"]`), 'Move to the archive'); const gone = `Archive/${budget}`; check('moved with its folder', files.has(gone) && !files.has(budget) && app.state.current === gone, [...files.keys()].filter(p => p.includes('Budget')));
    check('out of the files', !rows('files').some(p => p.includes('Budget')) && !rows('files', 'folder').includes('Archive')); check('counted beside Archive', $('#tree [data-section=archive] .badge')?.textContent === '1'); check('links still lead to it', app.index.resolve('Budget') === gone);
    await click($('#tree [data-section=archive]')); check('listed in the archive', rows('archive').length === 1 || (await (async () => { $('#tree').scrollTop = 9999; await wait(80); return rows('archive').length === 1; })()), rows('archive'));
    app.show('library'); await wait(60); app.library.only({}); app.library.render(); check('not in the library', !byText('.lib-name', 'Budget')); app.show('map'); await wait(200); check('not in the galaxy', !app.map.nodes.some(n => n.id === gone), [stars, app.map.nodes.length]);
    app.panels.set('side', true); app.details.render(); await wait(60); const box = all('.map-tools .check').find(l => l.textContent.includes('archived')); await click($('input', box), 100); check('unless it is asked for', app.map.nodes.some(n => n.id === gone)); await click($('input', box), 60); app.panels.set('side', false);
    app.openNote(gone); await wait(60); app.run('note.archive'); await wait(300); check('back where it was', files.has(budget) && !files.has(gone), [...files.keys()].filter(p => p.includes('Budget')));
  });
  await step('previous versions', async () => {
    app.openNote(plants); app.setMode('read', false); const first = files.get(plants).content; copies.delete(plants); window.mock.put('x.md', ''); files.delete('x.md'); app.run('note.versions'); await wait(150); check('says when there is none, or lists them', !!dlg() && /no earlier version|Today/.test(dlg().textContent), dlg()?.textContent.slice(0, 80)); dlg().close();
    await app.ask('versions.keep', { path: plants, content: `${first}\nAn old line\n`, reason: 'edit' }); app.run('note.versions'); await wait(200); const d = dlg();
    check('lists the moments', all('.version-list button', d).length === 1 && all('.version-list button', d)[0].textContent.startsWith('Today'), d.textContent.slice(0, 120)); check('shows what comes back', $('ins', d)?.textContent.includes('An old line'), $('.version-view', d)?.textContent); check('and counts it', /brings back \d/.test($('.version-say', d).textContent), $('.version-say', d).textContent);
    await click(byText('button', 'Restore this version', d), 900); check('restored', files.get(plants).content.includes('An old line') && !dlg(), dlg()?.textContent.slice(0, 200)); check('the text it replaced is kept', copies.get(plants)[0].reason === 'restore' && copies.get(plants)[0].content === first, copies.get(plants)?.map(c => c.reason));
    app.openBoard(board); await wait(100); await app.ask('versions.keep', { path: board, content: files.get(board).content.replace('**Ask** about delivery', 'Ask about the price'), reason: 'edit' }); app.run('note.versions'); await wait(200); check('a board is compared by its cards', /Ask about the price/.test($('ins', dlg())?.textContent) && /Ask about delivery/.test($('del', dlg())?.textContent), $('.version-view', dlg())?.textContent); check('a board without its braces', !$('.version-view', dlg()).textContent.includes('{')); dlg().close();
  });
  await step('conflict', async () => {
    app.openNote(plants); await wait(60); copies.delete(plants); const clash = async () => { window.mock.put(plants, 'Written elsewhere\n'); const n = app.index.notes.get(plants); app.edit(plants, `${n.content}Mine\n`); await app.write(plants); await wait(60); };
    await clash(); check('a conflict is shown', !$('#view-notes .banner').hidden, app.index.notes.get(plants).conflict); await click(byText('#view-notes .banner button', 'Use the other one'), 200); check('the other one', app.index.notes.get(plants).content === 'Written elsewhere\n'); check('mine is kept', copies.get(plants)?.[0].reason === 'conflict' && copies.get(plants)[0].content.endsWith('Mine\n'), copies.get(plants));
    await clash(); window.mock.full = true; await click(byText('#view-notes .banner button', 'Keep mine'), 200); check('nothing is chosen when the copy fails', !!app.index.notes.get(plants).conflict); window.mock.full = false; await click(byText('#view-notes .banner button', 'Keep mine'), 300); check('then mine, with the other kept', files.get(plants).content.endsWith('Mine\n') && copies.get(plants)[0].content === 'Written elsewhere\n', copies.get(plants)?.map(c => c.content));
    window.mock.noCopy = true; $('#toast').textContent = ''; app.edit(plants, 'Again\n'); await app.write(plants); check('a missing copy is said', $('#toast').textContent.includes('without a copy') && files.get(plants).content === 'Again\n', $('#toast').textContent); window.mock.noCopy = false;
  });
  await step('widths', async () => {
    app.show('notes'); await wait(60); const edge = $('#files .edge'), w = () => $('#files').offsetWidth; const was = w(), at = edge.getBoundingClientRect(), o = { bubbles: true, cancelable: true, button: 0, clientY: 300 };
    edge.dispatchEvent(new PointerEvent('pointerdown', { ...o, clientX: at.left })); dispatchEvent(new PointerEvent('pointermove', { ...o, clientX: at.left + 60 })); dispatchEvent(new PointerEvent('pointerup', o)); await wait(40); check('drag makes it wider', w() === was + 60, [was, w()]); check('and is kept', JSON.parse(app.prefs.widths).files === was + 60, app.prefs.widths);
    edge.focus(); await key('ArrowLeft'); check('arrow keys', w() === was + 44, w()); check('says its width', edge.getAttribute('aria-valuenow') === String(w())); await key('Home'); check('narrowest', w() === 210, w()); edge.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); check('double click gives the usual width', w() === 254, w());
    const side = $('#side .edge'); side.focus(); await key('ArrowLeft'); check('the other panel grows the other way', $('#side').offsetWidth === 316, $('#side').offsetWidth); await key('Enter'); check('usual width', $('#side').offsetWidth === 300);
  });
  await step('labels', async () => {
    const back = $('#toggle-files'); back.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); await wait(600); const tip = $('.tip'); check('a label appears', tip?.textContent === 'Files panel', tip?.textContent); const r = tip.getBoundingClientRect(); check('inside the window', r.left >= 0 && r.right <= innerWidth && r.top >= 0);
    $('#go-back').dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); await wait(30); check('with its shortcut', /⌘/.test($('.tip kbd')?.textContent || ''), $('.tip')?.textContent); document.body.dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); await wait(30); check('and goes away', !$('.tip')); check('no system label is left', !$('[title]'), $('[title]')?.outerHTML.slice(0, 90));
  });
  await step('menus', async () => {
    await click($('.note-tools .icon')); const lines = all('.menu [role=separator]'); check('groups in the menu', lines.length === 3, lines.length); check('shortcuts in the menu', byText('.menu button', 'Rename').textContent.includes('⌘R')); await key('End'); check('End', document.activeElement.textContent.startsWith('Move to Trash')); await key('Escape'); check('menu closed', !$('.menu'));
    await click($('#vault-menu')); await click(byText('.menu button', 'Go to "Work"'), 300); check('another vault', $('#vault-name').textContent === 'Work' && app.vaultPath === '~/Work');
  });
  const unnamed = all('button, input, select, textarea, [role=separator][tabindex]').filter(e => !e.hidden && !(e.getAttribute('aria-label') || e.textContent.trim() || e.labels?.length)); check('every control has a name', !unnamed.length, unnamed.map(c => c.outerHTML.slice(0, 80)));
  return out;
}
