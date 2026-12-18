// Days and events: the note of a day, the note of an event, and the windows that show or create an event.
import { $, h, dialog, form, toast } from './ui.js';
import { call } from './bridge.js';
import { setupDialog } from './setup.js';
import { quoteYaml } from './properties.js';
import { cleanName } from './vault-index.js';
import { t } from './words.js';
import { addDays, eventTime, fromYmd, hm, longDay, sameDay, startOfDay, time, ymd } from './dates.js';

const flat = s => s.replace(/[[\]|\n]/g, ' ').replace(/\s+/g, ' ').trim();

export class Days {
  constructor(app) { this.app = app; }

  pick(d) {
    this.app.state.day = startOfDay(d);
    this.app.calendar.render();
    this.app.details.render();
  }

  // Opens the note of a day. The first time, it is written with the agenda of that day.
  async open(d) {
    const { app } = this;
    if ($('#app').hidden) return;
    const name = ymd(d), found = app.index.resolve(name);
    if (found) { app.openNote(found); return; }
    let agenda = '';
    if (app.cal.connected) {
      const events = await app.cal.events(startOfDay(d), addDays(d, 1)).catch(() => []);
      agenda = `## ${t('Agenda')}\n\n${events.length ? events.map(e => `- ${e.allDay ? t('All day') : time(new Date(e.start))}: ${this.noteOf(e) ? `[[${app.index.linkText(this.noteOf(e))}|${flat(e.title)}]]` : flat(e.title)}`).join('\n') : t('Nothing planned.')}\n\n`;
    }
    await app.createNote(name, `---\ndate: ${name}\n---\n${agenda}## ${t('Notes')}\n\n`, { folder: app.place('daily') });
  }

  // The path of the note written about an event, or null.
  noteOf(e) {
    let once = null;
    for (const n of this.app.index.notes.values()) {
      const id = n.meta.data.event;
      if (!id) continue;
      if (id === e.id) return n.path;
      if (!e.recurring && e.uid && String(id).startsWith(`${e.uid}@`)) once = n.path;
    }
    return once;
  }

  async openNoteOf(e) {
    const { app } = this, found = this.noteOf(e);
    if (found) { app.openNote(found); return; }
    const d = new Date(e.start), folder = app.place('events'), name = app.freeName(folder, `${ymd(d)} ${cleanName(e.title) || t('Event')}`);
    const lines = ['---', `event: ${quoteYaml(e.id)}`, `date: ${ymd(d)}`, `time: ${quoteYaml(eventTime(e))}`, `calendar: ${quoteYaml(e.calendarName)}`];
    if (e.location) lines.push(`location: ${quoteYaml(e.location)}`);
    await app.createNote(name, `${lines.join('\n')}\n---\n${t`Day: ${`[[${ymd(d)}]]`}`}\n\n## ${t('Notes')}\n\n\n## ${t('Next steps')}\n\n- [ ] `, { folder });
  }

  show(e) {
    const strip = s => { const page = new DOMParser().parseFromString(s.replace(/<br\s*\/?>|<\/p>/gi, '\n'), 'text/html'); return page.body.textContent.replace(/\n{3,}/g, '\n\n').trim(); };
    const note = this.noteOf(e), link = [e.url, e.location, e.notes].map(s => /https:\/\/[^\s<>"]+/.exec(s || '')?.[0]).find(Boolean);
    const text = e.notes ? strip(e.notes) : '';
    const row = (k, v) => v && h('div', {}, h('dt', { text: k }), h('dd', { text: v }));
    const box = dialog(e.title, [
      h('dl', { class: 'facts' }, row(t('Day'), longDay(new Date(e.start))), row(t('Time'), eventTime(e)),
        h('div', {}, h('dt', { text: t('Calendar') }), h('dd', {}, h('i', { class: 'swatch', css: { '--tint': e.color } }), e.calendarName)), row(t('Place'), e.location)),
      text && h('p', { class: 'event-text', tabindex: '0', text: text.slice(0, 4000) }),
      h('div', { class: 'actions' },
        link && h('button', { type: 'button', text: t`Open ${new URL(link).host}`, onclick: () => this.app.openUrl(link) }),
        h('button', { type: 'button', class: 'primary', text: note ? t('Open its note') : t('Write a note'), onclick: () => { box.close(); this.openNoteOf(e); } }))]);
    $('.actions .primary', box).focus();
  }

  create(at = null) {
    const { app } = this;
    if ($('#app').hidden) return;
    const places = app.cal.writable;
    if (!places.length) {
      const box = dialog(t('New event'), [h('p', { text: app.cal.access === 'granted' ? t('None of the calendars on this Mac accepts new events.') : t('To add events, let Ephemeris use the calendars on this Mac. Calendars added by link are read only.') }),
        h('div', { class: 'actions' }, h('button', { type: 'button', class: 'primary', text: t('See calendars'), onclick: () => { box.close(); setupDialog(app); } }))]);
      return;
    }
    const day = app.state.view === 'calendar' ? app.state.day : new Date(), now = new Date();
    const start = at || new Date(day.getFullYear(), day.getMonth(), day.getDate(), sameDay(day, now) ? Math.min(22, now.getHours() + 1) : 9);
    const last = places.some(c => c.id === app.prefs.newEventCalendar) ? app.prefs.newEventCalendar : places[0].id;
    const { inputs } = form(t('New event'), [
      { name: 'title', label: t('Title'), required: true },
      { name: 'date', label: t('Day'), type: 'date', value: ymd(start), required: true },
      { name: 'from', label: t('Starts'), type: 'time', value: hm(start), half: true },
      { name: 'to', label: t('Ends'), type: 'time', value: hm(new Date(start.getTime() + 3600000)), half: true },
      { name: 'allDay', label: t('All day'), type: 'checkbox' },
      { name: 'calendar', label: t('Calendar'), type: 'select', value: last, options: places.map(c => ({ value: c.id, label: `${c.name} (${c.account})` })) },
      { name: 'location', label: t('Place (optional)') },
    ], t('Add event'), async v => {
      const d = fromYmd(v.date);
      if (!d) throw new Error(t('Pick a valid day.'));
      let a = d, b = addDays(d, 1);
      if (!v.allDay) {
        const clock = s => { const m = /^(\d{1,2}):(\d{2})/.exec(s); if (!m) throw new Error(t('Fill in both times, or check "All day".')); return [+m[1], +m[2]]; };
        a = new Date(d.getFullYear(), d.getMonth(), d.getDate(), ...clock(v.from));
        b = new Date(d.getFullYear(), d.getMonth(), d.getDate(), ...clock(v.to));
        if (b <= a) throw new Error(t('The event must end after it starts.'));
      }
      await call('calendar.create', { title: v.title, calendar: v.calendar, start: a.getTime(), end: b.getTime(), allDay: v.allDay, location: v.location });
      app.savePref('newEventCalendar', v.calendar);
      app.cal.changed();
      this.pick(d);
      toast(t`"${v.title}" is in your calendar.`);
    });
    inputs.allDay.addEventListener('change', () => { inputs.from.disabled = inputs.to.disabled = inputs.allDay.checked; });
  }
}
