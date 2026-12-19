// Run with: sh tests/run.sh   (uses the JavaScriptCore shell that ships with macOS)
import { parseIcs, eventsIn } from '../web/js/ics.js';
import { analyse, render, highlight, toggleTask, prose, excerpt, openTasks, plain } from '../web/js/markdown.js';
import { cleanKey, frontmatter, renameProperty, setProperty, wordsIn } from '../web/js/properties.js';
import { orbits, homeOf, rounds } from '../web/js/orbits.js';
import { around } from '../web/js/graph.js';
import { parseBoard, boardText, renameInBoard, bounds, fit, inside, freeSpot, touches, sides, wire, SHAPES, shapeOf, setShape, webAddress, align, spread, layer, cardsOf, addCards, readCards, problems } from '../web/js/board.js';
import { VaultIndex, fuzzy, cleanName } from '../web/js/vault-index.js';
import { count, current, keys, known, missing, setKeys, setLanguage, t } from '../web/js/words.js';
import { FR } from '../web/js/fr.js';
import { place, isDated, archiveIn } from '../web/js/places.js';
import { changes, folded } from '../web/js/diff.js';
import { starter } from '../web/js/starter.js';
import { fieldsOf, typeOf } from '../web/js/types.js';
import { LAYOUTS, Forces, circle, tree } from '../web/js/layouts.js';
import { addLink, unlink } from '../web/js/links.js';
import { parseQuery, searchNotes, marks, folded as plainLetters } from '../web/js/search.js';
import { dueIn, setDue, whenDue, byDate } from '../web/js/tasks.js';

let passed = 0, failed = 0;
const eq = (name, got, want) => {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) { passed++; return; }
  failed++;
  print(`FAIL ${name}\n  got  ${g}\n  want ${w}`);
};
const cal = (...events) => parseIcs(`BEGIN:VCALENDAR\r\nX-WR-CALNAME:Work\\, main\r\n${events.map(e => `BEGIN:VEVENT\r\n${e.join('\r\n')}\r\nEND:VEVENT`).join('\r\n')}\r\nEND:VCALENDAR`);
const iso = list => list.map(e => new Date(e.start).toISOString().slice(0, 16));
const range = (a, b) => [Date.parse(a), Date.parse(b)];

// Orbits
const many = Array.from({ length: 900 }, (_, i) => ({ id: `${['A', 'B', 'C'][i % 3]}/n${i}.md`, name: `n${i}`, folder: ['A', 'B', 'C'][i % 3], links: i % 9, written: true }));
many.push({ id: 'Home.md', name: 'Home', folder: '', links: 3, written: true }, { id: '?later', name: 'later', folder: '', links: 1, written: false });
let o = orbits(many);
eq('home is in the middle', [o.home, o.spots.has('Home.md')], ['Home.md', false]);
eq('every other note has a place', o.spots.size, 901);
eq('same vault, same places', JSON.stringify([...orbits([...many].reverse()).spots].sort()) === JSON.stringify([...o.spots].sort()), true);
eq('one folder per orbit', many.filter(n => n.folder).every(n => o.rings[o.spots.get(n.id).ring].band === `/${n.folder}`), true);
eq('orbits grow outwards', o.rings.every((r, i) => !i || r.r > o.rings[i - 1].r), true);
eq('notes not written yet come last', o.spots.get('?later').ring, o.rings.length - 1);
let gap = 99;
for (let i = 0; i < o.rings.length; i++) { const a = [...o.spots.values()].filter(s => s.ring === i).map(s => s.angle).sort((x, y) => x - y); for (let k = 1; k < a.length; k++) gap = Math.min(gap, (a[k] - a[k - 1]) * o.rings[i].r); }
eq('neighbours do not overlap', gap > 3, true);
eq('empty vault', [orbits([]).rings.length, orbits([]).home], [0, null]);
eq('forty folders keep five inner belts', orbits(Array.from({ length: 40 }, (_, i) => ({ id: `f${i}/a`, name: 'a', folder: `f${i}`, links: 0, written: true }))).belts.length, 6);
eq('home by name only at the top', homeOf([{ id: 'x/Home.md', name: 'Home', folder: 'x', written: true }]), null);
eq('open tasks are counted', analyse('- [ ] one\n- [x] two\n  1. [ ] three\n```\n- [ ] no\n```\n').todo, 2);

// Calendars
let c = cal(['UID:1', 'SUMMARY:Caf\u00e9 \\, long na', ' me', 'DTSTART;TZID=Europe/Paris:20261215T100000', 'DTEND;TZID=Europe/Paris:20261215T113000']);
eq('calendar name', c.name, 'Work, main');
let e = eventsIn(c, ...range('2026-12-15', '2026-12-16'))[0];
eq('folded title', e.title, 'Caf\u00e9 , long name');
eq('winter zone', [new Date(e.start).toISOString(), (e.end - e.start) / 60000], ['2026-12-15T09:00:00.000Z', 90]);

c = cal(['UID:2', 'DTSTART;TZID=Romance Standard Time:20260325T090000', 'DURATION:PT1H', 'RRULE:FREQ=WEEKLY;BYDAY=WE,FR;COUNT=4']);
eq('weekly across daylight saving', iso(eventsIn(c, ...range('2026-03-01', '2026-05-01'))), ['2026-03-25T08:00', '2026-03-27T08:00', '2026-04-01T07:00', '2026-04-03T07:00']);

c = cal(['UID:3', 'DTSTART:20260101T120000Z', 'DTEND:20260101T130000Z', 'RRULE:FREQ=DAILY;UNTIL=20260105T120000Z', 'EXDATE:20260103T120000Z'],
  ['UID:3', 'RECURRENCE-ID:20260104T120000Z', 'SUMMARY:Moved', 'DTSTART:20260104T150000Z', 'DTEND:20260104T160000Z']);
eq('exceptions and moved', iso(eventsIn(c, ...range('2026-01-01', '2026-02-01'))), ['2026-01-01T12:00', '2026-01-02T12:00', '2026-01-04T15:00', '2026-01-05T12:00']);

