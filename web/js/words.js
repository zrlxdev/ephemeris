// The words of the interface. English is the source: a sentence is its own key, and fr.js gives the French one.
//   t('New note')   t`Rename "${name}"`   count(3, 'note')
import { FR } from './fr.js';

const LANGUAGES = { en: null, fr: FR };
let table = null, language = 'en';
// Sentences asked for in another language and not found there. Read by the tests.
export const missing = new Set();

// French puts a fixed space before high punctuation and inside its quotation marks.
const space = s => s.replace(/ ([:;?!»])/g, ' $1').replace(/« /g, '« ');

export function setLanguage(code) {
  language = code in LANGUAGES ? code : 'en';
  table = LANGUAGES[language] && Object.fromEntries(Object.entries(LANGUAGES[language]).map(([k, v]) => [k, space(v)]));
}
export const current = () => language;

// Shortcuts shown with the sign printed on the key: the Mac side tells what stands for [ ] and \ on this keyboard.
let signs = {};
export const setKeys = map => { signs = map || {}; };
export const keys = text => text.replace(/⌘[[\]\\]/g, all => `⌘${signs[all[1]] || all[1]}`);

const fill = (text, values) => text.replace(/\{(\d)\}/g, (all, i) => (i in values ? values[i] : all));

export function t(text, ...values) {
  const key = typeof text === 'string' ? text : text.reduce((all, part, i) => `${all}{${i - 1}}${part}`);
  if (table && !(key in table)) missing.add(key);
  return fill(table?.[key] ?? key, values);
}

// A word that may come from the user's own files: translated when it is a known one, kept as it is otherwise.
export const known = word => table?.[`=${word.toLowerCase()}`] ?? word;

// "1 note", "3 notes". In French, zero is singular.
export function count(n, one) {
  if (!table) return `${n} ${one}${n === 1 ? '' : 's'}`;
  if (!(`#${one}` in table)) { missing.add(`#${one}`); return `${n} ${one}`; }
  const [single, several] = table[`#${one}`].split('|');
  return `${n} ${n < 2 ? single : several}`;
}
