// Other ways to place the stars than orbits: links that pull like springs, one circle, and levels.
// Places are points of the galaxy: x and z across the disc, y downwards.
import { neighbours } from './graph.js';
import { seed } from './orbits.js';

export const LAYOUTS = ['orbits', 'forces', 'circle', 'tree'];
const GAP = 30, ROW = 72;   // Room for one star in a circle, and the least space between two levels.
const byName = (a, b) => a.name.localeCompare(b.name);

// nodes: [{ id, name, folder }]. The note in the middle, if any, sits at the centre; the others go round in folder order.
export function circle(nodes, middle = null) {
  const ring = nodes.filter(n => n.id !== middle).sort((a, b) => (a.folder || '').localeCompare(b.folder || '') || byName(a, b));
  const r = Math.max(120, (ring.length * GAP) / (2 * Math.PI)), spots = new Map();
  if (middle && nodes.some(n => n.id === middle)) spots.set(middle, [0, 0, 0]);
  ring.forEach((n, i) => { const a = (i / ring.length) * 2 * Math.PI - Math.PI / 2; spots.set(n.id, [Math.cos(a) * r, 0, Math.sin(a) * r]); });
  return { spots, r };
}

// Levels, as a tree of cones: the root on top, the notes one link away on a circle under it, each with its own
// notes on a smaller circle under itself. Circles are sized so that no two branches cross, seen from above.
// Groups of notes that never link to the root are trees of their own, side by side with it, the root's first.
// Notes without any link lie on a disc under everything. `parent` tells which link holds each note in its tree.
export function tree(nodes, edges, root = null) {
  const ids = new Set(nodes.map(n => n.id)), byId = new Map(nodes.map(n => [n.id, n])), next = neighbours(edges.filter(e => ids.has(e.a) && ids.has(e.b)));
  const linked = id => (next.get(id) || []).length, level = new Map(), kids = new Map(), parent = new Map(), roots = [], order = [];
  const grow = start => {
    roots.push(start);
    level.set(start, 0);
    for (let front = [start]; front.length;) {
      const ahead = [];
      for (const a of front) {
        order.push(a);
        const own = (next.get(a) || []).filter(b => !level.has(b)).map(b => byId.get(b)).sort(byName).map(n => n.id);
        for (const b of own) { level.set(b, level.get(a) + 1); parent.set(b, a); }
        kids.set(a, own);
        ahead.push(...own);
      }
      front = ahead;
    }
  };
  if (root && ids.has(root) && linked(root)) grow(root);
  for (const n of [...nodes].sort((a, b) => linked(b.id) - linked(a.id) || byName(a, b))) if (!level.has(n.id) && linked(n.id)) grow(n.id);

  // From the leaves up: the radius of the circle of each note's children, and of the disc its whole branch covers.
  const ring = new Map(), disc = new Map(), around = sizes => (sizes.length < 2 ? 0 : Math.max(sizes.reduce((s, r) => s + 2 * r, 0) / (2 * Math.PI), Math.max(...sizes) / Math.sin(Math.PI / sizes.length)));
  for (let i = order.length - 1; i >= 0; i--) {
    const id = order[i], sizes = kids.get(id).map(k => disc.get(k));
    ring.set(id, around(sizes));
    disc.set(id, sizes.length ? ring.get(id) + Math.max(...sizes) : GAP / 2);
  }
  // Round a circle, each one gets an arc as wide as its branch.
  const spread = (list, r, cx, cz, turn) => {
    const total = list.reduce((s, id) => s + disc.get(id), 0);
    let used = 0;
    return list.map(id => { const a = turn + ((used + disc.get(id) / 2) / total) * 2 * Math.PI; used += disc.get(id); return [id, cx + Math.cos(a) * r, cz + Math.sin(a) * r]; });
  };
  const flat = new Map();
  let x = 0;
  for (const id of roots) { x += disc.get(id); flat.set(id, [x, 0]); x += disc.get(id) + GAP; }
  for (const id of order) {
    const own = kids.get(id), [x, z] = flat.get(id);
    if (own.length === 1) flat.set(own[0], [x, z]);
    else for (const [k, kx, kz] of spread(own, ring.get(id), x, z, seed(id) * 2 * Math.PI)) flat.set(k, [kx, kz]);
  }
  // Levels far enough apart that the tree is not much wider than it is tall.
  const deepest = Math.max(0, ...level.values()), row = Math.min(360, Math.max(ROW, (Math.max(0, ...roots.map(id => disc.get(id))) * 2.4) / (deepest + 1)));
  const spots = new Map();
  for (const [id, [x, z]] of flat) spots.set(id, [x, level.get(id) * row, z]);
  // Notes without a link: a disc of seeds, as a sunflower grows them.
  const alone = nodes.filter(n => !spots.has(n.id)).sort(byName), floor = roots.length ? (deepest + 1.5) * row : 0;
  alone.forEach((n, i) => { const r = GAP * 0.56 * Math.sqrt(i + 0.5), a = i * 2.39996; spots.set(n.id, [Math.cos(a) * r, floor, Math.sin(a) * r]); });
  return { spots: centred(spots), roots, parent, row };
}