c = cal(['UID:4', 'DTSTART:20260130T080000Z', 'RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=3']);
eq('last friday', iso(eventsIn(c, ...range('2026-01-01', '2026-12-31'))), ['2026-01-30T08:00', '2026-02-27T08:00', '2026-03-27T08:00']);
c = cal(['UID:5', 'DTSTART:20260131T080000Z', 'RRULE:FREQ=MONTHLY;COUNT=3']);
eq('31st skips short months', iso(eventsIn(c, ...range('2026-01-01', '2026-12-31'))), ['2026-01-31T08:00', '2026-03-31T08:00', '2026-05-31T08:00']);
c = cal(['UID:6', 'DTSTART;VALUE=DATE:20200229', 'RRULE:FREQ=YEARLY']);
eq('leap day', eventsIn(c, ...range('2024-01-01', '2029-01-01')).map(x => [new Date(x.start).getDate(), x.allDay]), [[29, true], [29, true]]);
c = cal(['UID:7', 'DTSTART:20260105T090000Z', 'RRULE:FREQ=WEEKLY;INTERVAL=2;COUNT=3']);
eq('every two weeks', iso(eventsIn(c, ...range('2026-01-01', '2026-12-31'))), ['2026-01-05T09:00', '2026-01-19T09:00', '2026-02-02T09:00']);
c = cal(['UID:8', 'DTSTART:20260105T090000Z', 'RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;COUNT=2']);
eq('last working day', iso(eventsIn(c, ...range('2026-01-01', '2026-12-31'))), ['2026-01-30T09:00', '2026-02-27T09:00']);
c = cal(['UID:9', 'STATUS:CANCELLED', 'DTSTART:20260105T090000Z']);
eq('cancelled', eventsIn(c, ...range('2026-01-01', '2026-12-31')).length, 0);
c = cal(['UID:10', 'DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261227', 'SUMMARY:Break']);
e = eventsIn(c, ...range('2026-12-25T12:00', '2026-12-26'))[0];
eq('multi-day', [e.allDay, new Date(e.start).getDate(), new Date(e.end).getDate()], [true, 24, 27]);

