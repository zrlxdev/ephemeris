// Boards in the open JSON Canvas format (jsoncanvas.org), the one Obsidian uses. No DOM here.
// Fields this app does not know are kept as they are, so another editor finds them again.
export const NOTE = [300, 220], TEXT = [260, 120], LEAST = [120, 60], STEP = 10;
export const COLORS = { 1: '#f09a9a', 2: '#f2b27c', 3: '#f0c674', 4: '#b5d884', 5: '#8fd0c0', 6: '#c3aef0' };
const SIDES = { top: [0, -1], right: [1, 0], bottom: [0, 1], left: [-1, 0] };

export const newId = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => b.toString(16).padStart(2, '0')).join('');
export const snap = v => Math.round(v / STEP) * STEP;

// Throws when the text is not a board, so that a damaged file is never written over.
export function parseBoard(text) {
  if (!text.trim()) return { nodes: [], edges: [] };
  const data = JSON.parse(text);
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('not a board');
  const { nodes = [], edges = [], ...more } = data;
  const sound = n => n && typeof n.id === 'string' && ['x', 'y', 'width', 'height'].every(k => Number.isFinite(n[k]));
  if (!Array.isArray(nodes) || !Array.isArray(edges) || !nodes.every(sound) || !edges.every(e => e && typeof e.id === 'string')) throw new Error('not a board');
  return { ...more, nodes, edges };
}

// One card per line, as Obsidian writes it: a synced or versioned vault then shows small changes.
export function boardText({ nodes, edges, ...more }) {
  const list = rows => (rows.length ? `[\n${rows.map(r => `\t\t${JSON.stringify(r)}`).join(',\n')}\n\t]` : '[]');
  const rest = Object.entries(more).map(([k, v]) => `,\n\t${JSON.stringify(k)}:${JSON.stringify(v)}`).join('');
  return `{\n\t"nodes":${list(nodes)},\n\t"edges":${list(edges)}${rest}\n}`;
}

// The same board with one file renamed. Null when it does not hold that file.
export function renameInBoard(text, from, to) {
  let board;
  try { board = parseBoard(text); } catch { return null; }
  const own = board.nodes.filter(n => n.type === 'file' && n.file === from);
  if (!own.length) return null;
  for (const n of own) n.file = to;
  return boardText(board);
}

export function bounds(nodes) {
  if (!nodes.length) return null;
  const x = Math.min(...nodes.map(n => n.x)), y = Math.min(...nodes.map(n => n.y));
  return { x, y, width: Math.max(...nodes.map(n => n.x + n.width)) - x, height: Math.max(...nodes.map(n => n.y + n.height)) - y };
}

// Camera that shows a box whole in a window of the given size, never larger than life.
export function fit(box, width, height, pad = 60) {
  const k = Math.max(0.08, Math.min(1, (width - 2 * pad) / box.width, (height - 2 * pad) / box.height));
  return { k, x: (width - box.width * k) / 2 - box.x * k, y: (height - box.height * k) / 2 - box.y * k };
}

export const inside = (group, nodes) => nodes.filter(n => n !== group && n.x >= group.x && n.y >= group.y && n.x + n.width <= group.x + group.width && n.y + n.height <= group.y + group.height);
export const touches = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

// The free place closest to a point, so that a new card does not cover another one.
export function freeSpot(nodes, cx, cy, [width, height]) {
  const others = nodes.filter(n => n.type !== 'group'), at = (dx, dy) => ({ x: snap(cx - width / 2 + dx), y: snap(cy - height / 2 + dy), width, height });
  for (let ring = 0; ring < 40; ring++) {
    const count = ring ? ring * 8 : 1;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * 2 * Math.PI, spot = at(Math.cos(a) * ring * 60, Math.sin(a) * ring * 60), room = { x: spot.x - 20, y: spot.y - 20, width: width + 40, height: height + 40 };
      if (!others.some(n => touches(n, room))) return spot;
    }
  }
  return at(0, 0);
}

export function sides(a, b) {
  const dx = b.x + b.width / 2 - a.x - a.width / 2, dy = b.y + b.height / 2 - a.y - a.height / 2;
  if (Math.abs(dx) * (a.height + b.height) > Math.abs(dy) * (a.width + b.width)) return dx > 0 ? ['right', 'left'] : ['left', 'right'];
  return dy > 0 ? ['bottom', 'top'] : ['top', 'bottom'];
}
export const anchor = (n, side) => { const [x, y] = SIDES[side]; return [n.x + (n.width * (1 + x)) / 2, n.y + (n.height * (1 + y)) / 2]; };

