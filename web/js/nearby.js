// The notes around the open one, drawn small in the details panel. Every dot opens its note.
import { h, svg } from './ui.js';
import { around, neighbours } from './graph.js';
import { folderOf } from './vault-index.js';
import { count, t } from './words.js';

const W = 256, H = 226, REACH = [0, 60, 99], MOST = [0, 14, 22];

export function nearby(app, path) {
  const { nodes, edges } = app.index.graph(), next = neighbours(edges), far = around(edges, path, 2, next), known = new Map(nodes.map(n => [n.id, n]));
  const close = [...far].filter(([, d]) => d === 1).length, further = far.size - 1 - close;
  if (!close) return h('section', {}, h('h2', { text: t('Around this note') }), h('p', { class: 'hint', text: t('No links yet. Type [[ while writing to link another note.') }));

  const spots = new Map([[path, { x: W / 2, y: H / 2, a: 0 }]]);
  for (const d of [1, 2]) {
    const lead = n => spots.get((next.get(n.id) || []).find(p => far.get(p) === d - 1 && spots.has(p)))?.a;
    // The most linked notes are shown when there is no room for all of them.
    const here = [...far].filter(([, at]) => at === d).map(([id]) => known.get(id)).filter(n => d === 1 || lead(n) !== undefined).sort((a, b) => b.links - a.links || a.name.localeCompare(b.name)).slice(0, MOST[d]);
    here.sort((a, b) => (d > 1 ? lead(a) - lead(b) : 0) || a.name.localeCompare(b.name));
    const first = d > 1 && here.length ? lead(here[0]) : -Math.PI / 2;
    here.forEach((n, i) => { const a = first + (i / here.length) * 2 * Math.PI; spots.set(n.id, { n, d, a, x: W / 2 + Math.cos(a) * REACH[d] * 1.12, y: H / 2 + Math.sin(a) * REACH[d] }); });
  }

  const say = h('p', { class: 'near-say' });
  const rest = [close === 1 ? t('1 note linked') : t`${close} notes linked`, further && t`${further} more one link further`].filter(Boolean).join(', ');
  const lines = edges.filter(e => spots.has(e.a) && spots.has(e.b)).map(({ a, b }) => {
    const p = spots.get(a), q = spots.get(b), line = svg('line', { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: a === path || b === path ? 'own' : null });
    return { a, b, line };
  });
  const point = id => {
    const n = id && known.get(id);
    say.textContent = n ? [n.name, n.written ? folderOf(id) : t('not written yet'), count(n.links, 'link')].filter(Boolean).join(', ') : rest;
    for (const { a, b, line } of lines) line.classList.toggle('lit', a === id || b === id);
  };
  point(null);
  const dots = [...spots.values()].filter(s => s.n).map(({ n, d, x, y }) => h('button', { type: 'button', class: `near-dot d${d}${n.written ? '' : ' hollow'}`, css: { left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` },
    'aria-label': [n.written ? t`Open ${n.name}` : t`Write ${n.name}`, d === 1 ? t('linked') : t('two links away')].join(', '), title: n.name, onclick: () => (n.written ? app.openNote(n.id) : app.follow(n.name)),
    onmouseenter: () => point(n.id), onmouseleave: () => point(null), onfocus: () => point(n.id), onblur: () => point(null) }, h('i', { 'aria-hidden': 'true' })));
  const rings = [1, 2].filter(d => d === 1 || dots.some(b => b.classList.contains('d2'))).map(d => svg('ellipse', { cx: W / 2, cy: H / 2, rx: REACH[d] * 1.12, ry: REACH[d] }));
  return h('section', {}, h('h2', { text: t('Around this note') }),
    h('div', { class: 'near' }, svg('svg', { viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' }, rings, lines.map(l => l.line), svg('circle', { cx: W / 2, cy: H / 2, r: 7, class: 'here' })), dots),
    say, h('button', { type: 'button', text: t('Explore in the galaxy'), onclick: () => app.explore(path) }));
}
