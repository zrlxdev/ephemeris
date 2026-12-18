// The galaxy: notes are stars. By default they turn on orbits around the home note, each folder on its own band of orbits.
// They can also be placed by their links (forces), on one circle, or in levels (tree).
// Brightness is the number of links. Lights that cross the disc travel along real links.
import { $, h, icon, ICONS, menu, pinch, toast } from './ui.js';
import { Sky, rotation } from './sky.js';
import { Dust } from './dust.js';
import { Hud } from './hud.js';
import { CORE, homeOf, orbits, rounds, speed } from './orbits.js';
import { LAYOUTS, Forces, circle, tree } from './layouts.js';
import { around as nearest } from './graph.js';
import { baseName } from './vault-index.js';
import { excerpt } from './markdown.js';
import { typeOf } from './types.js';
import { fileActions, linkDialog, unlinkDialog } from './file-dialogs.js';
import { count, t } from './words.js';

const still = matchMedia('(prefers-reduced-motion: reduce)'), wide = matchMedia('(min-width: 981px)');
export const FOLDER_COLORS = ['#8fd0c0', '#f0c674', '#8fb8f0', '#f09a9a', '#c3aef0', '#b5d884'];
const INK = '#e9eee9', SIGNAL = '#ff6b2c', VOID = '#080d0e', PITCH = 0.6, TURN = 2 * Math.PI;
const PLUS = 'M10 4v12M4 10h12', MINUS = 'M4 10h12', DOWN = 'M5.5 8L10 12.5 14.5 8';
// What the display settings are at first, and the values they can take.
export const LOOK = { size: 1, thick: 1, names: 2, push: 1, pull: 1, centre: 1 };
export const RANGE = { size: [0.5, 2.5], thick: [0.5, 3], names: [0, 4], push: [0.2, 3], pull: [0.1, 3], centre: [0, 3] };
const FORCES = ['push', 'pull', 'centre'];
// How many names are written, from none to as many as fit.
const ROOM = [0, 0.4, 1, 2.2, 6];
// The angle the sky is seen from in each layout. A tree is seen a little from above, so that its circles open.
const POSE = { orbits: PITCH, forces: 0.42, circle: PITCH, tree: 0.5 };
export const layoutName = id => ({ orbits: t('Orbits'), forces: t('Forces'), circle: t('Circle'), tree: t('Tree') })[id];
// What the filters are when nothing is filtered.
const OPEN = { filter: '', tag: '', type: '', unwritten: true, dated: true, alone: true, archived: false, hubs: 0, folder: null };
const parts = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
// Stars are mostly silver, with a breath of their folder's colour.
const silver = hex => parts(hex).map((v, i) => Math.round(v * 0.5 + [238, 242, 240][i] * 0.5)).join(',');

// Points spread evenly over the sphere in the middle.
const GLOBE = Array.from({ length: 260 }, (_, i) => { const y = 1 - ((i + 0.5) / 260) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; });

export class GalaxyView {
  nodes = [];
  edges = [];
  shown = { now: 0, all: 0 };
  rings = [];
  belts = [];
  places = new Map();
  // Turn angles, distance, and the point the camera looks at.
  cam = { yaw: 2.2, pitch: PITCH, dist: 900, x: 0, y: 0, z: 0 };
  spin = { yaw: 0, pitch: 0 };
  // around: seen from one note, `depth` links deep. centre: that note, or null for the open one.
  options = { ...OPEN, links: false, around: false, centre: null, depth: 2 };
  // Kept between two launches.
  settings = { paused: false, info: true, sky: 'color', layout: 'orbits', ...LOOK };
  // The layout the stars are placed by now, and for the forces layout the work that places them.
  arranged = 'orbits';
  sim = null;
  focus = null;
  hover = null;
  halos = new Map();
  comets = [];
  time = 0;
  pace = 1;
  unfold = 0;
  reach = 100;

