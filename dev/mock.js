// Development stand-in for the Mac side. Not copied into the app.
// Every event below is sample data.
const params = new URLSearchParams(location.search);
// ?lang=fr shows the app in French. A choice made in Setup is kept for the next page of this tab.
const language = () => sessionStorage.getItem('language') || params.get('lang') || 'en';
let clock = Date.now() - 5 * 86400000, pause = 5400000;
const files = new Map(), folders = new Set();
let feeds = [], prefs = params.has('setup') ? {} : { setupOffered: '1' }, access = params.get('access') || 'ask', open = !params.has('empty');
const put = (p, content) => { files.set(p, { content, mtime: (clock += pause) }); for (let f = p.split('/').slice(0, -1); f.length; f.pop()) folders.add(f.join('/')); };
if (open && !params.has('blank')) {
  const { starter } = await import('/web/js/starter.js');
  for (const [p, c] of Object.entries(starter(language()))) put(p, c);
  put('Projects/Garden redesign.md', '---\nstatus: planning\ntags: [home]\n---\n# Garden redesign\n\nSee [[Plant list]] and [[Budget]]. Survey on [[2026-12-15]].\n\n## Steps\n\n- [x] Measure the beds\n- [ ] Order seeds\n  - [ ] Compare [[Budget|costs]]\n\n## Ideas\n\nA path made of **old bricks**, a *small* pond.\n');
  put('Projects/Plant list.md', 'Lavender, thyme, sage. Back to [[Garden redesign]]. #home\n');
  put('Daily/2026-12-14.md', '---\ndate: 2026-12-14\n---\nCalled the supplier about the garden redesign.\n');
  put('Boards/Garden ideas.canvas', JSON.stringify({ nodes: [{ id: 'g1', type: 'group', x: -20, y: -60, width: 680, height: 320, label: 'Before spring' }, { id: 'n1', type: 'file', file: 'Projects/Garden redesign.md', x: 0, y: 0, width: 300, height: 220 }, { id: 'n2', type: 'file', file: 'Projects/Plant list.md', x: 360, y: 0, width: 280, height: 140, color: '4' }, { id: 't1', type: 'text', text: '**Ask** about delivery', x: 0, y: 320, width: 260, height: 120 }, { id: 'x1', type: 'file', file: 'Gone.md', x: 360, y: 320, width: 260, height: 120 }, { id: 'l1', type: 'link', url: 'https://example.com/garden', x: 700, y: 320, width: 260, height: 120, kept: 'by another app' }], edges: [{ id: 'e1', fromNode: 'n1', toNode: 'n2', label: 'needs' }, { id: 'e2', fromNode: 't1', toNode: 'n1' }], metadata: { version: '1.0' } }));
  put('Projects/Budget.md', '| Item | Cost |\n| --- | ---: |\n| Seeds | 40 |\n| Bricks | 120 |\n\nFor [[Garden redesign]]. Ask [[Supplier]].\n');
}
// ?many=2000 fills the vault, to check that a large one stays usable.
for (let i = 0, many = Number(params.get('many')) || 0; i < many; i++) {
  if (!i) pause = 1000;
  const link = n => `[[Entry ${n}]]`, up = (i % 5) + 5 * Math.floor(i / 5 / 7), other = i % 6 ? (i % 5) + 5 * ((Math.floor(i / 5) * 13) % Math.floor(many / 5)) : (i * 13) % many;
  put(`${['Journal', 'Research', 'Clients', 'Reading', 'Recipes'][i % 5]}/Entry ${i}.md`, `# Entry ${i}\n\n${i % 40 ? '' : '- [ ] Check this again\n\n'}About ${link(up)} and ${link(other)}.\n\n${'Some plain text to read. '.repeat(40)}\n`);
}
clock = Math.max(clock, Date.now()); pause = 1;
const at = (day, h, m = 0) => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + day, h, m).getTime(); };
const mac = [{ id: 'm1', name: 'Work', account: 'iCloud', color: '#1badf8', writable: true }, { id: 'm2', name: 'Family', account: 'iCloud', color: '#cc73e1', writable: true }, { id: 'm3', name: 'Holidays', account: 'Google', color: '#ffcc00', writable: false }];
const ev = (uid, title, start, end, calendar, more = {}) => ({ uid, title, start, end, calendar, allDay: false, location: '', notes: '', url: '', recurring: false, ...more });
const events = [ev('a', 'Design review', at(0, 9), at(0, 10, 30), 'm1', { location: 'Room 4', notes: 'Agenda:<br>1. Map<br>2. Dial <script>alert(1)</script> https://example.com/call' }), ev('b', 'Lunch with Sam', at(0, 12, 30), at(0, 13, 45), 'm2'), ev('c', 'Planning', at(0, 13), at(0, 15), 'm1'), ev('d', 'Call with the print shop', at(0, 17), at(0, 17, 30), 'm1'), ev('e', 'Swimming', at(1, 18), at(1, 19), 'm2'), ev('f', 'Market day', at(2, 0), at(3, 0), 'm3', { allDay: true }), ev('g', 'Focus time', at(-1, 14), at(-1, 17), 'm1'), ev('h', 'Night train', at(1, 22), at(2, 7), 'm2')];
const ics = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `BEGIN:VCALENDAR\nX-WR-CALNAME:Team calendar\nBEGIN:VEVENT\nUID:t1\nSUMMARY:Daily check-in\nDTSTART;TZID=Europe/Paris:${d.getFullYear()}${p(d.getMonth() + 1)}01T083000\nDURATION:PT30M\nRRULE:FREQ=DAILY;BYDAY=MO,TU,WE,TH,FR\nEND:VEVENT\nEND:VCALENDAR`; };
// Copies kept before a file is written over, latest first.
const copies = new Map(), copied = new Map(), own = {};
const keep = (path, content, reason) => { const list = copies.get(path) || []; if (list[0]?.content !== content) copies.set(path, [{ id: `c${++clock}`, reason, time: Date.now(), content }, ...list]); };
const vault = () => ({ name: 'My vault', path: '~/My vault', prefs: { ...own }, others: [{ id: 'v2', name: 'Work', path: '~/Work' }] });
const fail = m => { throw new Error(m); };
const actions = {
  boot: () => ({ vault: open ? vault() : null, vaultProblem: null, firstDay: 1, hour12: params.has('h12'), region: 'FR', language: language(), access, feeds: feeds.map(({ url, ...f }) => f), prefs }),
  'vault.open': () => { open = true; return { vault: { ...vault(), name: 'Existing', path: '~/Existing' } }; },
  'vault.switch': ({ id }) => (id === 'v2' ? { vault: { ...vault(), name: 'Work', path: '~/Work', others: [{ id: 'v1', name: 'My vault', path: '~/My vault' }] } } : fail('This vault is no longer there.')),
  'vault.prefs.set': ({ key, value }) => { own[key] = value; return true; },
  'vault.create': () => { open = true; files.clear(); folders.clear(); return { vault: vault(), created: true }; },
  'vault.scan': ({ known: text }) => { const known = JSON.parse(text); if (window.mock.broken) fail('The vault folder cannot be read. Check its permissions in Finder.'); const list = [...files].filter(([path, f]) => known[path] !== f.mtime).map(([path, f]) => ({ path, ...f })), board = f => f.path.endsWith('.canvas'); return { notes: list.filter(f => !board(f)), boards: list.filter(board), gone: Object.keys(known).filter(p => !files.has(p)), folders: [...folders], assets: ['Pictures/plan.png', 'Papers/quote.pdf'], unreadable: [] }; },
  'vault.reveal': () => true,
  'note.create': ({ path, content }) => { if (files.has(path)) fail('A note with this name already exists here.'); put(path, content); return { mtime: clock }; },
  'note.write': ({ path, content, expected }) => { if (window.mock.full) fail('The disk is full.'); const f = files.get(path); if (!f && expected !== undefined) return { missing: true }; if (f && expected !== undefined && f.mtime !== expected && f.content !== content) return { conflict: true, ...f }; if (f && f.content !== content && !(Date.now() - (copied.get(path) || 0) < 300000)) { keep(path, f.content, 'edit'); copied.set(path, Date.now()); } put(path, content); return { mtime: clock, ...(window.mock.noCopy && { noCopy: 'The disk is full.' }) }; },
  'file.rename': ({ from, to }) => { if (files.has(to)) fail('This name is already used there.'); const f = files.get(from); files.delete(from); put(to, f.content); if (copies.has(from)) { copies.set(to, copies.get(from)); copies.delete(from); } return { mtime: clock }; },
  'file.trash': ({ path }) => { for (const p of [...files.keys()]) if (p === path || p.startsWith(`${path}/`)) files.delete(p); for (const f of [...folders]) if (f === path || f.startsWith(`${path}/`)) folders.delete(f); return true; },
  'folder.create': ({ path }) => { folders.add(path); return true; },
  'versions.list': ({ path }) => (copies.get(path) || []).map(({ id, reason, time }) => ({ id, reason, time })),
  'versions.read': ({ path, id }) => (copies.get(path) || []).find(c => c.id === id)?.content ?? fail('This version is no longer there.'),
  'versions.keep': ({ path, content, reason }) => { if (window.mock.full) fail('The disk is full.'); keep(path, content, reason); return true; },
  'versions.reveal': () => true,
  'calendar.request': () => (access = params.get('deny') !== null ? 'denied' : 'granted'),
  'calendar.access': () => access,
  'calendar.list': () => mac,
  'calendar.events': ({ start, end }) => events.filter(e => e.start < end && e.end > start),
  'calendar.create': a => { events.push(ev(`n${++clock}`, a.title, a.start, a.end, a.calendar, { allDay: a.allDay, location: a.location })); return true; },
  'edit.paste': () => true,
  'board.target': a => { window.mock.target = a; return true; },
  'board.choose': () => (window.mock.choose ? { files: window.mock.choose, skipped: [] } : { cancelled: true }),
  'board.open': ({ path }) => { if (!/\.(pdf|png|jpe?g)$/i.test(path)) fail('Ephemeris does not open this kind of file from a board. Show it in the Finder instead.'); (window.opened ||= []).push(path); return true; },
  'board.copy': a => { window.mock.clip = a; return true; },
  'feed.add': ({ url, name, color }) => { if (url.includes('/public/') && !url.includes('holiday')) fail('There is no calendar at this address any more.'); if (!/^(https|webcal):/.test(url)) fail('This is not a calendar address. It should start with https:// or webcal://'); const f = { id: `f${++clock}`, name, color, url, host: new URL(url.replace('webcal', 'https')).host }; feeds.push(f); return { feed: { ...f }, text: url.includes('holiday') ? ics().replace('Team calendar', 'Holidays in France') : ics() }; },
  'feed.name': () => true, 'feed.remove': ({ id }) => { feeds = feeds.filter(f => f.id !== id); return true; },
  'feed.refresh': () => { window.mock.rounds = (window.mock.rounds || 0) + 1; return window.mock.offline ? { error: 'This Mac is offline.', retry: true, text: ics() } : { text: ics() }; },
  'prefs.set': ({ key, value }) => { prefs[key] = value; return true; },
  'language.set': ({ language: l }) => { prefs.language = l; if (l === 'auto') sessionStorage.removeItem('language'); else sessionStorage.setItem('language', l); return true; },
  'open.url': ({ url }) => { (window.opened ||= []).push(url); return true; }, 'open.settings': () => true,
};
export const call = (action, args) => (actions[action] ? actions[action](args) : fail(`Unknown action: ${action}`));
// `full` makes every write fail, as a full disk does.
window.mock = { files, put, events, copies, own, broken: params.has('broken'), full: false };
