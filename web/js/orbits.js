// Where every note sits. Notes turn around the vault's home note on concentric orbits.
// Each folder has its own band of orbits; belts of dust mark the limits between folders.
import { around, neighbours } from './graph.js';

export const CORE = 25;           // Radius of the sphere in the middle.
const FIRST = 88, LANE = 27, BAND = 88, ROOM = 30;   // First orbit, space between orbits, space around a belt, space per note.
const HOME = ['home', 'accueil', 'index', 'welcome', 'bienvenue', 'readme'];

// Repeatable number between 0 and 1 for a name, so a note keeps its place between two launches.
export function seed(text) {
  let x = 2166136261;
  for (let i = 0; i < text.length; i++) x = Math.imul(x ^ text.charCodeAt(i), 16777619);
  x = Math.imul(x ^ (x >>> 15), 2246822507);
  x = Math.imul(x ^ (x >>> 13), 3266489909);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

// Inner orbits turn faster than outer ones, like planets. Radians per second.
export const speed = r => 0.034 * (FIRST / Math.max(FIRST, r)) ** 0.8;

// The note in the middle: one called Home, Index, Welcome or Readme at the top level of the vault.
export function homeOf(nodes) {
  for (const name of HOME) {
    const found = nodes.find(n => n.written && !n.folder && n.name.toLowerCase() === name);
    if (found) return found.id;
  }
  return null;
}

// nodes: [{ id, name, folder, links, written }]
// Returns { home, rings: [{ r, tilt, node, band }], belts: [{ r, width }], spots: Map(id, { r, angle, ring }), reach }.
export function orbits(nodes) {
  const home = homeOf(nodes), groups = new Map();
  for (const n of nodes) {
    if (n.id === home) continue;
    const key = n.written ? `/${n.folder}` : '?';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(n);
  }
  // Top-level notes first, then folders from small to large (a large folder needs long orbits), then notes not written yet.
  const rank = k => (k === '/' ? 0 : k === '?' ? 2 : 1);
  const order = [...groups].sort((a, b) => rank(a[0]) - rank(b[0]) || a[1].length - b[1].length || a[0].localeCompare(b[0]));
  const rings = [], belts = [], spots = new Map(), per = Math.max(7, Math.round(nodes.length / 9));
  let r = FIRST;
  order.forEach(([key, list], i) => {
    if (i) {
      // Five belts at most: beyond that they would be all one sees.
      if (order.length - i <= 5) { belts.push({ r: r + (BAND - LANE) / 2, width: 21 }); r += BAND - LANE; } else r += LANE * 0.4;
    }
    const lanes = [];
    for (let space = 0, at = r; space < list.length; at += LANE) {
      const room = Math.min(per, Math.floor((2 * Math.PI * at) / ROOM));
      lanes.push({ r: at, room });
      space += room;
    }
    const total = lanes.reduce((s, l) => s + l.room, 0);
    const sorted = [...list].sort((a, b) => b.links - a.links || a.name.localeCompare(b.name));
    let taken = 0, seats = 0;
    lanes.forEach((lane, k) => {
      seats += lane.room;
      const end = k === lanes.length - 1 ? sorted.length : Math.round((sorted.length * seats) / total), here = sorted.slice(taken, end), s = seed(`${key}${k}`);
      taken = end;
      const ring = rings.push({ r: lane.r, tilt: (seed(`${key}${k}t`) - 0.5) * 0.075, node: s * 2 * Math.PI, band: key }) - 1;
      here.forEach((n, j) => spots.set(n.id, { ring, r: lane.r + (seed(`${n.id}r`) - 0.5) * 7, angle: (s + (j + (seed(n.id) - 0.5) * 0.86) / here.length) * 2 * Math.PI }));
      r = lane.r + LANE;
    });
  });
  const reach = rings.length ? rings[rings.length - 1].r : FIRST;
  // A last, loose belt closes the disc.
  belts.push({ r: reach + 74, width: 46 });
  return { home, rings, belts, spots, reach };
}

// The same disc seen from one note: each orbit is one link further away.
// Its orbits turn as one piece, so a note stays beside the one that leads to it.
export function rounds(nodes, edges, centre, depth) {
  const next = neighbours(edges), far = around(edges, centre, depth, next), rings = [], spots = new Map(), angles = new Map([[centre, 0]]);
  const full = 2 * Math.PI;
  let r = FIRST;
  for (let d = 1; d <= depth; d++) {
    const here = nodes.filter(n => far.get(n.id) === d), lead = new Map();
    if (!here.length) continue;
    for (const n of here) lead.set(n, angles.get(next.get(n.id).find(p => far.get(p) === d - 1 && angles.has(p))) ?? 0);
    here.sort((a, b) => (d > 1 && lead.get(a) - lead.get(b)) || (a.folder || '').localeCompare(b.folder || '') || a.name.localeCompare(b.name));
    const lanes = [];
    for (let space = 0; space < here.length; r += LANE) { const room = Math.floor((full * r) / ROOM); lanes.push({ ring: rings.push({ r, tilt: 0.02, node: seed(`${centre}${d}`) * full, band: null, pace: 0.012 }) - 1, room, held: [] }); space += room; }
    // Turned as a whole so that each note is as close as possible to the one that leads to it.
    let x = 0, y = 0;
    here.forEach((n, i) => { const a = lead.get(n) - (i / here.length) * full; x += Math.cos(a); y += Math.sin(a); });
    const turn = d === 1 ? seed(centre) * full : Math.atan2(y, x);
    for (const n of here) lanes.reduce((best, l) => (l.held.length / l.room < best.held.length / best.room ? l : best)).held.push(n);
    // Evenly spread on each orbit; neighbouring orbits are set off so that names have room.
    lanes.forEach((lane, k) => lane.held.forEach((n, i) => {
      const angle = turn + ((i + k / lanes.length) / lane.held.length) * full;
      angles.set(n.id, angle);
      spots.set(n.id, { ring: lane.ring, r: rings[lane.ring].r, angle });
    }));
    r += LANE;
  }
  const reach = rings.length ? rings.at(-1).r : FIRST;
  return { home: centre, rings, belts: [{ r: reach + 74, width: 46 }], spots, reach };
}
