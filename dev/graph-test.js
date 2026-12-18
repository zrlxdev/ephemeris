// The galaxy as a graph: layouts, display settings, preview, menus, links drawn and taken away, stars moved by hand.
// Each setting must change what is drawn: the canvas is compared before and after, pixel by pixel.
// In the browser console at /web/index.html?access=granted :  (await import('/dev/graph-test.js')).run()
// Speed with 2,000 notes, at /web/index.html?access=granted&many=2000 :  (await import('/dev/graph-test.js')).speed()
import { steady } from './click-test.js';
const wait = ms => new Promise(r => setTimeout(r, ms));
const $ = (s, r = document) => r.querySelector(s), all = (s, r = document) => [...r.querySelectorAll(s)];

// Share of sampled pixels that differ between two drawings of the stars.
function shot(canvas) { return canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data; }
function differ(a, b) {
  let changed = 0, seen = 0;
  for (let i = 0; i < a.length; i += 64) { seen++; if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) + Math.abs(a[i + 3] - b[i + 3]) > 24) changed++; }
  return changed / seen;
}

export async function run() {
  const stood = await steady(), out = [], { app } = window, { map } = app, { files } = window.mock, garden = 'Projects/Garden redesign.md', budget = 'Projects/Budget.md', plants = 'Projects/Plant list.md';
  const check = (name, ok, got = '') => out.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` [${JSON.stringify(got)}]`}`);
  const step = async (name, fn) => { try { await fn(); } catch (e) { out.push(`FAIL ${name} threw ${e.message} ${e.stack.split('\n').slice(1, 4).map(l => l.trim().split('/').pop()).join(' < ')}`); } };
  const text = p => app.index.notes.get(p).content, star = name => map.nodes.find(n => n.name === name), dlg = () => all('dialog[open]').at(-1);
  const box = () => map.canvas.getBoundingClientRect(), at = (n, more = {}) => ({ clientX: box().left + n.sx, clientY: box().top + n.sy, bubbles: true, cancelable: true, button: 0, pointerId: 1, ...more });
  const pointer = (type, o) => map.canvas.dispatchEvent(new PointerEvent(type, o));
  const look = async change => { map.keep(change); map.snap(); await wait(30); map.snap(); return shot(map.canvas); };
  const menuItems = () => all('.menu [role^=menuitem] span').map(b => b.textContent);
  // A narrow window closes the panel when something else is used. The checks of the panel open it first.
  const side = async () => { if ($('#side').hidden) { app.panels.set('side', true); app.details.render(); await wait(20); } };
  const closeMenu = () => document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  map.canvas.setPointerCapture = () => {};
  app.show('map');
  map.keep({ layout: 'orbits', size: 1, thick: 1, names: 2, push: 1, pull: 1, centre: 1 });
  app.saveOwn('galaxy.pins', '{}');
  await side();
  await wait(300);

  await step('layouts', async () => {
    const places = {}, pictures = {}, radii = [];
    for (const layout of ['orbits', 'forces', 'circle', 'tree']) {
      pictures[layout] = await look({ layout });
      places[layout] = map.nodes.map(n => [n.x, n.y, n.z].map(v => Math.round(v)).join()).join(' ');
      if (layout === 'circle') radii.push(...map.nodes.filter(n => !n.core).map(n => Math.round(Math.hypot(n.goal.place[0], n.goal.place[2]))));
      check(`${layout}: the button names it`, $('.layout-pick').textContent === `Layout: ${{ orbits: 'Orbits', forces: 'Forces', circle: 'Circle', tree: 'Tree' }[layout]}`, $('.layout-pick').textContent);
      check(`${layout}: the panel names it`, $('#map-layout')?.value === layout, $('#map-layout')?.value);
      check(`${layout}: every star is on screen`, map.nodes.every(n => n.sx > 0 && n.sx < map.w && n.sy > 40 && n.sy < map.h), map.nodes.filter(n => !(n.sx > 0 && n.sx < map.w && n.sy > 40 && n.sy < map.h)).map(n => [n.name, Math.round(n.sx), Math.round(n.sy)]));
    }
    check('four different arrangements', new Set(Object.values(places)).size === 4);
    check('four different pictures', differ(pictures.orbits, pictures.forces) > 0.01 && differ(pictures.forces, pictures.circle) > 0.01 && differ(pictures.circle, pictures.tree) > 0.01);
    const tree = await look({ layout: 'tree' });
    check('tree: the home note is on top', map.nodes.find(n => n.core).goal.place[1] === Math.min(...map.nodes.filter(n => n.links).map(n => n.goal.place[1])));
    check('tree: a note sits one level under the note that leads to it', star('Plant list').goal.place[1] - star('Garden redesign').goal.place[1] === 72, [star('Plant list').goal.place, star('Garden redesign').goal.place]);
    check('tree: the children of a note are round it, under it', Math.abs(Math.hypot(star('Plant list').goal.place[0] - star('Garden redesign').goal.place[0], star('Plant list').goal.place[2] - star('Garden redesign').goal.place[2]) - Math.hypot(star('Budget').goal.place[0] - star('Garden redesign').goal.place[0], star('Budget').goal.place[2] - star('Garden redesign').goal.place[2])) < 0.01);
    check('circle: one circle round the home note', new Set(radii).size === 1, radii);
    check('tree picture kept', differ(tree, pictures.tree) < 0.01);
    map.keep({ layout: 'orbits' }); await wait(30);
    document.activeElement?.blur?.(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'l', bubbles: true })); check('L goes to the next layout', map.settings.layout === 'forces');
    app.run('galaxy.circle'); check('the command picks a layout', map.settings.layout === 'circle');
    $('.layout-pick').click(); await wait(30); check('the layout menu marks the present one', all('.menu [aria-checked=true]').map(b => b.textContent).join() === 'Circle' && menuItems().length === 4, menuItems());
    all('.menu button')[3].click(); await wait(30); check('and changes it', map.settings.layout === 'tree');
    await side(); const select = $('#map-layout'); select.value = 'forces'; select.dispatchEvent(new Event('change', { bubbles: true })); await wait(30);
    check('the panel changes it, and keeps the keyboard there', map.settings.layout === 'forces' && document.activeElement === $('#map-layout'), document.activeElement?.id);
    check('forces have their own sliders', ['map-push', 'map-pull', 'map-centre'].every(id => $(`#${id}`)), all('.slide input').map(i => i.id));
    check('kept for the next launch', JSON.parse(app.prefs.galaxy).layout === 'forces');
    check('Pause is for orbits only', all('.sky-tools button').every(b => b.hidden || !/^(Pause|Resume)$/.test(b.textContent)));
  });

  await step('settings', async () => {
    await look({ layout: 'forces' }); await side();
    for (const [key, low, high] of [['size', 0.5, 2.5], ['thick', 0.5, 3], ['names', 0, 4]]) {
      const input = $(`#map-${key}`), before = await look({ [key]: low });
      input.value = high; input.dispatchEvent(new Event('input', { bubbles: true })); map.snap();
      const after = shot(map.canvas);
      check(`${key}: the slider changes the picture`, map.settings[key] === high && differ(before, after) > 0.002, [map.settings[key], differ(before, after)]);
      input.dispatchEvent(new Event('change', { bubbles: true }));
      check(`${key}: kept once let go`, JSON.parse(app.prefs.galaxy)[key] === high);
      check(`${key}: says its value`, input.getAttribute('aria-valuetext') === input.previousElementSibling.textContent && !!input.previousElementSibling.textContent, input.getAttribute('aria-valuetext'));
    }
    map.keep({ names: 0 }); map.snap(); const none = map.nodes.filter(n => n.say > 0.5).length; map.keep({ names: 4 }); map.snap(); map.snap(); const many = map.nodes.filter(n => n.say > 0.5).length;
    check('names: from none to all that fit', none <= 1 && many >= 8, [none, many]);
    const spread = () => map.nodes.reduce((s, n) => s + Math.hypot(...n.goal.place), 0) / map.nodes.length, gap = () => { const a = star('Garden redesign').goal.place, b = star('Plant list').goal.place; return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
    await look({ push: 0.2 }); const tight = spread(); await look({ push: 3 }); const loose = spread();
    check('push apart spreads the stars', loose > tight * 1.3, [tight, loose]);
    await look({ push: 1, pull: 0.1 }); const slack = gap(); await look({ pull: 3 }); const taut = gap();
    check('pull along links brings linked notes closer', taut < slack, [slack, taut]);
    await look({ pull: 1, centre: 0 }); const free = spread(); await look({ centre: 3 }); const held = spread();
    check('pull to the middle gathers them', held < free, [free, held]);
    await side(); app.details.render(); await wait(20);
    const again = all('.map-tools button').find(b => b.textContent === 'Reset display');
    check('reset is offered once something changed', !!again && !again.disabled); again.click(); await wait(30);
    check('reset brings every setting back', ['size', 'thick', 'names', 'push', 'pull', 'centre'].every(k => map.settings[k] === ({ names: 2 }[k] ?? 1)) && all('.map-tools button').find(b => b.textContent === 'Reset display').disabled, map.settings);
  });

  await step('preview', async () => {
    await look({ layout: 'circle' });
    const n = star('Garden redesign');
    pointer('pointermove', at(n)); await wait(700);
    check('pointing at a star shows what it holds', !$('.star-peek').hidden && $('.star-peek strong').textContent === 'Garden redesign' && $('.star-peek p').textContent.startsWith('See Plant list and Budget'), $('.star-peek').textContent);
    check('with its folder, links and tags', $('.star-peek').textContent.includes('Projects, 3 links') && $('.star-peek').textContent.includes('#home'), $('.star-peek').textContent);
    const r = $('.star-peek').getBoundingClientRect(), s = map.host.getBoundingClientRect();
    check('inside the window', r.left >= s.left && r.right <= s.right && r.top >= s.top && r.bottom <= s.bottom, [r.left, r.right, r.top, r.bottom]);
    pointer('pointermove', { clientX: box().left + 5, clientY: box().top + map.h - 5, bubbles: true }); await wait(50);
    check('and goes away with the pointer', $('.star-peek').hidden);
    pointer('pointermove', at(star('Supplier'))); await wait(700);
    check('a note not written yet says so', $('.star-peek').textContent.includes('Not written yet'), $('.star-peek').textContent);
    pointer('pointerleave', { bubbles: true }); await wait(20);
    check('gone when the pointer leaves the sky', $('.star-peek').hidden);
  });

  await step('menus', async () => {
    const n = star('Garden redesign');
    map.canvas.dispatchEvent(new MouseEvent('contextmenu', at(n))); await wait(30);
    const items = menuItems();
    check('a right click on a star: its own actions first', items.slice(0, 3).join() === 'Open note,Link to another note...,Remove a link...', items);
    check('then those of any note', items.includes('Rename...') && items.includes('Move to Trash') && items.includes('Set type...'), items);
    check('the keyboard is in the menu', document.activeElement?.closest('.menu'));
    closeMenu();
    map.canvas.dispatchEvent(new MouseEvent('contextmenu', { clientX: box().left + 4, clientY: box().top + map.h - 4, bubbles: true, cancelable: true })); await wait(30);
    check('a right click on the sky: layouts and settings', ['Show it whole', 'Orbits', 'Forces', 'Circle', 'Tree', 'Galaxy settings', 'New note'].every(x => menuItems().includes(x)), menuItems());
    all('.menu button').find(b => b.textContent === 'Forces').click(); await wait(30); check('the sky menu changes the layout', map.settings.layout === 'forces');
    map.snap(); map.select(star('Budget')); map.canvas.focus();
    map.canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true })); await wait(30);
    check('Shift F10 opens the menu of the selected star', menuItems()[0] === 'Open note' && menuItems().includes('Keep it where it is'), menuItems());
    closeMenu();
    const more = $('.star-card button[aria-haspopup=menu]');
    check('the card of a star has the same menu', !!more && more.getAttribute('aria-label') === 'Actions for Budget'); more.click(); await wait(30);
    check('and it opens', menuItems()[0] === 'Open note'); closeMenu();
    check('the card shows the start of the note', $('.star-card .card-text')?.textContent.startsWith('Item Cost'), $('.star-card .card-text')?.textContent);
    map.whole(); await wait(30);
  });

  await step('links', async () => {
    await look({ layout: 'circle' });
    const before = text(plants), a = star('Plant list'), b = star('Budget');
    pointer('pointerdown', at(a, { altKey: true })); pointer('pointermove', at(b, { altKey: true })); map.draw();
    check('Option and drag draws a link to the star under the pointer', map.linking?.over === b);
    pointer('pointerup', at(b, { altKey: true })); await wait(50);
    check('let go: the link is written at the end of the first note', text(plants) === `${before.replace(/\s+$/, '')}\n\n[[Budget]]\n`, text(plants).slice(-30));
    check('and drawn', app.linked(plants, budget) && map.edges.some(e => (e.a.id === plants && e.b.id === budget) || (e.b.id === plants && e.a.id === budget)));
    check('the message offers to undo', $('#toast').textContent.startsWith('Plant list now links to Budget.') && !!$('#toast button'), $('#toast').textContent);
    $('#toast button').click(); await wait(50);
    check('undo puts the text back', text(plants) === before && !app.linked(plants, budget), text(plants).slice(-30));
    await wait(800); check('and to the file', files.get(plants).content === before, files.get(plants).content.slice(-30));
    pointer('pointerdown', at(a, { altKey: true })); pointer('pointermove', { ...at(a), clientX: at(a).clientX + 30, altKey: true }); pointer('pointerup', { ...at(a), clientX: at(a).clientX + 30 }); await wait(20);
    check('let go over nothing: nothing is written, and it says why', text(plants) === before && $('#toast').textContent.includes('another star'), $('#toast').textContent);
    pointer('pointerdown', at(star('Supplier'), { altKey: true })); pointer('pointermove', at(star('2026-12-15'), { altKey: true })); pointer('pointerup', at(star('2026-12-15'), { altKey: true })); await wait(20);
    check('two notes not written yet cannot be linked', $('#toast').textContent.includes('Neither note is written'), $('#toast').textContent);

    map.canvas.dispatchEvent(new MouseEvent('contextmenu', at(star('Supplier')))); await wait(30);
    all('.menu button').find(b => b.textContent === 'Link to another note...').click(); await wait(50);
    check('from a note not written yet, the dialog says where the link goes', dlg()?.textContent.includes('goes into the note you choose'), dlg()?.textContent);
    const input = $('input', dlg()); input.value = 'Plant'; input.dispatchEvent(new Event('input')); await wait(30);
    check('the names of notes are offered', all('.suggest [role=option]').map(o => o.textContent).some(x => x.startsWith('Plant list')), all('.suggest [role=option]').map(o => o.textContent));
    input.value = 'Plant list'; $('form', dlg()).requestSubmit(); await wait(80);
    check('the link goes into the written note', !dlg() && text(plants).endsWith('\n\n[[Supplier]]\n') && app.linked(plants, '?supplier'), text(plants).slice(-30));

    app.run('note.link'); await wait(50);
    const own = $('input', dlg()); own.value = 'A note to write'; $('form', dlg()).requestSubmit(); await wait(80);
    check('a name that is no note yet makes a star not written yet', app.linked(app.state.current, '?a note to write'), app.state.current);
    app.run('note.link'); await wait(50); $('input', dlg()).value = 'A note to write'; $('form', dlg()).requestSubmit(); await wait(50);
    check('twice: it says they are linked already', $('.error', dlg())?.textContent === 'These two notes are linked already.', $('.error', dlg())?.textContent); dlg().close();

    // Budget links to Supplier; Garden redesign links to Budget and Budget back to Garden redesign.
    const g = text(garden), bud = text(budget);
    map.canvas.dispatchEvent(new MouseEvent('contextmenu', at(star('Budget')))); await wait(30);
    all('.menu button').find(b => b.textContent === 'Remove a link...').click(); await wait(50);
    const rows = all('.unlinks li', dlg()).map(li => li.textContent);
    check('every link of the note, and where it is written', rows.some(r => r.startsWith('Garden redesign') && r.includes('Written in both notes')) && rows.some(r => r.startsWith('Supplier') && r.includes('Written in Budget')), rows);
    check('the keyboard starts on the first button', document.activeElement === $('.unlinks button', dlg()));
    all('.unlinks li', dlg()).find(li => li.textContent.startsWith('Garden redesign')).querySelector('button').click(); await wait(50);
    check('removed in both notes, words kept', text(garden) === g.replace('[[Budget]]', 'Budget').replace('[[Budget|costs]]', 'costs') && text(budget) === bud.replaceAll('[[Garden redesign]]', 'Garden redesign') && !app.linked(garden, budget), [text(garden).slice(0, 200), text(budget)]);
    check('the row says so', all('.unlinks li', dlg()).find(li => li.textContent.startsWith('Garden redesign')).textContent.endsWith('Removed'));
    $('#toast button').click(); await wait(50);
    check('undo puts both back', text(garden) === g && text(budget) === bud && app.linked(garden, budget));
    dlg().close();
    const alias = 'Writing guide', w = 'Guide/Writing guide.md', wt = text(w);
    app.edit(w, `${wt}\nSee [[Welcome|the welcome page]] and [Welcome](Welcome.md#start).\n`); await wait(20);
    app.unlink(w, 'Welcome.md'); await wait(20);
    check('a link with other words keeps those words, a Markdown link too', text(w).endsWith('See the welcome page and Welcome.\n') && !app.linked(w, 'Welcome.md'), text(w).slice(-60));
    $('#toast button').click(); await wait(20); app.edit(w, wt); void alias;
  });

  await step('pins', async () => {
    await look({ layout: 'forces' });
    const n = star('Plant list'), from = at(n), to = { ...from, clientX: from.clientX + 60, clientY: from.clientY - 40 };
    pointer('pointerdown', from); pointer('pointermove', { ...from, clientX: from.clientX + 30, clientY: from.clientY - 20 }); pointer('pointermove', to); pointer('pointerup', to);
    map.draw();
    check('in the forces layout a star follows the hand', Math.hypot(n.sx + box().left - to.clientX, n.sy + box().top - to.clientY) < 3, [n.sx + box().left, to.clientX, n.sy + box().top, to.clientY]);
    await wait(20);
    const pins = JSON.parse(app.own['galaxy.pins']);
    check('and stays there, kept with the vault', plants in pins && map.pinned(plants), pins);
    const place = [...n.goal.place]; map.snap();
    check('the others move, it does not', Math.hypot(...n.goal.place.map((v, i) => v - place[i])) < 0.01);
    check('a broken ring marks it', map.pinCount === 1);
    map.refresh(); map.snap(); check('after a refresh it is still there', Math.hypot(...star('Plant list').goal.place.map((v, i) => v - place[i])) < 0.01);
    map.canvas.dispatchEvent(new MouseEvent('contextmenu', at(star('Plant list')))); await wait(30);
    check('its menu lets it move again', menuItems().includes('Let it move again')); all('.menu button').find(b => b.textContent === 'Let it move again').click(); await wait(20);
    check('and it is no longer kept', !(plants in JSON.parse(app.own['galaxy.pins'])) && !map.pinned(plants));
    map.pinHere(star('Plant list')); map.moved(plants, 'Projects/Plants.md');
    check('a renamed note keeps its place', 'Projects/Plants.md' in JSON.parse(app.own['galaxy.pins']) && !(plants in JSON.parse(app.own['galaxy.pins'])));
    map.moved('Projects/Plants.md', plants); await side(); app.details.render(); await wait(20);
    const free = all('.map-tools button').find(b => b.textContent === 'Let 1 star move again');
    check('the panel can let every star move again', !!free); free?.click(); await wait(20);
    check('and does', map.pinCount === 0);
    await look({ layout: 'circle' });
    const c = star('Plant list'), was = [c.sx, c.sy];
    pointer('pointerdown', at(c)); pointer('pointermove', { ...at(c), clientX: at(c).clientX + 80 }); pointer('pointerup', { ...at(c), clientX: at(c).clientX + 80 }); map.snap();
    check('in other layouts a drag turns the sky, the star keeps its place in it', !map.dragging && map.pinCount === 0 && (Math.abs(c.sx - was[0]) > 1 || Math.abs(c.sy - was[1]) > 1));
    map.whole();
  });

  await step('around a note', async () => {
    app.explore(garden); await wait(50);
    for (const layout of ['forces', 'circle', 'tree']) {
      await look({ layout });
      check(`${layout} around a note: it holds the middle`, map.nodes.find(n => n.core)?.id === garden && map.nodes.length === map.shown.now, map.nodes.find(n => n.core)?.id);
    }
    check('around a note nothing is pinned by hand', map.pinCount === 0);
    map.set({ around: false }); map.keep({ layout: 'orbits' }); map.whole();
  });

  return { passed: out.filter(x => x.startsWith('PASS')).length, failed: out.filter(x => x.startsWith('FAIL')), stood };
}

// Time of each part of a frame with the vault there is (open with ?many=2000). A frame has 16 ms at 60 frames a second.
export async function speed() {
  await steady();
  const { app } = window, { map } = app, out = { notes: map.nodes.length, links: map.edges.length };
  const ms = fn => { const t0 = performance.now(); fn(); return performance.now() - t0; };
  const median = list => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
  app.show('map');
  for (const layout of ['orbits', 'forces', 'circle', 'tree']) {
    const change = ms(() => map.keep({ layout }));
    const row = { change: +change.toFixed(1) };
    if (layout === 'forces') {
      const steps = [];
      while (map.sim.moving) steps.push(ms(() => map.sim.step()));
      row.forceStep = +median(steps).toFixed(1);
      row.forceSteps = steps.length;
      row.forceAll = +steps.reduce((a, b) => a + b, 0).toFixed(0);
    }
    map.snap();
    const draws = Array.from({ length: 15 }, () => ms(() => map.draw(true)));
    row.draw = +median(draws).toFixed(1);
    row.drawWorst = +Math.max(...draws).toFixed(1);
    out[layout] = row;
  }
  map.keep({ layout: 'orbits' });
  return out;
}