  constructor(app) {
    this.app = app;
    this.host = $('#view-map');
    try { Object.assign(this.settings, JSON.parse(app.prefs.galaxy || '{}')); } catch { /* keep the defaults */ }
    if (!LAYOUTS.includes(this.settings.layout)) this.settings.layout = 'orbits';
    for (const [k, [low, high]] of Object.entries(RANGE)) { const v = Number(this.settings[k]); this.settings[k] = Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : LOOK[k]; }
    const back = h('canvas', { class: 'sky', 'aria-hidden': 'true' }), dust = h('canvas', { class: 'sky dust', 'aria-hidden': 'true' });
    this.canvas = h('canvas', { class: 'stars-canvas', tabindex: '0', role: 'img', 'aria-label': t('Galaxy of your notes. Arrow keys turn it, plus and minus zoom, Escape shows it whole, Space stops the orbits. The details panel lists the same notes.') });
    this.empty = h('p', { class: 'map-empty', hidden: true, text: t('Your first note will be the first star here.') });
    this.card = h('div', { class: 'star-card', hidden: true, role: 'group', 'aria-label': t('Selected note') });
    // What a note holds, while a star is pointed at. The card of a selected star says the same to the keyboard.
    this.peek = h('div', { class: 'star-peek', hidden: true, 'aria-hidden': 'true' });
    this.hud = new Hud(app);
    this.legend = this.hud.legend;
    this.next = h('button', { type: 'button', class: 'sky-next', hidden: true });
    this.motion = h('button', { type: 'button', tip: t('Pause or resume the orbits'), keys: t('Space'), onclick: () => this.keep({ paused: !this.settings.paused }) });
    this.infoKey = h('button', { type: 'button', tip: t('Show or hide galaxy info'), keys: 'H', onclick: () => this.keep({ info: !this.settings.info }) });
    this.filters = h('button', { type: 'button', 'aria-controls': 'side', onclick: () => app.panels.toggle('side') });
    this.scope = h('div', { class: 'scope' });
    const zoom = [h('button', { type: 'button', class: 'icon', 'aria-label': t('Zoom out'), onclick: () => this.zoom(0.8) }, icon(MINUS)), h('button', { type: 'button', class: 'icon', 'aria-label': t('Zoom in'), onclick: () => this.zoom(1.25) }, icon(PLUS)), h('button', { type: 'button', text: t('Fit'), tip: t('Show it whole'), keys: '0', onclick: () => this.whole() })];
    this.host.append(h('h1', { class: 'sr', text: t('Galaxy') }), back, dust, this.canvas, this.empty, this.hud.host, this.scope, this.peek, this.card, h('div', { class: 'sky-tools' }, this.next, this.filters, zoom, this.motion, this.infoKey));
    this.ctx = this.canvas.getContext('2d');
    this.sky = new Sky(back);
    this.sky.redraw = () => this.draw(true);
    this.dust = new Dust(dust);
    new ResizeObserver(() => { if (this.canvas.clientWidth) { this.#size(); if (!this.held) this.#whole(1); this.draw(true); this.start(); } }).observe(this.canvas);
    wide.addEventListener('change', () => this.#applySettings());
    this.#applySettings();
    this.#listen();
  }

  #size() {
    const ratio = devicePixelRatio || 1;
    this.w = this.canvas.clientWidth;
    this.h = this.canvas.clientHeight;
    this.canvas.width = Math.round(this.w * ratio);
    this.canvas.height = Math.round(this.h * ratio);
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.focal = Math.max(this.w, this.h) * 1.2;
    this.dust?.set(this.belts, this.w);
  }

  // --- Settings ---

  // save: false while a slider is being moved, so that only where it stops is written.
  keep(change, save = true) {
    const was = this.settings.layout;
    Object.assign(this.settings, change);
    if (save) this.app.savePref('galaxy', JSON.stringify(this.settings));
    if (this.sim && FORCES.some(k => k in change)) { for (const k of FORCES) this.sim.settings[k] = this.settings[k]; this.sim.wake(0.5); }
    if (this.settings.layout !== was) { this.held = false; this.refresh(); this.app.details.render(); }
    this.#applySettings(change);
  }

  #applySettings(change = null) {
    const { paused, info, sky } = this.settings;
    this.motion.textContent = paused ? t('Resume') : t('Pause');
    this.motion.setAttribute('aria-label', paused ? t('Resume the orbits') : t('Pause the orbits'));
    // Only orbits turn.
    this.motion.hidden = still.matches || this.settings.layout !== 'orbits';
    this.infoKey.textContent = info ? t('Hide info') : t('Show info');
    this.host.classList.toggle('bare', !info);
    this.margin = info && wide.matches ? 244 : 0;
    this.sky.tint = sky === 'silver' ? 0 : 1;
    if (!change || 'sky' in change || 'info' in change) this.pose = null;
    if (!this.held) this.flight = 'whole';
    this.hud.render();
    this.start();
  }

  colorOf(folder) { return FOLDER_COLORS[this.tinted.indexOf(folder)] || INK; }
  set(options) { Object.assign(this.options, options); this.refresh(); }
  // How many filters hide or dim something.
  get active() { return Object.keys(OPEN).filter(k => this.options[k] !== OPEN[k]).length; }
  clear() { this.set(OPEN); }

  // The note the galaxy turns around when it is seen from one note.
  get centre() {
    const { index, state } = this.app, { around, centre } = this.options;
    return !around ? null : index.notes.has(centre) ? centre : index.notes.has(state.current) ? state.current : null;
  }

  // --- Contents ---

  refresh() {
    const { app } = this, { index } = app, { nodes: every, edges } = index.graph(), { filter, tag, type, unwritten, dated, alone, archived, hubs, folder, depth } = this.options, { centre } = this;
    const nodes = archived ? every : every.filter(n => n.id === centre || !app.archived(n.id));
    const top = id => (id.includes('/') && !id.startsWith('?') ? id.split('/')[0] : '');
    const counts = new Map();
    for (const n of nodes) { n.folder = top(n.id); if (n.folder) counts.set(n.folder, (counts.get(n.folder) || 0) + 1); }
    this.groups = [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name));
    // Six colours stay easy to tell apart, so they go to the six largest folders.
    this.tinted = [...this.groups].sort((a, b) => b.count - a.count).slice(0, FOLDER_COLORS.length).map(g => g.name).sort((a, b) => a.localeCompare(b));
    this.totals = { notes: nodes.filter(n => n.written).length, links: edges.length };
    if (folder && !counts.has(folder)) this.options.folder = null;

    const words = filter.trim().toLowerCase();
    const tagged = n => [...(index.notes.get(n.id)?.meta.tags || [])].some(x => x.toLowerCase() === tag || x.toLowerCase().startsWith(`${tag}/`));
    let kept = nodes.filter(n => n.id === centre || ((unwritten || n.written) && (dated || !n.dated) && (alone || n.links) && (!hubs || n.links <= hubs) && (!tag || tagged(n)) && (!type || typeOf(index.notes.get(n.id)?.meta.data || {})?.id === type)));
    if (centre) {
      // Counted through the notes that are shown, so that hiding a hub also hides what only hangs on it.
      const here = new Set(kept.map(n => n.id)), ring = nearest(edges.filter(e => here.has(e.a) && here.has(e.b)), centre, depth);
      kept = kept.filter(n => ring.has(n.id));
      for (const n of kept) n.away = ring.get(n.id);
    }
    const keep = new Set(kept.map(n => n.id)), inside = edges.filter(e => keep.has(e.a) && keep.has(e.b)), layout = this.settings.layout, few = Math.max(1, 1.8 - kept.length / 120);
    const plan = layout === 'orbits' ? (centre ? rounds(kept, inside, centre, depth) : orbits(kept)) : this.#arrange(layout, kept, inside, centre);
    if (layout !== 'forces') this.sim = null;
    this.arranged = layout;
    this.shown = { now: kept.length, all: nodes.length };
    Object.assign(this, { rings: plan.rings, belts: plan.belts, reach: plan.reach, homeId: plan.home });
    this.dust.set(plan.belts, this.w || innerWidth);
    // A star keeps its object, so it glides to a new place instead of jumping there. New ones start in the middle.
    this.nodes = kept.map(n => {
      const known = this.places.get(n.id) || { x: 0, y: 0, z: 0, at: 0, say: 0 };
      let goal = { ring: -1, place: plan.spots.get(n.id) || [0, 0, 0] };
      if (layout === 'orbits') {
        goal = plan.spots.get(n.id) || { r: 0, angle: 0, ring: -1 };
        // Orbits of another kind turn at another speed: the star keeps its place and glides from there.
        const pace = plan.rings[goal.ring]?.pace ?? speed(plan.rings[goal.ring]?.r || 0);
        // Back from another layout, a star starts its orbit where it is.
        if (known.free) { known.at = Math.hypot(known.x, known.z); known.angle = Math.atan2(known.z, known.x) - this.time * pace; known.free = false; } else {
          if (known.angle === undefined) known.angle = goal.angle;
          if (known.pace !== undefined) known.angle += this.time * (known.pace - pace);
        }
        known.pace = pace;
      } else known.free = true;
      this.places.set(n.id, known);
      return Object.assign(known, n, {
        goal, color: this.colorOf(n.folder), core: n.id === plan.home, r: n.id === plan.home ? CORE : few * (1 + Math.min(3.6, n.links ** 0.62 * 0.46)),
        match: (!this.options.folder || n.folder === this.options.folder) && (!words || n.name.toLowerCase().includes(words) || n.id.toLowerCase().includes(words)),
      });
    });
    const byId = new Map(this.nodes.map(n => [n.id, n]));
    for (const id of this.places.keys()) if (!byId.has(id)) this.places.delete(id);
    this.ranked = [...this.nodes].sort((a, b) => (centre ? a.away - b.away : 0) || b.links - a.links || a.name.localeCompare(b.name));
    // In a tree, the links that hold a note to the one above it are its branches. The others are drawn fainter.
    const { parent } = plan;
    this.edges = edges.map(e => ({ a: byId.get(e.a), b: byId.get(e.b), branch: !parent || parent.get(e.a) === e.b || parent.get(e.b) === e.a })).filter(e => e.a && e.b);
    this.comets = this.comets.filter(c => byId.has(c.a.id) && byId.has(c.b.id));
    if (this.focus && !byId.has(this.focus.id)) this.select(null);
    if (this.hover && !byId.has(this.hover.id)) { this.hover = null; this.#hidePeek(); }
    this.empty.hidden = this.nodes.length > 0;
    this.empty.textContent = nodes.length ? t('The filters hide every note.') : t('Your first note will be the first star here.');
    this.#renderScope();
    this.moving = true;
    if (!this.held) this.flight = 'whole';
    this.hud.render();
    this.#renderCard();
    this.start();
  }

  // Places for a layout other than orbits: { home, rings, belts, spots: Map(id, [x, y, z]), reach }.
  #arrange(layout, nodes, edges, centre) {
    const home = centre || homeOf(nodes);
    let spots, rings = [], parent = null;
    if (layout === 'circle') { const c = circle(nodes, home); spots = c.spots; rings = [{ r: c.r, tilt: 0, node: 0, band: null, pace: 0 }]; }
    else if (layout === 'tree') ({ spots, parent } = tree(nodes, edges, home));
    else spots = this.#forces(nodes, edges, home, centre);
    return { home, rings, belts: [], spots, parent, reach: Math.max(100, ...[...spots.values()].map(p => Math.hypot(...p))) };
  }

  // Seen from one note, that note holds the middle and nothing else is pinned. Over the whole vault, the home note holds
  // the middle and the stars moved by hand stay where they were left.
  #forces(nodes, edges, home, centre) {
    const shape = `${centre}|${home}|${nodes.map(n => n.id).join('\n')}|${edges.map(e => `${e.a}>${e.b}`).join('\n')}`;
    if (this.sim && this.sim.shape === shape) return new Map(nodes.map(n => [n.id, this.sim.place(n.id)]));
    const before = this.sim, start = new Map(), saved = centre ? {} : this.#saved(), pins = new Map(Object.entries(saved).filter(([id]) => nodes.some(n => n.id === id)));
    if (home && !pins.has(home)) pins.set(home, [0, 0, 0]);
    if (before) for (const n of nodes) { const p = before.place(n.id); if (p) start.set(n.id, p); }
    const sim = new Forces(nodes, edges, { start, pins });
    for (const k of FORCES) sim.settings[k] = this.settings[k];
    // A few notes changed: the sky moves a little. Another sky starts from the beginning.
    sim.alpha = start.size > nodes.length * 0.9 ? 0.3 : 1;
    sim.shape = shape;
    this.sim = sim;
    return new Map(nodes.map(n => [n.id, sim.place(n.id)]));
  }

