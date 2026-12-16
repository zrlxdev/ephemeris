// A long list that only draws the rows on screen, so ten thousand notes cost no more than fifty.
// rows: [{ key, height, level, place, of, open }], where `place` of `of` is the rank among its neighbours and `open` is true,
// false or undefined for a row without children. `draw(row)` gives its elements; the first button is the row itself.
// One row at a time takes the keyboard: arrows move it, as in Finder.
import { h } from './ui.js';

const MORE = 8;

export class Tree {
  rows = [];
  #tops = [0];
  #drawn = new Map();
  #at = null;

  // open(row, yes) opens or closes a row; move(row, step) asks to change its place, when it has one to change.
  constructor(host, { draw, open, move }) {
    Object.assign(this, { host, draw, open, move });
    host.setAttribute('role', 'tree');
    this.sheet = h('div', { class: 'rows', role: 'none' });
    host.append(this.sheet);
    let due = false;
    host.addEventListener('scroll', () => { if (!due) { due = true; requestAnimationFrame(() => { due = false; this.paint(); }); } }, { passive: true });
    new ResizeObserver(() => this.paint()).observe(host);
    host.addEventListener('keydown', e => this.#key(e));
    host.addEventListener('focusin', e => { const key = e.target.closest('.row')?.dataset.key; if (key && key !== this.#at) this.#hold(key); });
  }

  // Draws again from new rows, without moving the scroll or losing the keyboard's place.
  set(rows) {
    const here = this.host.contains(document.activeElement) ? document.activeElement : null, side = here && [...here.closest('.row').querySelectorAll('button')].indexOf(here), was = this.rows.findIndex(r => r.key === this.#at);
    this.rows = rows;
    this.#tops = new Array(rows.length + 1);
    this.#tops[0] = 0;
    for (let i = 0; i < rows.length; i++) this.#tops[i + 1] = this.#tops[i] + rows[i].height;
    // The row that had the keyboard may be gone: the one that took its place gets it.
    if (!rows.some(r => r.key === this.#at)) this.#at = (rows[Math.min(Math.max(was, 0), rows.length - 1)] || {}).key ?? null;
    this.sheet.style.height = `${this.#tops[rows.length]}px`;
    this.#drawn.clear();
    this.sheet.replaceChildren();
    this.paint();
    if (here) this.#focus(side);
  }

  // The first row that ends under this height.
  #rowAt(y) {
    let low = 0, high = this.rows.length;
    while (low < high) { const mid = (low + high) >> 1; if (this.#tops[mid + 1] > y) high = mid; else low = mid + 1; }
    return low;
  }

  paint() {
    const { host, rows } = this, top = host.scrollTop, height = host.clientHeight;
    if (!height) return;
    const from = Math.max(0, this.#rowAt(top) - MORE), to = Math.min(rows.length, this.#rowAt(top + height) + MORE), wanted = new Set();
    for (let i = from; i < to; i++) wanted.add(i);
    // The row that holds the keyboard stays, even when it is scrolled away.
    const held = rows.findIndex(r => r.key === this.#at);
    if (held >= 0) wanted.add(held);
    for (const [key, el] of this.#drawn) if (!wanted.has(el.row)) { el.remove(); this.#drawn.delete(key); }
    const order = [...wanted].sort((a, b) => a - b);
    let next = this.sheet.firstElementChild;
    for (const i of order) {
      const row = rows[i];
      let el = this.#drawn.get(row.key);
      if (!el) {
        el = this.draw(row);
        el.row = i;
        el.dataset.key = row.key;
        el.style.top = `${this.#tops[i]}px`;
        el.style.height = `${row.height}px`;
        const [main, ...others] = el.querySelectorAll('button');
        if (main) {
          main.setAttribute('role', 'treeitem');
          main.setAttribute('aria-level', String(row.level));
          main.setAttribute('aria-setsize', String(row.of));
          main.setAttribute('aria-posinset', String(row.place));
          if (row.open !== undefined) main.setAttribute('aria-expanded', String(row.open));
          for (const b of [main, ...others]) b.tabIndex = row.key === this.#at ? 0 : -1;
        }
        this.#drawn.set(row.key, el);
        this.sheet.insertBefore(el, next);
      } else next = el.nextElementSibling;
    }
  }

  element(key) { return this.#drawn.get(key) || null; }
  row(el) { return this.rows[el?.closest?.('.row')?.row] || null; }

  #hold(key) {
    for (const [k, one] of [[this.#at, -1], [key, 0]]) for (const b of this.#drawn.get(k)?.querySelectorAll('button') || []) b.tabIndex = one;
    this.#at = key;
  }

  // Scrolls just enough to show a row.
  reveal(key) {
    const i = this.rows.findIndex(r => r.key === key);
    if (i < 0) return false;
    const { host } = this;
    if (this.#tops[i] < host.scrollTop) host.scrollTop = this.#tops[i]; else if (this.#tops[i + 1] > host.scrollTop + host.clientHeight) host.scrollTop = this.#tops[i + 1] - host.clientHeight;
    this.paint();
    return true;
  }

  #focus(side = 0) { const all = this.#drawn.get(this.#at)?.querySelectorAll('button'); (all?.[side] || all?.[0])?.focus({ preventScroll: true }); }
  go(key) { if (!this.reveal(key)) return; this.#hold(key); this.paint(); this.#focus(); }

  #key(e) {
    // A window in the background sends no focus event, so the row is read from the key itself.
    const on = e.target.closest('.row')?.dataset.key;
    if (on && on !== this.#at) this.#hold(on);
    const { rows } = this, i = rows.findIndex(r => r.key === this.#at), row = rows[i];
    if (!row || e.metaKey || e.ctrlKey) return;
    // Rows that only say something cannot be reached.
    const step = by => { let k = i + by; while (rows[k]?.still) k += by; return rows[k]; };
    let to = null;
    if (e.altKey) { if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return; e.preventDefault(); this.move(row, e.key === 'ArrowUp' ? -1 : 1); return; }
    if (e.key === 'ArrowDown') to = step(1);
    else if (e.key === 'ArrowUp') to = step(-1);
    else if (e.key === 'Home') to = rows[0];
    else if (e.key === 'End') to = rows.findLast(r => !r.still);
    else if (e.key === 'ArrowRight') { if (row.open === false) this.open(row, true); else if (row.open) to = step(1); }
    else if (e.key === 'ArrowLeft') { if (row.open) this.open(row, false); else to = rows.slice(0, i).findLast(r => r.level < row.level && !r.still); }
    else if (e.key.length === 1 && e.key !== ' ' && !e.shiftKey) {
      const letter = e.key.toLowerCase();
      to = [...rows.slice(i + 1), ...rows.slice(0, i)].find(r => !r.still && r.name?.toLowerCase().startsWith(letter));
      if (!to) return;
    } else return;
    e.preventDefault();
    if (to) this.go(to.key);
  }
}
