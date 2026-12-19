// A small map of the whole board in a corner of the stage, with the part in view outlined.
// A click or a drag on it moves the view there. The keyboard already does the same (arrows, 0, plus and minus),
// so the map stays out of the tab order and is hidden from screen readers.
import { h, svg } from './ui.js';
import { bounds } from './board.js';

export class BoardMap {
  box = null;
  seen = null;

  constructor(host, go) {
    this.go = go;
    this.cards = svg('g', {});
    this.frame = svg('rect', { class: 'map-view' });
    this.picture = svg('svg', { preserveAspectRatio: 'xMidYMid meet' }, this.cards, this.frame);
    this.el = h('div', { class: 'board-map', 'aria-hidden': 'true', hidden: true }, this.picture);
    host.append(this.el);
    this.el.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); this.el.setPointerCapture(e.pointerId); this.held = true; this.#to(e); });
    this.el.addEventListener('pointermove', e => { if (this.held) this.#to(e); });
    for (const type of ['pointerup', 'pointercancel']) this.el.addEventListener(type, () => { this.held = false; });
    this.el.addEventListener('wheel', e => e.preventDefault(), { passive: false });
  }

  show(on) { this.el.hidden = !on; }

  // The cards, groups as outlines. Colours follow the cards; chosen cards are drawn in the ink colour.
  draw(nodes, picked, tone) {
    this.box = bounds(nodes);
    this.cards.replaceChildren(...nodes.map(n => {
      const r = svg('rect', { x: n.x, y: n.y, width: n.width, height: n.height, class: n.type === 'group' ? 'map-group' : picked.has(n.id) ? 'map-card on' : 'map-card' }), colour = tone(n.color);
      if (colour) r.style.setProperty('--tone', colour);
      return r;
    }));
    this.#fit();
  }

  // The part of the board in the window: x, y and k as the board view keeps them, w and h of the stage.
  view({ x, y, k }, w, h) {
    this.seen = { x: -x / k, y: -y / k, width: w / k, height: h / k };
    for (const [key, value] of Object.entries(this.seen)) this.frame.setAttribute(key, value);
    this.#fit();
  }

  #fit() {
    const all = [this.box, this.seen].filter(Boolean);
    if (!all.length) return;
    const x = Math.min(...all.map(b => b.x)), y = Math.min(...all.map(b => b.y)), right = Math.max(...all.map(b => b.x + b.width)), bottom = Math.max(...all.map(b => b.y + b.height));
    const pad = Math.max(right - x, bottom - y) * 0.04;
    this.picture.setAttribute('viewBox', `${x - pad} ${y - pad} ${right - x + 2 * pad} ${bottom - y + 2 * pad}`);
  }

  #to(e) {
    const m = this.picture.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    this.go(p.x, p.y);
  }
}
