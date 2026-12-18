// The details panel: the links and the day of the open note, the cards of a board, or the filters of the galaxy.
import { $, h, toast } from './ui.js';
import { dial } from './dial.js';
import { nearby } from './nearby.js';
import { PropertiesPanel } from './properties-panel.js';
import { label } from './types.js';
import { LAYOUTS } from './layouts.js';
import { LOOK, RANGE, layoutName } from './galaxy-view.js';
import { plain } from './markdown.js';
import { count, t } from './words.js';
import { addDays, fromYmd, longDay, sameDay, startOfDay, time, until, ymd } from './dates.js';

const lead = s => plain(s.replace(/^[-*>\s#]+/, '')).slice(0, 120);

export class Details {
  #turn = 0;
  // Settled once the last drawing is complete, events of the day included.
  ready = Promise.resolve();

  constructor(app) {
    this.app = app;
    // The properties keep their own place: a field in use must not be drawn again.
    this.props = new PropertiesPanel(app);
    this.rest = h('div');
    this.host = h('div', { class: 'side-body' }, this.props.el, this.rest);
    $('#side').prepend(this.host);
  }

  render() { return (this.ready = this.#render()); }

  async #render() {
    const turn = ++this.#turn, { app, rest } = this, { view } = app.state;
    // A closed panel is drawn when it opens.
    if ($('#app').hidden || $('#side').hidden) return;
    this.props.show(view === 'notes' ? app.note : null);
    if (view === 'map') { this.#galaxy(); return; }
    if (view === 'boards') { this.#fill(app.boards.side()); return; }
    if (view === 'library') { rest.replaceChildren(); return; }
    const { note } = app, noteDay = view === 'notes' ? fromYmd(note?.meta.data.date) || fromYmd(note?.name) : null;
    const day = view === 'calendar' ? app.state.day : noteDay || startOfDay(new Date());
    let events = [], failure = '';
    try { events = await app.cal.events(day, addDays(day, 1)); } catch (e) { failure = e.message; }
    if (turn !== this.#turn) return;
    this.day = { day, events };
    const parts = [this.#daySection(day, events, failure)];
    // Links come first, except on a page about a day.
    if (view === 'notes' && note) parts[noteDay ? 'push' : 'unshift'](...this.#links(note));
    this.#fill(parts);
  }

  // Moves the hand of the dial.
  tick() {
    const host = $('.dial-host', this.host);
    if (!host || !this.day) return;
    host.replaceChildren(dial(this.day.day, this.day.events));
    const next = $('.next', this.host);
    if (next) next.textContent = this.#next(this.day.events);
  }

  // Draws the panel again without losing the keyboard's place or the scroll.
  #fill(parts) {
    const { host, rest } = this, focused = rest.contains(document.activeElement) ? [...rest.querySelectorAll('button')].indexOf(document.activeElement) : -1, top = host.scrollTop;
    rest.replaceChildren(...parts.filter(Boolean));
    host.scrollTop = top;
    if (focused >= 0) rest.querySelectorAll('button')[focused]?.focus();
  }

  #next(events) {
    const now = Date.now(), on = events.find(e => !e.allDay && e.start <= now && e.end > now), next = events.find(e => !e.allDay && e.start > now);
    if (on) return t`Until ${time(new Date(on.end))}: ${on.title}`;
    return next ? `${next.title} ${until(next.start - now)}` : '';
  }

  #daySection(day, events, failure) {
    const { app } = this, today = sameDay(day, new Date()), daily = app.index.resolve(ymd(day)), loading = app.cal.feeds.some(f => f.state === 'loading');
    return h('section', { class: 'day' }, h('h2', { text: today ? t('Today') : longDay(day) }), h('div', { class: 'dial-host' }, dial(day, events)),
      today && h('p', { class: 'next', text: this.#next(events) }),
      failure ? h('p', { class: 'error', text: t`The events could not be read: ${failure}` })
        : events.length ? h('ul', { class: 'agenda' }, events.map(e => h('li', {}, h('button', { type: 'button', onclick: () => app.days.show(e) },
          h('span', { class: 'agenda-time', text: e.allDay ? t('All day') : e.start < day.getTime() ? t('Earlier') : time(new Date(e.start)) }), h('i', { class: 'swatch', css: { '--tint': e.color } }), h('span', { text: e.title })))))
          : app.cal.connected ? h('p', { class: 'hint', text: loading ? t('Reading your calendars.') : t('Nothing planned.') })
            : h('div', {}, h('p', { class: 'hint', text: t('Connect a calendar to see the day here.') }), h('button', { type: 'button', text: t('Connect a calendar'), onclick: () => app.run('calendars') })),
      daily !== app.state.current && h('button', { type: 'button', text: today ? t("Open today's note") : daily ? t('Open the note of this day') : t('Write a note for this day'), onclick: () => app.days.open(day) }));
  }

  #links(note) {
    const { app } = this, { index } = app, back = index.backlinks(note.path), missing = index.unresolved(note.path), heads = note.meta.headings;
    const ahead = index.outgoing(note.path), said = index.mentions(note.path), boards = index.boardsWith(note.path), grouped = new Map();
    for (const b of back) grouped.set(b.path, [...(grouped.get(b.path) || []), b]);
    const section = (title, cls, rows) => h('section', {}, h('h2', { text: title }), h('ul', { class: cls }, rows));
    const button = (onclick, ...content) => h('button', { type: 'button', onclick }, ...content), strong = text => h('strong', { text });
    return [
      nearby(app, note.path),
      grouped.size ? section(t('Linked from'), 'links', [...grouped].map(([path, list]) => h('li', {}, button(() => app.openNote(path, { line: list[0].line }), strong(list[0].name), h('span', { text: list[0].prop ? label(list[0].prop) : lead(list[0].text) })))))
        : h('section', {}, h('h2', { text: t('Linked from') }), h('p', { class: 'hint', text: t('No other note links here yet.') })),
      said.length && section(t('Named but not linked'), 'links mentions', said.map(m => h('li', {}, button(() => app.openNote(m.path, { line: m.line }), strong(m.name), h('span', { text: lead(m.text) })),
        h('button', { type: 'button', class: 'mini', text: t('Link'), 'aria-label': t`Link the mention in ${m.name}`, onclick: () => { app.edit(m.path, index.linkMention(note.path, m)); this.render(); toast(t`"${m.name}" now links here.`); } })))),
      ahead.length && section(t('Links to'), 'links', ahead.map(x => h('li', {}, button(() => app.openNote(x.path), strong(x.name))))),
      boards.length && section(t('On boards'), 'links', boards.map(b => h('li', {}, button(() => { app.openBoard(b.path); app.boards.pick(b.cards.filter(c => c.file === note.path).map(c => c.id)); }, strong(b.name))))),
      missing.length && section(t('Not written yet'), 'links', missing.map(x => h('li', {}, h('button', { type: 'button', 'aria-label': t`Create ${x}`, onclick: () => app.follow(x) }, h('strong', { class: 'unwritten', text: x }))))),
      heads.length > 1 && section(t('Outline'), 'outline', heads.map(x => h('li', { class: `o${x.level}` }, h('button', { type: 'button', text: x.text, onclick: () => app.notes.goToLine(x.line) })))),
    ];
  }

  // The filters of the galaxy, how to read it, and its stars as a list.
  #galaxy() {
    const { app } = this, { map, index } = app, { options } = map, list = h('ul', { class: 'stars' });
    const matching = () => [...map.nodes].filter(n => n.match).sort((a, b) => b.links - a.links || a.name.localeCompare(b.name));
    const fill = () => {
      const now = matching();
      list.replaceChildren(...now.slice(0, 60).map(n => h('li', {}, h('button', { type: 'button', class: n.written ? '' : 'unwritten', onclick: () => map.select(map.nodes.find(x => x.id === n.id)), onmouseenter: () => map.point(n.id), onmouseleave: () => map.point(null), onfocus: () => map.point(n.id), onblur: () => map.point(null) },
        h('span', { text: n.name }), h('small', { text: count(n.links, 'link') })))), ...(now.length ? [] : [h('p', { class: 'hint', text: t('No star matches.') })]));
    };
    const box = (label, key) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: options[key], onchange: e => change({ [key]: e.target.checked }) }), h('span', { text: label }));
    const state = h('p', { class: 'filter-state', role: 'status' }), clear = h('button', { type: 'button', text: t('Clear filters'), onclick: () => { map.clear(); this.render(); } });
    const tell = () => { const { now, all } = map.shown; state.textContent = now === all ? t`${count(all, 'note')} shown` : t`${now} of ${count(all, 'note')} shown`; clear.hidden = !map.active; };
    const change = more => { map.set(more); fill(); tell(); };
    const pick = (id, label, key, rows) => h('div', { class: 'field' }, h('label', { for: id, text: label }), h('select', { id, onchange: e => change({ [key]: key === 'hubs' ? Number(e.target.value) : e.target.value }) }, rows.map(([value, text]) => h('option', { value, text, selected: String(options[key]) === String(value) }))));
    const tags = index.tags(), types = index.types().filter(x => x.count), most = Math.max(0, ...index.graph().nodes.map(n => n.links)), away = [...index.notes.keys()].some(p => app.archived(p));
    this.rest.replaceChildren(this.#look(),
      h('section', { class: 'map-tools' }, h('h2', { text: t('Filters') }),
        h('div', { class: 'field' }, h('label', { for: 'map-filter', text: t('Highlight notes') }), h('input', { id: 'map-filter', type: 'text', value: options.filter, placeholder: t('Name or folder'), autocomplete: 'off', spellcheck: 'false', oninput: e => change({ filter: e.target.value }) })),
        tags.length > 0 && pick('map-tag', t('Tag'), 'tag', [['', t('Every note')], ...tags.map(x => [x.name.toLowerCase(), `#${x.name} (${x.count})`])]),
        types.length > 0 && pick('map-type', t('Type'), 'type', [['', t('Every type')], ...types.map(x => [x.id, `${x.name} (${x.count})`])]),
        most > 5 && pick('map-hubs', t('Very linked notes'), 'hubs', [[0, t('Show all')], ...[5, 10, 25, 50].filter(n => n < most).map(n => [n, t`Hide above ${n} links`])]),
        box(t('Show notes not written yet'), 'unwritten'), box(t('Show daily and event notes'), 'dated'), box(t('Show notes without links'), 'alone'), map.settings.layout === 'orbits' && box(t('Draw every link'), 'links'), away && box(t('Show archived notes'), 'archived'),
        h('div', { class: 'filter-foot' }, state, clear)),
      h('section', {}, h('h2', { text: t('How to read it') }), h('ul', { class: 'legend' },
        h('li', {}, h('i', { class: 'star orbit' }), t('A band of orbits: one folder')), h('li', {}, h('i', { class: 'star big' }), t('Brighter: more links')), h('li', {}, h('i', { class: 'star hollow' }), t('Hollow: linked, not written yet')), h('li', {}, h('i', { class: 'star here' }), t('Orange: the open note'))),
      h('p', { class: 'hint', text: t('Around a note, each orbit is one link further away.') }), h('p', { class: 'hint', text: t('Drag to turn, scroll to zoom, double click to open. Lights that cross the disc follow real links.') }),
      h('p', { class: 'hint', text: t('Hold Option and drag from one star to another to link the two notes. A right click on a star shows what else can be done.') })),
      h('section', {}, h('h2', { text: matching().length ? t('Most linked') : t('Notes') }), list));
    fill();
    tell();
  }

  // How the galaxy is drawn: its layout, the size of the stars and links, how many names, and the forces of that layout.
  #look() {
    const { map } = this.app, { settings } = map, forces = settings.layout === 'forces', pinned = map.pinCount;
    const percent = v => t`${Math.round(v * 100)}%`, NAMES = [t('None'), t('Few'), t('Some'), t('Many'), t('As many as fit')];
    const reset = h('button', { type: 'button', text: t('Reset display'), onclick: () => { map.keep({ ...LOOK }); this.render(); $('#map-layout')?.focus(); } });
    const same = () => { reset.disabled = Object.keys(LOOK).every(k => settings[k] === LOOK[k]); };
    const slider = (key, text, say) => {
      const [low, high] = RANGE[key], id = `map-${key}`, shown = h('output', { for: id, text: say(settings[key]) });
      const input = h('input', { id, type: 'range', min: low, max: high, step: key === 'names' ? 1 : 0.1, value: settings[key], 'aria-valuetext': say(settings[key]),
        oninput: e => { const v = Number(e.target.value); shown.textContent = say(v); e.target.setAttribute('aria-valuetext', say(v)); map.keep({ [key]: v }, false); same(); },
        onchange: e => map.keep({ [key]: Number(e.target.value) }) });
      return h('div', { class: 'field slide' }, h('label', { for: id, text }), shown, input);
    };
    const about = { orbits: t('Each folder has its band of orbits around the home note.'), forces: t('Linked notes pull together and the others drift apart. Drag a star to move it: it stays where you leave it.'),
      circle: t('One circle, folder after folder. The lines across it are links.'), tree: t('The home note on top, the notes one link away on a circle under it, and so on. Groups that never link to it stand beside it.') }[settings.layout];
    same();
    return h('section', { class: 'map-tools' }, h('h2', { text: t('Display') }),
      h('div', { class: 'field' }, h('label', { for: 'map-layout', text: t('Layout') }), h('select', { id: 'map-layout', onchange: e => { map.keep({ layout: e.target.value }); $('#map-layout')?.focus(); } }, LAYOUTS.map(id => h('option', { value: id, text: layoutName(id), selected: settings.layout === id })))),
      h('p', { class: 'hint', text: about }),
      slider('size', t('Star size'), percent), slider('thick', t('Link thickness'), percent), slider('names', t('Names'), v => NAMES[v]),
      forces && slider('push', t('Push apart'), percent), forces && slider('pull', t('Pull along links'), percent), forces && slider('centre', t('Pull to the middle'), percent),
      h('div', { class: 'filter-foot' }, forces && pinned > 0 && h('button', { type: 'button', text: t`Let ${count(pinned, 'star')} move again`, onclick: () => { map.unpinAll(); this.render(); } }), reset),
      h('div', { class: 'field' }, h('label', { for: 'map-sky', text: t('Sky') }), h('select', { id: 'map-sky', onchange: e => map.keep({ sky: e.target.value }) }, [['color', t('Teal and amber')], ['silver', t('Silver')]].map(([value, text]) => h('option', { value, text, selected: settings.sky === value })))));
  }
}
