// Folders the app files things in. They are named in the language in use, but one that already serves is kept,
// whatever its language: changing the language never splits the daily notes in two.
import { current } from './words.js';

const NAMES = { daily: { en: 'Daily', fr: 'Journal' }, events: { en: 'Events', fr: 'Événements' }, boards: { en: 'Boards', fr: 'Tableaux' }, archive: { en: 'Archive', fr: 'Archives' } };
const same = (a, b) => a.normalize('NFC') === b.normalize('NFC');
const begins = /^\d{4}-\d{2}-\d{2}/;

// `files` are the boards, or the notes: [{ name, folder }]. A folder called Journal may well hold something else,
// so a notes folder counts only when notes named after a day are in it.
export function place(kind, files) {
  const own = NAMES[kind][current()], serving = files.filter(f => kind === 'boards' || begins.test(f.name)).map(f => f.folder);
  for (const name of [own, ...Object.values(NAMES[kind])]) { const found = serving.find(f => same(f, name)); if (found) return found; }
  return own;
}

// Folders of days and events list the latest first, and a new note is not put there.
export const isDated = (folder, files) => [...Object.values(NAMES.daily), ...Object.values(NAMES.events)].some(n => same(n, folder)) && files.some(f => begins.test(f.name));

// The archive is one folder at the top of the vault. `folders` are the paths of every folder.
export const archiveIn = folders => [NAMES.archive[current()], ...Object.values(NAMES.archive)].map(name => folders.find(f => same(f, name))).find(Boolean) || NAMES.archive[current()];
