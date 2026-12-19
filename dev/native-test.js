// Runs inside the real app (build.sh --dev). See tests/native.sh
const out = [], wait = ms => new Promise(r => setTimeout(r, ms));
const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
const call = (action, args = {}) => window.webkit.messageHandlers.ephemeris.postMessage({ action, args });
const check = (name, ok, got = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` [${JSON.stringify(got)}]`}`);
const refuses = async (name, action, args, words) => { try { const r = await call(action, args); check(name, false, r); } catch (e) { check(name, String(e.message ?? e).includes(words), String(e.message ?? e)); } };
const file = async path => (await call('vault.scan', { known: '{}' })).notes.find(n => n.path === path)?.content;
// A covered window draws no frames, so nothing here may wait for one without a limit.
const frame = () => Promise.race([new Promise(requestAnimationFrame), wait(250)]);
const body = async () => { try {
  check('vault loaded', $('#vault-name').textContent === 'Test vault', $('#vault-name').textContent);
  check('opens on the galaxy', !$('#view-map').hidden && all('.sky-legend button').length === 2, all('.sky-legend button').length);
  check('webgl sky', !!$('#view-map .sky').getContext('webgl'));
  check('setup is offered on the first start', !!$('dialog[open] .setup')); $('.dialog-head button').click();
  window.ephemeris.receive('command', 'view.notes'); await wait(200);
  // The tree draws only the rows on screen; the note is brought into view as a scroll would.
  window.app.sidebar.tree.reveal('files:Work/Long.md'); all('#tree .file').find(b => b.textContent === 'Long').click(); await wait(200);
  all('.note-tools button').find(b => b.textContent === 'Write').click(); await wait(200);
  const t = $('.sheet textarea'), p = $('.sheet pre');
  for (const width of [900, 640, 1320]) { const s = $('.sheet'); s.style.width = `${width / 2}px`; await wait(60); check(`text and colours line up at ${width / 2}px`, Math.abs(t.scrollHeight - p.offsetHeight) <= 1, [t.scrollHeight, p.offsetHeight]); }
  $('.sheet').style.width = '';
  t.focus(); t.setSelectionRange(0, 0); document.execCommand('insertText', false, 'Typed. '); await wait(900);
  check('typing reaches the disk', (await file('Work/Long.md')).startsWith('Typed. '));
  document.execCommand('undo'); await wait(900); check('undo', !(await file('Work/Long.md')).startsWith('Typed. '));

  // The text before the first change was kept. The next copies wait: one at most in five minutes.
  const copies = path => call('versions.list', { path }), long = await copies('Work/Long.md');
  check('the earlier text is kept', long.length === 1 && long[0].reason === 'edit' && (await call('versions.read', { path: 'Work/Long.md', id: long[0].id })).startsWith('# Title'), long);
  check('with the moment it was written', Math.abs(Date.now() - long[0]?.time) < 600000 && long[0]?.time < Date.now() - 900, long[0]);
  const all1 = await call('vault.scan', { known: '{}' }), seen = Object.fromEntries([...all1.notes, ...all1.boards].map(n => [n.path, n.mtime])), quiet = await call('vault.scan', { known: JSON.stringify({ ...seen, 'Work/Left.md': 5 }) });
  check('a second reading brings only what changed', quiet.notes.length === 0 && quiet.gone.join() === 'Work/Left.md' && quiet.folders.length === all1.folders.length, [quiet.notes.length, quiet.gone]);

  const title = $('input.title'); title.value = 'long'; title.dispatchEvent(new Event('change')); await wait(900);
  check('rename, letter case only', (await file('Work/long.md')) !== undefined && all('#tree .file').some(b => b.textContent === 'long'));
  title.value = 'Résumé long'; title.dispatchEvent(new Event('change')); await wait(1000);
  check('its earlier text follows the new name', (await copies('Work/Résumé long.md')).length === 1 && (await copies('Work/Long.md')).length === 0, await copies('Work/Résumé long.md'));
  check('rename with accents updates links', (await file('Home.md')).includes('[[Résumé long]]'), (await file('Home.md')).slice(0, 80));

  // The real mouse, through the window of macOS: on the bar at the top, beside the title bar, then in the side bar.
  const press = async el => { const r = el.getBoundingClientRect(); await call('dev.click', { x: r.left + r.width / 2, y: r.top + r.height / 2 }); await wait(300); };
  await press($('.views [data-view=calendar]')); check('a real click on the bar opens a page', !$('#view-calendar').hidden);
  await press($('.views [data-view=notes]')); check('and another one comes back', !$('#view-notes').hidden);
  await press($('#tree [data-go=tasks]')); check('a real click in the side bar', !$('#view-library').hidden && !!$('.lib-body')); window.app.library.notes(); window.ephemeris.receive('command', 'view.notes'); await wait(200);

  // Boards, on the real disk and with the real keyboard path.
  const boards = async () => (await call('vault.scan', { known: '{}' })).boards, ids = () => JSON.parse(window.app.index.boards.get('Boards/Plan.canvas').content).nodes.length;
  const made = await window.app.createBoard('Plan'); await wait(500); check('board file is created', (await boards()).some(b => b.path === 'Boards/Plan.canvas'), [made, (await boards()).map(b => b.path)]);
  const view = window.app.boards; view.addFile('Home.md'); await wait(900); const first = (await boards())[0].content; check('a note card reaches the disk', JSON.parse(first).nodes[0].file === 'Home.md', first.slice(0, 120));
  view.addFile('dot.png'); await wait(900); const shown = $('.card.of-image img'); await shown?.decode().catch(() => {}); check('a picture of the vault is shown on a card', shown?.naturalWidth === 2);
  view.undo(); await wait(900); check('undo on a board gives the same file back', (await boards())[0].content === first);
  window.ephemeris.receive('command', 'view.library'); await wait(300); check('library lists the vault', all('.lib-table tbody tr').length === 32, all('.lib-table tbody tr').length);
  window.app.setProperty('Home.md', 'status', 'doing'); await wait(900); check('a status reaches the disk', (await file('Home.md')).startsWith('---\nstatus: doing\n---\n'), (await file('Home.md')).slice(0, 60));
  window.app.setProperty('Home.md', 'status', ''); await wait(900); check('and goes away without a trace', (await file('Home.md')).startsWith('# Home'), (await file('Home.md')).slice(0, 60));
  await window.app.renameNote('Home.md', 'Start'); await wait(1000); check('a renamed note stays on the board', JSON.parse((await boards())[0].content).nodes[0].file === 'Start.md'); await window.app.renameNote('Start.md', 'Home'); await wait(1000);
  // A project made here, then changed by another editor, then here again: each time on the disk, line by line.
  const { app } = window, garden = 'Work/Garden.md', row = key => all('.prop').find(x => x.dataset.prop === key), box = key => row(key)?.querySelector('input'), tell = (el, v) => { el.focus(); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
  await app.createNote('Garden', app.typed('project'), { folder: 'Work' }); app.showProperties(); await wait(300); check('a project is a file with one line', (await file(garden)) === '---\ntype: project\n---\n', await file(garden));
  tell(box('status'), 'Doing'); const due = box('due'); tell(due, '2027-03-04'); box('people').focus(); document.execCommand('insertText', false, 'Ada'); box('status').focus(); await wait(900);
  check('its properties reach the disk', (await file(garden)) === '---\ntype: project\nstatus: Doing\ndue: 2027-03-04\npeople:\n  - "[[Ada]]"\n---\n', await file(garden));
  due.focus(); due.value = ''; due.dispatchEvent(new Event('change', { bubbles: true })); check('a date being changed is not removed yet', app.note.meta.data.due === '2027-03-04'); box('status').focus(); await wait(900); check('it is once the field is left', !(await file(garden)).includes('due'), await file(garden));
  const other = (await file(garden)).replace('status: Doing', '# seen by Bob\nstatus: "On hold" # until spring\nbudget: {seeds: 40, bricks: 120}').replace('---\n\n', '---\n') + '\nWritten elsewhere.\n';
  await call('note.write', { path: garden, content: other }); await app.scan(); await wait(400); check('changes from another editor are shown', box('status')?.value === 'On hold' && row('budget')?.querySelector('pre')?.textContent === 'budget: {seeds: 40, bricks: 120}', $('.props')?.textContent);
  tell(box('status'), 'Done'); await wait(900); check('and only one line changes afterwards', (await file(garden)) === other.replace('"On hold"', 'Done'), await file(garden));
  box('status').focus(); document.execCommand('selectAll'); document.execCommand('insertText', false, 'Left'); const went = await window.ephemeris.flush(); check('what is typed is written before quitting', went && (await file(garden)).includes('status: Left # until spring'), await file(garden));
  app.setProperty('Home.md', 'aliases', ['Maison']); await wait(900); check('another name finds the note', app.index.resolve('maison') === 'Home.md'); app.setProperty('Home.md', 'aliases', []); await wait(900); check('and leaves no trace', (await file('Home.md')).startsWith('# Home'));
  const late = await call('note.write', { path: 'Boards/Plan.canvas', content: '{}', expected: 1 }); check('a board changed elsewhere is not overwritten', late.conflict === true && (await boards())[0].content !== '{}');
  await refuses('a board cannot leave the vault', 'note.create', { path: '../escape.canvas', content: '{}' }, 'cannot be used');

  // Version 1.5: files from the Finder, the clipboard, thumbnails, and what a board may open. `finder` is a folder outside the vault.
  {
    const { problems, parseBoard } = await import(new URL('js/board.js', location.href).href);
    const plan = () => parseBoard(window.app.index.boards.get('Boards/Plan.canvas').content), assets = async () => (await call('vault.scan', { known: '{}' })).assets;
    window.app.openBoard('Boards/Plan.canvas'); await wait(500);
    const stage = $('#view-boards .stage'), r = stage.getBoundingClientRect(), before = plan().nodes.length;
    const aimed = await call('dev.drop', { files: [`${finder}/Quote.pdf`, `${finder}/photo.png`, `${finder}/Trip`], x: r.left + 200, y: r.top + 200 }); await wait(1200);
    const got = plan().nodes.slice(before);
    check('files dropped from the Finder are copied next to the board', aimed && (await assets()).includes('Boards/Quote.pdf') && (await assets()).includes('Boards/photo.png'), [aimed, await assets()]);
    check('and become cards', got.map(n => n.file).join() === 'Boards/Quote.pdf,Boards/photo.png', got);
    check('a folder is named and not copied', all('.toast').some(t => t.textContent.includes('Trip')) && !(await assets()).some(a => a.includes('Trip')), all('.toast').map(t => t.textContent));
    const pdf = $('#view-boards .card.of-pdf img'); await pdf?.decode().catch(() => {});
    check('a PDF shows its first page', pdf?.naturalWidth > 20 && pdf.src.startsWith('ephemeris://thumb/'), [pdf?.naturalWidth, pdf?.src]);
    await call('dev.drop', { files: [`${finder}/Quote.pdf`], x: r.left + 300, y: r.top + 300 }); await wait(1000);
    check('the same file dropped again is not copied twice', !(await assets()).some(a => a.startsWith('Boards/Quote 2')) && plan().nodes.at(-1).file === 'Boards/Quote.pdf', await assets());
    stage.focus(); await wait(200);
    const paste = async (what, label) => { const n = plan().nodes.length; await call('dev.clipboard', what); await call('dev.paste'); await wait(1200); const fresh = plan().nodes.slice(n); if (!fresh.length) out.push(`INFO nothing came of pasting ${label}`); return fresh; };
    let fresh = await paste({ text: 'https://example.org/plants' }, 'an address');
    check('⌘V of an address on a board makes a link card', fresh.length === 1 && fresh[0].type === 'link' && fresh[0].url === 'https://example.org/plants', fresh);
    fresh = await paste({ picture: true }, 'a picture');
    check('⌘V of a picture saves it in the vault', fresh.length === 1 && /^Boards\/Pasted picture .+\.png$/.test(fresh[0].file) && (await assets()).includes(fresh[0].file), fresh);
    fresh = await paste({ files: [`${finder}/photo.png`] }, 'a file');
    check('⌘V of a file copied in the Finder', fresh.length === 1 && fresh[0].file === 'Boards/photo.png', fresh);
    const copied = fresh[0]?.id; window.app.boards.pick([copied]); stage.focus(); stage.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', metaKey: true, bubbles: true, cancelable: true })); await wait(500);
    const clip = await call('dev.read-clipboard');
    check('⌘C puts cards on the clipboard, and plain text for other apps', parseBoard(clip.cards).nodes.length === 1 && clip.text.includes('photo.png'), clip);
    await call('dev.clipboard', {}); await call('board.copy', { cards: clip.cards, text: clip.text }); const n = plan().nodes.length; stage.focus(); await call('dev.paste'); await wait(1000);
    check('and ⌘V brings them back as new cards', plan().nodes.length === n + 1 && plan().nodes.at(-1).id !== copied && plan().nodes.at(-1).file === 'Boards/photo.png', plan().nodes.slice(n));
    check('the board file is still in the JSON Canvas format', problems(plan()).length === 0, problems(plan()));
    check('only safe kinds of files open from a board', JSON.stringify(await call('dev.openable', { names: ['a.pdf', 'b.png', 'c.docx', 'd.command', 'e.app', 'f.html', 'g.svg', 'h.sh', 'i.webloc'] })) === '[true,true,true,false,false,false,false,false,false]', await call('dev.openable', { names: ['a.pdf', 'd.command'] }));
    await refuses('a script on a board is not opened', 'board.open', { path: 'Boards/run.command' }, 'does not open');
    const gone = await call('dev.fetch', { url: 'https://nothing.invalid/a.ics' });
    check('a calendar link that cannot be reached is tried again soon', gone.retry === true && /nothing\.invalid|offline/.test(gone.error), gone);
  }
  window.ephemeris.receive('command', 'view.notes'); await wait(200);

  await refuses('parent path', 'note.create', { path: '../escape.md', content: 'x' }, 'cannot be used');
  await refuses('absolute path', 'note.create', { path: '/tmp/escape.md', content: 'x' }, 'cannot be used');
  await refuses('link out of the vault', 'note.create', { path: 'outside/escape.md', content: 'x' }, 'outside the vault');
  await refuses('only notes', 'note.write', { path: 'run.sh', content: 'x' }, '.md');
  await refuses('no overwrite', 'note.create', { path: 'Home.md', content: 'x' }, 'already exists');
  await refuses('file links', 'open.url', { url: 'file:///etc/passwd' }, 'cannot be opened');
  await refuses('unknown action', 'shell', {}, 'Unknown action');
  await refuses('no version of a file outside', 'versions.read', { path: '../config.json', id: '1-edit' }, 'must end in');
  await refuses('nor through its folder', 'versions.read', { path: '../x.md', id: '1-edit' }, 'cannot be used');
  await refuses('no version that is not there', 'versions.read', { path: 'Home.md', id: '1-edit' }, 'no longer there');
  await refuses('only known reasons', 'versions.keep', { path: 'Home.md', content: 'x', reason: '../x' }, 'reason');
  const keptHome = await file('Home.md'); await call('versions.keep', { path: 'Home.md', content: '# Earlier\n\nBefore the move.\n', reason: 'edit' }); window.app.openNote('Home.md'); await wait(200);
  window.ephemeris.receive('command', 'note.versions'); await wait(500); check('the window lists them', all('.version-list button').length >= 1 && !!$('.version-view ins'), $('dialog[open]')?.textContent.slice(0, 120));
  $('.versions .primary').click(); await wait(900); check('an earlier version comes back on the disk', (await file('Home.md')) === '# Earlier\n\nBefore the move.\n', (await file('Home.md')).slice(0, 60));
  const undone = (await copies('Home.md'))[0]; check('and the text it replaced is kept', undone?.reason === 'restore' && (await call('versions.read', { path: 'Home.md', id: undone.id })) === keptHome, undone);
  window.app.edit('Home.md', keptHome); await window.app.write('Home.md'); await wait(300);
  await window.app.archive('Guide/Plan 0.md'); await wait(700); check('a note goes to the archive', (await file('Archive/Guide/Plan 0.md')) !== undefined && (await file('Guide/Plan 0.md')) === undefined);
  await window.app.archive('Archive/Guide/Plan 0.md'); await wait(700); check('and comes back', (await file('Guide/Plan 0.md')) !== undefined);
  window.app.sidebar.star('Home.md'); await wait(300); const own = (await call('boot')).vault.prefs; check('favourites are kept in the settings of the vault', JSON.parse(own.sidebar).sections.find(s => s.id === 'fav').items[0] === 'Home.md', own.sidebar);
  const r = await call('note.write', { path: 'Home.md', content: 'overwrite', expected: 1 }); check('conflict found', r.conflict === true && (await file('Home.md')) !== 'overwrite');
  const img = new Image(); img.src = 'ephemeris://vault/dot.png'; await img.decode().catch(() => {}); check('vault image', img.naturalWidth === 2, img.naturalWidth);
  const bad = await fetch('ephemeris://app/../Info.plist').then(x => x.status).catch(() => 'blocked'); check('no file outside the interface', bad !== 200, bad);
  const ext = await fetch('https://example.com').then(() => 'loaded').catch(() => 'blocked'); check('page has no network access', ext === 'blocked', ext);

  check('calendar permission not asked by itself', ['ask', 'granted', 'denied'].includes(await call('calendar.access')));
  await refuses('insecure address', 'feed.add', { url: 'http://example.com/a.ics', name: '', color: '#ffffff' }, 'secure');
  await refuses('web page is not a calendar', 'feed.add', { url: 'https://example.com/', name: '', color: '#ffffff' }, 'not a calendar');
  window.ephemeris.receive('command', 'calendars'); await wait(300);
  $('#feed-url').value = 'webcal://calendar.google.com/calendar/ical/en.french%23holiday%40group.v.calendar.google.com/public/basic.ics';
  all('dialog button').find(b => b.textContent === 'Connect this address').click();
  for (let i = 0; i < 60 && !$('.feed') && !$('dialog form .error').textContent; i++) await wait(250);
  check('real Google calendar connects', !!$('.feed') && /holiday/i.test($('.feed').textContent), $('dialog form .error').textContent || $('.feed')?.textContent);
  const region = (await call('boot')).region; check('the Mac gives its country', /^[A-Z]{2}$/.test(region), region);
  // Only notes that a paste arrived. What the clipboard holds is neither read nor kept.
  $('.dialog-head button').click();
  let pasted = 0; addEventListener('paste', e => { pasted++; e.preventDefault(); e.stopImmediatePropagation(); }, true);
  window.ephemeris.receive('command', 'calendars'); await wait(400); check('setup opens ready to paste', document.activeElement.id === 'feed-url');
  all('.setup .paste button').find(b => b.textContent === 'Paste').click(); await wait(500); check('Paste button reaches the page', pasted === 1, pasted);
  const active = await call('dev.command-v'); await wait(500); check('Command V reaches the page', pasted === 2, { pasted, active });
  $('.dialog-head button').focus(); await call('dev.command-v'); await wait(500); check('Command V with a button in focus', pasted === 3, pasted);
  $('.dialog-head button').click(); window.ephemeris.receive('command', 'view.calendar'); await wait(300);
  all('.cal-tools button').find(b => b.textContent === 'Month').click(); await wait(500);
  check('its events are shown', all('.chip').some(c => /christmas/i.test(c.textContent)), all('.chip').map(c => c.textContent).slice(0, 5));
  check('page cannot read the address', !JSON.stringify(await call('boot')).includes('group.v.calendar'));

  window.ephemeris.receive('command', 'view.map'); await wait(3500);
  const start = performance.now(); let frames = 0; const c = $('.stars-canvas'); c.setPointerCapture = () => {};
  c.dispatchEvent(new PointerEvent('pointerdown', { clientX: 400, clientY: 700, button: 0, pointerId: 1, bubbles: true }));
  while (performance.now() - start < 1000) { frames++; c.dispatchEvent(new PointerEvent('pointermove', { clientX: 400 + frames * 2, clientY: 700, pointerId: 1, bubbles: true })); await frame(); }
  c.dispatchEvent(new PointerEvent('pointerup', { clientX: 400, clientY: 700, pointerId: 1, bubbles: true }));
  out.push(`INFO ${frames} frames in one second while turning the galaxy`);
  check('flush before quitting', (await window.ephemeris.flush()) === true);
  await wait(1500);
} catch (e) { out.push(`FAIL stopped: ${e.message ?? e}`); } };
await Promise.race([body(), wait(100000).then(() => out.push('FAIL stopped: no answer after 100 s'))]);
return out.join('\n');
