// Times the common actions inside the real app (build.sh --dev), on a large vault. See tests/speed.sh
// Each figure is the middle one of several tries, in milliseconds, page layout included.
const out = [], wait = ms => new Promise(r => setTimeout(r, ms)), { app } = window;
const settle = () => { void document.body.offsetHeight; document.querySelector('#tree')?.getBoundingClientRect(); };
const middle = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const time = async (name, times, work) => {
  const took = [];
  for (let i = 0; i < times; i++) { const t = performance.now(); await work(i); settle(); took.push(performance.now() - t); await wait(120); }
  out.push(`${name}: ${middle(took).toFixed(1)} (worst ${Math.max(...took).toFixed(1)})`);
};
document.querySelector('dialog[open]')?.close();
const { index } = app, paths = [...index.notes.keys()], at = i => paths[Math.floor(((i * 7919 + 13) % 997) / 997 * paths.length)];
out.push(`${paths.length} notes`);
app.show('notes'); app.panels.set('files', true); app.panels.set('side', true); app.setMode('read', false); await wait(500);
await time('open a note', 9, i => { app.openNote(at(i)); });
await time('open a note, until everything is drawn', 9, async i => { app.openNote(at(i + 20)); await (app.details?.ready ?? wait(0)); });
await time('file list', 7, () => { app.sidebar.render(); });
await time('details panel', 7, () => app.details.render());
await time('mentions', 5, i => { index.mentions(at(i)); });
await time('note page', 5, i => { app.notes.show(index.notes.get(at(i + 3))); });
await time('after a change: links, backlinks, graph', 3, () => { const n = index.notes.get(at(1)); index.set(n.path, `${n.content} `, n.mtime); index.graph(); index.backlinks(n.path); });
await time('after a change: galaxy', 3, () => { const n = index.notes.get(at(1)); index.set(n.path, `${n.content} `, n.mtime); app.map.refresh(); });
await time('type a letter in the open note', 5, () => { const n = app.note; app.edit(n.path, `${n.content}a`); });
await time('rescan of the folder', 3, () => app.scan());
// The folder is read on the Mac side, in the background. What counts is how long the window stops answering meanwhile.
// Messages keep the time here: macOS slows the timers of a window that is covered.
const held = [];
for (let i = 0; i < 5; i++) {
  const { port1, port2 } = new MessageChannel(); let last = performance.now(), most = 0, on = true;
  port1.onmessage = () => { const now = performance.now(); most = Math.max(most, now - last); last = now; if (on) port2.postMessage(0); }; port2.postMessage(0);
  await app.scan(); on = false; held.push(most); await wait(120);
}
out.push(`longest stop of the window during a rescan: ${middle(held).toFixed(1)} (worst ${Math.max(...held).toFixed(1)})`);
await time('close and open a folder', 4, () => { document.querySelector('#tree .folder').click(); });
await time('find a word', 5, () => { index.search('entry 99', 20); });
await time('library, best match first', 5, () => { app.openLibrary({ text: 'entry 99 folder:research' }); });
await time('home page', 5, async () => { app.show('home'); await app.home.render(); });
app.show('notes');
app.show('map'); await wait(400);
await time('draw the galaxy', 7, () => { app.map.draw(true); });
await wait(1500);
for (const n of index.notes.values()) n.dirty = false;
return out.join('\n');