// Curve between two points that leave and arrive at right angles. Also used while a connection is drawn by hand.
export function curve([x1, y1], from, [x2, y2], to) {
  const pull = Math.max(30, Math.min(180, Math.hypot(x2 - x1, y2 - y1) * 0.45)), [ax, ay] = SIDES[from] || [0, 0], [bx, by] = SIDES[to] || [0, 0];
  const c = [x1 + ax * pull, y1 + ay * pull, x2 + bx * pull, y2 + by * pull];
  return { path: `M${x1} ${y1}C${c.join(' ')} ${x2} ${y2}`, middle: [(x1 + 3 * c[0] + 3 * c[2] + x2) / 8, (y1 + 3 * c[1] + 3 * c[3] + y2) / 8] };
}

export function wire(edge, a, b) {
  const [from, to] = sides(a, b), start = SIDES[edge.fromSide] ? edge.fromSide : from, end = SIDES[edge.toSide] ? edge.toSide : to;
  const p = anchor(a, start), q = anchor(b, end);
  const head = ([x, y], side) => { const [dx, dy] = SIDES[side]; return `M${x} ${y}L${x + dx * 12 + dy * 6} ${y + dy * 12 + dx * 6}L${x + dx * 12 - dy * 6} ${y + dy * 12 - dx * 6}Z`; };
  return { ...curve(p, start, q, end), heads: (edge.toEnd !== 'none' ? head(q, end) : '') + (edge.fromEnd === 'arrow' ? head(p, start) : '') };
}

// --- Shapes ---
// Written as the Advanced Canvas extension for Obsidian writes them, so a card keeps its shape there.
// Other editors show a shaped card as an ordinary written card.
export const SHAPES = { pill: [220, 80], circle: [160, 160], diamond: [200, 160], parallelogram: [240, 110] };
export const shapeOf = n => (n.type === 'text' && Object.hasOwn(SHAPES, n.styleAttributes?.shape) ? n.styleAttributes.shape : null);
export function setShape(n, shape) {
  const rest = { ...n.styleAttributes };
  delete rest.shape;
  if (shape) n.styleAttributes = { ...rest, shape };
  else if (Object.keys(rest).length) n.styleAttributes = rest;
  else delete n.styleAttributes;
}