// Moves the places so that the middle of what they cover is at the centre of the galaxy.
function centred(spots) {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const p of spots.values()) for (let k = 0; k < 3; k++) { low[k] = Math.min(low[k], p[k]); high[k] = Math.max(high[k], p[k]); }
  const mid = low.map((v, k) => (spots.size ? (v + high[k]) / 2 : 0));
  for (const [id, p] of spots) spots.set(id, p.map((v, k) => v - mid[k]));
  return spots;
}

// Links pull like springs, every star pushes the others away, and all are held near the centre.
// Far groups of stars count as one (Barnes and Hut), so 2,000 notes cost a few milliseconds a step.
// The work is done a little at each frame, so the sky never freezes.
export class Forces {
  alpha = 1;
  settings = { push: 1, pull: 1, centre: 1 };

  // nodes: [{ id }]. edges: [{ a, b }]. start: Map(id, [x, y, z]) of known places. pins: Map(id, [x, y, z]).
  constructor(nodes, edges, { start = new Map(), pins = new Map() } = {}) {
    const n = nodes.length;
    this.ids = nodes.map(x => x.id);
    this.at = new Map(this.ids.map((id, i) => [id, i]));
    this.p = new Float64Array(n * 3);
    this.v = new Float64Array(n * 3);
    this.fixed = new Uint8Array(n);
    const reach = 40 * Math.cbrt(n + 1);
    this.ids.forEach((id, i) => {
      // A new star starts at a place of its own, the same at each launch.
      const known = start.get(id), r = reach * Math.cbrt(seed(`${id}f`)), a = seed(`${id}a`) * 2 * Math.PI, y = seed(`${id}y`) * 2 - 1, s = Math.sqrt(1 - y * y);
      this.p.set(known || [Math.cos(a) * s * r, y * r * 0.5, Math.sin(a) * s * r], i * 3);
    });
    this.links = [];
    const degree = new Float64Array(n);
    for (const e of edges) {
      const a = this.at.get(e.a), b = this.at.get(e.b);
      if (a === undefined || b === undefined || a === b) continue;
      this.links.push([a, b]);
      degree[a]++; degree[b]++;
    }
    // A note with many links is moved less by each of them, so a hub does not get pulled around.
    this.links = this.links.map(([a, b]) => [a, b, 1 / Math.min(degree[a], degree[b]), degree[a] / (degree[a] + degree[b])]);
    for (const [id, p] of pins) this.pin(id, p);
  }

