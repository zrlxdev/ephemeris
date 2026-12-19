// Boards: shapes, links, pictures and documents, the right click menus, copies, alignment, layers, the map,
// and the file after all of it: still in the JSON Canvas format, and read back as it was.
// In the browser console at /web/index.html?access=granted :  (await import('/dev/board-test.js')).run()
import { steady } from './click-test.js';
import { boardText, parseBoard, problems } from '/web/js/board.js';
const wait = ms => new Promise(r => setTimeout(r, ms));
const $ = (s, r = document) => r.querySelector(s), all = (s, r = document) => [...r.querySelectorAll(s)];

export async function run() {
  const stood = await steady(), out = [], { app } = window, b = app.boards, path = 'Boards/Garden ideas.canvas';
  const check = (name, ok, got = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` [${JSON.stringify(got)}]`}`);
  const step = async (name, fn) => { try { await fn(); } catch (e) { out.push(`FAIL ${name} threw ${e.message} ${e.stack.split('\n').slice(1, 4).map(l => l.trim().split('/').pop()).join(' < ')}`); all('dialog[open]').forEach(d => d.close()); document.querySelector('.menu') && document.body.click(); } };
  const board = () => parseBoard(app.index.boards.get(path).content), node = id => board().nodes.find(n => n.id === id), card = id => $(`#view-boards .card[data-id="${id}"]`);
  const ids = () => board().nodes.map(n => n.id), newest = before => board().nodes.filter(n => !before.includes(n.id));
  const key = (el, k, more = {}) => { el.focus({ preventScroll: true }); el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more })); };
  const pick = list => { b.pick(list); };
  const menuItems = () => all('.menu [role^=menuitem] span').map(x => x.textContent), choose = async label => { const it = all('.menu [role^=menuitem]').find(x => x.querySelector('span').textContent === label); if (!it) throw new Error(`no menu item ${label}`); it.click(); await wait(60); };
  const closeMenu = () => $('.menu')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const centre = el => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const stage = () => $('#view-boards .stage');
  const edit = async text => { await wait(60); const ta = $('#view-boards .card.writing textarea'); ta.value = text; ta.dispatchEvent(new Event('input')); b.finish(); await wait(60); };

  app.openBoard(path);
  await wait(400);
  check('the board is open', !!card('n1'), all('#view-boards .card').length);

  await step('board actions menu', async () => {
    $('#view-boards [aria-label="Board actions"]').click(); await wait(60);
    check('the ⋯ button of a board opens its menu', menuItems().length > 2, menuItems());
    $('.menu')?.remove();
  });

  await step('shapes', async () => {
    let before = ids();
    b.addShape('diamond', [900, 0]); await edit('Decide');
    const d = newest(before)[0];
    check('a diamond is written as Advanced Canvas writes it', d?.type === 'text' && d.styleAttributes?.shape === 'diamond' && d.width === 200 && d.height === 160, d);
    check('it is drawn as a diamond', card(d.id)?.classList.contains('shape-diamond') && $('.outline polygon', card(d.id))?.getAttribute('points') === '50,1 99,50 50,99 1,50');
    check('its name says what it is', card(d.id)?.getAttribute('aria-label') === 'Decide, diamond', card(d.id)?.getAttribute('aria-label'));
    before = ids(); b.addShape('circle', [1100, 0]); await edit('');
    const c = newest(before)[0];
    check('an empty shape stays', c?.styleAttributes?.shape === 'circle' && getComputedStyle(card(c.id)).borderRadius === '50%', c);
    before = ids(); b.addText([1100, 300]); await edit('');
    check('an empty written card still goes away', ids().length === before.length);
    pick([d.id]); await wait(30);
    const shapeButton = all('.picked button').find(x => x.textContent === 'Shape'); shapeButton.click(); await wait(30);
    check('the shape menu marks the shape in use', all('.menu [aria-checked=true] span').map(x => x.textContent).join() === 'Diamond', menuItems());
    await choose('Pill');
    check('the shape changes', node(d.id).styleAttributes.shape === 'pill' && card(d.id).classList.contains('shape-pill') && !$('.outline', card(d.id)));
    all('.picked button').find(x => x.textContent === 'Shape').click(); await wait(30); await choose('Rectangle');
    check('a rectangle is an ordinary card again', !('styleAttributes' in node(d.id)) && !card(d.id).classList.contains('shape'), node(d.id));
    b.undo(); b.undo(); await wait(30);
    check('undo brings the diamond back', node(d.id).styleAttributes?.shape === 'diamond');
    window.shapes = [d.id, c.id];
  });

  await step('web links', async () => {
    let before = ids();
    b.addLink([0, 700]); await wait(60);
    const dlg = all('dialog[open]').at(-1), input = $('input', dlg);
    input.value = 'not a site'; $('form', dlg).requestSubmit(); await wait(60);
    check('a wrong address is refused', /not a web address/.test($('.error', dlg).textContent) && ids().length === before.length, $('.error', dlg).textContent);
    input.value = 'example.org/plants'; $('form', dlg).requestSubmit(); await wait(80);
    const l = newest(before)[0];
    check('an address without https gets it', l?.type === 'link' && l.url === 'https://example.org/plants' && l.width === 300, l);
    check('the card shows the site', card(l.id)?.querySelector('.card-name').textContent === 'example.org');
    before = ids(); await b.pasted({ text: '  https://example.org/a?b=1 ' }, [300, 700]);
    check('a pasted address becomes a link', newest(before)[0]?.url === 'https://example.org/a?b=1', newest(before));
    before = ids(); await b.pasted({ text: 'Remember the **watering**' }, [600, 700]);
    check('pasted text becomes a written card', newest(before)[0]?.text === 'Remember the **watering**' && newest(before)[0].type === 'text');
    before = ids(); await b.pasted({ text: 'https://user@evil.example' }, [900, 700]);
    check('an address that hides its site stays text', newest(before)[0]?.type === 'text');
    before = ids();
    const data = new DataTransfer(); data.setData('text/uri-list', '# from a browser\nhttps://example.net/seeds');
    const [x, y] = centre(stage());
    stage().dispatchEvent(new DragEvent('dragover', { dataTransfer: data, bubbles: true, cancelable: true, clientX: x, clientY: y }));
    check('a dragged link is welcome', stage().classList.contains('drop'));
    stage().dispatchEvent(new DragEvent('drop', { dataTransfer: data, bubbles: true, cancelable: true, clientX: x, clientY: y })); await wait(60);
    check('a link dropped from a browser becomes a card', newest(before)[0]?.url === 'https://example.net/seeds' && !stage().classList.contains('drop'), newest(before));
  });

  await step('pictures and documents', async () => {
    let before = ids();
    await b.pasted({ files: ['Pictures/plan.png', 'Papers/quote.pdf'] }, [0, 1000]);
    const made = newest(before);
    check('pasted files become cards', made.map(n => n.file).join() === 'Pictures/plan.png,Papers/quote.pdf', made);
    check('a document card is tall like a page', made[1]?.width === 240 && made[1]?.height === 320, made[1]);
    check('cards do not cover each other', made.length === 2 && !(made[0].x < made[1].x + made[1].width && made[1].x < made[0].x + made[0].width && made[0].y < made[1].y + made[1].height && made[1].y < made[0].y + made[0].height));
    check('a picture and a PDF document', card(made[0].id)?.classList.contains('of-image') && card(made[1].id)?.classList.contains('of-pdf') && card(made[1].id).getAttribute('aria-label') === 'quote.pdf, PDF document');
    check('both are chosen', b.picked.size === 2 && made.every(n => b.picked.has(n.id)));
    pick([made[1].id]); await wait(30);
    check('a document opens in its own app', all('.picked button')[0]?.textContent === 'Open');
    window.opened = []; b.open(made[1].id); await wait(60);
    check('Open asks the Mac to open it', window.opened.join() === 'Papers/quote.pdf', window.opened);
    before = ids();
    const box = stage().getBoundingClientRect();
    await b.dropped({ x: box.left + 200, y: box.top + 150, files: ['Pictures/plan.png'], skipped: ['Holiday photos'] }); await wait(60);
    const d = newest(before)[0], at = b.cam;
    check('a file dropped from the Finder lands where it was dropped, or at the nearest free place', d && Math.hypot(d.x + d.width / 2 - (200 - at.x) / at.k, d.y + d.height / 2 - (150 - at.y) / at.k) <= 130, [d, at]);
    check('folders dropped with them are named', all('.toast').some(x => x.textContent.includes('Holiday photos')), all('.toast').map(x => x.textContent));
    before = ids(); await b.pasted({ problem: 'quote.pdf could not be copied into the vault.' });
    check('a copy that failed is told and adds nothing', ids().length === before.length && all('.toast').some(x => x.textContent.includes('could not be copied')));
  });

  await step('duplicate and copies', async () => {
    let before = ids();
    key(card('n2'), 'd', { metaKey: true }); await wait(60);
    const copy = newest(before);
    check('⌘D duplicates the chosen card', copy.length === 1 && copy[0].file === 'Projects/Plant list.md' && copy[0].x === node('n2').x + 30 && copy[0].y === node('n2').y + 30, copy);
    check('⌘D on a board does not open the daily note', app.state.view === 'boards');
    check('the copy is chosen', b.picked.size === 1 && b.picked.has(copy[0].id));
    b.undo(); await wait(30);
    check('undo takes the copy away', ids().length === before.length);
    pick(['g1']); await wait(30);
    before = ids(); all('.picked button').find(x => x.textContent === 'Duplicate').click(); await wait(60);
    const group = newest(before);
    check('a duplicated group takes its cards and their connection', group.length === 3 && board().edges.filter(e => group.some(n => n.id === e.fromNode) && group.some(n => n.id === e.toNode)).length === 1, group.map(n => n.id));
    check('the copied group lies under its cards', board().nodes.findIndex(n => n.id === group.find(x => x.type === 'group').id) < board().nodes.findIndex(n => n.id === group.find(x => x.type !== 'group').id));
    b.undo(); await wait(30);
    pick(['n1', 'n2']); await wait(30);
    key(card('n1'), 'c', { metaKey: true }); await wait(30);
    check('⌘C keeps the cards', parseBoard(b.clip).nodes.length === 2 && parseBoard(b.clip).edges.length === 1);
    b.pointer = [2000, 2000]; before = ids();
    key(card('n1'), 'v', { metaKey: true }); await wait(60);
    const pasted = newest(before);
    check('⌘V puts them where the pointer is', pasted.length === 2 && Math.abs(Math.min(...pasted.map(n => n.x)) + (Math.max(...pasted.map(n => n.x + n.width)) - Math.min(...pasted.map(n => n.x))) / 2 - 2000) <= 10, pasted);
    check('with new names and their connection', pasted.every(n => !['n1', 'n2'].includes(n.id)) && board().edges.some(e => e.fromNode === pasted[0].id && e.toNode === pasted[1].id));
    b.pointer = null;
    before = ids(); pick([pasted[0].id]); key(card(pasted[0].id), 'x', { metaKey: true }); await wait(60);
    check('⌘X takes the card off and keeps it', ids().length === before.length - 1 && parseBoard(b.clip).nodes[0].file === pasted[0].file);
    b.undo(); b.undo(); await wait(30);
  });

  await step('⌥ drag', async () => {
    const before = ids(), el = card('t1'), [x, y] = centre(el), was = node('t1');
    stage().setPointerCapture = () => {};
    const o = { bubbles: true, cancelable: true, button: 0, pointerId: 1, altKey: true };
    el.dispatchEvent(new PointerEvent('pointerdown', { ...o, clientX: x, clientY: y }));
    for (const d of [20, 80]) stage().dispatchEvent(new PointerEvent('pointermove', { ...o, clientX: x + d, clientY: y }));
    stage().dispatchEvent(new PointerEvent('pointerup', { ...o, clientX: x + 80, clientY: y })); await wait(60);
    const copy = newest(before)[0];
    check('⌥ drag leaves the card and moves a copy', copy?.text === was.text && node('t1').x === was.x && copy.x > was.x, [copy, was]);
    const again = ids();
    card('t1').dispatchEvent(new PointerEvent('pointerdown', { ...o, clientX: x, clientY: y }));
    stage().dispatchEvent(new PointerEvent('pointerup', { ...o, clientX: x, clientY: y })); await wait(60);
    check('⌥ click without moving copies nothing', ids().length === again.length && all('#view-boards .card').length === board().nodes.length);
    b.undo(); await wait(30);
  });

  await step('alignment and layers', async () => {
    const three = ['n1', 'n2', 't1'];
    pick(three); await wait(30);
    all('.picked button').find(x => x.textContent === 'Align').click(); await wait(30);
    check('the align menu', menuItems().join('|') === 'Align left edges|Align centres|Align right edges|Align top edges|Align middles|Align bottom edges|Space evenly across|Space evenly down', menuItems());
    await choose('Align left edges');
    check('align left edges', new Set(three.map(id => node(id).x)).size === 1, three.map(id => node(id).x));
    check('cards are drawn where the file says', three.every(id => card(id).style.left === `${node(id).x}px`));
    all('.picked button').find(x => x.textContent === 'Align').click(); await wait(30); await choose('Space evenly down');
    const ys = three.map(id => node(id)).sort((a, c) => a.y - c.y), gaps = [ys[1].y - ys[0].y - ys[0].height, ys[2].y - ys[1].y - ys[1].height];
    check('space evenly down', Math.abs(gaps[0] - gaps[1]) <= 1, gaps);
    check('positions stay whole numbers', board().nodes.every(n => Number.isInteger(n.x) && Number.isInteger(n.y)));
    b.undo(); b.undo(); await wait(30);
    pick(['g1', 'l1']); await wait(30);
    const inside = node('n1').x, group = node('g1').x;
    all('.picked button').find(x => x.textContent === 'Align').click(); await wait(30); await choose('Align right edges');
    check('a group takes its cards when it is aligned', node('n1').x - inside === node('g1').x - group && node('g1').x !== group, [node('n1').x, inside, node('g1').x, group]);
    b.undo(); await wait(30);
    stage().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: centre(card('t1'))[0], clientY: centre(card('t1'))[1] })); await wait(30);
    await choose('Bring to front');
    check('bring to front', ids().at(-1) === 't1' && +card('t1').style.zIndex > +card('n1').style.zIndex, ids());
    stage().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: centre(card('t1'))[0], clientY: centre(card('t1'))[1] })); await wait(30);
    await choose('Send to back');
    check('send to back stays above the group', ids()[0] === 'g1' && ids()[1] === 't1', ids());
    b.undo(); b.undo(); await wait(30);
  });

  await step('right click menus', async () => {
    const menuOn = async (x, y) => { stage().dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y })); await wait(30); return menuItems(); };
    let items = await menuOn(...centre(card('t1')));
    check('a written card: its actions', ['Write', 'Turn into a note', 'Connect', 'Duplicate', 'Copy', 'Colour...', 'Shape...', 'Bring to front', 'Send to back', 'Remove'].every(x => items.includes(x)), items);
    check('the card is chosen', b.picked.size === 1 && b.picked.has('t1'));
    await choose('Colour...');
    check('colour opens its own menu', menuItems().includes('No colour') && menuItems().includes('Green'), menuItems());
    await choose('Green');
    check('the colour is set', node('t1').color === '4');
    items = await menuOn(...centre(card('n1')));
    check('a note: no shape, and it is taken off rather than removed', items.includes('Open note') && !items.includes('Shape...') && items.includes('Take off'), items);
    closeMenu(); pick(['n1', 'n2']); await wait(30);
    items = await menuOn(...centre(card('n2')));
    check('several cards: group and align', items.includes('Group') && items.includes('Align...') && items.includes('Take them off') && !items.includes('Connect'), items);
    closeMenu();
    const r = stage().getBoundingClientRect(); b.whole(false); await wait(30);
    items = await menuOn(r.left + 20, r.bottom - 20);
    const spot = [(20 - b.cam.x) / b.cam.k, (r.height - 20 - b.cam.y) / b.cam.k];
    check('an empty place: what can be added there', ['Add a note here...', 'Write a card here', 'Add a shape...', 'Add a web link...', 'Paste', 'Select all', 'Show the whole board', 'Hide the map'].every(x => items.includes(x)) && !items.includes('Add pictures or files...'), items);
    const before = ids();
    await choose('Write a card here'); await edit('Here');
    const made = newest(before)[0];
    check('the card is written where the menu was opened', made && Math.abs(made.x + made.width / 2 - spot[0]) <= 10 && Math.abs(made.y + made.height / 2 - spot[1]) <= 10, [made, spot]);
    const wire = $('#view-boards .wires [data-wire="e1"]');
    const p = wire.getPointAtLength(wire.getTotalLength() / 2), m = wire.getScreenCTM(), at = new DOMPoint(p.x, p.y).matrixTransform(m);
    items = await menuOn(at.x, at.y);
    check('a connection: its actions', items.join('|') === 'Change label|Turn around|Hide arrow|Remove' && b.wire === 'e1', items);
    closeMenu();
    pick(['t1']); await wait(30);
    key(card('t1'), 'F10', { shiftKey: true }); await wait(30);
    check('⇧F10 opens the menu of a card', menuItems().includes('Write') && document.activeElement.closest('.menu'), menuItems());
    closeMenu(); await wait(30);
    stage().focus(); key(stage(), 'F10', { shiftKey: true }); await wait(30);
    check('⇧F10 on the board opens the menu of a place', menuItems().includes('Write a card here'), menuItems());
    closeMenu();
  });

  await step('the map', async () => {
    b.whole(false); await wait(60);
    const map = $('.board-map');
    check('the map shows every card', !map.hidden && all('rect', map).length === board().nodes.length + 1, [map.hidden, all('rect', map).length, board().nodes.length]);
    check('chosen cards stand out on the map', (() => { pick(['n2']); return all('.board-map .map-card.on').length === 1; })());
    const view = $('.map-view', map), wide = +view.getAttribute('width');
    b.zoom(2.5, undefined, undefined, false); await wait(30);
    check('the outline of the view follows the zoom', Math.abs(+view.getAttribute('width') - wide / 2.5) < 1, [view.getAttribute('width'), wide]);
    map.setPointerCapture = () => {};
    const g = $('.map-card', map).getBoundingClientRect();
    map.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, pointerId: 1, clientX: g.left + g.width / 2, clientY: g.top + g.height / 2 }));
    map.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1 }));
    const first = board().nodes.find(n => n.type !== 'group'), mid = [(stage().clientWidth / 2 - b.cam.x) / b.cam.k, (stage().clientHeight / 2 - b.cam.y) / b.cam.k];
    check('a click on the map moves the view there', Math.abs(mid[0] - (first.x + first.width / 2)) < 30 && Math.abs(mid[1] - (first.y + first.height / 2)) < 30, [mid, first]);
    const button = all('.board-tools button').find(x => x.textContent === 'Map');
    button.click(); await wait(30);
    check('the map can be hidden, and this is kept for the vault', map.hidden && button.getAttribute('aria-pressed') === 'false' && window.mock.own.boardMap === 'false');
    button.click(); await wait(30);
    check('and shown again', !map.hidden && window.mock.own.boardMap === 'true');
  });

  await step('commands', async () => {
    const shown = async q => { app.find(q); await wait(80); const names = all('.palette .result-name').map(x => x.textContent); $('dialog.palette')?.close(); await wait(30); return names; };
    const here = await shown('> board:');
    check('a board brings its commands to the search box', ['Board: add a note', 'Board: write a card', 'Board: add a shape', 'Board: add a web link', 'Board: select every card', 'Board: show the whole board', 'Board: show or hide the map'].every(x => here.includes(x)), here);
    app.run('board.all'); await wait(40); check('select every card', b.picked.size === board().nodes.length && b.picked.size > 0, b.picked.size);
    const was = b.mapOn; app.run('board.map'); await wait(40); check('show or hide the map', b.mapOn === !was && $('.board-map').hidden === was); app.run('board.map'); await wait(40);
    app.run('board.shape'); await wait(60); check('add a shape opens the shapes', menuItems().length >= 4, menuItems()); closeMenu(); await wait(30);
    app.show('notes'); await wait(60); const away = await shown('> board:'); check('and takes them away elsewhere', !away.some(x => x.startsWith('Board:')), away);
    app.openBoard(path); await wait(200);
  });
  await step('the file', async () => {
    await wait(1200);
    const text = app.index.boards.get(path).content, now = parseBoard(text);
    check('the board keeps to the JSON Canvas format', problems(now).length === 0, problems(now));
    check('what another app wrote is kept', now.metadata?.version === '1.0' && now.nodes.find(n => n.id === 'l1')?.kept === 'by another app');
    check('the file is written one card per line, as Obsidian writes it', text === boardText(now) && [...now.nodes, ...now.edges].every(x => text.includes(`\n\t\t${JSON.stringify(x)}`)));
    check('the file on disk is the same', window.mock.files.get(path).content === text);
    b.load();
    app.show('notes'); await wait(60); app.show('boards'); await wait(200);
    const again = board();
    check('read back, the board is the same', JSON.stringify(again) === JSON.stringify(now));
    check('and so is what is drawn', again.nodes.every(n => { const el = card(n.id); return el && el.style.left === `${n.x}px` && el.style.top === `${n.y}px` && el.style.width === `${n.width}px` && el.style.height === `${n.height}px`; }) && all('#view-boards .card').length === again.nodes.length);
    check('shapes come back as shapes', window.shapes.every(id => card(id)?.classList.contains('shape')));
  });

  out.push(`${out.filter(l => l.startsWith('PASS')).length} passed, ${out.filter(l => l.startsWith('FAIL')).length} failed${stood ? ' (timers stood in for frames)' : ''}`);
  return out;
}
