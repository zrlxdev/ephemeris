// Clicks through the interface with the stand-in data and reports what each control did.
// In the browser console at /web/index.html?access=ask :  (await import('/dev/click-test.js')).run()
const wait = ms => new Promise(r => setTimeout(r, ms));
const $ = (s, r = document) => r.querySelector(s), all = (s, r = document) => [...r.querySelectorAll(s)];
const byText = (s, t) => all(s).find(e => e.textContent.trim().startsWith(t));
// A page that nobody looks at draws about one frame a second. A timer then stands in for the screen.
export async function steady() {
  let n = 0, on = true; (function f() { n++; if (on) requestAnimationFrame(f); })(); await wait(600); on = false;
  if (n < 12) { window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 16); window.cancelAnimationFrame = clearTimeout; }
  return n < 12;
}

export async function run() {
  const stood = await steady(); window.app.map.frame = null; window.app.map.start();
  const out = [], app = window.app, files = window.mock.files;
  const check = (name, ok, got = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` [${JSON.stringify(got)}]`}`);
  const click = async (el, ms = 60) => { if (!el) throw new Error('missing element'); el.focus?.(); el.click(); await wait(ms); };
  const dlg = () => all('dialog[open]').at(-1);
  const fill = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
  const todayEvent = () => $('.hud [aria-label="Today"] li button');
  // A real pointer cannot be captured from a script, so capture is switched off and the events go straight to the board.
  const drag = async (el, from, to, more = {}) => { el.setPointerCapture = () => {}; const at = document.elementFromPoint(...from) || el, o = { bubbles: true, cancelable: true, button: 0, pointerId: 1, ...more }; at.dispatchEvent(new PointerEvent('pointerdown', { ...o, clientX: from[0], clientY: from[1] })); for (const t of [0.5, 1]) el.dispatchEvent(new PointerEvent('pointermove', { ...o, clientX: from[0] + (to[0] - from[0]) * t, clientY: from[1] + (to[1] - from[1]) * t })); el.dispatchEvent(new PointerEvent('pointerup', { ...o, clientX: to[0], clientY: to[1] })); await wait(60); };
  const step = async (name, fn) => { try { await fn(); } catch (e) { out.push(`FAIL ${name} threw ${e.message} after "${out.at(-1)}" ${e.stack.split('\n').slice(1, 4).map(l => l.trim().split('/').pop()).join(' < ')}`); dlg()?.close(); } };

  await step('views', async () => {
    for (const v of ['map', 'calendar', 'boards', 'library', 'notes']) { await click($(`.views [data-view=${v}]`), 120); check(`view ${v}`, !$(`#view-${v}`).hidden && all('main > section:not([hidden])').length === 1 && $(`.views [data-view=${v}]`).getAttribute('aria-current') === 'page'); }
  });
  await step('tree', async () => {
    await click(byText('#tree .file', 'Garden redesign')); check('open note from tree', $('input.title').value === 'Garden redesign');
    await click(byText('#tree .folder', 'Projects')); check('close folder', !byText('#tree [data-in=files].file', 'Budget'));
    await click(byText('#tree .folder', 'Projects')); check('open folder', !!byText('#tree [data-in=files].file', 'Budget'));
  });
  await step('reader', async () => {
    app.setMode('read'); const box = all('.reader input[type=checkbox]')[1]; await click(box, 700);
    check('task box writes the file', files.get('Projects/Garden redesign.md').content.includes('- [x] Order seeds'));
    await click(byText('.reader a', 'Plant list')); check('link opens note', $('input.title').value === 'Plant list');
    await click($('.reader a.tag')); check('tag opens search', dlg()?.matches('.palette') && all('[role=option]').length >= 2, all('[role=option]').length); dlg().close();
    app.run('nav.back'); await wait(50); check('back', $('input.title').value === 'Garden redesign');
    app.run('nav.forward'); await wait(50); check('forward', $('input.title').value === 'Plant list');
  });
  await step('mode', async () => {
    await click(byText('.note-tools button', 'Write')); check('write mode', !$('.editor').hidden && $('.reader').hidden);
    const t = $('.sheet textarea'); t.focus(); t.setSelectionRange(0, 0); document.execCommand('insertText', false, 'Hello [[Gard'); await wait(80);
    check('suggestions open', !$('.suggest').hidden && $('.suggest li').textContent.includes('Garden redesign'));
    t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await wait(700);
    check('suggestion inserted and saved', files.get('Projects/Plant list.md').content.startsWith('Hello [[Garden redesign]]Lavender'), files.get('Projects/Plant list.md').content.slice(0, 50));
    await click(byText('.note-tools button', 'Read')); check('read mode', $('.editor').hidden);
  });
  await step('rename', async () => {
    const i = $('input.title'); i.focus(); i.value = 'Plants'; i.dispatchEvent(new Event('change')); await wait(300);
    check('rename moves file', files.has('Projects/Plants.md') && !files.has('Projects/Plant list.md'));
    check('rename updates links', files.get('Projects/Garden redesign.md').content.includes('[[Plants]]'));
  });
  await step('note menu', async () => {
    await click($('.note-tools .icon')); check('note menu opens', all('.menu [role=menuitem]').length === 13, all('.menu [role=menuitem]').length);
    $('.menu').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); check('menu closes with Escape', !$('.menu'));
    await click($('.note-tools .icon')); await click(byText('.menu button', 'Move to a folder')); fill($('select', dlg()), 'Guide'); await click($('button.primary', dlg()), 200);
    check('move note', files.has('Guide/Plants.md') && !dlg());
    await click($('.note-tools .icon')); await click(byText('.menu button', 'Rename')); fill($('input', dlg()), ''); await click($('button.primary', dlg()));
    check('empty name is refused', $('.error', dlg()).textContent === 'Name is empty.'); await click(byText('dialog button', 'Cancel')); check('cancel closes', !dlg());
  });
  await step('new note', async () => {
    app.run('view.notes'); await click($('#new-note'), 200); check('new note', files.has('Guide/Untitled.md') && document.activeElement === $('input.title'));
    app.run('note.trash'); await wait(150); check('trash note', !files.has('Guide/Untitled.md'));
    await click($('#vault-menu')); await click(byText('.menu button', 'New folder')); fill($('input', dlg()), 'Travel'); await click($('button.primary', dlg()), 200); check('new folder', !!byText('#tree .folder', 'Travel'));
  });
  await step('palette', async () => {
    await click($('#find')); fill($('.palette input'), 'budg'); check('find by name', $('.result-name').textContent === 'Budget');
    fill($('.palette input'), 'zzqq'); check('offers to create', $('.result-name').textContent.includes('New note "zzqq"'));
    fill($('.palette input'), 'old bricks'); check('find in text', all('.result-text').some(x => x.textContent.includes('old bricks')));
    fill($('.palette input'), 'budg'); $('.palette input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await wait(60); check('Enter opens', $('input.title').value === 'Budget' && !dlg());
  });
  await step('unwritten', async () => {
    app.setMode('read'); await click(byText('.reader a', 'Supplier'), 200); check('unwritten link creates note', files.has('Supplier.md'));
    check('backlinks listed', byText('.side .links button', 'Budget') !== undefined);
  });
  await step('calendars', async () => {
    await click($('#link-calendars')); await click(byText('dialog button', 'Connect calendars on this Mac'), 150); check('mac calendars listed', all('dialog fieldset').length === 2);
    await click(byText('dialog button', 'Connect this address')); check('empty address refused', $('dialog form .error').textContent.includes('Paste'));
    fill($('#feed-url'), 'ftp://x'); await click(byText('dialog button', 'Connect this address'), 100); check('bad address explained', $('dialog form .error').textContent.includes('https'));
    fill($('#feed-url'), 'webcal://team.example.com/a.ics'); await click(byText('dialog button', 'Connect this address'), 150); check('link connected with its own name', $('.feed').textContent.includes('Team calendar'));
    if ($('#side').hidden) await click($('#toggle-side')); const before = all('.agenda li').length; await click(all('dialog fieldset input')[0], 150); check('hide calendar', all('.agenda li').length < before, [before, all('.agenda li').length]); await click(all('dialog fieldset input')[0], 150); check('show calendar', all('.agenda li').length === before);
    await click(byText('dialog button', 'Open Google Calendar')); check('opens the Google page', window.opened.at(-1) === 'https://calendar.google.com/calendar/r/settings');
    await click(byText('dialog button', 'Use another Google account')); check('opens the account list', window.opened.at(-1).startsWith('https://accounts.google.com/AccountChooser?continue=https%3A%2F%2Fcalendar.google.com'));
    for (const [tab, go, host] of [['Outlook', 'Open Outlook', 'outlook.live.com'], ['iCloud', 'Open iCloud Calendar', 'www.icloud.com']]) { await click(byText('dialog .switch button', tab)); await click(byText('dialog button', go)); check(`opens ${tab}`, new URL(window.opened.at(-1)).host === host); }
    await click(byText('dialog .switch button', 'Other')); check('other service has steps and no page button', !byText('dialog button', 'Open Google Calendar') && all('.steps li').length === 4);
    const paste = async (text, from) => { const d = new DataTransfer(); if (text) d.setData('text/plain', text); from.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); await wait(200); };
    await paste('  https://second.example.com/b.ics\n', $('.dialog-head button')); check('pasting connects by itself, same name gets a number', all('.feed').length === 2 && all('.feed')[1].textContent.includes('Team calendar 2'));
    check('success stays on screen', /^Connected: Team calendar 2, 1 event\./.test($('.setup-status').textContent), $('.setup-status').textContent);
    await paste('someone@example.com', $('#feed-url')); check('pasting other text is explained', $('.setup form .error').textContent.includes('not a calendar address') && all('.feed').length === 2); await paste('', $('#feed-url')); check('empty paste is explained', $('.setup form .error').textContent.includes('no text'));
    await paste('https://calendar.google.com/calendar/ical/me%40example.com/public/basic.ics', document.body); check('public address is explained', $('.setup form .error').textContent.includes('secret address')); fill($('#feed-url'), '');
    byText('dialog .switch button', 'Google').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); check('a click leaves the keyboard on the address', document.activeElement.id === 'feed-url');
    $('.dialog-head button').focus(); dispatchEvent(new Event('focus')); check('coming back puts the keyboard on the address', document.activeElement.id === 'feed-url');
    await click($('[aria-label="Rename Team calendar 2"]')); fill($('#f-name'), 'School'); await click(byText('dialog .primary', 'Rename'), 100); check('calendar renamed', all('.feed')[1].textContent.includes('School'));
    check('country follows the Mac', $('#holiday-country').value === 'french'); await click(byText('dialog button', 'Add holidays'), 150); check('holidays connected', all('.feed').length === 3 && all('.feed')[2].textContent.includes('Holidays in France'));
    for (const name of ['Holidays in France', 'School']) { await click($(`[aria-label="Remove ${name}"]`)); await click(byText('dialog .primary', 'Remove'), 100); } check('calendars removed', all('.feed').length === 1);
    check('setup shows the vault and the home note', $('.setup').textContent.includes('~/My vault') && $('.setup').textContent.includes('Welcome'));
    await click(byText('dialog button', 'Refresh now'), 150); check('refresh', $('dialog').textContent.includes('Last refresh at')); await click($('.dialog-head button')); check('dialog closes', !dlg());
    check('status', $('#link-calendars').textContent === 'Calendars4 connected', $('#link-calendars').textContent);
  });
  await step('calendar links come back with the network', async () => {
    app.run('view.calendar'); await wait(120);
    const banner = () => $('#view-calendar .banner'), notice = () => (banner().hidden ? null : banner());
    window.mock.offline = true; window.mock.rounds = 0;
    await Promise.all([app.cal.refreshFeeds(), app.cal.refreshFeeds()]); await wait(80);
    check('two refreshes at once make one round', window.mock.rounds === app.cal.feeds.length, [window.mock.rounds, app.cal.feeds.length]);
    check('without network the saved copy is shown and said', !!notice() && notice().textContent.includes('This Mac is offline.') && notice().textContent.includes('The last saved copy is shown.'), notice()?.textContent);
    window.mock.offline = false; window.ephemeris.receive('online', ''); await wait(150);
    check('when the Mac says the network is back, the message goes', !notice(), notice()?.textContent);
  });
  await step('calendar view', async () => {
    app.run('view.calendar'); await wait(120); check('week shows events', all('.chip').length > 8); const t0 = $('.day-head').getAttribute('aria-label');
    await click(all('.cal-tools .icon')[1], 100); check('next week', $('.day-head').getAttribute('aria-label') !== t0); await click(byText('.cal-tools button', 'Today'), 100); check('today', $('.day-head').getAttribute('aria-label') === t0);
    await click(byText('.cal-tools button', 'Month'), 100); check('month', !!$('.month') && all('.cell').length === 42); // A day holds a "more" button only when its events do not fit: the sample calendar has no daily event at the weekend.
    if ($('.more')) { await click($('.more'), 120); check('more opens the week', !!$('.week')); } else { check('every day shows all its events', all('.cell').every(c => c.scrollHeight <= c.clientHeight + 1)); await click(byText('.cal-tools button', 'Week'), 120); check('back to the week', !!$('.week')); }
    app.days.pick(new Date()); await wait(100);
    await click(byText('.chip', 'Design review')); check('event dialog', dlg().textContent.includes('Room 4') && !dlg().querySelector('script') && dlg().textContent.includes('1. Map'));
    await click(byText('dialog button', 'Open example.com')); check('event link', window.opened.at(-1) === 'https://example.com/call');
    await click(byText('dialog button', 'Write a note'), 250); const p = [...files.keys()].find(k => k.endsWith('Design review.md')); check('event note', !!p && files.get(p).content.includes('event: "a@'));
    app.run('view.calendar'); await wait(120); check('event shows its note', !!$('.has-note', byText('.chip', 'Design review'))); await click(byText('.chip', 'Design review')); await click(byText('dialog button', 'Open its note'), 100); check('reopens the same note', [...files.keys()].filter(k => k.includes('Design review')).length === 1 && $('input.title').value.endsWith('Design review'));
    app.run('view.calendar'); await wait(80); await click(byText('.cal-tools button', 'New event')); const d = dlg(); fill($('#f-title'), 'Dentist'); fill($('#f-from'), '15:00'); fill($('#f-to'), '14:00'); await click($('button.primary', d), 80); check('end before start refused', $('.error', d).textContent.includes('after it starts'));
    fill($('#f-to'), '15:45'); await click($('button.primary', d), 250); check('event created', !dlg() && !!byText('.chip', 'Dentist'));
    await click(byText('.side button', "Open today's note"), 300); const day = [...files.entries()].filter(([k]) => k.startsWith('Daily/')).at(-1); check("today's note has the agenda", day?.[1].content.includes('09:00: [['), day?.[1].content.slice(0, 200));
  });
  await step('map', async () => {
    app.run('view.map'); await wait(200); if ($('#side').hidden) await click($('#toggle-side')); const n = app.map.nodes.length; await click(all('.map-tools input[type=checkbox]')[0], 80); check('hide unwritten', app.map.nodes.length < n); await click(all('.map-tools input[type=checkbox]')[0], 80);
    check('filters can be cleared', byText('.filter-foot button', 'Clear filters').hidden); await click(all('.map-tools input[type=checkbox]')[1], 80); check('hide daily notes', app.map.nodes.length < n && $('.filter-state').textContent.includes(` of ${n} notes`), $('.filter-state').textContent); await click(byText('.filter-foot button', 'Clear filters'), 80); check('clear filters', app.map.nodes.length === n);
    app.openNote('Projects/Budget.md'); await wait(100); if ($('#side').hidden) await click($('#toggle-side')); await click(byText('.side button', 'Explore in the galaxy'), 300); check('explore around a note', !$('#view-map').hidden && app.map.centre === 'Projects/Budget.md' && app.map.nodes.length < n, app.map.nodes.length); const two = app.map.nodes.length;
    await click(byText('.scope button', '1 link'), 100); check('one link away', app.map.nodes.length < two && app.map.nodes.every(x => x.away <= 1)); await click(byText('.scope button', 'Whole vault'), 100); check('whole vault again', app.map.nodes.length === n); if ($('#side').hidden) await click($('#toggle-side'));
    fill($('#map-filter'), 'garden'); await wait(60); check('filter', app.map.nodes.filter(x => x.match).length === 1 && all('.stars li').length === 1, all('.stars li').length); fill($('#map-filter'), '');
    const only = byText('.sky-legend button', 'Projects'); await click(only); check('folder colour isolates its notes', app.map.nodes.filter(x => x.match).every(x => x.folder === 'Projects') && byText('.sky-legend button', 'Projects').getAttribute('aria-pressed') === 'true'); await click(byText('.sky-legend button', 'Projects')); check('folder colour resets', app.map.nodes.every(x => x.match));
    const c = $('.stars-canvas'), key = k => { c.focus(); c.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); };
    const d = app.map.cam.dist; key('+'); check('zoom key', app.map.cam.dist < d); const y = app.map.cam.yaw; key('ArrowRight'); check('turn key', app.map.cam.yaw !== y);
    key('0'); await wait(900); const star = app.map.nodes.find(x => x.name === 'Garden redesign'), box = c.getBoundingClientRect(); for (let i = 0; i < 40 && !(Number.isFinite(star.sx) && app.map.unfold > 0.99); i++) await wait(100); const at = { clientX: box.left + star.sx, clientY: box.top + star.sy, bubbles: true, button: 0, pointerId: 1 };
    c.setPointerCapture = () => {}; c.dispatchEvent(new PointerEvent('pointerdown', at)); c.dispatchEvent(new PointerEvent('pointerup', at)); await wait(900); check('click selects a star', app.map.focus?.name === 'Garden redesign' && !$('.star-card').hidden, app.map.focus?.name);
    check('camera flew to it', Math.hypot(star.sx - app.map.cx, star.sy - app.map.cy) < 30, [star.sx, star.sy]); key('Escape'); await wait(50); check('Escape shows the whole', !app.map.focus && $('.star-card').hidden);
    const { map } = app, press = k => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    document.activeElement.blur(); press(' '); check('Space stops the orbits', map.settings.paused && byText('.sky-tools button', 'Resume')); await wait(700); const held = map.time; await wait(300); check('orbits are still', map.time === held, map.time - held);
    await click(byText('.sky-tools button', 'Resume')); document.activeElement.blur(); await wait(500); check('orbits turn again', map.time > held);
    press('h'); check('H hides the information', getComputedStyle($('.hud')).display === 'none'); await click(byText('.sky-tools button', 'Show info')); check('information is back', getComputedStyle($('.hud')).display !== 'none');
    const line = byText('.sky-legend button', 'Guide'); line.dispatchEvent(new Event('mouseenter')); check('pointing at a folder lights its orbits', map.hinted === 'Guide'); line.dispatchEvent(new Event('mouseleave')); check('and lets go', map.hinted === null);
    fill($('#map-sky'), 'silver'); check('silver sky', map.sky.tint === 0); fill($('#map-sky'), 'color'); check('colour sky', map.sky.tint === 1);
    const every = all('.map-tools input[type=checkbox]')[3]; await click(every); check('every link', map.options.links); await click(every);
    const spots = new Set(map.nodes.map(x => `${Math.round(x.x)},${Math.round(x.z)}`)); check('no two notes share a place', spots.size === map.nodes.length, spots.size);
    const recent = $('.hud [aria-label="Recent edits"] button'), wants = recent.dataset.tip; await click(recent, 100); check('recent edit opens', $('input.title').value === wants && !$('#view-notes').hidden); app.run('view.map'); await wait(150);
    if (todayEvent()) { await click(todayEvent(), 80); check('event opens from the column', !!dlg()); dlg().close(); }
    check('next event over the sky', $('.sky-next').hidden || $('.sky-next').textContent.length > 4); await click($('.stars button')); check('list selects', !$('.star-card').hidden); await click(byText('.star-card button', 'Open'), 100); check('card opens note', !$('#view-notes').hidden);
  });
  await step('notes side', async () => {
    app.openNote('Projects/Budget.md'); app.openNote('Projects/Garden redesign.md'); if ($('#side').hidden) await click($('#toggle-side')); await wait(60);
    await click($('#go-back')); check('back button', $('input.title').value === 'Budget'); await click($('#go-forward')); check('forward button', $('input.title').value === 'Garden redesign');
    const dots = all('.near-dot'); dots[0].dispatchEvent(new Event('mouseenter')); dots[0].focus(); check('nearby dot says its name', $('.near-say').textContent.length > 3 && dots[0].getAttribute('aria-label')); check('nearby is drawn', dots.length >= 3, dots.length);
    const said = byText('.mentions li', '2026-12-14'); await click($('.mini', said), 700); check('a mention becomes a link', files.get('Daily/2026-12-14.md').content.includes('[[garden redesign]]') || files.get('Daily/2026-12-14.md').content.includes('[[Garden redesign'), files.get('Daily/2026-12-14.md').content);
    await click(byText('.crumbs button', 'Projects'), 100); check('folder above the title opens the library', !$('#view-library').hidden && $('#lib-folder').value === 'Projects');
    await click($('#go-back'), 80); check('back to the note', !$('#view-notes').hidden && $('input.title').value === 'Garden redesign');
  });
  await step('boards', async () => {
    const path = 'Boards/Garden ideas.canvas', saved = () => JSON.parse(files.get(path).content), node = id => saved().nodes.find(x => x.id === id), b = app.boards, stage = $('.stage');
    app.run('view.boards'); if (!$('.board').hidden) await click($('.board-head .crumbs button'), 80);
    check('list of boards', !$('.board-list').hidden && byText('.board-list li', 'Garden ideas')); await click($('.board-list li button'), 300); check('board opens', b.cards.size === 6 && all('.hit').length === 2, b.cards.size);
    const before = files.size, middle = id => { const r = b.cards.get(id).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
    b.whole(false); const k = b.cam.k, c = middle('n1'); await drag(stage, c, [c[0] + 100 * k, c[1] - 50 * k]); await wait(700); check('drag moves the card', node('n1').x === 100 && node('n1').y === -50, node('n1')); check('what another app wrote is kept', node('l1').kept === 'by another app' && saved().metadata.version === '1.0');
    b.undo(); await wait(700); check('undo gives the file back', node('n1').x === 0); b.redo(); await wait(700); check('redo', node('n1').x === 100); b.undo();
    b.pick(['n1']); check('toolbar for a note', all('.picked button').map(x => x.textContent).join() === 'Open note,Connect,Colour,Duplicate,Take off', all('.picked button').map(x => x.textContent));
    const press = (el, key, more = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }));
    press(b.cards.get('n1'), 'ArrowRight'); await wait(700); check('arrow moves the card', node('n1').x === 10, node('n1').x);
    press(b.cards.get('n1'), 'c'); check('connect asks for a card', $('.picked').textContent.includes('Choose the card')); press(b.cards.get('x1'), 'Enter'); await wait(700); check('connect with the keyboard', saved().edges.some(e => e.fromNode === 'n1' && e.toNode === 'x1'));
    all('.hit').at(-1).focus(); press(all('.hit').at(-1), 'Enter'); await wait(40); check('connection can be chosen', $('.picked').textContent.includes('Add label')); await click(byText('.picked button', 'Add label')); fill($('input', dlg()), 'asks'); await click($('button.primary', dlg()), 700); check('label is saved', saved().edges.at(-1).label === 'asks' && byText('.wire-label', 'asks'));
    await click(byText('.picked button', 'Remove'), 700); check('connection removed', saved().edges.length === 2);
    await click(byText('.board-tools button', 'Add note')); fill($('.palette input'), 'budg'); press($('.palette input'), 'Enter'); await wait(800); check('add a note as a card', saved().nodes.some(x => x.file === 'Projects/Budget.md') && files.size === before && [...files.keys()].filter(x => x.includes('Budget')).length === 1);
    await click(byText('.picked button', 'Take off'), 700); check('taking a card off keeps the note', !saved().nodes.some(x => x.file === 'Projects/Budget.md') && files.has('Projects/Budget.md'));
    await click(byText('.board-tools button', 'Write a card')); let t = $('.card textarea'); fill(t, 'Plan the **path**'); press(t, 'Escape'); await wait(700); check('written card', saved().nodes.at(-1).text === 'Plan the **path**' && !$('.card textarea'));
    await click(byText('.picked button', 'Turn into a note')); check('name is proposed', $('input', dlg()).value === 'Plan the path', $('input', dlg()).value); await click($('button.primary', dlg()), 800); check('card becomes a note', files.get('Plan the path.md')?.content === 'Plan the **path**' && saved().nodes.at(-1).file === 'Plan the path.md', saved().nodes.at(-1));
    b.pick(['n1', 't1']); await click(byText('.picked button', 'Group')); fill($('input', dlg()), 'Soon'); await click($('button.primary', dlg()), 700); check('group', saved().nodes.some(x => x.type === 'group' && x.label === 'Soon'));
    b.pick(['t1']); await click(byText('.picked button', 'Colour')); await click(byText('.menu button', 'Green'), 700); check('colour', node('t1').color === '4');
    await app.renameNote('Projects/Garden redesign.md', 'Garden plan'); await wait(800); check('a renamed note stays on its board', node('n1').file === 'Projects/Garden plan.md' && b.name(b.board.nodes.find(x => x.id === 'n1')) === 'Garden plan', node('n1')); await app.renameNote('Projects/Garden plan.md', 'Garden redesign'); await wait(800);
    const title = $('.board-head input.title'); title.value = 'Spring'; title.dispatchEvent(new Event('change')); await wait(300); check('rename the board', files.has('Boards/Spring.canvas') && !files.has(path)); title.value = 'Garden ideas'; title.dispatchEvent(new Event('change')); await wait(300);
    window.mock.put(path, 'not a board'); await app.scan(); await wait(100); check('a damaged board is told and left alone', !$('.board .banner').hidden && $('.board .banner').textContent.includes('left as it is') && byText('.board-tools button', 'Add note').disabled && files.get(path).content === 'not a board');
    app.run('board.new'); await wait(200); if (dlg()) { await click($('button.primary', dlg()), 300); } check('new board is empty and says what to do', b.cards.size === 0 && !$('.board-hint').hidden);
    window.mock.put(path, JSON.stringify({ nodes: [{ id: 'a', type: 'text', text: 'One', x: 0, y: 0, width: 200, height: 100 }], edges: [] })); await app.scan(); app.openBoard(path); await wait(200); check('repaired board opens again', b.cards.size === 1 && $('.board .banner').hidden);
    b.pick(['a']); press(b.cards.get('a'), 'ArrowDown'); window.mock.put(path, JSON.stringify({ nodes: [], edges: [] })); await wait(900); check('conflict on a board is asked', !$('.board .banner').hidden && $('.board .banner').textContent.includes('Which version')); await click(byText('.board .banner button', 'Use the other one'), 300); check('the other version is shown', b.cards.size === 0 && $('.board .banner').hidden);
  });
  await step('library', async () => {
    app.openLibrary(); await click($('[data-mode=list]'), 80); const all0 = all('.lib-table tbody tr').length; check('list has every note', all0 === app.index.notes.size, all0);
    fill($('#lib-text'), 'garden'); check('find by name', all('.lib-table tbody tr').length < all0 && $('.lib-head .hint').textContent.includes(' of ')); fill($('#lib-text'), 'zzqq'); check('nothing matches says so', $('.lib-body').textContent.includes('No note matches')); await click(byText('.lib-body button', 'Show every note')); check('filters cleared', all('.lib-table tbody tr').length === all0);
    fill($('#lib-folder'), 'Projects'); check('folder filter', all('.lib-name small').every(x => x.textContent.startsWith('Projects'))); await click(byText('.lib-tools button', 'Clear filters'));
    await click($('[data-mode=cards]')); check('cards', all('.tile').length === all0); await click($('[data-mode=status]')); check('status columns', all('.column').length === 2 && byText('.column h2', 'planning'));
    const tile = byText('.column li', 'Budget'); await click($('.mini', tile)); await click(byText('.menu button', 'planning'), 900); check('status is written in the note', /^---\nstatus: planning\n---\n/.test(files.get('Projects/Budget.md').content), files.get('Projects/Budget.md').content.slice(0, 60)); check('the card changed column', $('.column').textContent.includes('Budget'));
    const d = new DataTransfer(); d.setData('application/x-ephemeris-file', 'Projects/Budget.md'); all('.column').at(-1).dispatchEvent(new DragEvent('drop', { dataTransfer: d, bubbles: true, cancelable: true })); await wait(900); check('dropping in the last column takes the status away', !files.get('Projects/Budget.md').content.includes('status'), files.get('Projects/Budget.md').content.slice(0, 60));
    await click(byText('.tile', 'Budget'), 100); check('card opens the note', !$('#view-notes').hidden && $('input.title').value === 'Budget');
  });
  await step('search', async () => {
    await click($('#find')); fill($('.palette input'), 'old bricks');
    check('the words found are marked', ['old', 'bricks'].every(w => all('.palette mark').some(m => m.textContent.toLowerCase() === w)), all('.palette mark').map(m => m.textContent));
    fill($('.palette input'), '"old bricks"'); check('a phrase is marked whole', all('.palette mark').some(m => m.textContent.toLowerCase() === 'old bricks'), all('.palette mark').map(m => m.textContent));
    check('a line says what can be written', $('.palette-help').textContent.includes('folder:') && $('.palette input').getAttribute('aria-describedby') === 'palette-help');
    const tagged = [...app.index.notes.values()].filter(n => [...n.meta.tags].some(x => x.toLowerCase() === 'home')).map(n => n.name).sort();
    fill($('.palette input'), '#home'); check('a tag finds every note that has it', !!byText('.palette .group', 'Notes that fit') && all('.palette [role=option]:not(.more) .result-name').map(x => x.textContent).sort().join() === tagged.join(), all('.palette .result-name').map(x => x.textContent));
    const more = $('.palette [role=option].more'); check('and counts them', more?.textContent === `See all ${tagged.length} in the library`, more?.textContent);
    await click(more, 120); check('all of them one click away, in the library', app.state.view === 'library' && $('#lib-text').value === '#home' && all('.lib-table tbody tr, .tile, .lib-tasks section').length >= 1 && $('.lib-head .hint').textContent.startsWith(`${tagged.length} of`), $('.lib-head .hint').textContent);
    await click($('#find')); check('the search is kept for next time', !!byText('.palette .group', 'Recent searches') && !!byText('.palette [role=option]', '#home'));
    await click(byText('.palette [role=option]', '#home')); check('and written again by a click, the box staying open', !!dlg() && $('.palette input').value === '#home');
    fill($('.palette input'), '> new b'); check('> lists commands only', all('.palette .group').map(g => g.textContent).join() === 'Commands' && $('.result-name').textContent === 'New board', [all('.palette .group').map(g => g.textContent), $('.result-name')?.textContent]);
    dlg().close(); await wait(40);
    app.openLibrary({}); await click($('[data-mode=list]'), 80); fill($('#lib-text'), 'garden');
    check('in the library, the best match comes first', $('.lib-table tbody .lib-name strong').textContent === 'Garden redesign' && app.library.sortField.hidden && $('.lib-head .hint').textContent.includes('Best match first'), $('.lib-head .hint').textContent);
    fill($('#lib-text'), 'folder:projects -budget'); const names = all('.lib-table tbody .lib-name strong').map(x => x.textContent).sort();
    const want = [...app.index.notes.values()].filter(n => n.folder === 'Projects' && !`${n.name}\n${n.content}`.toLowerCase().includes('budget')).map(n => n.name).sort();
    check('a field, and a word left out', names.join() === want.join() && !names.includes('Budget'), [names, want]);
    await click(byText('.lib-tools button', 'Clear filters'));
  });
  await step('tasks by date', async () => {
    app.openTasks(); await wait(80); fill($('#lib-tasks-by'), 'date'); await wait(60);
    check('tasks grouped by when they are due', all('.by-date h2').map(x => x.textContent).includes('No date'), all('.by-date h2').map(x => x.textContent));
    const box = $('.by-date li input[type=checkbox]'), key = box.dataset.key, path = key.slice(0, key.lastIndexOf(' ')), line = +key.slice(key.lastIndexOf(' ') + 1), text = box.nextElementSibling.textContent;
    const lineText = () => app.index.notes.get(path).content.split('\n')[line], ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, now = new Date();
    const tomorrow = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)), yesterday = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    const under = (title) => all('.by-date section').find(s => s.querySelector('h2').textContent === title)?.textContent.includes(text);
    await click(all('button', box.closest('li')).find(b => b.textContent === 'Date'), 120); check('a task can be given a date', $('#f-due')?.type === 'date');
    fill($('#f-due'), tomorrow); await click($('button.primary', dlg()), 200);
    check('the date is written in its line, as the Tasks plugin of Obsidian writes it', lineText().endsWith(` \u{1F4C5} ${tomorrow}`), lineText());
    check('and the task is listed under Tomorrow', under('Tomorrow'));
    const row = () => all('.by-date li').find(li => li.textContent.includes(text));
    await click(all('button', row()).find(b => b.textContent === 'Change date'), 120); fill($('#f-due'), yesterday); await click($('button.primary', dlg()), 200);
    check('a past day is late, and said so', under('Late') && !!$('.by-date h2.late') && lineText().endsWith(` \u{1F4C5} ${yesterday}`), lineText());
    app.run('view.home'); await wait(200);
    const home = () => all('.home-tasks li').find(li => li.textContent.includes(text));
    check('home lists it among the tasks due', !!home() && !!$('.due.late', home()), $('.home-tasks')?.textContent);
    const late = () => +all('.home-numbers li').find(li => li.textContent.includes('late tasks')).querySelector('strong').textContent;
    check('home counts the late tasks', late() >= 1, late());
    await click($('input[type=checkbox]', home()), 200); check('and ticks it in its note', /\[x\]/.test(lineText()), lineText());
    await wait(900); check('which is saved in the file', files.get(path).content.split('\n')[line] === lineText(), files.get(path).content.split('\n')[line]);
    const shown = all('.home-numbers strong').map(x => +x.textContent), notes = [...app.index.notes.values()].filter(n => !app.archived(n.path));
    check('the numbers are counted from the vault', shown[0] === notes.length && shown[1] === app.index.boards.size && shown[3] === notes.reduce((n, x) => n + x.meta.todo, 0), shown);
    await click(all('.home-numbers button')[0], 150); check('a number opens what it counts', app.state.view === 'library' && all('.lib-table tbody tr, .tile').length === notes.length);
    app.run('view.home'); await wait(150); const last = $('.home-side .home-row span').textContent; await click($('.home-side .home-row'), 150); check('where you were opens the note', app.state.view === 'notes' && $('input.title').value === last, last);
    app.run('view.home'); await wait(150); await click(byText('#view-home button', "Today's note"), 250); check("home opens today's note", /^Daily\//.test(app.state.current));
  });
  await step('panels', async () => { for (const id of ['files', 'side']) { const was = $(`#${id}`).hidden; await click($(`#toggle-${id}`)); check(`toggle ${id}`, $(`#${id}`).hidden === !was && $(`#toggle-${id}`).getAttribute('aria-expanded') === String(was)); await click($(`#toggle-${id}`)); } });
  await step('conflict', async () => {
    app.openNote('Welcome.md'); app.setMode('write'); await wait(50); window.mock.put('Welcome.md', 'other app'); const t = $('.sheet textarea'); t.focus(); t.setSelectionRange(0, 0); document.execCommand('insertText', false, 'mine '); await wait(800);
    check('conflict is shown', !$('.note .banner').hidden && files.get('Welcome.md').content === 'other app'); check('flush reports it', (await app.flush()) === false);
    await click(byText('.banner button', 'Keep mine'), 200); check('keep mine', files.get('Welcome.md').content.startsWith('mine # Welcome') && $('.note .banner').hidden); check('flush is clean', (await app.flush()) === true);
    window.mock.put('Welcome.md', 'changed outside'); await app.scan(); check('outside change appears', $('.sheet textarea').value === 'changed outside');
  });
  await step('unreadable vault', async () => {
    window.mock.broken = true; const keep = app.index.notes.size; await app.scan(); check('an unreadable folder keeps what is open', app.index.notes.size === keep && !$('#view-notes').hidden); window.mock.broken = false; await app.scan(); check('and works again', !app.unread);
  });
  await step('shortcuts', async () => { app.run('shortcuts'); await wait(40); check('shortcut list', all('.keys div').length > 12); dlg().close(); });
  await step('a disk that refuses', async () => {
    const bar = $('#unsaved'), budget = 'Projects/Budget.md', garden = 'Projects/Garden redesign.md'; app.show('library'); window.mock.full = true; app.setProperty(budget, 'status', 'doing'); await wait(800);
    check('a file that is not on screen says it is not saved', !bar.hidden && bar.textContent.includes('Budget') && bar.textContent.includes('The disk is full.'), bar.textContent); check('the bar leaves the view on screen', $('#view-library').clientHeight > 200 && $('#view-library').getBoundingClientRect().top >= bar.getBoundingClientRect().bottom - 1);
    check('quitting is held back', (await app.flush()) === false); window.mock.full = false; await click(byText('#unsaved button', 'Save again'), 300); check('saved again', bar.hidden && files.get(budget).content.includes('status: doing'));
    window.mock.full = true; $('#toast').textContent = ''; const name = app.index.notes.get(garden) ? garden : [...app.index.notes.keys()].find(p => app.index.backlinks(p).length > 1); await app.renameNote(name, 'Renamed on a full disk'); await wait(200);
    check('a rename does not claim links that were not written', !$('#toast').textContent.startsWith('Links updated'), $('#toast').textContent); check('and names the notes left', !bar.hidden && /Not saved/.test(bar.textContent)); window.mock.full = false; await click(byText('#unsaved button', 'Save again'), 400); check('links are written once the disk accepts', bar.hidden && ![...files.values()].some(f => f.content.includes(`[[${name.split('/').pop().replace('.md', '')}]]`)), bar.textContent);
  });
  await step('language', async () => {
    check('the palette offers the other language', app.commands.some(c => c.label === 'Passer en français')); app.run('calendars'); await wait(150); const pick = $('#language'); check('setup offers the language', [...pick.options].map(o => o.value).join() === 'auto,en,fr' && pick.value === 'auto', pick?.value); dlg().close();
  });
  const controls = all('button, input, select, textarea').filter(e => !e.hidden && !(e.getAttribute('aria-label') || e.textContent.trim() || e.labels?.length));
  check('every control has a name', controls.length === 0, controls.map(c => c.outerHTML.slice(0, 80)));
  if (stood) out.push('INFO the page was in the background: a timer stood in for the screen');
  return out;
}
