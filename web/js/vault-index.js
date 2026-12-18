// In-memory index of the vault: names, links, backlinks, search.
import { analyse, prose } from './markdown.js';
import { wordsIn } from './properties.js';
import { parseBoard, renameInBoard } from './board.js';
import { typesIn } from './types.js';

const norm = s => s.normalize('NFC').toLowerCase();
export const isBoard = path => /\.canvas$/i.test(path || '');
export const baseName = path => path.split('/').pop().replace(/\.(md|canvas)$/i, '');
export const folderOf = path => path.split('/').slice(0, -1).join('/');
export const joinPath = (folder, name) => (folder ? `${folder}/${name}` : name);
export const cleanName = s => s.replace(/[\\/:*?"<>|#^[\]\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 120).trim();

// Everything in a note that the graph is made of.
const linksOf = n => `${n.meta.data.date || ''}\n${n.meta.links.map(l => l.target).join('\n')}`;

export class VaultIndex {
  notes = new Map();
  boards = new Map();
  assets = [];
  // Goes up when a file appears or goes away, so that a list of names knows when it is out of date.
  shape = 0;
  #names = null;
  #back = null;
  #graph = null;

  #touch() { this.shape++; this.#names = null; this.#back = null; this.#graph = null; }

  set(path, content, mtime) {
    const known = this.notes.get(path), note = known || { path, name: baseName(path), folder: folderOf(path) }, before = known && linksOf(known), called = known?.meta.aliases.join('\n');
    Object.assign(note, { content, mtime, meta: analyse(content) });
    this.notes.set(path, note);
    this.#back = null;
    if (!known) this.#touch(); else if (note.meta.aliases.join('\n') !== called) { this.#names = null; this.#graph = null; } else if (linksOf(note) !== before) this.#graph = null;
    return note;
  }

  setBoard(path, content, mtime) {
    const board = this.boards.get(path) || { path, name: baseName(path), folder: folderOf(path) };
    Object.assign(board, { content, mtime, cards: [], broken: false });
    try { board.cards = parseBoard(content).nodes; } catch { board.broken = true; }
    if (!this.boards.has(path)) this.#touch();
    this.boards.set(path, board);
    return board;
  }

  deleteBoard(path) { this.boards.delete(path); this.#touch(); }
  boardsWith(path) { return [...this.boards.values()].filter(b => b.cards.some(n => n.type === 'file' && n.file === path)); }

  delete(path) { this.notes.delete(path); this.#touch(); }
  setAssets(list) { this.assets = list; this.#names = null; this.#graph = null; }
  clear() { this.notes.clear(); this.boards.clear(); this.assets = []; this.#touch(); }

  #lookup() {
    if (this.#names) return this.#names;
    const notes = new Map(), assets = new Map(), aliases = new Map();
    const add = (map, key, path) => { const k = norm(key); if (!map.has(k)) map.set(k, []); map.get(k).push(path); };
    for (const n of this.notes.values()) { add(notes, n.name, n.path); for (const a of n.meta.aliases) add(aliases, a.trim(), n.path); }
    for (const path of [...this.assets, ...this.boards.keys()]) add(assets, path.split('/').pop(), path);
    for (const map of [notes, assets, aliases]) for (const list of map.values()) list.sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
    return (this.#names = { notes, assets, aliases });
  }

  #find(map, target, strip) {
    const clean = norm(target.trim().replace(/^\.?\//, '')), wanted = strip ? clean.replace(/\.md$/, '') : clean;
    const list = map.get(wanted.split('/').pop()) || [];
    if (!wanted.includes('/')) return list[0] || null;
    const plain = p => (strip ? norm(p).replace(/\.md$/, '') : norm(p));
    return list.find(p => plain(p) === wanted) || list.find(p => plain(p).endsWith(`/${wanted}`)) || null;
  }

  // By name first, then by one of the other names that a note gives itself.
  resolve(target) { return target ? this.#named(target) || this.#lookup().aliases.get(norm(target.trim()))?.[0] || null : null; }
  #named(target) { return this.#find(this.#lookup().notes, target, true); }
  resolveAsset(target) { return target ? this.#find(this.#lookup().assets, target, false) : null; }

  // Shortest text that still points at this note.
  linkText(path) {
    const name = baseName(path);
    return this.resolve(name) === path ? name : path.replace(/\.md$/i, '');
  }

  #backlinkMap() {
    if (this.#back) return this.#back;
    const map = new Map();
    for (const note of this.notes.values()) {
      for (const link of note.meta.links) {
        const to = this.resolve(link.target);
        if (!to || to === note.path) continue;
        if (!map.has(to)) map.set(to, []);
        map.get(to).push({ path: note.path, name: note.name, text: link.text, line: link.line, prop: link.prop });
      }
    }
    return (this.#back = map);
  }

  backlinks(path) { return this.#backlinkMap().get(path) || []; }

  unresolved(path) {
    const seen = new Set();
    return (this.notes.get(path)?.meta.links || []).map(l => l.target)
      .filter(t => !this.resolve(t) && !this.resolveAsset(t) && !seen.has(norm(t)) && seen.add(norm(t)));
  }

  // Notes this one links to, each once.
  outgoing(path) {
    const found = new Map();
    for (const l of this.notes.get(path)?.meta.links || []) { const to = this.resolve(l.target); if (to && to !== path && !found.has(to)) found.set(to, { path: to, name: baseName(to), line: l.line }); }
    return [...found.values()];
  }

  // Places where other notes write one of this note's names without linking it. One per note.
  mentions(path, limit = 20) {
    const note = this.notes.get(path), names = note ? [note.name, ...note.meta.aliases].map(x => x.normalize('NFC').trim()).filter(x => x.length > 2 && !/^\d+$/.test(x)).sort((a, b) => b.length - a.length) : [];
    if (!names.length) return [];
    const linked = new Set(this.backlinks(path).map(b => b.path)), low = names.map(norm), out = [];
    const word = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${names.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}_])`, 'iu');
    for (const n of this.notes.values()) {
      if (n.path === path || linked.has(n.path)) continue;
      const all = n.content.toLowerCase();
      if (!low.some(x => all.includes(x))) continue;
      const m = word.exec(prose(n.content));
      if (!m) continue;
      const from = n.content.lastIndexOf('\n', m.index) + 1, end = n.content.indexOf('\n', m.index), lead = Math.max(0, m.index - from - 40);
      out.push({ path: n.path, name: n.name, line: n.content.slice(0, from).split('\n').length - 1, start: m.index, end: m.index + m[0].length, text: (lead ? '... ' : '') + n.content.slice(from + lead, end < 0 ? undefined : end).slice(0, 140).trim() });
      if (out.length >= limit) break;
    }
    return out;
  }

  // The text of the other note once its mention is a link.
  linkMention(path, m) {
    const { content } = this.notes.get(m.path), said = content.slice(m.start, m.end), target = this.linkText(path);
    return `${content.slice(0, m.start)}[[${said === target ? target : `${target}|${said}`}]]${content.slice(m.end)}`;
  }

  tags() {
    const all = new Map();
    for (const n of this.notes.values()) for (const t of n.meta.tags) { const k = norm(t); all.set(k, { name: all.get(k)?.name || t, count: (all.get(k)?.count || 0) + 1 }); }
    return [...all.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  // Properties that sort notes into a few groups, such as status: [{ name, values }]
  properties() {
    const all = new Map();
    for (const n of this.notes.values()) for (const [k, v] of Object.entries(n.meta.data)) {
      if (['tags', 'tag', 'aliases', 'alias', 'date', 'event', 'time', 'calendar', 'location'].includes(k.toLowerCase()) || typeof v !== 'string' || !v || v.length > 40 || /^\d{4}-\d{2}-\d{2}$|:\/\/|@/.test(v)) continue;
      if (!all.has(k)) all.set(k, new Map());
      const low = norm(v);
      if (!all.get(k).has(low)) all.get(k).set(low, v);
    }
    return [...all].map(([name, values]) => ({ name, values: [...values.values()] })).filter(p => p.values.length <= 12).sort((a, b) => a.name.localeCompare(b.name));
  }

  types() { return typesIn(this.notes.values()); }

  // The names of every property of the vault, the most common first.
  keys() {
    const all = new Map();
    for (const n of this.notes.values()) for (const k of Object.keys(n.meta.data)) all.set(k, (all.get(k) || 0) + 1);
    return [...all].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(x => x[0]);
  }

  // What the vault already holds under this name, the most common first.
  values(key) {
    const all = new Map();
    for (const n of this.notes.values()) for (const v of wordsIn(key, n.meta.data[key])) all.set(v, (all.get(v) || 0) + 1);
    return [...all].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(x => x[0]);
  }

  // The kind of value other notes give to this property, or null when none holds it.
  kindOf(key) {
    for (const n of this.notes.values()) {
      const v = n.meta.data[key];
      if (v !== undefined && v.length) return Array.isArray(v) ? 'list' : /^\d{4}-\d{2}-\d{2}$/.test(v) ? 'date' : /^(true|false)$/.test(v) ? 'check' : 'text';
    }
    return null;
  }

  // Shared by the galaxy and the details panel, and kept until a note changes.
  graph() { return (this.#graph ??= this.#links()); }
  // The star a link leads to: a note, `?name` for a note not written yet, or null for a picture or another file.
  star(target) { return this.resolve(target) || (this.resolveAsset(target) ? null : `?${norm(target)}`); }

  #links() {
    const nodes = new Map(), edges = new Map();
    for (const n of this.notes.values()) nodes.set(n.path, { id: n.path, name: n.name, written: true, dated: !!n.meta.data.date || /^\d{4}-\d{2}-\d{2}/.test(n.name), links: 0 });
    for (const n of this.notes.values()) {
      for (const l of n.meta.links) {
        const to = this.star(l.target);
        if (!to) continue;
        if (!nodes.has(to)) nodes.set(to, { id: to, name: l.target, written: false, links: 0 });
        if (to === n.path) continue;
        const key = n.path < to ? `${n.path}\n${to}` : `${to}\n${n.path}`;
        if (edges.has(key)) continue;
        edges.set(key, { a: n.path, b: to });
        nodes.get(n.path).links++;
        nodes.get(to).links++;
      }
    }
    return { nodes: [...nodes.values()], edges: [...edges.values()] };
  }

  // Edits needed in other notes so that links follow a renamed or moved note.
  // Call before the rename; returns [{ path, content }].
  relink(from, to) {
    const board = isBoard(from), name = board ? to.split('/').pop() : baseName(to);
    const clash = board ? [...this.boards.keys()].some(p => p !== from && norm(p.split('/').pop()) === norm(name)) : [...this.notes.keys()].some(p => p !== from && norm(baseName(p)) === norm(name));
    const changes = [];
    for (const note of this.notes.values()) {
      let content = note.content, changed = false;
      for (const l of [...note.meta.links].sort((a, b) => b.start - a.start)) {
        // A link by another name of the note is left alone: it still leads there after the renaming.
        if ((this.#named(l.target) || this.resolveAsset(l.target)) !== from) continue;
        const plain = l.wiki ? (clash || l.target.includes('/') ? to.replace(/\.md$/i, '') : name) : encodeURI(to), text = l.single ? plain.replace(/'/g, "''") : plain;
        if (content.slice(l.start, l.end).trim() === text) continue;
        content = content.slice(0, l.start) + text + content.slice(l.end);
        changed = true;
      }
      if (changed) changes.push({ path: note.path, content });
    }
    return changes;
  }

  // Boards whose cards must follow a renamed file.
  reboard(from, to) { return [...this.boards.values()].map(b => ({ path: b.path, content: renameInBoard(b.content, from, to) })).filter(c => c.content !== null); }

  search(query, limit = 30) {
    const q = norm(query.trim());
    if (!q) return [];
    if (q.startsWith('#')) {
      const tag = q.slice(1);
      return [...this.notes.values()].filter(n => [...n.meta.tags].some(t => norm(t) === tag || norm(t).startsWith(`${tag}/`)))
        .slice(0, limit).map(n => ({ path: n.path, name: n.name, line: 0, text: [...n.meta.tags].map(t => `#${t}`).join(' ') }));
    }
    const out = [];
    for (const n of this.notes.values()) {
      const content = n.content.normalize('NFC'), i = content.toLowerCase().indexOf(q);
      if (i < 0) continue;
      const from = content.lastIndexOf('\n', i) + 1, end = content.indexOf('\n', i);
      const row = content.slice(from, end < 0 ? undefined : end), lead = Math.max(0, i - from - 40);
      out.push({ path: n.path, name: n.name, line: content.slice(0, from).split('\n').length - 1, text: (lead ? '... ' : '') + row.slice(lead, lead + 140).trim() });
      if (out.length >= limit) break;
    }
    return out;
  }
}

// How well a note answers to what is typed, by its name or by one of its other names: { score, alias }.
export function called(query, note) {
  let score = fuzzy(query, note.name), alias = null;
  for (const a of note.meta.aliases) { const s = fuzzy(query, a); if (s >= 0 && (score < 0 || s < score)) { score = s; alias = a; } }
  return { score, alias };
}

// Subsequence match: lower is better, -1 means no match.
export function fuzzy(query, text) {
  const q = norm(query), t = norm(text);
  if (!q) return 0;
  const at = t.indexOf(q);
  if (at >= 0) return at === 0 ? 0 : /[\s/_-]/.test(t[at - 1]) ? 1 : 2 + at / 100;
  let i = 0, gaps = 0, last = -1;
  for (const c of q.replace(/\s/g, '')) {
    i = t.indexOf(c, i);
    if (i < 0) return -1;
    if (last >= 0) gaps += i - last - 1;
    last = i++;
  }
  return gaps > q.length * 4 ? -1 : 10 + gaps;
}
