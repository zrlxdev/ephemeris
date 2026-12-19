// Measures text contrast in every view, and over the nebula while it turns. Same stand-in data as click-test.js.
// In the browser console:  (await import('/dev/contrast.js')).run()
const wait = ms => new Promise(r => setTimeout(r, ms));
const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }), pen = canvas.getContext('2d', { willReadFrequently: true });
const parse = c => { pen.clearRect(0, 0, 1, 1); pen.fillStyle = c; pen.fillRect(0, 0, 1, 1); const d = pen.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
const over = (a, b) => a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3]));
const light = c => { const [r, g, b] = c.map(v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// Brightest point of the sky behind an element, over a full turn.
async function brightest() {
  const { rotation } = await import('/web/js/sky.js'), { map } = window.app, sky = map.host.querySelector('.sky');
  const c = Object.assign(document.createElement('canvas'), { width: 220, height: 140 }), g = c.getContext('2d', { willReadFrequently: true });
  const top = new Float32Array(220 * 140 * 3);
  // The nebula only: the point stars are covered by the dark halo around each word (--night).
  const stars = map.sky.count; map.sky.count = 0;
  for (let i = 0; i < 48; i++) for (const pitch of [-0.6, 0, 0.42, 0.9]) {
    map.sky.draw(map.w, map.h, rotation(i * 0.1309, pitch), map.focal);
    g.drawImage(sky, 0, 0, 220, 140);
    const d = g.getImageData(0, 0, 220, 140).data;
    for (let p = 0; p < 220 * 140; p++) if (light([d[p * 4], d[p * 4 + 1], d[p * 4 + 2]]) > light([top[p * 3], top[p * 3 + 1], top[p * 3 + 2]])) for (let k = 0; k < 3; k++) top[p * 3 + k] = d[p * 4 + k];
  }
  map.sky.count = stars; map.draw(true);
  const box = sky.getBoundingClientRect();
  return el => {
    const r = el.getBoundingClientRect(); let worst = [8, 13, 14];
    for (let y = Math.max(0, Math.floor((r.top - box.top) / box.height * 140)); y < Math.min(140, (r.bottom - box.top) / box.height * 140); y++)
      for (let x = Math.max(0, Math.floor((r.left - box.left) / box.width * 220)); x < Math.min(220, (r.right - box.left) / box.width * 220); x++) { const p = (y * 220 + x) * 3, c = [top[p], top[p + 1], top[p + 2]]; if (light(c) > light(worst)) worst = c; }
    return worst;
  };
}

export async function run() {
  await (await import('/dev/click-test.js')).steady(); window.app.map.frame = null; window.app.map.start();
  const { app } = window, bad = new Map(), low = {}; let count = 0;
  const scan = (view, sky) => {
    for (const el of document.querySelectorAll('body *')) {
      const own = [...el.childNodes].some(n => n.nodeType === 3 && n.data.trim()), field = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/checkbox|radio/.test(el.type);
      if ((!own && !field) || el.disabled || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest('.sr, [aria-hidden=true], option')) continue;
      const css = getComputedStyle(el), r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || css.color === 'rgba(0, 0, 0, 0)') continue;
      const layers = []; let base = null;
      for (let e = el; e && !base; e = e.parentElement) { const b = parse(getComputedStyle(e).backgroundColor); if (sky && (e.id === 'view-map' || e.matches('.bar'))) { if (b[3] > 0 && e.id !== 'view-map') layers.push(b); base = sky(el); } else if (b[3] > 0.99) base = b; else { if (b[3] > 0) layers.push(b); if (e.tagName === 'DIALOG') base = parse(getComputedStyle(e).backgroundColor); } }
      let back = (base || [5, 10, 11]).slice(0, 3);
      for (const l of layers.reverse()) back = over(l, back);
      const got = ratio(over(parse(css.color), back), back), large = parseFloat(css.fontSize) >= 24 || (parseFloat(css.fontSize) >= 18.66 && Number(css.fontWeight) >= 700);
      count++;
      if (!(got >= (low[view]?.[0] ?? 99))) low[view] = [+got.toFixed(2), (el.textContent || el.value).trim().slice(0, 20), back.map(Math.round).join()];
      if (got < (large ? 3 : 4.5)) bad.set(`${view} ${el.tagName.toLowerCase()}.${el.className} "${(el.textContent || el.value).trim().slice(0, 24)}"`, +got.toFixed(2));
    }
  };
  app.run('view.map'); await wait(1800);
  const sky = await brightest(); scan('galaxy', sky);
  app.map.select(app.map.nodes[0]); await wait(300); scan('galaxy, star selected', sky); app.map.whole();
  app.explore('Projects/Garden redesign.md'); await wait(900); scan('galaxy, around a note', sky); app.map.set({ around: false }); await wait(500);
  for (const b of document.querySelectorAll('.bar button[aria-controls], .bar button[aria-expanded]')) if (b.getAttribute('aria-expanded') === 'false') b.click();
  await wait(300); scan('galaxy, panels open', sky);
  for (const view of ['notes', 'calendar']) { app.run(`view.${view}`); await wait(400); scan(view); if (view === 'notes') { app.run('note.mode'); await wait(300); scan('notes, other mode'); app.run('note.mode'); } }
  app.openBoard(null); await wait(200); scan('boards, list'); app.openBoard('Boards/Garden ideas.canvas'); await wait(500); scan('board');
  for (const [id, what] of [['n1', 'note'], ['t1', 'written card'], ['x1', 'missing note']]) { app.boards.pick([id]); await wait(120); scan(`board, ${what} chosen`); }
  app.boards.pick([]); app.boards.zoom(0.3 / app.boards.cam.k); await wait(300); scan('board from afar');
  // Version 1.5: shapes, a document, a link, a menu of a place, and the map.
  for (const [shape, at] of [['diamond', [900, 0]], ['parallelogram', [900, 200]], ['circle', [1150, 0]]]) { app.boards.addShape(shape, at); await wait(60); document.activeElement.value = 'Decide'; document.activeElement.dispatchEvent(new Event('input')); app.boards.finish(); }
  await app.boards.pasted({ files: ['Papers/quote.pdf'] }, [1150, 250]); app.boards.pick([]); app.boards.whole(false); await wait(300); scan('board, shapes and a document');
  { const r = document.querySelector('#view-boards .stage').getBoundingClientRect(); document.querySelector('#view-boards .stage').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.bottom - 20 })); await wait(120); scan('board, menu of a place'); document.querySelector('.menu')?.remove(); }
  app.boards.addLink(); await wait(200); scan('board, web link form'); document.querySelectorAll('dialog[open]').forEach(d => d.close());
  for (let i = 0; i < 4; i++) app.boards.undo();
  for (const mode of ['list', 'cards', 'status', 'tasks']) { app.openLibrary(); document.querySelector(`[data-mode=${mode}]`).click(); await wait(200); scan(`library, ${mode}`); }
  // Tasks by date with one late and one for today, then the home page that lists them.
  { const n = app.index.notes.get('Projects/Garden redesign.md'), d = new Date(), day = k => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + k); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
    app.edit(n.path, n.content.replace('- [ ] Order seeds', `- [ ] Order seeds \u{1F4C5} ${day(-1)}`).replace('- [ ] Compare', `- [ ] Compare \u{1F4C5} ${day(0)}`)); }
  app.openTasks(); app.library.settings.tasksBy = 'date'; app.library.render(); await wait(200); scan('tasks by date'); app.library.settings.tasksBy = 'note';
  app.show('home'); await wait(400); scan('home');
  app.find('garden'); await wait(200); scan('search with marked words'); document.querySelector('dialog.palette')?.close();
  app.library.only({ text: 'zzqq' }); app.library.render(); await wait(60); scan('tasks, nothing found'); app.library.notes(); app.library.render(); await wait(60); scan('library, nothing found'); app.library.only({}); app.library.render();
  app.run('view.calendar'); await wait(200);
  for (const b of document.querySelectorAll('#view-calendar button')) if (/^(month|mois)$/i.test(b.textContent.trim())) { b.click(); await wait(300); scan('month'); break; }
  // Types and properties: links, tags, a choice of words, what cannot be changed here, and the same lines in the page.
  const typed = 'Projects/Garden redesign.md'; app.openNote(typed); app.panels.set('side', true); app.setType(typed, 'project'); app.setProperty(typed, 'people', ['[[Sam]]', '[[Plant list]]']); app.edit(typed, app.note.content.replace('type: project', 'type: project\nmap:\n  a: 1\nurl: "https://example.com/a"')); app.refresh(); await wait(300); scan('properties');
  const status = document.querySelector('.prop[data-prop=status] input'); status.focus(); status.value = ''; status.dispatchEvent(new Event('input', { bubbles: true })); await wait(60); scan('suggestions'); status.value = app.note.meta.data.status; status.blur(); document.querySelector('.prop[data-prop=status] > .icon').click(); await wait(60); scan('menu of a property'); document.querySelector('.menu')?.remove();
  app.panels.set('side', false); await wait(200); scan('properties in the page'); app.openLibrary(); document.querySelector('[data-mode=list]').click(); await wait(200); scan('library with types'); app.show('notes'); app.panels.set('side', true);
  // A favourite, a moment in the previous versions, the menus and a label.
  const garden = 'Projects/Garden redesign.md'; app.openNote(garden); app.panels.set('files', true); app.run('note.star'); await wait(120); scan('side bar with a favourite');
  for (const s of ['#tree [data-section=files]', `#tree [data-in=files][data-path="${garden}"]`]) { document.querySelector(s)?.closest('.row').querySelector('.row-more').click(); await wait(60); scan('menu'); document.querySelector('.menu')?.remove(); }
  await app.ask('versions.keep', { path: garden, content: `${app.index.notes.get(garden).content.replace('Order', 'Buy')}`, reason: 'edit' }); app.run('note.versions'); await wait(400); scan('previous versions'); document.querySelectorAll('dialog[open]').forEach(d => d.close());
  document.querySelector('#toggle-files').dispatchEvent(new PointerEvent('pointerover', { bubbles: true })); await wait(600); scan('label');
  for (const id of ['find', 'shortcuts', 'calendars', 'event.new', 'note.new', 'object.new', 'note.type', 'note.rename', 'note.board', 'note.status']) { app.run(id); await wait(300); scan(`dialog ${id}`); document.querySelectorAll('dialog[open]').forEach(d => d.close()); await wait(80); }
  return { texts: count, lowest: low, failures: Object.fromEntries(bad) };
}