  get size() { return this.ids.length; }
  place(id) { const i = this.at.get(id); return i === undefined ? null : [this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]]; }
  pinned(id) { return !!this.fixed[this.at.get(id)]; }

  pin(id, p) {
    const i = this.at.get(id);
    if (i === undefined) return;
    this.fixed[i] = 1;
    this.p.set(p, i * 3);
    this.v.fill(0, i * 3, i * 3 + 3);
  }

  unpin(id) { const i = this.at.get(id); if (i !== undefined) this.fixed[i] = 0; }
  // Starts moving again, as after a change of settings or a star moved by hand.
  wake(alpha = 0.5) { this.alpha = Math.max(this.alpha, alpha); }
  get moving() { return this.alpha > 0.002; }

  // Steps until `budget` milliseconds have passed, at least one. Returns true while the stars still move.
  run(budget = 6) {
    const end = performance.now() + budget;
    do this.step(); while (this.moving && performance.now() < end);
    return this.moving;
  }

  step() {
    const { p, v, fixed, alpha, settings } = this, n = this.size, length = 46;
    if (!this.moving) return;
    for (const [a, b, strength, bias] of this.links) {
      let dx = p[b * 3] + v[b * 3] - p[a * 3] - v[a * 3], dy = p[b * 3 + 1] + v[b * 3 + 1] - p[a * 3 + 1] - v[a * 3 + 1], dz = p[b * 3 + 2] + v[b * 3 + 2] - p[a * 3 + 2] - v[a * 3 + 2];
      const d = Math.hypot(dx, dy, dz) || 1e-6, k = ((d - length) / d) * alpha * strength * settings.pull;
      dx *= k; dy *= k; dz *= k;
      v[b * 3] -= dx * bias; v[b * 3 + 1] -= dy * bias; v[b * 3 + 2] -= dz * bias;
      v[a * 3] += dx * (1 - bias); v[a * 3 + 1] += dy * (1 - bias); v[a * 3 + 2] += dz * (1 - bias);
    }
    this.#push(-34 * settings.push * alpha);
    // Held near the centre, a little more up and down: the sky stays a disc more than a ball.
    const hold = 0.012 * settings.centre * alpha;
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      if (fixed[i]) { v[j] = v[j + 1] = v[j + 2] = 0; continue; }
      v[j] -= p[j] * hold; v[j + 1] -= p[j + 1] * hold * 2.5; v[j + 2] -= p[j + 2] * hold;
      v[j] *= 0.6; v[j + 1] *= 0.6; v[j + 2] *= 0.6;
      p[j] += v[j]; p[j + 1] += v[j + 1]; p[j + 2] += v[j + 2];
    }
    this.alpha += (0 - this.alpha) * 0.0228;
  }

  // Every star pushes the others. A cell far enough away pushes as one star of its weight, at its middle.
  #push(strength) {
    const { p, v } = this, n = this.size;
    if (n < 2) return;
    const root = this.#cells();
    const stack = [];
    for (let i = 0; i < n; i++) {
      const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
      let fx = 0, fy = 0, fz = 0;
      stack.push(root);
      while (stack.length) {
        const c = stack.pop();
        if (!c.mass) continue;
        let dx = c.cx - x, dy = c.cy - y, dz = c.cz - z, d2 = dx * dx + dy * dy + dz * dz;
        if (c.kids && (c.size * c.size) / d2 < 0.64) { if (d2 < 1) d2 = 1; const w = (strength * c.mass) / d2; fx += dx * w; fy += dy * w; fz += dz * w; continue; }
        if (c.kids) { for (const k of c.kids) if (k) stack.push(k); continue; }
        for (const b of c.bodies) {
          if (b === i) continue;
          dx = p[b * 3] - x; dy = p[b * 3 + 1] - y; dz = p[b * 3 + 2] - z; d2 = dx * dx + dy * dy + dz * dz;
          // Two stars on the same spot are told apart by their order.
          if (d2 < 1) { dx += (b < i ? 1 : -1) * 0.5; d2 = 1; }
          const w = strength / d2;
          fx += dx * w; fy += dy * w; fz += dz * w;
        }
      }
      v[i * 3] += fx; v[i * 3 + 1] += fy; v[i * 3 + 2] += fz;
    }
  }

  // Cuts space into cubes until each holds one star, then weighs each cube.
  #cells() {
    const { p } = this, n = this.size;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < n * 3; i++) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); }
    const root = { x: lo, y: lo, z: lo, size: hi - lo + 1, kids: null, bodies: [], mass: 0, cx: 0, cy: 0, cz: 0 };
    for (let i = 0; i < n; i++) {
      let c = root, depth = 0;
      for (;;) {
        if (!c.kids && (!c.bodies.length || depth > 20)) { c.bodies.push(i); break; }
        if (!c.kids) {
          c.kids = new Array(8).fill(null);
          const old = c.bodies;
          c.bodies = [];
          for (const b of old) this.#into(c, b).bodies.push(b);
        }
        c = this.#into(c, i);
        depth++;
      }
    }
    const weigh = c => {
      if (c.kids) for (const k of c.kids) if (k) { weigh(k); c.mass += k.mass; c.cx += k.cx * k.mass; c.cy += k.cy * k.mass; c.cz += k.cz * k.mass; }
      for (const b of c.bodies) { c.mass++; c.cx += p[b * 3]; c.cy += p[b * 3 + 1]; c.cz += p[b * 3 + 2]; }
      if (c.mass) { c.cx /= c.mass; c.cy /= c.mass; c.cz /= c.mass; }
    };
    weigh(root);
    return root;
  }

  #into(c, i) {
    const { p } = this, half = c.size / 2, ix = p[i * 3] >= c.x + half ? 1 : 0, iy = p[i * 3 + 1] >= c.y + half ? 1 : 0, iz = p[i * 3 + 2] >= c.z + half ? 1 : 0, k = ix + iy * 2 + iz * 4;
    return (c.kids[k] ||= { x: c.x + ix * half, y: c.y + iy * half, z: c.z + iz * half, size: half, kids: null, bodies: [], mass: 0, cx: 0, cy: 0, cz: 0 });
  }
}
