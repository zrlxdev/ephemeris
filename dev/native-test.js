// Runs inside the real app (build.sh --dev). See tests/native.sh
const out = [], wait = ms => new Promise(r => setTimeout(r, ms));
const $ = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
const call = (action, args = {}) => window.webkit.messageHandlers.ephemeris.postMessage({ action, args });
const check = (name, ok, got = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` [${JSON.stringify(got)}]`}`);
const refuses = async (name, action, args, words) => { try { const r = await call(action, args); check(name, false, r); } catch (e) { check(name, String(e.message ?? e).includes(words), String(e.message ?? e)); } };
const file = async path => (await call('vault.scan', { known: {} })).notes.find(n => n.path === path)?.content;
// A covered window draws no frames, so nothing here may wait for one without a limit.
const frame = () => Promise.race([new Promise(requestAnimationFrame), wait(250)]);
const body = async () => { try {
  check('vault loaded', $('#vault-name').textContent === 'Test vault', $('#vault-name').textContent);
  check('opens on the galaxy', !$('#view-map').hidden && all('.sky-legend button').length === 2, all('.sky-legend button').length);
  check('webgl sky', !!$('#view-map .sky').getContext('webgl'));
  check('setup is offered on the first start', !!$('dialog[open] .setup')); $('.dialog-head button').click();
  window.ephemeris.receive('command', 'view.notes'); await wait(200);
  all('#tree .file').find(b => b.textContent === 'Long').click(); await wait(200);
  all('.note-tools button').find(b => b.textContent === 'Write').click(); await wait(200);
  const t = $('.sheet textarea'), p = $('.sheet pre');
  for (const width of [900, 640, 1320]) { const s = $('.sheet'); s.style.width = `${width / 2}px`; await wait(60); check(`text and colours line up at ${width / 2}px`, Math.abs(t.scrollHeight - p.offsetHeight) <= 1, [t.scrollHeight, p.offsetHeight]); }
  $('.sheet').style.width = '';
  t.focus(); t.setSelectionRange(0, 0); document.execCommand('insertText', false, 'Typed. '); await wait(900);
  check('typing reaches the disk', (await file('Work/Long.md')).startsWith('Typed. '));
  document.execCommand('undo'); await wait(900); check('undo', !(await file('Work/Long.md')).startsWith('Typed. '));

  const title = $('input.title'); title.value = 'long'; title.dispatchEvent(new Event('change')); await wait(900);
  check('rename, letter case only', (await file('Work/long.md')) !== undefined && all('#tree .file').some(b => b.textContent === 'long'));
  title.value = 'Résumé long'; title.dispatchEvent(new Event('change')); await wait(1000);
  check('rename with accents updates links', (await file('Home.md')).includes('[[Résumé long]]'), (await file('Home.md')).slice(0, 80));

  // Boards, on the real disk and with the real keyboard path.
  const boards = async () => (await call('vault.scan', { known: {} })).boards, ids = () => JSON.parse(window.app.index.boards.get('Boards/Plan.canvas').content).nodes.length;
  const made = await window.app.createBoard('Plan'); await wait(500); check('board file is created', (await boards()).some(b => b.path === 'Boards/Plan.canvas'), [made, (await boards()).map(b => b.path)]);
  const view = window.app.boards; view.addFile('Home.md'); await wait(900); const first = (await boards())[0].content; check('a note card reaches the disk', JSON.parse(first).nodes[0].file === 'Home.md', first.slice(0, 120));
  view.addFile('dot.png'); await wait(900); const shown = $('.card.of-image img'); await shown?.decode().catch(() => {}); check('a picture of the vault is shown on a card', shown?.naturalWidth === 2);
  view.undo(); await wait(900); check('undo on a board gives the same file back', (await boards())[0].content === first);
  window.ephemeris.receive('command', 'view.library'); await wait(300); check('library lists the vault', all('.lib-table tbody tr').length === 32, all('.lib-table tbody tr').length);
  window.app.setProperty('Home.md', 'status', 'doing'); await wait(900); check('a status reaches the disk', (await file('Home.md')).startsWith('---\nstatus: doing\n---\n'), (await file('Home.md')).slice(0, 60));
  window.app.setProperty('Home.md', 'status', ''); await wait(900); check('and goes away without a trace', (await file('Home.md')).startsWith('# Home'), (await file('Home.md')).slice(0, 60));
  await window.app.renameNote('Home.md', 'Start'); await wait(1000); check('a renamed note stays on the board', JSON.parse((await boards())[0].content).nodes[0].file === 'Start.md'); await window.app.renameNote('Start.md', 'Home'); await wait(1000);
  const late = await call('note.write', { path: 'Boards/Plan.canvas', content: '{}', expected: 1 }); check('a board changed elsewhere is not overwritten', late.conflict === true && (await boards())[0].content !== '{}');
  await refuses('a board cannot leave the vault', 'note.create', { path: '../escape.canvas', content: '{}' }, 'cannot be used');
  window.ephemeris.receive('command', 'view.notes'); await wait(200);

  await refuses('parent path', 'note.create', { path: '../escape.md', content: 'x' }, 'cannot be used');
  await refuses('absolute path', 'note.create', { path: '/tmp/escape.md', content: 'x' }, 'cannot be used');
  await refuses('link out of the vault', 'note.create', { path: 'outside/escape.md', content: 'x' }, 'outside the vault');
  await refuses('only notes', 'note.write', { path: 'run.sh', content: 'x' }, '.md');
  await refuses('no overwrite', 'note.create', { path: 'Home.md', content: 'x' }, 'already exists');
  await refuses('file links', 'open.url', { url: 'file:///etc/passwd' }, 'cannot be opened');
  await refuses('unknown action', 'shell', {}, 'Unknown action');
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
