// Collections: searches kept with a name, such as "type:project status:doing", shown as a list, cards, columns or tasks.
// They are kept with the settings of the vault in the app, like the favourites, and never written in the vault.
import { confirm, form } from './ui.js';
import { asked, parseQuery } from './search.js';
import { t } from './words.js';

export const MODES = ['list', 'cards', 'status', 'tasks'];
const modeName = mode => ({ list: t('List'), cards: t('Cards'), status: t('Status'), tasks: t('Tasks') }[mode]);

export class Collections {
  constructor(app) { this.app = app; }

  // [{ id, name, query, mode }]. Anything unreadable is left out.
  list() {
    const kept = this.app.ownJson('collections', []);
    return (Array.isArray(kept) ? kept : []).filter(c => c && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.query === 'string')
      .map(c => ({ id: c.id, name: c.name, query: c.query, mode: MODES.includes(c.mode) ? c.mode : 'list' }));
  }
  find(id) { return this.list().find(c => c.id === id) || null; }
  #save(list) { this.app.saveOwn('collections', JSON.stringify(list)); this.app.sidebar.render(); this.app.home?.render(); this.app.library.render(); }

  // The notes of a collection, as the library shows them, and the number shown beside its name.
  notes(c) { return this.app.library.fitting({ text: c.query }); }
  count(c) {
    const { index } = this.app, stamp = `${index.edits} ${index.shape} ${c.query} ${c.mode}`, kept = this.#counts.get(c.id);
    if (kept?.stamp === stamp) return kept.n;
    const notes = this.notes(c), n = c.mode === 'tasks' ? notes.reduce((sum, x) => sum + x.meta.todo, 0) : notes.length;
    this.#counts.set(c.id, { stamp, n });
    return n;
  }
  #counts = new Map();

  open(id) {
    const c = this.find(id);
    if (!c) return;
    // Opened from the side bar, the side bar stays, so the collection is seen chosen there.
    this.app.panels.lead('library');
    this.app.library.showCollection(c);
    this.app.show('library');
    this.app.panels.leave();
  }

  // A new collection, or a change to one. `start` fills the form, for instance with the filters of the library.
  edit(start = {}) {
    const old = start.id ? this.find(start.id) : null;
    form(old ? t('Change the collection') : t('New collection'), [
      { name: 'name', label: t('Name'), value: start.name || '', required: true },
      { name: 'query', label: t('Notes that fit'), value: start.query || '', required: true, hint: t('Words, "a phrase", -left out, #tag, folder:, type:, status:, is:task') },
      { name: 'mode', label: t('Show them as'), type: 'select', value: start.mode || 'list', options: MODES.map(value => ({ value, label: modeName(value) })) },
    ], old ? t('Save') : t('Create'), ({ name, query, mode }) => {
      if (!asked(parseQuery(query))) throw new Error(t('Write what the notes have in common, such as type:project or #idea.'));
      const list = this.list(), taken = list.find(c => c.name.toLowerCase() === name.toLowerCase() && c.id !== old?.id);
      if (taken) throw new Error(t`A collection is already called "${name}".`);
      const c = { id: old?.id || `c${Date.now().toString(36)}`, name, query, mode };
      if (!old) this.app.sidebar.unfold('collections');
      this.#save(old ? list.map(x => (x.id === c.id ? c : x)) : [...list, c]);
      this.open(c.id);
    });
  }

  async remove(id) {
    const c = this.find(id);
    if (!c || !(await confirm(t`Remove the collection "${c.name}"?`, t('Only the collection goes away. Its notes stay in the vault.'), t('Remove')))) return;
    this.#save(this.list().filter(x => x.id !== id));
    if (this.app.library.collection === id) this.app.library.collection = null;
  }

  move(id, step) {
    const list = this.list(), at = list.findIndex(c => c.id === id), to = at + step;
    if (at < 0 || to < 0 || to >= list.length) return;
    [list[at], list[to]] = [list[to], list[at]];
    this.#save(list);
  }
}
