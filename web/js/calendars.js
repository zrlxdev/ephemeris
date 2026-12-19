// Every connected calendar behind one interface: the Mac's own calendars and iCal links.
import { call } from './bridge.js';
import { parseIcs, eventsIn } from './ics.js';
import { ymd } from './dates.js';

export const FEED_COLORS = ['#8fd0c0', '#e5c06e', '#b9a5e8', '#e89a9a', '#8fb8e8', '#a9cf7d'];

export class Calendars extends EventTarget {
  access = 'ask';
  mac = [];
  feeds = [];
  hidden = new Set();
  synced = null;
  #cache = new Map();
  #busy = null;
  #again = 0;

  async start(boot) {
    this.access = boot.access;
    this.feeds = boot.feeds.map(f => ({ ...f, state: 'loading' }));
    try { this.hidden = new Set(JSON.parse(boot.prefs.hiddenCalendars || '[]')); } catch { this.hidden = new Set(); }
    await this.loadMac();
    this.refreshFeeds();
    setInterval(() => this.refreshFeeds(), 15 * 60000);
  }

  get connected() { return this.access === 'granted' || this.feeds.length > 0; }
  get writable() { return this.mac.filter(c => c.writable); }
  find(id) { return this.mac.find(c => c.id === id) || this.feeds.find(f => f.id === id); }

  changed() { this.#cache.clear(); this.dispatchEvent(new Event('change')); }

  async loadMac() {
    this.access = await call('calendar.access');
    this.mac = this.access === 'granted' ? await call('calendar.list') : [];
    this.changed();
  }

  async connectMac() {
    this.access = await call('calendar.request');
    await this.loadMac();
    return this.access;
  }

  #take(feed, answer) {
    feed.state = answer.error ? 'error' : 'ready';
    feed.error = answer.error || '';
    if (answer.text) feed.data = parseIcs(answer.text);
  }

  // One round at a time. When the network was missing (the Mac had just woken up, say), another round comes a minute later,
  // and the Mac also says when the network is back: the message does not stay until the next quarter of an hour.
  refreshFeeds() {
    this.#busy ??= this.#refresh().finally(() => { this.#busy = null; });
    return this.#busy;
  }

  async #refresh() {
    let passing = false;
    await Promise.all(this.feeds.map(async feed => {
      try { const answer = await call('feed.refresh', { id: feed.id }); passing ||= !!answer.retry; this.#take(feed, answer); } catch (e) { feed.state = 'error'; feed.error = e.message; }
    }));
    this.synced = new Date();
    clearTimeout(this.#again);
    if (passing) this.#again = setTimeout(() => this.refreshFeeds(), 60000);
    this.changed();
  }

  async addFeed(url, name) {
    const color = FEED_COLORS.find(c => !this.feeds.some(f => f.color === c)) || FEED_COLORS[this.feeds.length % FEED_COLORS.length];
    const { feed, text } = await call('feed.add', { url, name, color });
    this.#take(feed, { text });
    if (!feed.name) {
      // Two accounts of one person often give the same name.
      const own = feed.data.name || feed.host, used = n => this.feeds.some(f => f.name === n);
      feed.name = own;
      for (let i = 2; used(feed.name); i++) feed.name = `${own} ${i}`;
      await call('feed.name', { id: feed.id, name: feed.name });
    }
    this.feeds.push(feed);
    this.synced = new Date();
    this.changed();
    return feed;
  }

  async renameFeed(id, name) {
    await call('feed.name', { id, name });
    this.feeds.find(f => f.id === id).name = name;
    this.changed();
  }

  async removeFeed(id) {
    await call('feed.remove', { id });
    this.feeds = this.feeds.filter(f => f.id !== id);
    this.changed();
  }

  async toggle(id, on) {
    if (on) this.hidden.delete(id); else this.hidden.add(id);
    this.changed();
    await call('prefs.set', { key: 'hiddenCalendars', value: JSON.stringify([...this.hidden]) });
  }

  // Visible events that touch [from, to), sorted. Answers are cached until something changes.
  events(from, to) {
    const start = from.getTime(), end = to.getTime(), key = `${start}-${end}`;
    if (!this.#cache.has(key)) {
      const work = this.#load(start, end);
      work.catch(() => this.#cache.delete(key));
      this.#cache.set(key, work);
    }
    return this.#cache.get(key);
  }

  async #load(start, end) {
    const list = this.access === 'granted' ? await call('calendar.events', { start, end }) : [];
    for (const f of this.feeds) if (f.data) for (const e of eventsIn(f.data, start, end)) list.push({ ...e, calendar: f.id });
    const seen = new Set();
    return list.filter(e => !this.hidden.has(e.calendar)).map(e => {
      const c = this.find(e.calendar);
      return { ...e, id: `${e.uid}@${e.allDay ? ymd(new Date(e.start)) : new Date(e.start).toISOString()}`, color: c?.color || '#8fd0c0', calendarName: c?.name || '' };
    }).filter(e => { const k = `${e.calendar}${e.id}`; return !seen.has(k) && seen.add(k); })
      .sort((a, b) => b.allDay - a.allDay || a.start - b.start || a.end - b.end);
  }
}