// --- Web links ---
// A web address alone on one line, as it is pasted or dropped. Null for anything else, and for an address with a name before @, which hides where it leads.
export function webAddress(text) {
  const line = String(text || '').trim();
  return /^https?:\/\/[^\s/?#@]+(?:[/?#]\S*)?$/i.test(line) ? line : null;
}

// --- Arranging ---
// Lines the cards up on the edge or the middle of the selection. Positions stay whole numbers, as the format asks.
export const ALIGN = ['left', 'centre', 'right', 'top', 'middle', 'bottom'];
export function align(nodes, how) {
  const box = bounds(nodes);
  if (!box || nodes.length < 2) return [];
  const across = ['left', 'centre', 'right'].includes(how), at = {
    left: () => box.x, centre: n => Math.round(box.x + (box.width - n.width) / 2), right: n => box.x + box.width - n.width,
    top: () => box.y, middle: n => Math.round(box.y + (box.height - n.height) / 2), bottom: n => box.y + box.height - n.height,
  }[how];
  return nodes.map(n => { const to = at(n), from = across ? n.x : n.y; if (across) n.x = to; else n.y = to; return [n, across ? to - from : 0, across ? 0 : to - from]; });
}

// The same space between each card, the first and the last staying where they are.
export function spread(nodes, axis) {
  if (nodes.length < 3) return [];
  const [p, s] = axis === 'x' ? ['x', 'width'] : ['y', 'height'], list = [...nodes].sort((a, b) => a[p] - b[p] || a[s] - b[s]);
  const first = list[0], last = list.at(-1), room = last[p] + last[s] - first[p] - list.reduce((sum, n) => sum + n[s], 0), gap = room / (list.length - 1);
  let at = first[p];
  return list.map(n => { const to = Math.round(at), was = n[p]; n[p] = to; at += n[s] + gap; return [n, p === 'x' ? to - was : 0, p === 'y' ? to - was : 0]; });
}

// Brings cards to the front or sends them behind the others. The order of the file is the order of drawing.
export function layer(board, ids, front) {
  const moved = board.nodes.filter(n => ids.has(n.id)), rest = board.nodes.filter(n => !ids.has(n.id));
  if (front) { board.nodes = [...rest, ...moved]; return; }
  // Behind the other cards, but after the groups at the start, so that another app keeps them inside their group.
  const at = rest.findIndex(n => n.type !== 'group');
  board.nodes = at < 0 ? [...rest, ...moved] : [...rest.slice(0, at), ...moved, ...rest.slice(at)];
}

// --- Copies ---
// The chosen cards with what lies in their groups, and the connections between them.
export function cardsOf(board, ids) {
  const set = new Set(board.nodes.filter(n => ids.has(n.id)));
  for (const g of [...set]) if (g.type === 'group') for (const n of inside(g, board.nodes)) set.add(n);
  const nodes = board.nodes.filter(n => set.has(n)), own = new Set(nodes.map(n => n.id));
  return structuredClone({ nodes, edges: board.edges.filter(e => own.has(e.fromNode) && own.has(e.toNode)) });
}

// Adds a copy of cards, moved by dx and dy, with new names. Groups go first so that they stay under their cards.
export function addCards(board, part, dx, dy, make = newId) {
  const ids = new Map(part.nodes.map(n => [n.id, make()])), nodes = part.nodes.map(n => ({ ...structuredClone(n), id: ids.get(n.id), x: Math.round(n.x + dx), y: Math.round(n.y + dy) }));
  board.nodes = [...nodes.filter(n => n.type === 'group'), ...board.nodes, ...nodes.filter(n => n.type !== 'group')];
  board.edges.push(...part.edges.filter(e => ids.has(e.fromNode) && ids.has(e.toNode)).map(e => ({ ...structuredClone(e), id: make(), fromNode: ids.get(e.fromNode), toNode: ids.get(e.toNode) })));
  return nodes.map(n => n.id);
}

// Cards copied from a board, as they travel on the clipboard. Null for anything else.
export function readCards(text) {
  try {
    const part = parseBoard(text);
    return part.nodes.length ? { nodes: part.nodes, edges: part.edges.filter(e => typeof e.fromNode === 'string' && typeof e.toNode === 'string') } : null;
  } catch { return null; }
}

// --- The format ---
// What breaks the JSON Canvas 1.0 rules, in plain words. Empty when the board is sound.
export function problems(board) {
  const found = [], ids = new Set(), whole = v => Number.isInteger(v), colour = c => c === undefined || /^[1-6]$/.test(c) || /^#[0-9a-f]{6}$/i.test(c);
  const needs = { text: 'text', file: 'file', link: 'url', group: null };
  for (const n of board.nodes) {
    if (ids.has(n.id)) found.push(`two cards named ${n.id}`);
    ids.add(n.id);
    if (!Object.hasOwn(needs, n.type)) found.push(`${n.id}: unknown type ${n.type}`);
    else if (needs[n.type] && typeof n[needs[n.type]] !== 'string') found.push(`${n.id}: no ${needs[n.type]}`);
    if (!['x', 'y', 'width', 'height'].every(k => whole(n[k]))) found.push(`${n.id}: a position or size is not a whole number`);
    if (n.width <= 0 || n.height <= 0) found.push(`${n.id}: no size`);
    if (!colour(n.color)) found.push(`${n.id}: colour ${n.color}`);
  }
  const side = s => s === undefined || Object.hasOwn(SIDES, s), end = e => e === undefined || e === 'none' || e === 'arrow';
  for (const e of board.edges) {
    if (ids.has(e.id)) found.push(`two names ${e.id}`);
    ids.add(e.id);
    if (!board.nodes.some(n => n.id === e.fromNode) || !board.nodes.some(n => n.id === e.toNode)) found.push(`${e.id}: an end is missing`);
    if (!side(e.fromSide) || !side(e.toSide) || !end(e.fromEnd) || !end(e.toEnd) || !colour(e.color)) found.push(`${e.id}: a side, end or colour is not in the format`);
  }
  return found;
}