  // Stars of the forces layout moved by hand: { path: [x, y, z] }, kept with the vault.
  #saved() {
    const all = this.app.ownJson('galaxy.pins', {}), out = {};
    for (const [id, p] of Object.entries(all && typeof all === 'object' ? all : {})) if (Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)) out[id] = p;
    return out;
  }

  #save(pins) { this.app.saveOwn('galaxy.pins', JSON.stringify(pins)); }
  pinned(id) { return this.arranged === 'forces' && !this.centre && id in this.#saved(); }
  get pinCount() { return this.arranged === 'forces' && !this.centre ? Object.keys(this.#saved()).filter(id => this.places.has(id)).length : 0; }

  // Keeps a star of the forces layout where it is now.
  pinHere(n) {
    if (!this.sim) return;
    const p = n.goal.place.map(v => Math.round(v * 10) / 10);
    this.sim.pin(n.id, p);
    if (!this.centre) this.#save({ ...this.#saved(), [n.id]: p });
    this.start();
  }

  unpin(id) {
    const pins = this.#saved();
    delete pins[id];
    this.#save(pins);
    if (id !== this.homeId) this.sim?.unpin(id);
    this.sim?.wake(0.3);
    this.start();
  }

  unpinAll() {
    for (const id of Object.keys(this.#saved())) if (id !== this.homeId) this.sim?.unpin(id);
    this.#save({});
    this.sim?.wake(0.5);
    this.start();
  }

  // A renamed note keeps its place in the sky.
  moved(from, to) {
    const pins = this.#saved();
    if (!(from in pins)) return;
    pins[to] = pins[from];
    delete pins[from];
    this.#save(pins);
  }

  // The forces layout moves its stars a little at each frame; they glide after it.
  #follow() {
    const { sim } = this;
    let reach = 100;
    for (const n of this.nodes) {
      const i = sim.at.get(n.id), p = n.goal.place;
      if (i === undefined || n === this.dragging) continue;
      p[0] = sim.p[i * 3]; p[1] = sim.p[i * 3 + 1]; p[2] = sim.p[i * 3 + 2];
      reach = Math.max(reach, Math.hypot(p[0], p[1], p[2]));
    }
    this.reach = reach;
  }

  // Puts every star where it is now. Returns true while one is still gliding to a new place.
  #place(ease) {
    let busy = false;
    if (this.arranged !== 'orbits') {
      const u = this.unfold;
      for (const n of this.nodes) {
        const [x, y, z] = n.goal.place, dx = x * u - n.x, dy = y * u - n.y, dz = z * u - n.z;
        n.x += dx * ease; n.y += dy * ease; n.z += dz * ease;
        if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) > 0.6) busy = true;
      }
      return busy;
    }
    for (const n of this.nodes) {
      const { r, angle, ring } = n.goal;
      let turn = (angle - n.angle) % TURN;
      if (turn > Math.PI) turn -= TURN; else if (turn < -Math.PI) turn += TURN;
      n.at += (r - n.at) * ease;
      n.angle += turn * ease;
      if (Math.abs(r - n.at) > 0.3 || Math.abs(turn) > 0.004) busy = true;
      if (ring < 0) { n.x = n.y = n.z = 0; continue; }
      // All notes of one orbit turn at the same speed, so they never meet.
      const lane = this.rings[ring], a = n.angle + this.time * (lane.pace ?? speed(lane.r)), far = n.at * this.unfold;
      n.x = Math.cos(a) * far;
      n.z = Math.sin(a) * far;
      n.y = Math.sin(a - lane.node) * lane.tilt * far;
    }
    return busy;
  }

  // --- Camera ---

  // Distance at which the widest orbit just fits beside the information column.
  #fit(pitch) {
    const c = Math.cos(pitch), s = Math.sin(pitch), side = (this.w - this.margin) / 2 - 26, half = this.h / 2 - 52;
    let near = this.reach, far = this.reach * 14;
    // The near side looks larger than the far side, so the disc is raised a little to sit in the middle.
    const low = d => (this.reach * s * this.focal) / (d - this.reach * c), high = d => (this.reach * s * this.focal) / (d + this.reach * c);
    for (let i = 0; i < 22; i++) {
      const dist = (near + far) / 2;
      let fits = (low(dist) + high(dist)) / 2 < half;
      for (let k = 0; k < 24 && fits; k++) {
        const a = (k / 24) * TURN, depth = Math.sin(a) * this.reach * c + dist;
        if (depth < 20 || Math.abs(Math.cos(a) * this.reach * this.focal) / depth > side) fits = false;
      }
      if (fits) far = dist; else near = dist;
    }
    this.lift = (high(far) - low(far)) / 2;
    return far;
  }

  // Distance at which every star of another layout fits, seen from `yaw` and `pitch`. Each star asks for a distance; the farthest wins.
  // The top keeps room for the bar of layouts, the bottom for a name under the lowest star.
  #fitAll(yaw, pitch) {
    const m = rotation(yaw, pitch), side = Math.max(40, (this.w - this.margin) / 2 - 40), up = Math.max(40, this.h / 2 - 116), down = Math.max(40, this.h / 2 - 84);
    let far = 220;
    for (const n of this.nodes) {
      const [x, y, z] = n.goal.place, r = (n.core ? CORE * 0.55 : n.r) * this.settings.size, sx = m[0] * x + m[1] * y + m[2] * z, sy = m[3] * x + m[4] * y + m[5] * z, d = m[6] * x + m[7] * y + m[8] * z;
      far = Math.max(far, (this.focal * (Math.abs(sx) + r)) / side - d, (this.focal * (r - sy)) / up - d, (this.focal * (sy + r)) / down - d, 80 - d);
    }
    return far;
  }

  #whole(ease) {
    if (!this.w) return;
    if (this.arranged === 'orbits') {
      this.far = this.#fit(PITCH);
      this.#move({ x: 0, y: 0, z: 0, dist: this.far, pitch: PITCH }, ease);
      return;
    }
    // Trees stand side by side across the sky, so a tree is seen from the front.
    const pitch = POSE[this.arranged], yaw = this.arranged === 'tree' ? Math.round(this.cam.yaw / TURN) * TURN : this.cam.yaw;
    this.lift = 0;
    this.far = this.#fitAll(yaw, pitch);
    this.#move({ x: 0, y: 0, z: 0, dist: this.far, pitch, yaw }, ease);
  }

  #move(goal, ease) { for (const k of Object.keys(goal)) this.cam[k] += (goal[k] - this.cam[k]) * ease; }
  #goal(n) { return { x: n.x, y: n.y, z: n.z, dist: Math.min(this.cam.dist, Math.max(230, this.focal * 0.28)) }; }

  zoom(by) {
    this.#hidePeek();
    this.held = true;
    this.flight = null;
    this.cam.dist = Math.max(60, Math.min(this.reach * 14, this.cam.dist / by));
    this.start();
  }

  whole() { this.select(null); this.held = false; this.flight = 'whole'; this.start(); }

  select(node) {
    this.#hidePeek();
    this.focus = node;
    this.#renderCard();
    if (node) { this.held = true; this.flight = node; this.spin.yaw = this.spin.pitch = 0; }
    this.start();
  }

  #turn(yaw, pitch) {
    this.cam.yaw += yaw;
    this.cam.pitch = Math.max(-1.5, Math.min(1.5, this.cam.pitch + pitch));
  }

  // --- Time ---

  start() {
    if (this.host.hidden) return;
    if (!this.w || this.w !== this.canvas.clientWidth || this.h !== this.canvas.clientHeight) this.#size();
    if (still.matches) {
      // No motion at all: the forces are worked out first, out of sight, then everything goes straight to its place.
      if (this.sim?.moving && !this.dragging) {
        this.settling ||= setTimeout(() => { this.settling = null; this.sim?.run(40); if (this.sim) this.#follow(); this.start(); }, 0);
        return;
      }
      this.unfold = 1;
      this.#place(1);
      if (this.flight && this.flight !== 'whole') this.#move(this.#goal(this.flight), 1);
      else if (!this.held) this.#whole(1);
      this.shift = this.margin / 2;
      this.rise = this.focus ? 0 : this.lift || 0;
      this.flight = null;
      this.draw();
      return;
    }
    this.frame ||= requestAnimationFrame(now => this.#tick(now));
  }

  #tick(now) {
    this.frame = null;
    if (this.host.hidden) return;
    const past = now - (this.last ??= now - 33);
    // The slow turn of the orbits needs half the frames; the hand and the camera get all of them.
    if (!this.busy && past < 30) { this.frame = requestAnimationFrame(t => this.#tick(t)); return; }
    this.last = now;
    const dt = Math.min(0.1, past / 1000), ease = k => 1 - (1 - k) ** (dt * 60);
    let busy = false;

    // Orbits wait while a star is pointed at or selected, so it does not slip away.
    const run = this.arranged === 'orbits' && !this.settings.paused && !this.away && !this.hover && !this.focus;
    this.pace += ((run ? 1 : 0) - this.pace) * ease(0.1);
    if (Math.abs(this.pace - (run ? 1 : 0)) > 0.01) busy = true; else this.pace = run ? 1 : 0;
    this.time += dt * this.pace;
    if (this.unfold < 1 && this.nodes.length) { this.unfold = this.unfold > 0.998 ? 1 : this.unfold + (1 - this.unfold) * ease(0.05); busy = true; }
    if (this.sim?.moving && !this.away) {
      this.sim.run(this.nodes.length > 3000 ? 10 : 6);
      this.#follow();
      this.moving = true;
      busy = true;
      if (!this.held) this.flight = 'whole';
    }
    if (this.moving || this.pace) this.moving = this.#place(ease(0.09));
    if (this.moving) busy = true;

    const shift = this.margin / 2 - (this.shift ??= this.margin / 2);
    if (Math.abs(shift) > 0.3) { this.shift += shift * ease(0.12); busy = true; } else this.shift = this.margin / 2;
    const lift = this.focus ? 0 : this.lift || 0;
    this.rise ??= lift;
    if (Math.abs(lift - this.rise) > 0.3) { this.rise += (lift - this.rise) * ease(0.1); busy = true; } else this.rise = lift;
    if (this.flight && this.flight !== 'whole') {
      const goal = this.#goal(this.flight), gap = Math.hypot(goal.x - this.cam.x, goal.y - this.cam.y, goal.z - this.cam.z) + Math.abs(goal.dist - this.cam.dist);
      this.#move(goal, ease(0.1));
      if (gap > 0.5) busy = true; else if (!this.pace) this.flight = null;
    } else if (this.flight === 'whole') {
      const before = { ...this.cam };
      this.#whole(this.drawn ? ease(0.09) : 1);
      if (Math.abs(this.cam.dist - before.dist) + Math.hypot(this.cam.x - before.x, this.cam.z - before.z) + (Math.abs(this.cam.pitch - before.pitch) + Math.abs(this.cam.yaw - before.yaw)) * 200 > 0.15) busy = true;
      else { this.#whole(1); this.flight = null; }
    }
    if (!this.grab && Math.abs(this.spin.yaw) + Math.abs(this.spin.pitch) > 0.00015) {
      this.#turn(this.spin.yaw * dt * 60, this.spin.pitch * dt * 60);
      this.spin.yaw *= 1 - ease(0.04); this.spin.pitch *= 1 - ease(0.06);
      busy = true;
    }
    this.#fly(dt, run);
    const fading = this.draw(false, ease(0.12));
    this.busy = busy;
    if (busy || this.pace || fading || this.comets.length) this.frame = requestAnimationFrame(t => this.#tick(t)); else this.last = null;
  }

  // Now and then a light travels from a note to one it is linked with.
  #fly(dt, run) {
    for (const c of this.comets) c.t += dt / c.time;
    this.comets = this.comets.filter(c => c.t < 1.35);
    this.wait = (this.wait ?? 2.5) - dt;
    if (!run || this.wait > 0 || this.comets.length > 1) return;
    this.wait = 2.5 + Math.random() * 4;
    const { edges } = this, e = edges[Math.floor(Math.random() * edges.length)];
    if (!e || !e.a.match || !e.b.match) return;
    const [a, b] = Math.random() < 0.5 ? [e.a, e.b] : [e.b, e.a];
    this.comets.push({ a, b, t: 0, time: 1.1 + Math.hypot(a.x - b.x, a.z - b.z) / 420 });
  }

  // --- Drawing ---

  // Full colour is for the open note and for a folder shown alone.
  #halo(color, full) {
    const name = color + full;
    if (!this.halos.has(name)) {
      const c = document.createElement('canvas'), g = c.getContext('2d'), paint = g.createRadialGradient(64, 64, 0, 64, 64, 64), k = full ? parts(color).join(',') : silver(color);
      c.width = c.height = 128;
      // A white-hot heart, then a short halo in the star's colour.
      for (const [at, c, a] of [[0, '255,255,255', 1], [0.1, '255,255,255', 0.95], [0.2, k, 0.85], [0.28, k, 0.3], [0.5, k, 0.08], [1, k, 0]]) paint.addColorStop(at, `rgba(${c},${a})`);
      g.fillStyle = paint;
      g.fillRect(0, 0, 128, 128);
      this.halos.set(name, c);
    }
    return this.halos.get(name);
  }

  // Projects a point of the galaxy onto the window: [x, y, scale, depth].
  #see(px, py, pz) {
    const { m, cam } = this, x = px - cam.x, y = py - cam.y, z = pz - cam.z, depth = m[6] * x + m[7] * y + m[8] * z + cam.dist, scale = this.focal / Math.max(20, depth);
    return [this.cx + (m[0] * x + m[1] * y + m[2] * z) * scale, this.cy + (m[3] * x + m[4] * y + m[5] * z) * scale, scale, depth];
  }

  // Links and lights rise over the disc in an arc, so they do not hide the orbits they cross.
  // In the forces and tree layouts, links are straight: there is no disc to clear.
  #arch(a, b) {
    if (this.arranged === 'forces' || this.arranged === 'tree') return [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2];
    const d = Math.hypot(a.x - b.x, a.z - b.z);
    return [(a.x + b.x) * 0.42, (a.y + b.y) / 2 - d * 0.2, (a.z + b.z) * 0.42];
  }

  draw(force = false, ease = 1) {
    const { ctx, cam, w, h: height, focal } = this;
    if (!w) return false;
    this.drawn = true;
    const m = this.m = rotation(cam.yaw, cam.pitch), pose = `${cam.yaw.toFixed(4)},${cam.pitch.toFixed(4)}`;
    this.cx = w / 2 + (this.shift ?? this.margin / 2);
    this.cy = height / 2 + (this.rise ?? this.lift ?? 0);
    if (force || pose !== this.pose) { this.pose = pose; this.sky.draw(w, height, m, focal); }
    this.dust.draw(w, height, m, cam, focal, this.time, this.unfold, [this.cx - w / 2, this.cy - height / 2]);
    ctx.clearRect(0, 0, w, height);

    // Without orbits around it, the home note is a smaller moon: its neighbours are closer.
    const moon = this.arranged === 'orbits' ? CORE : CORE * 0.55;
    for (const n of this.nodes) {
      const [x, y, scale, depth] = this.#see(n.x, n.y, n.z);
      n.sx = x; n.sy = y; n.scale = scale; n.depth = depth; n.front = depth > 20;
      n.size = n.core ? moon * scale * Math.min(1, this.unfold * 1.2) : n.r * this.settings.size * Math.max(0.5, Math.min(2.2, 0.35 + scale * 0.75));
      // Far stars are dimmer.
      n.air = Math.max(0.5, Math.min(1, 1.3 - (depth / cam.dist) * 0.4));
    }
    const { options } = this, current = this.app.state.current, opened = this.places.get(current);
    const point = this.hover || this.focus, near = new Set(point ? [point] : []);
    if (point) for (const e of this.edges) { if (e.a === point) near.add(e.b); if (e.b === point) near.add(e.a); }
    const lit = n => (point ? near.has(n) : n.match);

    this.#drawRings(point);
    // Orbits show the links of one note at a time. In the other layouts the links are what places the stars, so all are drawn.
    const every = options.links || !!this.centre || this.arranged !== 'orbits', faint = Math.min(1, 25 / Math.sqrt(this.edges.length || 1));
    ctx.lineWidth = this.settings.thick;
    for (const e of this.edges) {
      const own = e.a === (point || opened) || e.b === (point || opened);
      if ((!own && !every) || !e.a.front || !e.b.front) continue;
      const [x, y, , depth] = this.#see(...this.#arch(e.a, e.b));
      if (depth < 20) continue;
      ctx.strokeStyle = own ? '#dfe9e5' : '#8aa39e';
      ctx.globalAlpha = own ? (point ? 0.75 : 0.4) : point || !e.a.match || !e.b.match ? 0.06 : e.branch ? 0.22 * faint : 0.05;
      ctx.beginPath(); ctx.moveTo(e.a.sx, e.a.sy); ctx.quadraticCurveTo(x, y, e.b.sx, e.b.sy); ctx.stroke();
    }

    const order = this.nodes.filter(n => n.front && n.sx > -60 && n.sx < w + 60 && n.sy > -60 && n.sy < height + 60).sort((a, b) => b.depth - a.depth);
    const core = this.homeId || this.arranged !== 'orbits' ? null : { core: true, vault: true, x: 0, y: 0, z: 0 };
    if (core) { const [x, y, scale, depth] = this.#see(0, 0, 0); Object.assign(core, { sx: x, sy: y, depth, size: CORE * scale * Math.min(1, this.unfold * 1.2) }); this.vault = core; this.#drawCore(core, false); } else this.vault = null;
    const pins = this.arranged === 'forces' && !this.centre ? this.#saved() : null;
    for (const n of order) {
      const here = n.id === current, on = lit(n), { size } = n;
      if (n.core) { ctx.globalAlpha = on ? 1 : 0.4; this.#drawCore(n, here); } else {
        ctx.globalAlpha = on ? n.air : 0.16;
        if (n.written) {
          const glow = size * (here || n === this.focus ? 6 : 4.6);
          ctx.drawImage(this.#halo(here ? SIGNAL : n.color, here || !!options.folder), n.sx - glow, n.sy - glow, glow * 2, glow * 2);
        } else {
          ctx.strokeStyle = '#a7b7b2';
          ctx.lineWidth = 1.1;
          ctx.beginPath(); ctx.arc(n.sx, n.sy, Math.max(2.6, size), 0, 7); ctx.stroke();
        }
      }
      if (n === this.focus) { ctx.globalAlpha = 1; ctx.strokeStyle = INK; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(n.sx, n.sy, size + 8, 0, 7); ctx.stroke(); }
      // A star moved by hand wears a broken ring: it stays where it was left.
      if (pins && n.id in pins) { ctx.globalAlpha = on ? 0.8 : 0.3; ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.arc(n.sx, n.sy, size + 5, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    }
    this.#drawLinking();
    this.#drawComets();
    const fading = this.#drawNames(order, lit, current, ease);
    ctx.globalAlpha = 1;
    return fading;
  }

  #drawRings(point) {
    const { ctx } = this, folder = this.hinted || this.options.folder, only = folder && `/${folder}`, pointed = point && this.rings[point.goal.ring];
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#b9c9c6';
    for (const ring of this.rings) {
      const r = ring.r * this.unfold, strong = ring === pointed || (only && ring.band === only), steps = 8, count = Math.max(6, Math.min(14, Math.round(r / 22)));
      let [x, y, , depth] = this.#see(Math.cos(0) * r, Math.sin(-ring.node) * ring.tilt * r, 0);
      for (let s = 0; s < steps; s++) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        let sum = 0, hidden = depth < 20;
        for (let k = 1; k <= count; k++) {
          const a = ((s + k / count) / steps) * TURN;
          [x, y, , depth] = this.#see(Math.cos(a) * r, Math.sin(a - ring.node) * ring.tilt * r, Math.sin(a) * r);
          if (depth < 20) hidden = true;
          ctx.lineTo(x, y);
          sum += depth;
        }
        if (hidden) continue;
        // The near side of an orbit is a little clearer than the far side.
        ctx.globalAlpha = (strong ? 0.5 : only ? 0.07 : 0.15) * Math.max(0.35, Math.min(1.3, 1.9 - sum / count / this.cam.dist));
        ctx.stroke();
      }
    }
  }

  // The sphere in the middle: the home note, or the vault itself.
  #drawCore(n, here) {
    const { ctx, m } = this, R = n.size, alpha = ctx.globalAlpha, tone = '222,232,229';
    if (R < 0.5) return;
    const glow = ctx.createRadialGradient(n.sx, n.sy, R * 0.9, n.sx, n.sy, R * 3.4);
    glow.addColorStop(0, `rgba(${tone},.2)`);
    glow.addColorStop(1, `rgba(${tone},0)`);
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(n.sx, n.sy, R * 3.4, 0, 7); ctx.fill();
    ctx.fillStyle = VOID;
    ctx.beginPath(); ctx.arc(n.sx, n.sy, R, 0, 7); ctx.fill();
    // Lit from above, like a small moon.
    const lit = ctx.createRadialGradient(n.sx - R * 0.3, n.sy - R * 0.4, 0, n.sx, n.sy, R);
    lit.addColorStop(0, `rgba(${tone},.5)`);
    lit.addColorStop(1, `rgba(${tone},.12)`);
    ctx.fillStyle = lit;
    ctx.fill();
    const a = this.time * 0.12, c = Math.cos(a), s = Math.sin(a), dot = Math.max(0.6, Math.min(2.2, R * 0.045));
    ctx.fillStyle = `rgb(${tone})`;
    for (const [gx, y, gz] of GLOBE) {
      const x = gx * c - gz * s, z = gx * s + gz * c, depth = m[6] * x + m[7] * y + m[8] * z;
      if (depth > 0.1) continue;
      ctx.globalAlpha = alpha * Math.min(1, 0.35 + 0.75 * -depth);
      ctx.fillRect(n.sx + (m[0] * x + m[1] * y + m[2] * z) * R - dot / 2, n.sy + (m[3] * x + m[4] * y + m[5] * z) * R - dot / 2, dot, dot);
    }
    ctx.globalAlpha = alpha * (here ? 1 : 0.75);
    ctx.strokeStyle = here ? SIGNAL : `rgb(${tone})`;
    ctx.lineWidth = here ? 2.2 : 1;
    ctx.beginPath(); ctx.arc(n.sx, n.sy, R, 0, 7); ctx.stroke();
    ctx.globalAlpha = alpha;
  }

  // A link being drawn by hand, from a star to the pointer or to the star under it.
  #drawLinking() {
    const { ctx } = this, l = this.linking;
    if (!l) return;
    const to = l.over || { sx: l.x, sy: l.y };
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = SIGNAL;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([6, 4]);
    ctx.beginPath(); ctx.moveTo(l.from.sx, l.from.sy); ctx.lineTo(to.sx, to.sy); ctx.stroke();
    ctx.setLineDash([]);
    if (l.over) { ctx.beginPath(); ctx.arc(l.over.sx, l.over.sy, l.over.size + 8, 0, 7); ctx.stroke(); }
  }

  #drawComets() {
    const { ctx } = this;
    ctx.strokeStyle = '#f4f8f6';
    ctx.lineCap = 'round';
    for (const { a, b, t } of this.comets) {
      const mid = this.#arch(a, b), spot = u => { const v = 1 - u; return this.#see(...['x', 'y', 'z'].map((k, i) => v * v * a[k] + 2 * v * u * mid[i] + u * u * b[k])); };
      const head = Math.min(1, t), tail = Math.max(0, t - 0.35), steps = 18;
      if (tail >= head) continue;
      let from = spot(tail);
      for (let i = 1; i <= steps; i++) {
        const to = spot(tail + ((head - tail) * i) / steps);
        if (from[3] > 20 && to[3] > 20) {
          ctx.globalAlpha = 0.85 * (i / steps) ** 2;
          ctx.lineWidth = 0.5 + 1.3 * (i / steps);
          ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.lineTo(to[0], to[1]); ctx.stroke();
        }
        from = to;
      }
    }
    ctx.lineCap = 'butt';
  }

  // Names: the middle and what is selected, then the most linked. Any that would collide are left out, and they fade instead of blinking.
  #drawNames(order, lit, current, ease) {
    const { ctx, w, h: height, cam } = this, shown = new Set(order), taken = [], wanted = new Map();
    const first = n => (n === this.hover || n === this.linking?.from || n === this.linking?.over ? 8 : 0) + (n === this.focus ? 4 : 0) + (n.id === current ? 2 : 0) + (n.core ? 1 : 0);
    const room = 12 * ROOM[this.settings.names] * Math.max(0.6, Math.min(2, (w * height) / 1.3e6)) * Math.max(1, (this.far || cam.dist) / cam.dist) ** 2, lead = this.ranked.filter(n => shown.has(n) && first(n)).sort((a, b) => first(b) - first(a));
    const font = strong => `${strong ? 600 : 500} 13px "Avenir Next", sans-serif`;
    const short = s => (s.length > 34 ? `${s.slice(0, 33)}...` : s);
    if (this.margin) taken.push([0, 0, this.margin - 14, height]);
    taken.push([0, 0, w, 46]);
    if (this.vault) taken.push([this.vault.sx - 60, this.vault.sy - 40, this.vault.sx + 60, this.vault.sy + this.vault.size + 26]);
    const claim = (n, must) => {
      const strong = first(n) > 0, name = short(n.name);
      ctx.font = font(strong);
      const half = ctx.measureText(name).width / 2, y = n.sy + n.size + (n === this.focus ? 25 : n.core ? 19 : 17), box = [n.sx - half - 6, y - 13, n.sx + half + 6, y + 5];
      if (box[2] < 0 || box[0] > w || box[3] < 0 || box[1] > height) return;
      // A name already on show keeps its place more easily, which avoids flicker while the orbits turn.
      const slack = n.say > 0.5 ? 3 : 0;
      if (!must && taken.some(t => t[0] < box[2] - slack && t[2] > box[0] + slack && t[1] < box[3] - slack && t[3] > box[1] + slack)) return;
      taken.push(box);
      wanted.set(n, y);
    };
    for (const n of lead) claim(n, true);
    if (this.unfold > 0.9 && room > 0) for (const n of this.ranked) { if (wanted.size >= room + lead.length) break; if (shown.has(n) && !first(n) && lit(n)) claim(n, false); }

    let fading = false;
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    const write = (name, x, y, color) => { ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(8,13,14,.8)'; ctx.strokeText(name, x, y); ctx.fillStyle = color; ctx.fillText(name, x, y); };
    for (const n of order) {
      const goal = wanted.has(n) ? 1 : 0;
      n.say += (goal - n.say) * (still.matches ? 1 : ease);
      if (Math.abs(goal - n.say) > 0.02) fading = true; else n.say = goal;
      if (n.say < 0.02) continue;
      ctx.globalAlpha = n.say * (first(n) || this.hover || this.focus ? 1 : 0.86);
      ctx.font = font(first(n) > 0);
      write(short(n.name), n.sx, wanted.get(n) ?? n.sy + n.size + 17, n.written ? INK : '#b9c7c2');
    }
    if (this.vault) { ctx.globalAlpha = 1; ctx.font = font(true); write(short(this.app.vaultName || t('Vault')), this.vault.sx, this.vault.sy + this.vault.size + 19, INK); }
    return fading;
  }

  // --- What floats over the sky ---

  // Whole vault, or seen from one note: how far, and the way back to the open note.
  #renderScope() {
    const { app, options } = this, { current } = app.state, { centre } = this, name = centre || current, short = s => (s.length > 26 ? `${s.slice(0, 25)}...` : s);
    const active = this.scope.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const key = (key, text, pressed, run, more = {}) => h('button', { type: 'button', 'data-key': key, 'aria-pressed': String(pressed), text, onclick: run, ...more });
    const go = change => { this.set(change); this.whole(); };
    const layout = this.settings.layout;
    this.scope.replaceChildren(...[
      h('button', { type: 'button', class: 'layout-pick', 'data-key': 'layout', 'aria-haspopup': 'menu', tip: t('Layout'), keys: 'L', onclick: e => menu(e.currentTarget, this.#layouts()) },
        h('span', { text: t`Layout: ${layoutName(layout)}` }), icon(DOWN)),
      h('div', { class: 'switch', role: 'group', 'aria-label': t('What the galaxy shows') }, key('all', t('Whole vault'), !centre, () => go({ around: false })),
        key('around', name ? t`Around ${short(baseName(name))}` : t('Around a note'), !!centre, () => go({ around: true }), { disabled: !name, tip: name ? baseName(name) : t('Open a note first') })),
      centre && h('div', { class: 'switch', role: 'group', 'aria-label': t('Links away from the note') }, [1, 2, 3].map(d => key(`d${d}`, count(d, 'link'), options.depth === d, () => go({ depth: d })))),
      centre && current && centre !== current && h('button', { type: 'button', 'data-key': 'return', text: t`Return to ${short(baseName(current))}`, onclick: () => go({ centre: null }) }),
    ].filter(Boolean));
    if (active) (this.scope.querySelector(`[data-key="${active}"]`) || this.scope.querySelector('button')).focus();
    // A note alone in the sky: say why, and what would change it.
    if (centre && this.nodes.length === 1) {
      const others = this.app.index.graph().edges.some(e => e.a === centre || e.b === centre);
      this.scope.append(h('p', { class: 'scope-say' }, h('span', { text: others ? t('The filters hide the notes linked with this one.') : t('No note is linked with this one yet. Write [[ in it to link another note.') })));
    }
    this.filters.textContent = this.active ? t`Filters (${this.active})` : t('Filters');
  }

  // Type, folder and links of a star, as one line.
  #facts(n) {
    const note = this.app.index.notes.get(n.id), links = count(n.links, 'link');
    return n.written ? [note && typeOf(note.meta.data)?.name, n.folder, links].filter(Boolean).join(', ') : t`Not written yet, ${links}`;
  }

  #renderCard() {
    const n = this.focus;
    this.card.hidden = !n;
    if (!n) return;
    const note = this.app.index.notes.get(n.id), text = note ? excerpt(note.content, n.name, 160) : '';
    this.card.replaceChildren(h('div', {}, h('strong', { text: n.name }), h('p', { text: this.#facts(n) }), text && h('p', { class: 'card-text', text })),
      h('div', { class: 'card-actions' }, n.written && n.id !== this.centre && h('button', { type: 'button', text: t('Explore around it'), onclick: () => this.app.explore(n.id) }),
        h('button', { type: 'button', class: 'icon', 'aria-label': t`Actions for ${n.name}`, 'aria-haspopup': 'menu', onclick: e => menu(e.currentTarget, this.#actions(n)) }, icon(ICONS.more, 'dots')),
        h('button', { type: 'button', class: 'primary', text: n.written ? t('Open note') : t('Write this note'), onclick: () => this.open(n) })));
  }

  // --- What a star holds, while it is pointed at ---

  #hoverPeek(n) {
    clearTimeout(this.peekTimer);
    this.peek.hidden = true;
    if (n && n !== this.focus) this.peekTimer = setTimeout(() => { if (this.hover === n && !this.grab && !this.host.hidden) this.#showPeek(n); }, 380);
  }

  #hidePeek() { clearTimeout(this.peekTimer); this.peek.hidden = true; }

  #showPeek(n) {
    const note = this.app.index.notes.get(n.id), tags = note ? [...note.meta.tags].slice(0, 5).map(x => `#${x}`).join(' ') : '';
    const text = note ? excerpt(note.content, n.name, 220) : t('Not written yet. Other notes link to it.');
    this.peek.replaceChildren(h('strong', { text: n.name }), h('small', { text: this.#facts(n) }), tags && h('small', { class: 'peek-tags', text: tags }), text && h('p', { text }));
    this.peek.hidden = false;
    const sky = this.canvas.getBoundingClientRect(), box = this.host.getBoundingClientRect(), x = sky.left - box.left + n.sx, y = sky.top - box.top + n.sy;
    const { offsetWidth: w, offsetHeight: tall } = this.peek, right = x + n.size + 16;
    this.peek.style.left = `${right + w + 8 < box.width ? right : Math.max(8, x - n.size - 16 - w)}px`;
    this.peek.style.top = `${Math.max(56, Math.min(box.height - tall - 8, y - 18))}px`;
  }

  // --- Menus ---

  #layouts() { return LAYOUTS.map(id => ({ label: layoutName(id), checked: this.settings.layout === id, run: () => this.keep({ layout: id }) })); }

  // What can be done with a star: open it, link it, unlink it, pin it, and what can be done with any note.
  #actions(n) {
    const { app } = this, pins = this.arranged === 'forces' && this.sim;
    return [
      { label: n.written ? t('Open note') : t('Write this note'), run: () => this.open(n) },
      { label: t('Link to another note...'), run: () => linkDialog(app, n.id) },
      { label: t('Remove a link...'), disabled: !n.links, run: () => unlinkDialog(app, n.id) },
      pins && n.id !== this.homeId && (this.pinned(n.id) ? { label: t('Let it move again'), run: () => this.unpin(n.id) } : { label: t('Keep it where it is'), run: () => this.pinHere(n) }),
      '-',
      ...(n.written ? fileActions(app, n.id) : []),
    ];
  }

  #skyActions() {
    const { app } = this, pins = this.arranged === 'forces' && !this.centre && Object.keys(this.#saved()).length;
    return [
      { label: t('Show it whole'), keys: '0', run: () => this.whole() },
      '-',
      ...this.#layouts(),
      '-',
      pins && { label: t('Let every star move again'), run: () => this.unpinAll() },
      { label: t('Galaxy settings'), run: () => this.settingsPanel() },
      { label: t('New note'), keys: '⌘N', run: () => app.newNote('') },
    ];
  }

  // Opens the panel of filters and display settings.
  settingsPanel() {
    if ($('#side').hidden) this.app.panels.toggle('side');
    $('#map-layout')?.focus();
  }

  // Draws a link between two stars. The link is written in a note that exists.
  #join(a, b) {
    const { app } = this;
    if (!a.written && !b.written) { toast(t('Neither note is written yet. Write one of them first.'), 'bad'); return; }
    if (app.linked(a.id, b.id)) { toast(t('These two notes are linked already.')); return; }
    const [from, to] = a.written ? [a.id, b.id] : [b.id, a.id];
    if (!app.link(from, to)) toast(t('The link could not be written.'), 'bad');
  }

  setNext(event, text) {
    this.next.hidden = !event;
    if (!event) return;
    this.next.textContent = text;
    this.next.onclick = () => this.app.days.show(event);
  }

  // Everything at once where it goes, the forces worked out to the end. For the tests and for checks of speed.
  snap() {
    if (this.sim) { while (this.sim.moving) this.sim.step(); this.#follow(); }
    this.unfold = 1;
    this.#place(1);
    if (!this.held) { this.#whole(1); this.flight = null; }
    this.shift = this.margin / 2;
    this.rise = this.focus ? 0 : this.lift || 0;
    this.draw(true);
  }

  nextLayout() { this.keep({ layout: LAYOUTS[(LAYOUTS.indexOf(this.settings.layout) + 1) % LAYOUTS.length] }); }

  open(node) { this.select(null); if (node.written) this.app.openNote(node.id); else this.app.follow(node.name); }
  // Lights up the orbits of a folder while its name is pointed at.
  hint(folder) { this.hinted = folder; this.start(); }
  point(id) { this.hover = id ? this.nodes.find(n => n.id === id) || null : null; this.start(); }

  // --- Mouse and keyboard ---

  #at(e) {
    const box = this.canvas.getBoundingClientRect(), x = e.clientX - box.left, y = e.clientY - box.top;
    let best = null, reach = 14;
    for (const n of this.nodes) {
      if (!n.front) continue;
      const d = Math.hypot(n.sx - x, n.sy - y) - n.size;
      if (d < reach) { reach = d; best = n; }
    }
    return best;
  }

  #listen() {
    const c = this.canvas;
    c.addEventListener('pointerdown', e => {
      // A click with Control held opens the menu, as a right click does.
      if (e.button || e.ctrlKey) return;
      c.setPointerCapture(e.pointerId);
      const node = this.#at(e);
      // With Option held, dragging from a star draws a link to another one.
      this.grab = { x: e.clientX, y: e.clientY, node, link: e.altKey && node ? node : null, moved: false, time: e.timeStamp };
      this.spin.yaw = this.spin.pitch = 0;
      this.#hidePeek();
    });
    c.addEventListener('pointermove', e => {
      const g = this.grab;
      if (!g) {
        const n = this.#at(e);
        if (n !== this.hover) { this.hover = n; c.style.cursor = n ? (e.altKey ? 'alias' : this.arranged === 'forces' ? 'move' : 'pointer') : 'grab'; this.#hoverPeek(n); this.start(); }
        return;
      }
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.moved && Math.hypot(dx, dy) < 4) return;
      g.moved = true;
      if (g.link) {
        const box = c.getBoundingClientRect(), over = this.#at(e);
        this.linking = { from: g.link, x: e.clientX - box.left, y: e.clientY - box.top, over: over !== g.link ? over : null };
        c.style.cursor = 'alias';
        this.draw();
        return;
      }
      // In the forces layout a star follows the hand across the screen, at its own depth, and stays where it is left.
      if (g.node && this.sim && this.arranged === 'forces') {
        const n = g.node, s = n.scale || 1, { m } = this, p = n.goal.place;
        g.x = e.clientX; g.y = e.clientY;
        p[0] += (m[0] * dx + m[3] * dy) / s; p[1] += (m[1] * dx + m[4] * dy) / s; p[2] += (m[2] * dx + m[5] * dy) / s;
        n.x = p[0] * this.unfold; n.y = p[1] * this.unfold; n.z = p[2] * this.unfold;
        this.dragging = n;
        this.sim.pin(n.id, p);
        if (!still.matches) this.sim.wake(0.2);
        this.hover = null;
        c.style.cursor = 'grabbing';
        this.draw();
        this.start();
        return;
      }
      g.x = e.clientX; g.y = e.clientY; g.time = e.timeStamp;
      this.hover = null;
      if (this.flight === 'whole') this.flight = null;
      c.style.cursor = 'grabbing';
      this.spin = { yaw: dx * 0.0045, pitch: -dy * 0.0045 };
      this.#turn(this.spin.yaw, this.spin.pitch);
      this.busy = true;
      this.start();
    });
    c.addEventListener('pointerup', e => {
      const g = this.grab;
      this.grab = null;
      c.style.cursor = 'grab';
      if (!g) return;
      if (g.link && g.moved) {
        const to = this.linking?.over;
        this.linking = null;
        if (to) this.#join(g.link, to); else toast(t('Let go over another star to link the two notes.'));
        this.draw();
        return;
      }
      if (this.dragging) {
        const n = this.dragging;
        this.dragging = null;
        this.pinHere(n);
        if (still.matches) this.sim?.wake(0.2);
        this.start();
        return;
      }
      if (!g.moved) {
        // The second half of a double click may land beside a star that is already moving.
        if (e.timeStamp - (this.picked || -1000) < 400) return;
        if (g.node) { this.picked = e.timeStamp; this.select(g.node); } else if (this.focus) this.whole();
        return;
      }
      if (still.matches || e.timeStamp - g.time > 60) this.spin.yaw = this.spin.pitch = 0;
      this.start();
    });
    c.addEventListener('dblclick', () => { if (this.focus) this.open(this.focus); });
    c.addEventListener('pointercancel', () => { this.grab = null; this.linking = null; this.dragging = null; });
    c.addEventListener('pointerleave', () => { this.#hidePeek(); if (this.hover && !this.grab) { this.hover = null; this.start(); } });
    c.addEventListener('contextmenu', e => {
      e.preventDefault();
      this.#hidePeek();
      const n = this.#at(e);
      menu({ x: e.clientX, y: e.clientY }, n ? this.#actions(n) : this.#skyActions());
    });
    c.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018))); }, { passive: false });
    pinch(c, by => this.zoom(by));
    this.host.addEventListener('keydown', e => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape' && (this.focus || this.options.folder)) { this.options.folder = null; this.whole(); this.refresh(); c.focus(); e.preventDefault(); return; }
      if (e.target !== c) return;
      if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
        const box = c.getBoundingClientRect(), n = this.focus;
        menu(n ? { x: box.left + n.sx, y: box.top + n.sy } : { x: box.left + box.width / 2, y: box.top + box.height / 2 }, n ? this.#actions(n) : this.#skyActions());
        e.preventDefault();
        return;
      }
      const turn = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
      if (turn) { if (this.flight === 'whole') this.flight = null; this.#turn(...turn); this.start(); }
      else if (e.key === '+' || e.key === '=') this.zoom(1.25);
      else if (e.key === '-') this.zoom(0.8);
      else if (e.key === '0') this.whole();
      else if (e.key === 'Enter' && this.focus) this.open(this.focus);
      else return;
      e.preventDefault();
    });
    // These two work wherever the keyboard is, as long as it is not in a field or on a button.
    addEventListener('keydown', e => {
      if (this.host.hidden || e.metaKey || e.ctrlKey || e.altKey || $('dialog[open]') || (e.target.closest?.('input, textarea, select, button, a, [role=menu]'))) return;
      if (e.key === ' ' && !still.matches && this.settings.layout === 'orbits') this.keep({ paused: !this.settings.paused });
      else if (e.key.toLowerCase() === 'h') this.keep({ info: !this.settings.info });
      else if (e.key.toLowerCase() === 'l') this.nextLayout();
      else return;
      e.preventDefault();
    });
    // The orbits rest while another app is in front, to spare the battery.
    addEventListener('blur', () => { this.away = true; });
    addEventListener('focus', () => { this.away = false; this.start(); });
    still.addEventListener('change', () => { this.#applySettings(); });
  }
}
