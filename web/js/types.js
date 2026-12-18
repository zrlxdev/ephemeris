// What a note is about. The type is one line at the top of the note, `type: project`, so any editor can read and change it.
// Four types come with the app. Any other word is a type of the user: it lasts as long as a note carries it.
import { current, known, t } from './words.js';

const norm = s => s.normalize('NFC').toLowerCase().trim();
const large = s => s[0].toUpperCase() + s.slice(1);

// `words` are what is written in the note: the one of the language in use, unless the vault already has another.
// `fields` are offered in this order under the type, and written only once they are filled in.
const TYPES = [
  { id: 'project', name: t('Project'), words: { en: 'project', fr: 'projet' }, fields: ['status', 'start', 'due', 'people'] },
  { id: 'person', name: t('Person'), words: { en: 'person', fr: 'personne' }, fields: ['role', 'organization', 'email', 'phone', 'aliases'] },
  { id: 'resource', name: t('Resource'), words: { en: 'resource', fr: 'ressource' }, fields: ['author', 'url', 'year'] },
  { id: 'concept', name: t('Concept'), words: { en: 'concept', fr: 'concept' }, fields: ['aliases', 'source'] },
];

// What the app knows of some properties: the kind of value they hold, the type of the notes they point at, a clearer name.
const FIELDS = {
  status: {}, start: { kind: 'date', name: t('start date') }, due: { kind: 'date', name: t('due date') }, people: { kind: 'list', link: 'person' },
  role: {}, organization: {}, email: {}, phone: {}, author: {}, url: { name: t('web address') }, year: {}, source: {},
  aliases: { kind: 'list', name: t('other names') }, tags: { kind: 'list' }, date: { kind: 'date' },
};
export const KNOWN = Object.keys(FIELDS);
export const field = key => FIELDS[key.toLowerCase()] || {};
// The name of a property as it is read inside a sentence, then at the start of a line.
export const word = key => field(key).name || known(key);
export const label = key => large(word(key));

// { id, name } or null. `data` are the properties of a note. A note that says `type: note` is a plain note.
export function typeOf(data) {
  const value = data.type, id = typeof value === 'string' ? norm(value) : '';
  if (!id || id === 'note') return null;
  const own = TYPES.find(x => Object.values(x.words).includes(id));
  return own ? { id: own.id, name: own.name } : { id, name: large(value.trim()) };
}

// Every type: those of the app, then those of the user by name. [{ id, name, word, count }]
export function typesIn(notes) {
  const all = new Map(TYPES.map(x => [x.id, { id: x.id, name: x.name, word: x.words[current()], count: 0 }])), own = new Map();
  for (const n of notes) {
    const type = typeOf(n.meta.data);
    if (!type) continue;
    const here = all.get(type.id) || own.get(type.id) || own.set(type.id, { ...type, word: '', count: 0 }).get(type.id);
    if (!here.count++) here.word = n.meta.data.type.trim();
  }
  return [...all.values(), ...[...own.values()].sort((a, b) => a.name.localeCompare(b.name))];
}

// Properties that say where a note comes from, or that have a place of their own.
const ASIDE = ['type', 'tags', 'tag', 'alias', 'event', 'time', 'calendar', 'location', 'date', 'cssclass', 'cssclasses'];
// The properties to offer under a type: its own, then what the other notes of this type hold, the most common first.
export function fieldsOf(id, notes, most = 6) {
  const own = TYPES.find(x => x.id === id)?.fields || [], seen = new Map();
  for (const n of notes) if (typeOf(n.meta.data)?.id === id) for (const k of Object.keys(n.meta.data)) if (!ASIDE.includes(k.toLowerCase()) && !own.includes(k.toLowerCase())) seen.set(k, (seen.get(k) || 0) + 1);
  return [...own, ...[...seen].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, most).map(x => x[0])];
}
