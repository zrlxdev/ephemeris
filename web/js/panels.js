// The two panels beside the page: open or closed for each view, and as wide as the user made them.
import { $, h } from './ui.js';
import { t } from './words.js';

export const narrow = matchMedia('(max-width: 980px)');
export const tiny = matchMedia('(max-width: 720px)');
// [narrowest, usual, widest]. The page keeps at least ROOM.
const WIDTHS = { files: [210, 254, 460], side: [260, 300, 560] }, ROOM = 380;

export class Panels {
  // Panels stay out of the way: each view opens only what it needs, then remembers the choice.
  open = { home: { files: true, side: false }, map: { files: false, side: false }, notes: { files: true, side: true }, calendar: { files: false, side: true }, boards: { files: true, side: false }, library: { files: false, side: false } };
  widths = {};
  #edges = {};

  constructor(app) {
    this.app = app;
    // `panels` was written before the details of a note held its links: its closed state was only the old default.
    const saved = key => { try { return JSON.parse(app.prefs[key] || '{}') || {}; } catch { return {}; } };
    const old = saved('panels'), wide = saved('widths');
    if (old.notes) delete old.notes.side;
    for (const set of [old, saved('layout')]) for (const [view, p] of Object.entries(set)) Object.assign(this.open[view] || {}, p);
    for (const id of Object.keys(WIDTHS)) { this.#edge(id); this.resize(id, Number(wide[id]) || WIDTHS[id][1]); }
    for (const media of [narrow, tiny]) media.addEventListener('change', () => { this.apply(); app.details.render(); app.sidebar.render(); });
    addEventListener('resize', () => { for (const id of Object.keys(WIDTHS)) this.resize(id, this.widths[id]); });
  }

  set(id, open) {
    $(`#${id}`).hidden = !open;
    for (const b of document.querySelectorAll(`button[aria-controls="${id}"]`)) b.setAttribute('aria-expanded', String(open));
    if (open && tiny.matches) this.set(id === 'files' ? 'side' : 'files', false);
    // The room left for one depends on the other.
    for (const one of Object.keys(WIDTHS)) this.resize(one, this.widths[one]);
  }

  // What the present view asks for. Called each time the view or the width of the window changes.
  apply() {
    const want = this.open[this.app.state.view];
    this.set('files', want.files && !tiny.matches);
    this.set('side', want.side && !narrow.matches);
  }

  toggle(id) {
    const open = $(`#${id}`).hidden;
    this.set(id, open);
    if (open && id === 'side') this.app.details.render();
    if (open && id === 'files') this.app.sidebar.render();
    // On a narrow window a panel covers the page, so it is only opened for the moment.
    if (tiny.matches || (id === 'side' && narrow.matches)) return;
    this.open[this.app.state.view][id] = open;
    this.app.savePref('layout', JSON.stringify(this.open));
  }

  // The side bar stays open on the view it leads to, so the way back is still there.
  lead(view) { if (!tiny.matches && !$('#files').hidden) this.open[view].files = true; }

  // On a small window the file list covers the page, so it goes away once something is opened.
  leave() { if (tiny.matches) this.set('files', false); }

  // --- Width ---

  // The width that was asked for is kept, and shown as far as the window allows.
  resize(id, px, save = false) {
    const [least, , most] = WIDTHS[id], other = id === 'files' ? 'side' : 'files';
    this.widths[id] = Math.max(least, Math.min(most, Math.round(px)));
    const beside = $(`#${other}`).hidden || narrow.matches ? 0 : parseFloat($('#app').style.getPropertyValue(`--${other}`)) || WIDTHS[other][1];
    const shown = Math.max(least, Math.min(this.widths[id], innerWidth - ROOM - beside));
    $('#app').style.setProperty(`--${id}`, `${shown}px`);
    const edge = this.#edges[id];
    edge.setAttribute('aria-valuenow', String(shown));
    edge.setAttribute('aria-valuetext', t`${shown} pixels`);
    if (save) this.app.savePref('widths', JSON.stringify(this.widths));
  }

  #edge(id) {
    const [least, usual, most] = WIDTHS[id], side = id === 'files' ? 1 : -1;
    const edge = h('div', { class: 'edge', role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-controls': id, 'aria-valuemin': least, 'aria-valuemax': most,
      'aria-label': id === 'files' ? t('Width of the files panel') : t('Width of the details panel'), tip: t('Drag to change the width. Double click for the usual one.') });
    this.#edges[id] = edge;
    $(`#${id}`).append(edge);
    edge.addEventListener('pointerdown', e => {
      if (e.button) return;
      e.preventDefault();
      edge.focus({ preventScroll: true });
      const from = e.clientX, width = $(`#${id}`).offsetWidth;
      const move = m => this.resize(id, width + (m.clientX - from) * side);
      const stop = () => { edge.classList.remove('on'); removeEventListener('pointermove', move); removeEventListener('pointerup', stop); removeEventListener('pointercancel', stop); this.resize(id, this.widths[id], true); };
      edge.classList.add('on');
      addEventListener('pointermove', move);
      addEventListener('pointerup', stop);
      addEventListener('pointercancel', stop);
    });
    edge.addEventListener('dblclick', () => this.resize(id, usual, true));
    edge.addEventListener('keydown', e => {
      const step = { ArrowRight: 16 * side, ArrowLeft: -16 * side }[e.key], to = e.key === 'Home' ? least : e.key === 'End' ? most : e.key === 'Enter' ? usual : step && this.widths[id] + step;
      if (!to) return;
      e.preventDefault();
      this.resize(id, to, true);
    });
  }
}