// Markdown
const ctx = { path: 'a.md', resolve: t => (t === 'Known' ? 'Known.md' : null), asset: () => null };
const md = s => render(s, ctx);
eq('html is inert', md('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
eq('script url stays text', md('[x](javascript:alert(1))').includes('<a'), false);
eq('attribute injection', md('[x](https://a.b/"onmouseover="x)').includes('"onmouseover'), false);
eq('wiki attribute injection', md('[[a" onclick="x]]').includes('" onclick'), false);
eq('emphasis', md('**b** *i* ~~s~~ ==m== `c*d*`'), '<p><strong>b</strong> <em>i</em> <del>s</del> <mark>m</mark> <code>c*d*</code></p>');
eq('snake_case untouched', md('snake_case_name'), '<p>snake_case_name</p>');
eq('nested list', md('- a\n  - b\n- c'), '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
eq('tab nested list', md('- a\n\t- b\n- c'), '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
eq('ordered start', md('3. a\n4. b'), '<ol start="3"><li>a</li><li>b</li></ol>');
eq('loose list', md('- a\n\n- b'), '<ul><li>a</li><li>b</li></ul>');
eq('task line', /data-line="4" checked/.test(md('---\na: 1\n---\n\n- [x] done')), true);
eq('table', md('| a | b |\n|---|--:|\n| 1 | 2 |').includes('<td class="right">2</td>'), true);
eq('known link', md('[[Known]]').includes('unwritten'), false);
eq('alias', md('[[Nope|the alias]]').includes('>the alias</a>'), true);
eq('tag', md('a #plan/q1 b').includes('data-tag="plan/q1"'), true);
eq('number is no tag', md('issue #12').includes('data-tag'), false);
eq('code fence', md('```js\n[[x]] **y**\n```'), '<pre tabindex="0"><code>[[x]] **y**</code></pre>');
const sample = '---\nx: 1\n---\n# T **b**\n- [ ] a `c` [[L|m]] #tag\n> q\n```\n<b>\n```\nend & *i* https://x.y/z';
eq('highlight keeps the text', highlight(sample).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'), sample + '\n');
eq('toggle task', toggleTask('a\n- [ ] b', 1), 'a\n- [x] b');
eq('frontmatter list', frontmatter('---\ntags: [a, "b c"]\nk:\n  - x\n---\nz').data, { tags: ['a', 'b c'], k: ['x'] });
eq('links in code ignored', analyse('`[[no]]` [[yes]]\n```\n[[no2]]\n```').links.map(l => l.target), ['yes']);

// Index
const v = new VaultIndex();
v.set('Home.md', 'See [[plan]] and [[Work/Plan#Goals|goals]], [p](Work/Plan.md), [[Ghost]]', 1);
v.set('Work/Plan.md', '# Goals\n[[Home]] caf\u00e9', 1);
v.set('R\u0065\u0301sume\u0301.md', 'x', 1);
eq('resolve ignores case', v.resolve('PLAN'), 'Work/Plan.md');
eq('accents match', v.resolve('R\u00e9sum\u00e9') !== null, true);
eq('backlinks', v.backlinks('Work/Plan.md').length, 3);
eq('unresolved', v.unresolved('Home.md'), ['Ghost']);
eq('relink', v.relink('Work/Plan.md', 'Work/Road map.md')[0].content, 'See [[Road map]] and [[Work/Road map#Goals|goals]], [p](Work/Road%20map.md), [[Ghost]]');
const g = v.graph();
eq('graph', [g.nodes.length, g.edges.length], [4, 2]);
eq('search', v.search('CAF\u00c9')[0]?.line, 1);
eq('fuzzy', [fuzzy('wp', 'work plan') > 0, fuzzy('zz', 'plan')], [true, -1]);

// Search, version 1.5 of the plan's stage 5: everything found, ranked, with marks
eq('query: words, phrase, left out, tag, fields', parseQuery('Plan "Road map" -draft #Work folder:Projects type:project status:"in progress" https://x.com/a -#old'),
  { words: ['plan', 'https://x.com/a'], phrases: ['road map'], not: ['draft'], tags: ['work'], notTags: ['old'], fields: [{ key: 'folder', value: 'projects', not: false }, { key: 'type', value: 'project', not: false }, { key: 'status', value: 'in progress', not: false }] });
eq('query: French words for fields', parseQuery('dossier:Travail statut:fait -est:tâche').fields, [{ key: 'folder', value: 'travail', not: false }, { key: 'status', value: 'fait', not: false }, { key: 'is', value: 'tache', not: true }]);
eq('folded', plainLetters('Ré\u0301sumÉ'), 'resume');
eq('marks with accents', marks('Un résumé, un Résumé', ['resume']), [[3, 9], [14, 20]]);
eq('marks joined', marks('roadmap', ['road', 'adm']), [[0, 5]]);
{
  const s = new VaultIndex();
  s.set('Work/Road map.md', '---\nstatus: doing\ntype: project\n---\n# Goals\nPlan the garden. #work/garden\n- [ ] call', 5 * 86400000);
  s.set('Ideas.md', 'The road map is in Work. A map of roads.', 1 * 86400000);
  s.set('Résumé.md', 'Draft of the résumé for the road trip.', 2 * 86400000);
  s.set('Old.md', '---\naliases: [Map of roads]\n---\nnothing here', 3 * 86400000);
  for (let i = 0; i < 45; i++) s.set(`Many/Note ${i}.md`, `filler word ${i}`, 0);
  const now = 10 * 86400000, find = (q, o = {}) => searchNotes(s.notes.values(), q, { now, ...o });
  eq('a name, then another name, before the text', find('road map').results.map(r => r.name), ['Road map', 'Old', 'Ideas']);
  eq('every word, in any order', find('map road').total, 3);
  eq('a phrase is kept whole', find('"map of roads"').results.map(r => r.name), ['Old', 'Ideas']);
  eq('accents do not matter', find('resume').results[0].name, 'Résumé');
  eq('a word left out', find('road -draft').results.map(r => r.name), ['Road map', 'Old', 'Ideas']);
  eq('every note is found, not the first 20', find('filler').total, 45);
  eq('and the limit only cuts what is shown', [find('filler', { limit: 5 }).results.length, find('filler', { limit: 5 }).total], [5, 45]);
  eq('a tag finds its inner tags', find('#work').results.map(r => r.name), ['Road map']);
  eq('fields alone', [find('type:project').total, find('folder:work').total, find('status:doing').total, find('is:task').total, find('-folder:many').total], [1, 1, 1, 1, 4]);
  eq('a property that is not there', find('owner:sam').total, 0);
  const r = find('garden').results[0];
  eq('the line shown, without the properties', [r.line, r.text, r.marks], [5, 'Plan the garden. #work/garden', [[9, 15], [23, 29]]]);
  eq('the name is marked too', find('map').results.find(x => x.name === 'Road map').nameMarks, [[5, 8]]);
  s.set('Long.md', `${'a '.repeat(60)}target here`, 0);
  const long = find('target').results[0];
  eq('a long line is cut around the word', [long.text.startsWith('... '), long.text.slice(long.marks[0][0], long.marks[0][1])], [true, 'target']);
  eq('nothing asked, nothing found', find('  ').total, 0);
}

// Dates of tasks, written as the Tasks plugin of Obsidian writes them
eq('a date with the sign', dueIn('Call the shop \u{1F4C5} 2026-12-24 #work'), { text: 'Call the shop #work', due: '2026-12-24' });
eq('a date as a field', dueIn('Pay [due:: 2027-01-05]'), { text: 'Pay', due: '2027-01-05' });
eq('a day that does not exist is not a date', dueIn('Odd \u{1F4C5} 2026-02-30').due, null);
eq('a date is written at the end', setDue('- [ ] Call the shop', '2026-12-24'), '- [ ] Call the shop \u{1F4C5} 2026-12-24');
eq('changed where it is', setDue('- [ ] Call \u{1F4C5} 2026-12-24 #work', '2027-01-02'), '- [ ] Call \u{1F4C5} 2027-01-02 #work');
eq('a field stays a field', setDue('- [ ] Pay [due:: 2027-01-05]', '2027-01-09'), '- [ ] Pay [due:: 2027-01-09]');
eq('and goes away', [setDue('- [ ] Call \u{1F4C5} 2026-12-24 #work', null), setDue('- [ ] Pay [due:: 2027-01-05]', null)], ['- [ ] Call #work', '- [ ] Pay']);
{
  const today = new Date(2026, 11, 19);
  eq('when a task is due', ['2026-12-18', '2026-12-19', '2026-12-20', '2026-12-26', '2026-12-27', null].map(d => whenDue(d, today)), ['late', 'today', 'tomorrow', 'week', 'later', 'none']);
  const groups = byDate([{ name: 'B', line: 1, due: null }, { name: 'A', line: 2, due: '2027-03-01' }, { name: 'A', line: 0, due: '2026-12-01' }, { name: 'C', line: 0, due: '2026-12-19' }], today);
  eq('tasks by date, soonest first', groups.map(([w, l]) => [w, l.map(x => x.name)]), [['late', ['A']], ['today', ['C']], ['later', ['A']], ['none', ['B']]]);
  const n = new VaultIndex();
  n.set('T.md', '- [ ] One \u{1F4C5} 2026-12-24\n- [x] Done \u{1F4C5} 2026-12-01\n- [ ] Two', 0);
  eq('open tasks know their date', openTasks(n.notes.get('T.md')), [{ line: 0, text: 'One', due: '2026-12-24' }, { line: 2, text: 'Two', due: null }]);
}
eq('clean name', cleanName('../a:b/[c]'), 'a b c');

// Around one note
const chain = [{ a: 'a', b: 'b' }, { a: 'b', b: 'c' }, { a: 'c', b: 'd' }, { a: 'a', b: 'c' }];
eq('links away', [...around(chain, 'a', 2)], [['a', 0], ['b', 1], ['c', 1], ['d', 2]]);
eq('one link only', around(chain, 'a', 1).has('d'), false);
const hub = Array.from({ length: 70 }, (_, i) => ({ id: `n${i}`, name: `n${i}`, folder: '' })), spokes = hub.slice(1).map(n => ({ a: 'n0', b: n.id }));
o = rounds(hub, spokes, 'n0', 2);
eq('the note is the centre', [o.home, o.spots.has('n0'), o.spots.size], ['n0', false, 69]);
let near = 99;
for (let i = 0; i < o.rings.length; i++) { const a = [...o.spots.values()].filter(p => p.ring === i).map(p => p.angle).sort((x, y) => x - y); for (let k = 1; k < a.length; k++) near = Math.min(near, (a[k] - a[k - 1]) * o.rings[i].r); }
eq('a busy note keeps its neighbours apart', near > 20, true);
o = rounds(['a', 'b', 'c', 'd'].map(id => ({ id, name: id, folder: '' })), chain, 'a', 3);
eq('further notes are on further orbits', o.spots.get('d').r > o.spots.get('c').r, true);
eq('a note alone', rounds([{ id: 'x', name: 'x' }], [], 'x', 2).rings.length, 0);

// Properties, mentions, excerpts
eq('change a property', setProperty('---\nstatus: planning\ntags: [a]\n---\nText', 'status', 'done'), '---\nstatus: done\ntags: [a]\n---\nText');
eq('add a property', setProperty('---\ntags: [a]\n---\nText', 'status', 'To do'), '---\ntags: [a]\nstatus: To do\n---\nText');
eq('first property of a note', setProperty('Text', 'status', 'done'), '---\nstatus: done\n---\nText');
eq('special characters are quoted', frontmatter(setProperty('x', 'status', 'a: "b" #c')).data.status, 'a: "b" #c');
eq('remove the last property', setProperty('---\nstatus: done\n---\nText', 'status', ''), 'Text');
eq('replace a list', setProperty('---\nstatus:\n  - a\n  - b\nk: 1\n---\nT', 'status', 'c'), '---\nstatus: c\nk: 1\n---\nT');
eq('windows line ends stay', setProperty('---\r\nstatus: a\r\n---\r\nT', 'status', 'b'), '---\r\nstatus: b\r\n---\r\nT');
eq('a longer name is another property', setProperty('---\nstatus_old: a\n---\nT', 'status', 'b'), '---\nstatus_old: a\nstatus: b\n---\nT');
// Properties written by hand or by another app: read for what they are, and never rewritten for what they are not
const top = (...lines) => `---\n${lines.join('\n')}\n---\nText\n`, kinds = text => frontmatter(text).rows.map(r => `${r.key}:${r.kind}`).join();
const mixed = top('# my notes', 'title: "A: b"', 'due: 2026-12-24', 'done: false', 'people:', '  - "[[Marie Curie]]"', "  - '[[L''usine]]'", 'tags: [a, "b, c"]', 'place: [[Paris]]', 'text: |', '  one', '  # two', 'map:', '  k: v', 'sets: [[a, b], c]', 'empty:', 'who: {a: 1}', 'n: 12');
eq('kinds of properties', kinds(mixed), 'title:text,due:date,done:check,people:list,tags:list,place:text,text:other,map:other,sets:other,empty:text,who:other,n:text');
eq('their values', frontmatter(mixed).data, { title: 'A: b', due: '2026-12-24', done: 'false', people: ['[[Marie Curie]]', "[[L'usine]]"], tags: ['a', 'b, c'], place: '[[Paris]]', empty: '', n: '12' });
eq('a list keeps the lines that do not change', setProperty(mixed, 'people', ['[[Marie Curie]]', 'New']), mixed.replace("  - '[[L''usine]]'", '  - New'));
eq('a short list stays on its line', setProperty(mixed, 'tags', ['b, c', 'd e']), mixed.replace('[a, "b, c"]', '["b, c", d e]'));
eq('an empty list goes away', setProperty(mixed, 'people', []), mixed.replace(/people:\n.*\n.*\n/, ''));
eq('yes or no', setProperty(mixed, 'done', true), mixed.replace('false', 'true'));
eq('a new list, one per line', setProperty('x', 'people', ['[[A]]', 'B']), '---\npeople:\n  - "[[A]]"\n  - B\n---\nx');
eq('a text becomes a list', setProperty(top('tags: a b'), 'tags', ['a', 'b', 'c']), top('tags:', '  - a', '  - b', '  - c'));
for (const r of frontmatter(mixed).rows.filter(x => x.kind !== 'other')) eq(`writing ${r.key} as it is changes nothing it says`, frontmatter(setProperty(mixed, r.key, r.value === '' ? 'z' : r.value)).data, { ...frontmatter(mixed).data, ...(r.value === '' && { [r.key]: 'z' }) });
eq('the comment of a line stays', [frontmatter(top('status: done # ask Bob')).data.status, setProperty(top('status: done # ask Bob'), 'status', 'open')], ['done', top('status: open # ask Bob')]);
eq('a number sign in a word is text', frontmatter(top('title: Issue #12')).data.title, 'Issue #12');
eq('a comment between two items is kept', setProperty(top('k:', '- a', '# why', '- b'), 'k', ['b', 'c']), top('k:', '# why', '- b', '- c'));
eq('values that YAML would change are quoted', ['0612', '1e5', '1_000', 'yes', '12', '1.50', '2026-12-15', 'a, b', '[x]', '- a'].map(v => setProperty('', 'k', v).split('\n')[1].slice(3)), ['"0612"', '"1e5"', '"1_000"', '"yes"', '12', '"1.50"', '2026-12-15', '"a, b"', '"[x]"', '"- a"']);
eq('three dashes in a line do not end the properties', frontmatter('---\ntitle: a ---\nb: 1\n---\nText').data, { title: 'a ---', b: '1' });
eq('empty properties above a rule', [frontmatter('---\n---\na\n---\nb').length, setProperty('---\n---\na', 'k', 'v')], [8, '---\nk: v\n---\na']);
eq('removing what is not there', [setProperty('---\n---\na', 'k', ''), setProperty('a', 'k', []), setProperty(top('a: 1'), 'b', '')], ['---\n---\na', 'a', top('a: 1')]);
eq('mixed line ends are left alone', setProperty('---\r\na: 1\nb: 2\r\n---\nT\r\n', 'a', '3'), '---\r\na: 3\r\nb: 2\r\n---\nT\r\n');
eq('the first of two lines with one name counts', [frontmatter(top('a: 1', 'a: 2')).data.a, setProperty(top('a: 1', 'a: 2'), 'a', '3')], ['1', top('a: 3', 'a: 2')]);
eq('a new name for a property', [renameProperty(mixed, 'people', 'team'), renameProperty(mixed, 'people', 'due')], [mixed.replace('people:', 'team:'), mixed]);
eq('names that can be written', ['  My: key # x', '- a', '"b"', 'Date d\'achat', '::'].map(cleanKey), ['My key x', 'a', 'b"', 'Date d\'achat', '']);
eq('lists written short', [wordsIn('tags', 'a, b c'), wordsIn('aliases', 'Martin, Bob'), wordsIn('x', undefined)], [['a', 'b', 'c'], ['Martin, Bob'], []]);

// Types and other names
const people = new VaultIndex();
people.set('Plan.md', top('type: Projet', 'people:', "  - '[[Marie]]'", '  - "[[Bob]]"', '# - "[[Nobody]]"', 'budget: 12'), 1);
people.set('Team/Marie.md', top('type: person', 'aliases: [Mimi, "Dr M"]') + 'Knows Bob.', 1);
people.set('Team/Robert Martin.md', top('type: personne', 'aliases: Bob'), 1);
people.set('Soup.md', top('type: recette', 'time: 20', 'serves: 4') + 'See [[mimi]] and [[Bob|him]]. Mimi and dr m.', 1);
people.set('Plain.md', top('type: note') + 'Mimi cooks.', 1);
eq('a type in either language', ['Plan.md', 'Team/Marie.md', 'Soup.md', 'Plain.md'].map(p => typeOf(people.notes.get(p).meta.data)), [{ id: 'project', name: 'Project' }, { id: 'person', name: 'Person' }, { id: 'recette', name: 'Recette' }, null]);
eq('types of the app, then of the vault', people.types().map(x => [x.id, x.word, x.count]), [['project', 'Projet', 1], ['person', 'person', 2], ['resource', 'resource', 0], ['concept', 'concept', 0], ['recette', 'recette', 1]]);
eq('properties offered under a type', [fieldsOf('project', people.notes.values()), fieldsOf('recette', people.notes.values())], [['status', 'start', 'due', 'people', 'budget'], ['serves']]);
eq('a link finds another name', [people.resolve('mimi'), people.resolve('Bob'), people.resolve('Nobody')], ['Team/Marie.md', 'Team/Robert Martin.md', null]);
eq('a link in a property is a link', [people.outgoing('Plan.md').map(x => x.name), people.backlinks('Team/Marie.md').map(x => [x.name, x.prop]), people.unresolved('Plan.md')], [['Marie', 'Robert Martin'], [['Plan', 'people'], ['Soup', undefined]], []]);
eq('other names are looked for in the text', [people.mentions('Team/Marie.md').map(m => m.path), people.mentions('Team/Robert Martin.md').map(m => m.path)], [['Plain.md'], ['Team/Marie.md']]);
eq('a name wins over another name', (() => { people.set('Bob.md', 'x', 1); const to = people.resolve('Bob'); people.delete('Bob.md'); return [to, people.resolve('Bob')]; })(), ['Bob.md', 'Team/Robert Martin.md']);
eq('links by another name stay when the note is renamed', people.relink('Team/Robert Martin.md', 'Team/Rob.md'), []);
eq('a renamed note is followed in the properties', people.relink('Team/Marie.md', "Team/L'amie.md"), [{ path: 'Plan.md', content: people.notes.get('Plan.md').content.replace('[[Marie]]', "[[L''amie]]") }]);
eq('and found again there', frontmatter(people.relink('Team/Marie.md', "Team/L'amie.md")[0].content).data.people, ["[[L'amie]]", '[[Bob]]']);
{ const g = people.graph(); people.set('Team/Marie.md', top('type: person', 'aliases: [Mimi]'), 2); eq('a lost name is an unwritten note again', [people.graph() === g, people.resolve('Dr M')], [false, null]); }
eq('what the vault holds', [people.values('people'), people.kindOf('people'), people.kindOf('zz'), people.keys()[0]], [['[[Bob]]', '[[Marie]]'], 'list', null, 'type']);

const odd = '---\na: 1\n---\nx `code` [[L]] https://a.b/c\n```\ninside\n```\nend';
eq('prose keeps positions', [prose(odd).length === odd.length, prose(odd).trim().replace(/\s+/g, ' ')], [true, 'x end']);
eq('excerpt', excerpt('---\na: 1\n---\n# Plan\n\n- [ ] See [[Budget|the costs]] and **more**\n| a | b |\n|---|---|', 'Plan'), 'See the costs and more a b');
const w = new VaultIndex();
w.set('Plan.md', '# Plan\nstatus', 1);
w.set('A.md', '---\nstatus: Doing\n---\nOur plan, planned. [[Other]]', 1);
w.set('B.md', 'See [[Plan]] and plan', 1);
w.set('C.md', '`plan` airplane https://x.y/plan', 1);
eq('mentions', w.mentions('Plan.md').map(m => [m.path, m.line, m.text]), [['A.md', 3, 'Our plan, planned. [[Other]]']]);
eq('mention becomes a link', w.linkMention('Plan.md', w.mentions('Plan.md')[0]), '---\nstatus: Doing\n---\nOur [[Plan|plan]], planned. [[Other]]');
eq('links out of a note', w.outgoing('B.md').map(x => x.path), ['Plan.md']);
eq('properties found', w.properties(), [{ name: 'status', values: ['Doing'] }]);

// Boards
const card = (id, x, y, more = {}) => ({ id, type: 'file', file: `${id}.md`, x, y, width: 100, height: 100, ...more });
const canvas = { nodes: [card('a', 0, 0, { custom: { k: 1 } }), card('b', 300, 0)], edges: [{ id: 'e', fromNode: 'a', toNode: 'b', label: 'why' }], extra: [1] };
eq('a board survives a round trip', parseBoard(boardText(canvas)), { extra: [1], nodes: canvas.nodes, edges: canvas.edges });
eq('empty file is an empty board', parseBoard(''), { nodes: [], edges: [] });
for (const bad of ['{', '[]', '{"nodes":[{"id":"a"}]}', '{"nodes":{}}']) { let ok = false; try { parseBoard(bad); } catch { ok = true; } eq(`damaged board is refused: ${bad}`, ok, true); }
eq('cards follow a renamed note', parseBoard(renameInBoard(boardText(canvas), 'a.md', 'X/z.md')).nodes.map(n => n.file), ['X/z.md', 'b.md']);
eq('other boards are left alone', renameInBoard(boardText(canvas), 'q.md', 'z.md'), null);
eq('bounds', bounds(canvas.nodes), { x: 0, y: 0, width: 400, height: 100 });
const cam = fit(bounds(canvas.nodes), 520, 400);
eq('fit shows all, not larger than life', [cam.k, 0 * cam.k + cam.x, 400 * cam.k + cam.x], [1, 60, 460]);
eq('cards inside a group', inside({ x: -10, y: -10, width: 200, height: 200 }, canvas.nodes).map(n => n.id), ['a']);
// Boards: shapes, links, arranging, copies and the format
const writ = (id, x, y, w = 100, h = 100, more = {}) => ({ id, type: 'text', text: id, x, y, width: w, height: h, ...more });
const shaped = writ('s', 0, 0);
setShape(shaped, 'diamond'); eq('a shape is written as Advanced Canvas writes it', [shaped.styleAttributes, shapeOf(shaped)], [{ shape: 'diamond' }, 'diamond']);
shaped.styleAttributes.textAlign = 'center'; setShape(shaped, null); eq('taking the shape off keeps the other styles', shaped.styleAttributes, { textAlign: 'center' });
setShape(shaped, 'circle'); delete shaped.styleAttributes.textAlign; setShape(shaped, null); eq('and leaves nothing when nothing else was there', 'styleAttributes' in shaped, false);
eq('an unknown shape is an ordinary card', [shapeOf(writ('u', 0, 0, 1, 1, { styleAttributes: { shape: 'star' } })), shapeOf({ ...card('f', 0, 0), styleAttributes: { shape: 'pill' } })], [null, null]);
eq('each shape has a size', Object.values(SHAPES).every(([w, h]) => w > 0 && h > 0 && w % 10 === 0 && h % 10 === 0), true);
eq('web addresses', ['https://example.org/a b', ' http://example.org/x?y=1 ', 'example.org', 'javascript:alert(1)', 'https://', 'ftp://x.org', 'see https://x.org', 'https://user@evil.org'].map(webAddress), [null, 'http://example.org/x?y=1', null, null, null, null, null, null]);
const row = () => [writ('a', 0, 0, 100, 60), writ('b', 210, 40, 60, 100), writ('c', 500, 15, 140, 80)];
const lined = (how) => { const r = row(); align(r, how); return r.map(n => [n.x, n.y]); };
eq('align left edges', lined('left'), [[0, 0], [0, 40], [0, 15]]);
eq('align right edges', lined('right'), [[540, 0], [580, 40], [500, 15]]);
eq('align centres', lined('centre'), [[270, 0], [290, 40], [250, 15]]);
eq('align tops and bottoms', [lined('top').map(p => p[1]), lined('bottom').map(p => p[1])], [[0, 0, 0], [80, 40, 60]]);
eq('align middles stay whole numbers', lined('middle').map(p => p[1]), [40, 20, 30]);
const moves = align(row(), 'left'); eq('align tells how far each card moved', moves.map(([n, dx, dy]) => [n.id, dx, dy]), [['a', 0, 0], ['b', -210, 0], ['c', -500, 0]]);
const across = [writ('a', 0, 0, 100), writ('c', 700, 0, 100), writ('b', 150, 0, 300)]; spread(across, 'x');
eq('space evenly across', across.map(n => [n.id, n.x]), [['a', 0], ['c', 700], ['b', 250]]);
const uneven = [writ('a', 0, 0, 100), writ('b', 120, 0, 100), writ('c', 700, 0, 100)]; spread(uneven, 'x');
eq('space evenly: same gaps, ends stay', uneven.map(n => n.x), [0, 350, 700]);
eq('two cards are not spread', spread([writ('a', 0, 0), writ('b', 9, 9)], 'y'), []);
const stack = { nodes: [{ ...writ('g', 0, 0, 500, 500), type: 'group' }, writ('a', 10, 10), writ('b', 20, 20), writ('c', 30, 30)], edges: [] };
layer(stack, new Set(['a']), true); eq('bring to front', stack.nodes.map(n => n.id), ['g', 'b', 'c', 'a']);
layer(stack, new Set(['c', 'a']), false); eq('send to back stays above the groups', stack.nodes.map(n => n.id), ['g', 'c', 'a', 'b']);
const plan = { nodes: [{ ...writ('g', 0, 0, 400, 300), type: 'group', label: 'G' }, writ('a', 10, 10), writ('b', 150, 10), writ('far', 900, 0)], edges: [{ id: 'ab', fromNode: 'a', toNode: 'b', toEnd: 'none' }, { id: 'af', fromNode: 'a', toNode: 'far' }] };
const part = cardsOf(plan, new Set(['g']));
eq('a copied group takes its cards and their connections', [part.nodes.map(n => n.id), part.edges.map(e => e.id)], [['g', 'a', 'b'], ['ab']]);
let next = 0; const made = addCards(plan, part, 30, 30, () => `n${next++}`);
eq('copies get new names and keep their connections', [made, plan.edges.at(-1)], [['n0', 'n1', 'n2'], { id: 'n3', fromNode: 'n1', toNode: 'n2', toEnd: 'none' }]);
eq('copies are moved, groups first', [plan.nodes.map(n => n.id), plan.nodes[0].x, plan.nodes.at(-1).y], [['n0', 'g', 'a', 'b', 'far', 'n1', 'n2'], 30, 40]);
eq('the originals are left alone', plan.nodes.find(n => n.id === 'a'), writ('a', 10, 10));
eq('copied cards travel as text', readCards(boardText(part)).nodes.length, 3);
eq('other text is not cards', [readCards('hello'), readCards('{"nodes":[]}'), readCards('[1]')], [null, null, null]);
eq('the board is sound', problems(plan), []);
eq('format problems are found', problems({ nodes: [writ('a', 0.5, 0), { ...writ('a', 0, 0), color: 'red' }, { id: 'x', type: 'shape', x: 0, y: 0, width: 1, height: 1 }, { ...card('f', 0, 0), file: 3 }], edges: [{ id: 'e', fromNode: 'a', toNode: 'gone', fromSide: 'middle' }] }),
  ['a: a position or size is not a whole number', 'two cards named a', 'a: colour red', 'x: unknown type shape', 'f: no file', 'e: an end is missing', 'e: a side, end or colour is not in the format']);
const spot = freeSpot(canvas.nodes, 50, 50, [100, 100]);
eq('a new card covers nothing', canvas.nodes.some(n => touches(n, spot)), false);
eq('closest sides', [sides(canvas.nodes[0], canvas.nodes[1]), sides(canvas.nodes[0], card('c', 0, 400))], [['right', 'left'], ['bottom', 'top']]);
eq('connection ends on the cards', /^M100 50C.* 300 50$/.test(wire(canvas.edges[0], ...canvas.nodes).path), true);
const z = new VaultIndex();
z.setBoard('Boards/Map.canvas', boardText(canvas), 1); z.set('a.md', 'On [[Map.canvas]]', 1);
eq('boards that hold a note', z.boardsWith('a.md').map(b => b.name), ['Map']);
eq('a board is not an unwritten note', [z.unresolved('a.md'), z.graph().nodes.length], [[], 1]);
eq('links follow a renamed board', z.relink('Boards/Map.canvas', 'Boards/Plan.canvas')[0].content, 'On [[Plan.canvas]]');
z.setBoard('Bad.canvas', '{', 1); eq('damaged board is marked', z.boards.get('Bad.canvas').broken, true);

// Languages
eq('English is the source', [t('New note'), t`Rename ${'A'}`, count(1, 'note'), count(0, 'note'), known('status')], ['New note', 'Rename A', '1 note', '0 notes', 'status']);
setLanguage('fr');
eq('French sentences', [current(), t('New note'), t`Open "${'A {0}'}"`], ['fr', 'Nouvelle note', 'Ouvrir «\u00a0A {0}\u00a0»']);
eq('French counts: zero and one are singular', [count(0, 'note'), count(1, 'note'), count(2, 'note')], ['0 note', '1 note', '2 notes']);
eq('words of the user are kept', [known('Status'), known('Chapitre')], ['statut', 'Chapitre']);
eq('a sentence without French is shown in English and noted', [t('Not translated'), [...missing]], ['Not translated', ['Not translated']]);
const holes = text => (text.match(/\{\d\}/g) || []).sort().join();
eq('every French sentence keeps its values', Object.keys(FR).filter(k => holes(k) !== holes(FR[k]) || !FR[k].trim()), []);
eq('no long dash', Object.values(FR).filter(v => v.includes('\u2014')), []);
setLanguage('xx'); eq('an unknown language falls back to English', [current(), t('New note')], ['en', 'New note']);
setKeys({ '[': '^', ']': '$', '\\': '`' }); eq('shortcuts show the key of the keyboard', [keys('⌘[ and ⌘]'), keys('⌥⌘\\'), keys('⌘K [[Note]]')], ['⌘^ and ⌘$', '⌥⌘`', '⌘K [[Note]]']);
setKeys({}); eq('and the usual sign otherwise', keys('⌘['), '⌘[');

// Folders of the app, in both languages
const at = (folder, name) => ({ folder, name });
eq('new vault in English', [place('daily', []), place('events', []), place('boards', [])], ['Daily', 'Events', 'Boards']);
setLanguage('fr');
eq('new vault in French', [place('daily', []), place('events', []), place('boards', [])], ['Journal', 'Événements', 'Tableaux']);
eq('a folder already in use is kept', [place('daily', [at('Daily', '2026-12-14')]), place('boards', [at('Boards', 'Plan')])], ['Daily', 'Boards']);
eq('both in use: the one of the language', place('daily', [at('Daily', '2026-12-14'), at('Journal', '2026-12-15')]), 'Journal');
eq('a folder of the user with the same name is left alone', [place('daily', [at('Daily', 'Habits')]), isDated('Daily', [at('Daily', 'Habits')])], ['Journal', false]);
eq('accents written the macOS way are the same folder', place('events', [at('E\u0301ve\u0301nements', '2026-12-14 Lunch')]), 'E\u0301ve\u0301nements');
setLanguage('en');

// First notes: every link leads somewhere, except the one that shows what an unwritten note is
for (const [code, unwritten] of [['en', 1], ['fr', 1]]) {
  const v = new VaultIndex(); for (const [p, c] of Object.entries(starter(code))) v.set(p, c, 1);
  eq(`first notes (${code})`, [v.notes.size, new Set([...v.notes.keys()].flatMap(p => v.unresolved(p))).size, homeOf(v.graph().nodes) === Object.keys(starter(code))[0]], [4, unwritten, true]);
}

// Previous versions: what differs between two texts
const signs = rows => rows.map(r => (r.skipped ? `~${r.skipped}` : r.sign + r.text)).join('|');
eq('same text', signs(changes('a\nb', 'a\nb')), ' a| b');
eq('a line changed', signs(changes('a\nb\nc', 'a\nB\nc')), ' a|-b|+B| c');
eq('lines added and removed', signs(changes('a\nb\nc\nd', 'b\nx\nc\nd\ne')), '-a| b|+x| c| d|+e');
eq('from nothing', signs(changes('', 'a\nb')), '-|+a|+b');
eq('long unchanged parts are folded', signs(folded(changes('1\n2\n3\n4\n5\n6\n7\n8\n9', '1\n2\n3\n4\n5\n6\n7\n8\nnine'))), '~6| 7| 8|-9|+nine');
eq('short unchanged parts are not', signs(folded(changes('1\n2\n3\n4', '1\n2\n3\nfour'))), ' 1| 2| 3|-4|+four');
{ const many = n => Array.from({ length: 3000 }, (_, i) => `${n} ${i}`).join('\n'), rows = changes(many('a'), many('b')), from = Date.now(); changes(many('a'), many('b')); eq('two long texts without a common line', [rows.length, Date.now() - from < 500], [6000, true]); }

// Open tasks: the same lines as the ones that are counted
const chores = { content: '---\na: 1\n---\n- [ ] Call **Sam** about [[Budget|costs]]\n- [x] done\n```\n- [ ] not a task\n```\n  2. [ ] nested `code`\n- [ ]\n' };
chores.meta = analyse(chores.content);
eq('open tasks', openTasks(chores), [{ line: 3, text: 'Call Sam about costs', due: null }, { line: 8, text: 'nested code', due: null }]);
eq('as many as counted', chores.meta.todo, 2);
eq('a line without its signs', plain('a *small* **pond**, ![[plan.png]], [site](https://a.b) and 2 * 3 * 4'), 'a small pond, plan.png, site and 2 * 3 * 4');

// The archive keeps the name it has, whatever the language
eq('archive folder', [archiveIn([]), archiveIn(['Archives', 'Work']), archiveIn(['Work/Archive'])], ['Archive', 'Archives', 'Archive']);

// The graph is only made again when links, dates or files change
{ const v = new VaultIndex(); v.set('A.md', 'See [[B]]', 1); v.set('B.md', 'x', 1); const g = v.graph(), shape = v.shape; v.set('A.md', 'See [[B]] again', 2);
  eq('a word does not redraw the graph', [v.graph() === g, v.shape === shape], [true, true]); v.set('A.md', 'See [[C]]', 3); eq('a link does', [v.graph() === g, v.shape === shape, v.graph().nodes.length], [false, true, 3]); v.set('D.md', '', 1); eq('a new file changes the shape', v.shape > shape, true); }

// Layouts other than orbits
eq('four layouts', LAYOUTS, ['orbits', 'forces', 'circle', 'tree']);
{ const nodes = ['B/b', 'A/a', 'A/c', 'Home'].map(id => ({ id, name: id.split('/').pop(), folder: id.includes('/') ? id.split('/')[0] : '' })), c = circle(nodes, 'Home');
  eq('circle: the middle note at the centre', c.spots.get('Home'), [0, 0, 0]);
  eq('circle: the others on one circle', [...c.spots].filter(([id]) => id !== 'Home').map(([, p]) => Math.round(Math.hypot(p[0], p[2]))), [120, 120, 120]);
  eq('circle: folder after folder', [...c.spots.keys()].filter(id => id !== 'Home'), ['A/a', 'A/c', 'B/b']); }
{ const n = id => ({ id, name: id }), e = (a, b) => ({ a, b });
  const nodes = ['root', 'a', 'b', 'a1', 'a2', 'x', 'y', 'alone'].map(n), edges = [e('root', 'a'), e('root', 'b'), e('a', 'a1'), e('a', 'a2'), e('a1', 'b'), e('x', 'y')];
  const r = tree(nodes, edges, 'root'), at = id => r.spots.get(id), level = id => Math.round((at(id)[1] - at('root')[1]) / r.row);
  eq('tree: levels by links from the root', ['root', 'a', 'b', 'a1', 'a2'].map(level), [0, 1, 1, 2, 2]);
  eq('tree: each note hangs from one note above', [r.parent.get('a1'), r.parent.get('b'), r.parent.has('root')], ['a', 'root', false]);
  eq('tree: another group is a tree beside it', [r.roots, level('x'), level('y'), Math.round(at('x')[2])], [['root', 'x'], 0, 1, Math.round(at('root')[2])]);
  const ring = id => Math.hypot(at(id)[0] - at('a')[0], at(id)[2] - at('a')[2]);
  eq('tree: children on a circle under their note', Math.abs(ring('a1') - ring('a2')) < 1e-9 && ring('a1') > 0, true);
  eq('tree: a note without a link lies under everything', at('alone')[1] > Math.max(...['a1', 'a2', 'y'].map(id => at(id)[1])), true);
  const big = Array.from({ length: 3000 }, (_, i) => n(`n${i}`)), wide = big.slice(1).map((x, i) => e(`n${Math.floor(i / 3)}`, x.id)), from = Date.now(), t3 = tree(big, wide, 'n0');
  eq('tree: 3,000 notes, deep, without a stack overflow, quickly', [t3.spots.size, Date.now() - from < 500], [3000, true]); }
{ const n = id => ({ id }), nodes = ['h', 'a', 'b', 'c', 'd'].map(n), edges = [{ a: 'h', b: 'a' }, { a: 'h', b: 'b' }, { a: 'c', b: 'd' }];
  const run = settings => { const f = new Forces(nodes, edges, { pins: new Map([['h', [0, 0, 0]]]) }); Object.assign(f.settings, settings); while (f.moving) f.step(); return f; };
  const f = run({}), d = (f, a, b) => Math.hypot(...f.place(a).map((v, i) => v - f.place(b)[i]));
  eq('forces: a pinned note stays', f.place('h'), [0, 0, 0]);
  eq('forces: the same start at each launch', run({}).place('c'), f.place('c'));
  eq('forces: linked notes closer than the others', d(f, 'c', 'd') < d(f, 'a', 'c'), true);
  eq('forces: they settle', f.moving, false);
  eq('forces: pushing harder spreads them', d(run({ push: 3 }), 'a', 'c') > d(run({ push: 0.3 }), 'a', 'c'), true);
  eq('forces: pulling harder brings linked notes closer', d(run({ pull: 3 }), 'c', 'd') < d(run({ pull: 0.2 }), 'c', 'd'), true);
  f.unpin('h'); f.pin('a', [100, 0, 0]); f.wake(); while (f.moving) f.step(); eq('forces: a star moved by hand stays there', f.place('a'), [100, 0, 0]);
  const big = Array.from({ length: 2000 }, (_, i) => n(`n${i}`)), links = big.map((x, i) => ({ a: x.id, b: `n${(i * 7 + 3) % 2000}` })), sim = new Forces(big, links), from = Date.now();
  for (let i = 0; i < 20; i++) sim.step();
  eq('forces: 2,000 notes take a few milliseconds a step', (Date.now() - from) / 20 < 12, true); }

// Links made and taken away
eq('a link at the end, after an empty line', addLink('# Title\nText.  \n\n', 'Budget'), '# Title\nText.\n\n[[Budget]]\n');
eq('a link in an empty note', addLink('', 'Budget'), '[[Budget]]\n');
{ const text = '---\npeople:\n  - "[[Sam]]"\n---\nSee [[Budget]], [[Budget|the costs]], ![[Budget#Total]] and [money](Budget.md#total).\n', links = analyse(text).links;
  eq('a link taken away leaves its words', unlink(text, links.filter(l => l.target.startsWith('Budget'))), '---\npeople:\n  - "[[Sam]]"\n---\nSee Budget, the costs, Budget and money.\n');
  eq('in a property too', unlink(text, links.filter(l => l.target === 'Sam')).split('\n')[2], '  - "Sam"');
  eq('a link not found is left alone', unlink('See [[A]]', [{ target: 'A', start: 1, end: 2, wiki: true }]), 'See [[A]]'); }

print(`${passed} passed, ${failed} failed`);
if (failed) quit(1);
